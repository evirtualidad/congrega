-- Calendario de eventos: los líderes y administradores publican eventos; cada miembro confirma "Asistiré".
-- Push al crear o reprogramar (a toda la congregación) y recordatorio ~24 h antes (solo a quienes confirmaron).

create table if not exists eventos (
  id              uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references congregaciones(id) on delete cascade,
  autor_id        uuid not null references perfiles(id),
  titulo          text not null check (length(titulo) between 1 and 120),
  descripcion     text check (descripcion is null or length(descripcion) <= 2000),
  lugar           text check (lugar is null or length(lugar) <= 150),
  inicia_en       timestamptz not null,
  termina_en      timestamptz check (termina_en is null or termina_en > inicia_en),
  creado_en       timestamptz not null default now(),
  eliminado_en    timestamptz,
  recordado_en    timestamptz
);
create index if not exists eventos_cong_inicio_idx on eventos (congregacion_id, inicia_en) where eliminado_en is null;

create table if not exists evento_asistencias (
  evento_id  uuid not null references eventos(id) on delete cascade,
  usuario_id uuid not null references perfiles(id) on delete cascade,
  creado_en  timestamptz not null default now(),
  primary key (evento_id, usuario_id)
);
create index if not exists evento_asistencias_usuario_idx on evento_asistencias (usuario_id);

alter table eventos enable row level security;
alter table evento_asistencias enable row level security;

-- Eventos: todos los activos de la congregación los leen; crean líderes y admin; edita el admin o el autor (líder).
create policy "leer eventos" on eventos for select to authenticated
  using (congregacion_id = mi_congregacion() and eliminado_en is null);
create policy "moderadores crean eventos" on eventos for insert to authenticated
  with check (congregacion_id = mi_congregacion() and es_moderador() and autor_id = (select auth.uid()));
create policy "admin o autor editan eventos" on eventos for update to authenticated
  using (congregacion_id = mi_congregacion() and (mi_rol() = 'admin' or (es_moderador() and autor_id = (select auth.uid()))))
  with check (congregacion_id = mi_congregacion());

-- Asistencias: cada quien confirma o quita la suya; los moderadores las leen (nombres vía asistentes_evento).
create policy "confirmar asistencia" on evento_asistencias for insert to authenticated
  with check (usuario_id = (select auth.uid())
              and exists (select 1 from eventos e where e.id = evento_id and e.congregacion_id = mi_congregacion()
                          and e.eliminado_en is null and coalesce(e.termina_en, e.inicia_en + interval '3 hours') > now()));
create policy "quitar asistencia" on evento_asistencias for delete to authenticated
  using (usuario_id = (select auth.uid()));
create policy "ver mi asistencia" on evento_asistencias for select to authenticated
  using (usuario_id = (select auth.uid()));

-- Vista con conteo y "yo voy", sin exponer quién más confirmó.
create or replace view eventos_vista with (security_invoker = false) as
select
  e.id, e.congregacion_id, e.autor_id, pf.nombre as autor_nombre,
  e.titulo, e.descripcion, e.lugar, e.inicia_en, e.termina_en, e.creado_en,
  (select count(*) from evento_asistencias a where a.evento_id = e.id)::int as confirmados,
  exists (select 1 from evento_asistencias a where a.evento_id = e.id and a.usuario_id = auth.uid()) as yo_voy
from eventos e
join perfiles pf on pf.id = e.autor_id
where e.congregacion_id = mi_congregacion()
  and e.eliminado_en is null
  and e.inicia_en > now() - interval '60 days';
grant select on eventos_vista to authenticated;

-- Quién asistirá: solo líderes y administradores.
create or replace function asistentes_evento(p_id uuid)
returns table (usuario_id uuid, nombre text)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nombre
  from evento_asistencias a
  join eventos e on e.id = a.evento_id
  join perfiles p on p.id = a.usuario_id
  where a.evento_id = p_id and es_moderador() and e.congregacion_id = mi_congregacion() and e.eliminado_en is null
  order by p.nombre
$$;
revoke all on function asistentes_evento(uuid) from public, anon;
grant execute on function asistentes_evento(uuid) to authenticated;

-- Eliminar (borrado lógico): admin o su autor.
create or replace function eliminar_evento(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare e eventos%rowtype;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into e from eventos where id = p_id and eliminado_en is null;
  if not found or e.congregacion_id <> mi_congregacion() then raise exception 'Evento no encontrado'; end if;
  if not (mi_rol() = 'admin' or (es_moderador() and e.autor_id = auth.uid())) then
    raise exception 'No tienes permiso para eliminar este evento';
  end if;
  update eventos set eliminado_en = now() where id = p_id;
end $$;
revoke all on function eliminar_evento(uuid) from public, anon;
grant execute on function eliminar_evento(uuid) to authenticated;

-- Campos inmutables; si cambia la fecha de inicio se vuelve a permitir el recordatorio.
create or replace function proteger_evento()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and not es_super_admin() then
    if (new.autor_id, new.congregacion_id, new.creado_en) is distinct from (old.autor_id, old.congregacion_id, old.creado_en) then
      raise exception 'Campos inmutables';
    end if;
    if old.eliminado_en is not null then raise exception 'El evento ya fue eliminado'; end if;
    if new.recordado_en is distinct from old.recordado_en then raise exception 'Campo interno'; end if;
  end if;
  if new.inicia_en is distinct from old.inicia_en then new.recordado_en := null; end if;
  return new;
end $$;

create or replace trigger trg_proteger_evento before update on eventos for each row execute function proteger_evento();
create or replace trigger trg_bloqueo_eventos before insert or update on eventos for each row execute function bloquear_solo_lectura();

-- Push: evento nuevo o reprogramado → toda la congregación (menos quien lo hizo).
create or replace function trg_push_evento()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    perform notificar_push('evento_creado', new.id);
  elsif new.eliminado_en is null and new.inicia_en is distinct from old.inicia_en and new.inicia_en > now() then
    perform notificar_push('evento_reprogramado', new.id);
  end if;
  return new;
end $$;
create or replace trigger push_evento after insert or update on eventos for each row execute function trg_push_evento();

-- Recordatorio: ~24 h antes, solo si el evento se creó con más de 24 h de anticipación.
create or replace function recordar_eventos()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  for r in select id from eventos
           where eliminado_en is null and recordado_en is null
             and inicia_en > now() and inicia_en <= now() + interval '24 hours'
             and inicia_en - creado_en > interval '24 hours' loop
    perform notificar_push('evento_recordatorio', r.id);
    update eventos set recordado_en = now() where id = r.id;
  end loop;
  -- Los que quedaron dentro de las 24 h desde el inicio no necesitan recordatorio.
  update eventos set recordado_en = now()
    where eliminado_en is null and recordado_en is null and inicia_en <= now();
end $$;

select cron.schedule('recordar-eventos', '*/15 * * * *', 'select recordar_eventos()');

-- Limpieza: los eventos pasados se borran a los 90 días (las asistencias se van en cascada).
create or replace function purgar_caducados()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  update comunicados set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  update peticiones set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  delete from comunicados where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from peticiones  where eliminado_en < now() - interval '35 days';
  delete from eventos where inicia_en < now() - interval '90 days' or eliminado_en < now() - interval '35 days';
  for r in update congregaciones set plan = 'gratis'
           where plan = 'premium' and plan_vence_en is not null and plan_vence_en <= now() returning id loop
    perform notificar_push('plan_vencido', r.id);
  end loop;
end $$;

-- Funciones internas (triggers y tarea programada): no deben poder llamarse desde la API.
revoke all on function proteger_evento() from public, anon, authenticated;
revoke all on function trg_push_evento() from public, anon, authenticated;
revoke all on function recordar_eventos() from public, anon, authenticated;
