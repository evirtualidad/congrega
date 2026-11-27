-- Grupos y ministerios: el administrador los crea y asigna líderes; los integrantes los asignan el admin o el líder del grupo.
-- Los comunicados, eventos y horarios fijos de un grupo solo los ven sus integrantes (y el administrador).

create table if not exists grupos (
  id              uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references congregaciones(id) on delete cascade,
  nombre          text not null check (length(btrim(nombre)) between 1 and 60),
  descripcion     text check (descripcion is null or length(descripcion) <= 300),
  color           smallint not null default 0 check (color between 0 and 5),
  creado_en       timestamptz not null default now(),
  eliminado_en    timestamptz
);
create index if not exists grupos_cong_idx on grupos (congregacion_id) where eliminado_en is null;

create table if not exists grupo_miembros (
  grupo_id   uuid not null references grupos(id) on delete cascade,
  usuario_id uuid not null references perfiles(id) on delete cascade,
  es_lider   boolean not null default false,
  creado_en  timestamptz not null default now(),
  primary key (grupo_id, usuario_id)
);
create index if not exists grupo_miembros_usuario_idx on grupo_miembros (usuario_id);

alter table grupos enable row level security;
alter table grupo_miembros enable row level security;

-- ¿Puedo ver el contenido de este grupo? (integrante, o administrador de la congregación)
create or replace function en_grupo(g uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from grupos gr
    where gr.id = g and gr.eliminado_en is null and gr.congregacion_id = mi_congregacion()
      and (mi_rol() = 'admin'
           or exists (select 1 from grupo_miembros m where m.grupo_id = g and m.usuario_id = auth.uid()))
  )
$$;

-- ¿Puedo administrar este grupo? (administrador, o líder de la congregación nombrado líder del grupo)
create or replace function lidera_grupo(g uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from grupos gr
    where gr.id = g and gr.eliminado_en is null and gr.congregacion_id = mi_congregacion()
      and (mi_rol() = 'admin'
           or (mi_rol() = 'lider'
               and exists (select 1 from grupo_miembros m where m.grupo_id = g and m.usuario_id = auth.uid() and m.es_lider)))
  )
$$;
revoke all on function en_grupo(uuid), lidera_grupo(uuid) from public, anon;
grant execute on function en_grupo(uuid), lidera_grupo(uuid) to authenticated;

create policy "ver mis grupos" on grupos for select to authenticated using (en_grupo(id));
create policy "admin edita grupos" on grupos for update to authenticated
  using (congregacion_id = mi_congregacion() and mi_rol() = 'admin') with check (congregacion_id = mi_congregacion());
create policy "ver integrantes de mis grupos" on grupo_miembros for select to authenticated using (en_grupo(grupo_id));

create or replace function proteger_grupo()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not es_super_admin() then
    if (new.congregacion_id, new.creado_en) is distinct from (old.congregacion_id, old.creado_en) then raise exception 'Campos inmutables'; end if;
  end if;
  return new;
end $$;
create or replace trigger trg_proteger_grupo before update on grupos for each row execute function proteger_grupo();
create or replace trigger trg_bloqueo_grupos before insert or update on grupos for each row execute function bloquear_solo_lectura();

-- Crear (solo administrador).
create or replace function crear_grupo(p_nombre text, p_descripcion text, p_color smallint)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare gid uuid; cong uuid := mi_congregacion();
begin
  if auth.uid() is null or mi_rol() <> 'admin' then raise exception 'Solo el administrador puede crear grupos'; end if;
  if solo_lectura(cong) then raise exception 'Tu congregación está en modo solo lectura'; end if;
  insert into grupos (congregacion_id, nombre, descripcion, color)
    values (cong, btrim(p_nombre), nullif(btrim(coalesce(p_descripcion, '')), ''), coalesce(p_color, 0)) returning id into gid;
  return gid;
end $$;

-- Eliminar (borrado lógico del grupo y de todo su contenido).
create or replace function eliminar_grupo(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or mi_rol() <> 'admin' then raise exception 'Solo el administrador puede eliminar grupos'; end if;
  perform 1 from grupos where id = p_id and congregacion_id = mi_congregacion() and eliminado_en is null;
  if not found then raise exception 'Grupo no encontrado'; end if;
  update comunicados set eliminado_en = now() where grupo_id = p_id and eliminado_en is null;
  update eventos set eliminado_en = now() where grupo_id = p_id and eliminado_en is null;
  update eventos_semanales set eliminado_en = now() where grupo_id = p_id and eliminado_en is null;
  update grupos set eliminado_en = now() where id = p_id;
end $$;

-- Agregar un integrante: administrador o líder del grupo. El usuario debe estar activo en la misma congregación.
create or replace function agregar_a_grupo(p_grupo uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not lidera_grupo(p_grupo) then raise exception 'No tienes permiso para agregar integrantes'; end if;
  perform 1 from perfiles where id = p_usuario and estado = 'activo' and congregacion_id = mi_congregacion();
  if not found then raise exception 'Esa persona no está activa en tu congregación'; end if;
  insert into grupo_miembros (grupo_id, usuario_id) values (p_grupo, p_usuario) on conflict do nothing;
end $$;

-- Quitar un integrante: administrador o líder del grupo (a un líder del grupo solo lo quita el administrador).
create or replace function quitar_de_grupo(p_grupo uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare es_l boolean;
begin
  if not lidera_grupo(p_grupo) then raise exception 'No tienes permiso para quitar integrantes'; end if;
  select es_lider into es_l from grupo_miembros where grupo_id = p_grupo and usuario_id = p_usuario;
  if es_l and mi_rol() <> 'admin' then raise exception 'Solo el administrador puede quitar a un líder del grupo'; end if;
  delete from grupo_miembros where grupo_id = p_grupo and usuario_id = p_usuario;
end $$;

-- Nombrar o quitar líder del grupo (solo administrador). Solo puede ser líder quien tiene nivel Líder o Administrador.
create or replace function definir_lider_grupo(p_grupo uuid, p_usuario uuid, p_lider boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or mi_rol() <> 'admin' then raise exception 'Solo el administrador nombra líderes de grupo'; end if;
  perform 1 from grupos where id = p_grupo and congregacion_id = mi_congregacion() and eliminado_en is null;
  if not found then raise exception 'Grupo no encontrado'; end if;
  if p_lider then
    perform 1 from perfiles where id = p_usuario and estado = 'activo' and congregacion_id = mi_congregacion() and rol in ('admin', 'lider');
    if not found then raise exception 'Para liderar un grupo la persona debe tener nivel Líder'; end if;
  end if;
  insert into grupo_miembros (grupo_id, usuario_id, es_lider) values (p_grupo, p_usuario, p_lider)
    on conflict (grupo_id, usuario_id) do update set es_lider = excluded.es_lider;
end $$;

revoke all on function crear_grupo(text, text, smallint), eliminar_grupo(uuid), agregar_a_grupo(uuid, uuid),
  quitar_de_grupo(uuid, uuid), definir_lider_grupo(uuid, uuid, boolean) from public, anon;
grant execute on function crear_grupo(text, text, smallint), eliminar_grupo(uuid), agregar_a_grupo(uuid, uuid),
  quitar_de_grupo(uuid, uuid), definir_lider_grupo(uuid, uuid, boolean) to authenticated;
revoke all on function proteger_grupo() from public, anon, authenticated;

-- Contenido por grupo.
alter table comunicados add column if not exists grupo_id uuid references grupos(id);
alter table eventos add column if not exists grupo_id uuid references grupos(id);
alter table eventos_semanales add column if not exists grupo_id uuid references grupos(id);
create index if not exists comunicados_grupo_idx on comunicados (grupo_id) where grupo_id is not null;
create index if not exists eventos_grupo_idx on eventos (grupo_id) where grupo_id is not null;
create index if not exists eventos_semanales_grupo_idx on eventos_semanales (grupo_id) where grupo_id is not null;

-- El grupo de un contenido no cambia, y solo se publica en grupos que se administran.
create or replace function proteger_grupo_contenido()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not es_super_admin() then
    if tg_op = 'UPDATE' and new.grupo_id is distinct from old.grupo_id then raise exception 'El grupo no se puede cambiar'; end if;
    if tg_op = 'INSERT' and new.grupo_id is not null and not lidera_grupo(new.grupo_id) then
      raise exception 'No administras ese grupo';
    end if;
  end if;
  return new;
end $$;
revoke all on function proteger_grupo_contenido() from public, anon, authenticated;
create or replace trigger trg_grupo_comunicados before insert or update on comunicados for each row execute function proteger_grupo_contenido();
create or replace trigger trg_grupo_eventos before insert or update on eventos for each row execute function proteger_grupo_contenido();
create or replace trigger trg_grupo_eventos_semanales before insert or update on eventos_semanales for each row execute function proteger_grupo_contenido();

-- Lectura: lo de un grupo solo lo ve quien pertenece (o el administrador).
alter policy "leer comunicados" on comunicados
  using (congregacion_id = mi_congregacion() and eliminado_en is null
         and (grupo_id is null or en_grupo(grupo_id))
         and (((estado = 'publicado' and (expira_en is null or expira_en > now())) or (estado = 'borrador' and es_moderador()))));
alter policy "leer eventos" on eventos
  using (congregacion_id = mi_congregacion() and eliminado_en is null and (grupo_id is null or en_grupo(grupo_id)));
alter policy "leer eventos semanales" on eventos_semanales
  using (congregacion_id = mi_congregacion() and eliminado_en is null and (grupo_id is null or en_grupo(grupo_id)));
-- Edición: solo mientras se siga en el grupo.
alter policy "admin o autor editan comunicados" on comunicados
  using (congregacion_id = mi_congregacion() and (grupo_id is null or en_grupo(grupo_id))
         and (mi_rol() = 'admin' or (es_moderador() and autor_id = auth.uid())));
alter policy "admin o autor editan eventos" on eventos
  using (congregacion_id = mi_congregacion() and (grupo_id is null or en_grupo(grupo_id))
         and (mi_rol() = 'admin' or (es_moderador() and autor_id = (select auth.uid()))));
alter policy "admin o autor editan eventos semanales" on eventos_semanales
  using (congregacion_id = mi_congregacion() and (grupo_id is null or en_grupo(grupo_id))
         and (mi_rol() = 'admin' or (es_moderador() and autor_id = (select auth.uid()))));

create or replace view eventos_vista with (security_invoker = false) as
select
  e.id, e.congregacion_id, e.autor_id, pf.nombre as autor_nombre,
  e.titulo, e.descripcion, e.lugar, e.inicia_en, e.termina_en, e.creado_en,
  (select count(*) from evento_asistencias a where a.evento_id = e.id)::int as confirmados,
  exists (select 1 from evento_asistencias a where a.evento_id = e.id and a.usuario_id = auth.uid()) as yo_voy,
  e.imagenes,
  e.grupo_id
from eventos e
join perfiles pf on pf.id = e.autor_id
where e.congregacion_id = mi_congregacion()
  and e.eliminado_en is null
  and (e.grupo_id is null or en_grupo(e.grupo_id))
  and e.inicia_en > now() - interval '60 days';

-- Limpieza: un grupo eliminado se borra a los 35 días, cuando ya no le queda contenido.
create or replace function purgar_caducados()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  update comunicados set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  update peticiones set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  update eventos set eliminado_en = now()
    where eliminado_en is null and inicia_en < now() - interval '90 days';
  delete from comunicados where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from peticiones  where eliminado_en < now() - interval '35 days';
  delete from eventos where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from eventos_semanales where eliminado_en < now() - interval '35 days';
  delete from grupos g where g.eliminado_en < now() - interval '35 days'
    and not exists (select 1 from comunicados c where c.grupo_id = g.id)
    and not exists (select 1 from eventos e where e.grupo_id = g.id)
    and not exists (select 1 from eventos_semanales w where w.grupo_id = g.id);
  for r in update congregaciones set plan = 'gratis'
           where plan = 'premium' and plan_vence_en is not null and plan_vence_en <= now() returning id loop
    perform notificar_push('plan_vencido', r.id);
  end loop;
end $$;
