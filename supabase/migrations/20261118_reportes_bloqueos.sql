-- Reportar contenido y bloquear usuarios (requisito de Apple 1.2 para apps con contenido de usuarios),
-- y límites del bucket de imágenes.

-- Bloqueos: cada quien oculta a otros miembros de su congregación; solo lo ve quien bloquea.
create table if not exists bloqueos (
  usuario_id   uuid not null references perfiles(id) on delete cascade,
  bloqueado_id uuid not null references perfiles(id) on delete cascade,
  creado_en    timestamptz not null default now(),
  primary key (usuario_id, bloqueado_id),
  check (usuario_id <> bloqueado_id)
);
alter table bloqueos enable row level security;
create policy "ver mis bloqueos" on bloqueos for select to authenticated using (usuario_id = (select auth.uid()));
create policy "bloquear" on bloqueos for insert to authenticated
  with check (usuario_id = (select auth.uid())
              and exists (select 1 from perfiles p where p.id = bloqueado_id and p.congregacion_id = mi_congregacion()));
create policy "desbloquear" on bloqueos for delete to authenticated using (usuario_id = (select auth.uid()));
create index if not exists bloqueos_bloqueado_idx on bloqueos (bloqueado_id);

-- Reportes: se crean solo con la función reportar_contenido; los ven los líderes y administradores.
create table if not exists reportes (
  id              uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references congregaciones(id) on delete cascade,
  reportante_id   uuid not null references perfiles(id) on delete cascade,
  tipo            text not null check (tipo in ('comunicado', 'peticion')),
  contenido_id    uuid not null,
  motivo          text not null check (motivo in ('ofensivo', 'acoso', 'falso', 'otro')),
  estado          text not null default 'abierto' check (estado in ('abierto', 'resuelto')),
  creado_en       timestamptz not null default now(),
  unique (reportante_id, tipo, contenido_id)
);
alter table reportes enable row level security;
create policy "moderadores ven reportes" on reportes for select to authenticated
  using (es_moderador() and congregacion_id = mi_congregacion());
create index if not exists reportes_cong_estado_idx on reportes (congregacion_id, estado);
revoke all on reportes from anon, authenticated;
grant select on reportes to authenticated;

create or replace function reportar_contenido(p_tipo text, p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  yo uuid := auth.uid();
  cong uuid;
  autor uuid;
begin
  if yo is null then raise exception 'Inicia sesión'; end if;
  select congregacion_id into cong from perfiles where id = yo and estado = 'activo';
  if cong is null then raise exception 'No tienes acceso'; end if;
  if p_tipo = 'comunicado' then
    select autor_id into autor from comunicados where id = p_id and congregacion_id = cong and eliminado_en is null;
  elsif p_tipo = 'peticion' then
    select autor_id into autor from peticiones where id = p_id and congregacion_id = cong and eliminado_en is null;
  else
    raise exception 'Tipo inválido';
  end if;
  if not found then raise exception 'Contenido no encontrado'; end if;
  if autor = yo then raise exception 'No puedes reportar tu propio contenido'; end if;
  insert into reportes (congregacion_id, reportante_id, tipo, contenido_id, motivo)
    values (cong, yo, p_tipo, p_id, p_motivo)
    on conflict (reportante_id, tipo, contenido_id) do nothing;
end $$;

-- Un líder o administrador atiende un reporte: lo descarta o quita el contenido.
create or replace function resolver_reporte(p_id uuid, p_quitar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r reportes%rowtype;
begin
  if not es_moderador() then raise exception 'No tienes permiso'; end if;
  select * into r from reportes where id = p_id and congregacion_id = mi_congregacion();
  if not found then raise exception 'Reporte no encontrado'; end if;
  if p_quitar then
    if r.tipo = 'comunicado' then
      update comunicados set eliminado_en = now() where id = r.contenido_id and congregacion_id = r.congregacion_id;
    else
      update peticiones set eliminado_en = now() where id = r.contenido_id and congregacion_id = r.congregacion_id;
    end if;
  end if;
  update reportes set estado = 'resuelto'
    where tipo = r.tipo and contenido_id = r.contenido_id and congregacion_id = r.congregacion_id;
end $$;

revoke execute on function reportar_contenido(text, uuid, text) from public, anon;
revoke execute on function resolver_reporte(uuid, boolean) from public, anon;
grant execute on function reportar_contenido(text, uuid, text) to authenticated;
grant execute on function resolver_reporte(uuid, boolean) to authenticated;

-- Imágenes: máximo 5 MB y solo JPEG, PNG o WebP (la app ya las comprime a JPEG).
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'comunicados';
