-- Eventos: imágenes (hasta 3) y eventos fijos semanales (cultos y reuniones que se repiten).
-- Las imágenes van en el mismo bucket "comunicados" (carpeta = congregación); la función
-- purgar-imagenes las borra cuando el evento se elimina o vence (más de 90 días).

alter table eventos add column if not exists imagenes text[] not null default '{}';
alter table eventos add constraint eventos_imagenes_max check (cardinality(imagenes) <= 3);

create or replace view eventos_vista with (security_invoker = false) as
select
  e.id, e.congregacion_id, e.autor_id, pf.nombre as autor_nombre,
  e.titulo, e.descripcion, e.lugar, e.inicia_en, e.termina_en, e.creado_en,
  (select count(*) from evento_asistencias a where a.evento_id = e.id)::int as confirmados,
  exists (select 1 from evento_asistencias a where a.evento_id = e.id and a.usuario_id = auth.uid()) as yo_voy,
  e.imagenes
from eventos e
join perfiles pf on pf.id = e.autor_id
where e.congregacion_id = mi_congregacion()
  and e.eliminado_en is null
  and e.inicia_en > now() - interval '60 days';

create table if not exists eventos_semanales (
  id              uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references congregaciones(id) on delete cascade,
  autor_id        uuid not null references perfiles(id),
  titulo          text not null check (length(titulo) between 1 and 120),
  descripcion     text check (descripcion is null or length(descripcion) <= 2000),
  lugar           text check (lugar is null or length(lugar) <= 150),
  dia_semana      smallint not null check (dia_semana between 0 and 6),            -- 0 = domingo
  inicio_min      smallint not null check (inicio_min between 0 and 1439),         -- minutos desde las 00:00
  fin_min         smallint check (fin_min is null or (fin_min > inicio_min and fin_min <= 1439)),
  creado_en       timestamptz not null default now(),
  eliminado_en    timestamptz
);
create index if not exists eventos_semanales_cong_idx on eventos_semanales (congregacion_id) where eliminado_en is null;
alter table eventos_semanales enable row level security;

create policy "leer eventos semanales" on eventos_semanales for select to authenticated
  using (congregacion_id = mi_congregacion() and eliminado_en is null);
create policy "moderadores crean eventos semanales" on eventos_semanales for insert to authenticated
  with check (congregacion_id = mi_congregacion() and es_moderador() and autor_id = (select auth.uid()));
create policy "admin o autor editan eventos semanales" on eventos_semanales for update to authenticated
  using (congregacion_id = mi_congregacion() and (mi_rol() = 'admin' or (es_moderador() and autor_id = (select auth.uid()))))
  with check (congregacion_id = mi_congregacion());

create or replace function proteger_evento_semanal()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not es_super_admin() then
    if (new.autor_id, new.congregacion_id, new.creado_en) is distinct from (old.autor_id, old.congregacion_id, old.creado_en) then
      raise exception 'Campos inmutables';
    end if;
    if old.eliminado_en is not null then raise exception 'El evento ya fue eliminado'; end if;
  end if;
  return new;
end $$;
revoke all on function proteger_evento_semanal() from public, anon, authenticated;
create or replace trigger trg_proteger_evento_semanal before update on eventos_semanales for each row execute function proteger_evento_semanal();
create or replace trigger trg_bloqueo_eventos_semanales before insert or update on eventos_semanales for each row execute function bloquear_solo_lectura();

create or replace function eliminar_evento_semanal(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare e eventos_semanales%rowtype;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into e from eventos_semanales where id = p_id and eliminado_en is null;
  if not found or e.congregacion_id <> mi_congregacion() then raise exception 'Evento no encontrado'; end if;
  if not (mi_rol() = 'admin' or (es_moderador() and e.autor_id = auth.uid())) then
    raise exception 'No tienes permiso para eliminar este evento';
  end if;
  update eventos_semanales set eliminado_en = now() where id = p_id;
end $$;
revoke all on function eliminar_evento_semanal(uuid) from public, anon;
grant execute on function eliminar_evento_semanal(uuid) to authenticated;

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
  for r in update congregaciones set plan = 'gratis'
           where plan = 'premium' and plan_vence_en is not null and plan_vence_en <= now() returning id loop
    perform notificar_push('plan_vencido', r.id);
  end loop;
end $$;
