-- Cargos dentro de un grupo (baterista, pianista, sonido…): los crea el admin o el líder del grupo y se asignan a integrantes.
-- Un integrante puede tener varios cargos y un cargo puede tenerlo varias personas.

create table if not exists grupo_cargos (
  id        uuid primary key default gen_random_uuid(),
  grupo_id  uuid not null references grupos(id) on delete cascade,
  nombre    text not null check (length(btrim(nombre)) between 1 and 40),
  creado_en timestamptz not null default now()
);
create unique index if not exists grupo_cargos_nombre_uq on grupo_cargos (grupo_id, lower(btrim(nombre)));

create table if not exists grupo_miembro_cargos (
  cargo_id   uuid not null references grupo_cargos(id) on delete cascade,
  grupo_id   uuid not null,
  usuario_id uuid not null,
  creado_en  timestamptz not null default now(),
  primary key (cargo_id, usuario_id),
  foreign key (grupo_id, usuario_id) references grupo_miembros(grupo_id, usuario_id) on delete cascade
);
create index if not exists grupo_miembro_cargos_grupo_idx on grupo_miembro_cargos (grupo_id);

alter table grupo_cargos enable row level security;
alter table grupo_miembro_cargos enable row level security;
create policy "ver cargos de mis grupos" on grupo_cargos for select to authenticated using (en_grupo(grupo_id));
create policy "ver asignaciones de mis grupos" on grupo_miembro_cargos for select to authenticated using (en_grupo(grupo_id));

create or replace function crear_cargo_grupo(p_grupo uuid, p_nombre text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare cid uuid;
begin
  if not lidera_grupo(p_grupo) then raise exception 'No tienes permiso para crear cargos en este grupo'; end if;
  if solo_lectura(mi_congregacion()) then raise exception 'Tu congregación está en modo solo lectura'; end if;
  if (select count(*) from grupo_cargos where grupo_id = p_grupo) >= 30 then raise exception 'Un grupo puede tener hasta 30 cargos'; end if;
  begin
    insert into grupo_cargos (grupo_id, nombre) values (p_grupo, btrim(p_nombre)) returning id into cid;
  exception when unique_violation then raise exception 'Ese cargo ya existe en el grupo';
  end;
  return cid;
end $$;

create or replace function eliminar_cargo_grupo(p_cargo uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare g uuid;
begin
  select grupo_id into g from grupo_cargos where id = p_cargo;
  if g is null or not lidera_grupo(g) then raise exception 'No tienes permiso para eliminar este cargo'; end if;
  delete from grupo_cargos where id = p_cargo;
end $$;

create or replace function asignar_cargo_grupo(p_cargo uuid, p_usuario uuid, p_asignar boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare g uuid;
begin
  select grupo_id into g from grupo_cargos where id = p_cargo;
  if g is null or not lidera_grupo(g) then raise exception 'No tienes permiso para asignar cargos en este grupo'; end if;
  if solo_lectura(mi_congregacion()) then raise exception 'Tu congregación está en modo solo lectura'; end if;
  if p_asignar then
    perform 1 from grupo_miembros where grupo_id = g and usuario_id = p_usuario;
    if not found then raise exception 'Esa persona no es integrante del grupo'; end if;
    insert into grupo_miembro_cargos (cargo_id, grupo_id, usuario_id) values (p_cargo, g, p_usuario) on conflict do nothing;
  else
    delete from grupo_miembro_cargos where cargo_id = p_cargo and usuario_id = p_usuario;
  end if;
end $$;

revoke all on function crear_cargo_grupo(uuid, text), eliminar_cargo_grupo(uuid), asignar_cargo_grupo(uuid, uuid, boolean) from public, anon;
grant execute on function crear_cargo_grupo(uuid, text), eliminar_cargo_grupo(uuid), asignar_cargo_grupo(uuid, uuid, boolean) to authenticated;
