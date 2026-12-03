-- Etapa 6B: proyectos con meta. Un encargado registra los aportes (de cualquier monto) hasta completar la meta.
create table if not exists public.fin_proyectos (
  id uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  descripcion text check (descripcion is null or char_length(descripcion) <= 400),
  meta numeric(14,2) not null check (meta > 0),
  fecha_limite date,
  encargado_id uuid references public.perfiles(id) on delete set null,
  cerrado_en timestamptz,
  creado_por uuid,
  creado_en timestamptz not null default now()
);
create index if not exists fin_proy_cong_idx on public.fin_proyectos (congregacion_id, creado_en desc);
create table if not exists public.fin_aportes (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references public.fin_proyectos(id) on delete cascade,
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade,
  miembro_id uuid references public.perfiles(id) on delete set null,
  aportante_nombre text check (aportante_nombre is null or char_length(btrim(aportante_nombre)) between 1 and 80),
  monto numeric(14,2) not null check (monto > 0),
  fecha date not null,
  nota text check (nota is null or char_length(nota) <= 200),
  registrado_por uuid,
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_motivo text,
  anulado_por uuid,
  check (miembro_id is not null or aportante_nombre is not null)
);
create index if not exists fin_aportes_proy_idx on public.fin_aportes (proyecto_id, fecha desc);
create index if not exists fin_aportes_miembro_idx on public.fin_aportes (miembro_id);
alter table public.fin_proyectos enable row level security;
alter table public.fin_aportes enable row level security;

create or replace function public.fin_es_encargado(p_proy uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from fin_proyectos p join perfiles f on f.id = p.encargado_id
                  where p.id = p_proy and p.encargado_id = auth.uid() and p.congregacion_id = mi_congregacion() and f.estado = 'activo');
$$;
revoke all on function public.fin_es_encargado(uuid) from public, anon;
grant execute on function public.fin_es_encargado(uuid) to authenticated;

create policy "ver proyectos (tesorería o encargado)" on public.fin_proyectos for select
  using (congregacion_id = mi_congregacion() and (fin_puede(congregacion_id) or encargado_id = auth.uid()));
create policy "ver aportes (tesorería, encargado o el propio)" on public.fin_aportes for select
  using (congregacion_id = mi_congregacion() and (fin_puede(congregacion_id) or fin_es_encargado(proyecto_id) or miembro_id = auth.uid()));
revoke all on public.fin_proyectos, public.fin_aportes from anon, authenticated;
grant select on public.fin_proyectos, public.fin_aportes to authenticated;

create or replace function public.fin_proyecto_guardar(p_id uuid, p_nombre text, p_descripcion text, p_meta numeric, p_fecha_limite date, p_encargado uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); nuevo uuid;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso para administrar proyectos'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  if not exists (select 1 from fin_config where congregacion_id = cid) then raise exception 'Primero configura las finanzas'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Escribe el nombre del proyecto'; end if;
  if p_meta is null or p_meta <= 0 then raise exception 'La meta debe ser mayor que cero'; end if;
  if p_encargado is not null and not exists (select 1 from perfiles where id = p_encargado and congregacion_id = cid and estado = 'activo') then
    raise exception 'El encargado debe ser una persona activa de tu congregación';
  end if;
  if p_id is null then
    insert into fin_proyectos(congregacion_id, nombre, descripcion, meta, fecha_limite, encargado_id, creado_por)
    values (cid, btrim(p_nombre), nullif(btrim(coalesce(p_descripcion, '')), ''), p_meta, p_fecha_limite, p_encargado, auth.uid()) returning id into nuevo;
    perform fin_log(cid, 'proyecto_creado', jsonb_build_object('proyecto', nuevo, 'nombre', btrim(p_nombre), 'meta', p_meta, 'encargado', p_encargado));
  else
    update fin_proyectos set nombre = btrim(p_nombre), descripcion = nullif(btrim(coalesce(p_descripcion, '')), ''), meta = p_meta,
           fecha_limite = p_fecha_limite, encargado_id = p_encargado
     where id = p_id and congregacion_id = cid returning id into nuevo;
    if nuevo is null then raise exception 'El proyecto no existe'; end if;
    perform fin_log(cid, 'proyecto_editado', jsonb_build_object('proyecto', nuevo, 'nombre', btrim(p_nombre), 'meta', p_meta, 'encargado', p_encargado));
  end if;
  return nuevo;
end $$;

create or replace function public.fin_proyecto_cerrar(p_id uuid, p_cerrar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion();
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso para administrar proyectos'; end if;
  update fin_proyectos set cerrado_en = case when p_cerrar then now() else null end where id = p_id and congregacion_id = cid;
  if not found then raise exception 'El proyecto no existe'; end if;
  perform fin_log(cid, case when p_cerrar then 'proyecto_cerrado' else 'proyecto_reabierto' end, jsonb_build_object('proyecto', p_id));
end $$;

create or replace function public.fin_aporte_registrar(p_proyecto uuid, p_miembro uuid, p_nombre text, p_monto numeric, p_fecha date, p_nota text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); pr fin_proyectos; nuevo uuid;
begin
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  select * into pr from fin_proyectos where id = p_proyecto and congregacion_id = cid;
  if pr.id is null then raise exception 'El proyecto no existe'; end if;
  if not (fin_puede(cid) or fin_es_encargado(p_proyecto)) then raise exception 'No tienes permiso para registrar aportes en este proyecto'; end if;
  if pr.cerrado_en is not null then raise exception 'El proyecto está cerrado'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El monto debe ser mayor que cero'; end if;
  if p_fecha is null or p_fecha > current_date + 1 then raise exception 'La fecha no es válida'; end if;
  if p_miembro is null and coalesce(btrim(p_nombre), '') = '' then raise exception 'Indica quién aportó'; end if;
  if p_miembro is not null and not exists (select 1 from perfiles where id = p_miembro and congregacion_id = cid) then raise exception 'Esa persona no es de tu congregación'; end if;
  insert into fin_aportes(proyecto_id, congregacion_id, miembro_id, aportante_nombre, monto, fecha, nota, registrado_por)
  values (p_proyecto, cid, p_miembro, case when p_miembro is null then btrim(p_nombre) end, p_monto, p_fecha, nullif(btrim(coalesce(p_nota, '')), ''), auth.uid())
  returning id into nuevo;
  perform fin_log(cid, 'aporte_registrado', jsonb_build_object('aporte', nuevo, 'proyecto', p_proyecto, 'monto', p_monto, 'miembro', p_miembro));
  return nuevo;
end $$;

create or replace function public.fin_aporte_anular(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); v fin_aportes;
begin
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indica el motivo'; end if;
  select * into v from fin_aportes where id = p_id and congregacion_id = cid;
  if v.id is null then raise exception 'El aporte no existe'; end if;
  if not (fin_puede(cid) or fin_es_encargado(v.proyecto_id)) then raise exception 'No tienes permiso para anular este aporte'; end if;
  if v.anulado_en is not null then raise exception 'El aporte ya estaba anulado'; end if;
  update fin_aportes set anulado_en = now(), anulado_motivo = btrim(p_motivo), anulado_por = auth.uid() where id = p_id;
  perform fin_log(cid, 'aporte_anulado', jsonb_build_object('aporte', p_id, 'proyecto', v.proyecto_id, 'monto', v.monto, 'motivo', btrim(p_motivo)));
end $$;

-- Lo que ve cualquier miembro: avance de cada proyecto y lo que él mismo aportó (no los aportes de otros).
create or replace function public.fin_proyectos_vista()
returns table (id uuid, nombre text, descripcion text, meta numeric, fecha_limite date, cerrado boolean, recaudado numeric, mi_aporte numeric, encargado_id uuid, encargado_nombre text, aportes int, moneda text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nombre, p.descripcion, p.meta, p.fecha_limite, p.cerrado_en is not null,
         coalesce((select sum(a.monto) from fin_aportes a where a.proyecto_id = p.id and a.anulado_en is null), 0),
         coalesce((select sum(a.monto) from fin_aportes a where a.proyecto_id = p.id and a.anulado_en is null and a.miembro_id = auth.uid()), 0),
         p.encargado_id, pf.nombre,
         (select count(*)::int from fin_aportes a where a.proyecto_id = p.id and a.anulado_en is null),
         f.moneda
    from fin_proyectos p
    join fin_config f on f.congregacion_id = p.congregacion_id
    left join perfiles pf on pf.id = p.encargado_id
   where p.congregacion_id = mi_congregacion() and fin_habilitado(p.congregacion_id)
   order by (p.cerrado_en is not null), p.creado_en desc;
$$;

revoke all on function public.fin_proyecto_guardar(uuid, text, text, numeric, date, uuid), public.fin_proyecto_cerrar(uuid, boolean),
  public.fin_aporte_registrar(uuid, uuid, text, numeric, date, text), public.fin_aporte_anular(uuid, text), public.fin_proyectos_vista() from public, anon;
grant execute on function public.fin_proyecto_guardar(uuid, text, text, numeric, date, uuid), public.fin_proyecto_cerrar(uuid, boolean),
  public.fin_aporte_registrar(uuid, uuid, text, numeric, date, text), public.fin_aporte_anular(uuid, text), public.fin_proyectos_vista() to authenticated;
