-- Etapa 6A: finanzas de la congregación (ingresos, gastos, saldo inicial, cierre de mes, tesorero).
-- Todo se escribe por funciones; las tablas no admiten escritura directa. Nada se borra: se anula con motivo.

create table if not exists public.fin_config (
  congregacion_id uuid primary key references public.congregaciones(id) on delete cascade,
  moneda text not null check (moneda ~ '^[A-Z]{3}$'),
  miembros_ven_ofrendas boolean not null default false,
  cerrado_hasta date,
  creado_en timestamptz not null default now()
);
create table if not exists public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade,
  tipo text not null check (tipo in ('ingreso','gasto')),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 40),
  activa boolean not null default true,
  creada_en timestamptz not null default now()
);
create unique index if not exists fin_categorias_nombre_idx on public.fin_categorias (congregacion_id, tipo, lower(nombre));
create table if not exists public.fin_movimientos (
  id uuid primary key default gen_random_uuid(),
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade,
  tipo text not null check (tipo in ('ingreso','gasto','saldo_inicial')),
  categoria_id uuid references public.fin_categorias(id),
  monto numeric(14,2) not null check (monto > 0),
  fecha date not null,
  descripcion text check (descripcion is null or char_length(descripcion) <= 200),
  comprobante text,
  registrado_por uuid references public.perfiles(id) on delete set null,
  creado_en timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_motivo text,
  anulado_por uuid
);
create index if not exists fin_mov_cong_fecha_idx on public.fin_movimientos (congregacion_id, fecha desc);
create unique index if not exists fin_mov_saldo_unico_idx on public.fin_movimientos (congregacion_id) where tipo = 'saldo_inicial' and anulado_en is null;
create table if not exists public.fin_bitacora (
  id bigserial primary key,
  creado_en timestamptz not null default now(),
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade,
  actor uuid,
  accion text not null,
  detalle jsonb not null default '{}'::jsonb
);
create index if not exists fin_bit_cong_idx on public.fin_bitacora (congregacion_id, creado_en desc);
create table if not exists public.tesoreros (
  usuario_id uuid primary key references public.perfiles(id) on delete cascade,
  congregacion_id uuid not null references public.congregaciones(id) on delete cascade
);
create index if not exists tesoreros_cong_idx on public.tesoreros (congregacion_id);

alter table public.fin_config enable row level security;
alter table public.fin_categorias enable row level security;
alter table public.fin_movimientos enable row level security;
alter table public.fin_bitacora enable row level security;
alter table public.tesoreros enable row level security;

-- Quién puede llevar las cuentas: el administrador y los tesoreros de su congregación.
create or replace function public.fin_puede(p_cong uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where id = auth.uid() and congregacion_id = p_cong and estado = 'activo' and rol = 'admin')
      or exists (select 1 from tesoreros t join perfiles p on p.id = t.usuario_id where t.usuario_id = auth.uid() and t.congregacion_id = p_cong and p.estado = 'activo');
$$;
-- Finanzas solo con plan pagado (no en la prueba).
create or replace function public.fin_habilitado(p_cong uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from congregaciones where id = p_cong and plan = 'premium' and not en_prueba and eliminada_en is null);
$$;
revoke all on function public.fin_puede(uuid), public.fin_habilitado(uuid) from public, anon;
grant execute on function public.fin_puede(uuid), public.fin_habilitado(uuid) to authenticated;

create policy "tesoreros de mi congregación" on public.tesoreros for select using (congregacion_id = mi_congregacion());
create policy "finanzas leen config" on public.fin_config for select using (congregacion_id = mi_congregacion());
create policy "finanzas leen categorias" on public.fin_categorias for select using (congregacion_id = mi_congregacion() and fin_puede(congregacion_id));
create policy "finanzas leen movimientos" on public.fin_movimientos for select using (congregacion_id = mi_congregacion() and fin_puede(congregacion_id));
create policy "finanzas leen bitacora" on public.fin_bitacora for select using (congregacion_id = mi_congregacion() and fin_puede(congregacion_id));
revoke all on public.fin_config, public.fin_categorias, public.fin_movimientos, public.fin_bitacora, public.tesoreros from anon, authenticated;
grant select on public.fin_config, public.fin_categorias, public.fin_movimientos, public.fin_bitacora, public.tesoreros to authenticated;

create or replace function public.fin_log(p_cong uuid, p_accion text, p_detalle jsonb) returns void
language sql security definer set search_path = public as $$
  insert into fin_bitacora(congregacion_id, actor, accion, detalle) values (p_cong, auth.uid(), p_accion, coalesce(p_detalle, '{}'::jsonb));
$$;
revoke all on function public.fin_log(uuid, text, jsonb) from public, anon, authenticated;

-- Primera vez: el administrador elige la moneda y, si quiere, registra el saldo con el que empieza.
create or replace function public.fin_configurar(p_moneda text, p_saldo numeric default 0, p_fecha date default current_date)
returns void language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion();
begin
  if mi_rol() <> 'admin' then raise exception 'Solo el administrador puede configurar las finanzas'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  if exists (select 1 from fin_config where congregacion_id = cid) then raise exception 'Las finanzas ya están configuradas; la moneda no se puede cambiar'; end if;
  if upper(btrim(p_moneda)) !~ '^[A-Z]{3}$' then raise exception 'Moneda no válida'; end if;
  if coalesce(p_saldo, 0) < 0 then raise exception 'El saldo inicial no puede ser negativo'; end if;
  insert into fin_config(congregacion_id, moneda) values (cid, upper(btrim(p_moneda)));
  insert into fin_categorias(congregacion_id, tipo, nombre)
    select cid, x.t, x.n from (values ('ingreso','Ofrenda'),('ingreso','Diezmo'),('ingreso','Donación'),('ingreso','Otro ingreso'),
      ('gasto','Servicios'),('gasto','Mantenimiento'),('gasto','Ayuda social'),('gasto','Materiales'),('gasto','Otro gasto')) x(t, n);
  if coalesce(p_saldo, 0) > 0 then
    insert into fin_movimientos(congregacion_id, tipo, monto, fecha, descripcion, registrado_por)
    values (cid, 'saldo_inicial', p_saldo, least(coalesce(p_fecha, current_date), current_date), 'Saldo inicial', auth.uid());
  end if;
  perform fin_log(cid, 'configurada', jsonb_build_object('moneda', upper(btrim(p_moneda)), 'saldo_inicial', coalesce(p_saldo, 0)));
end $$;

create or replace function public.fin_registrar(p_tipo text, p_categoria uuid, p_monto numeric, p_fecha date, p_descripcion text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); cfg fin_config; nuevo uuid;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso para registrar'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  select * into cfg from fin_config where congregacion_id = cid;
  if cfg.congregacion_id is null then raise exception 'Primero configura las finanzas'; end if;
  if p_tipo not in ('ingreso','gasto') then raise exception 'Tipo no válido'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El monto debe ser mayor que cero'; end if;
  if p_fecha is null or p_fecha > current_date + 1 then raise exception 'La fecha no es válida'; end if;
  if cfg.cerrado_hasta is not null and p_fecha <= cfg.cerrado_hasta then raise exception 'Ese periodo ya está cerrado'; end if;
  if not exists (select 1 from fin_categorias where id = p_categoria and congregacion_id = cid and tipo = p_tipo and activa) then raise exception 'Categoría no válida'; end if;
  insert into fin_movimientos(congregacion_id, tipo, categoria_id, monto, fecha, descripcion, registrado_por)
  values (cid, p_tipo, p_categoria, p_monto, p_fecha, nullif(btrim(coalesce(p_descripcion, '')), ''), auth.uid()) returning id into nuevo;
  perform fin_log(cid, 'registrado', jsonb_build_object('movimiento', nuevo, 'tipo', p_tipo, 'monto', p_monto, 'fecha', p_fecha));
  return nuevo;
end $$;

create or replace function public.fin_anular(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); v fin_movimientos; cerrado date;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso para anular'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indica el motivo'; end if;
  select cerrado_hasta into cerrado from fin_config where congregacion_id = cid;
  select * into v from fin_movimientos where id = p_id and congregacion_id = cid;
  if v.id is null then raise exception 'El movimiento no existe'; end if;
  if v.anulado_en is not null then raise exception 'El movimiento ya estaba anulado'; end if;
  if cerrado is not null and v.fecha <= cerrado then raise exception 'Ese periodo ya está cerrado'; end if;
  update fin_movimientos set anulado_en = now(), anulado_motivo = btrim(p_motivo), anulado_por = auth.uid() where id = p_id;
  perform fin_log(cid, 'anulado', jsonb_build_object('movimiento', p_id, 'tipo', v.tipo, 'monto', v.monto, 'motivo', btrim(p_motivo)));
end $$;

create or replace function public.fin_cerrar_periodo(p_hasta date) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); cur date;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso para cerrar el periodo'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  select cerrado_hasta into cur from fin_config where congregacion_id = cid;
  if not found then raise exception 'Primero configura las finanzas'; end if;
  if p_hasta is null or p_hasta > current_date then raise exception 'Solo se puede cerrar hasta hoy'; end if;
  if cur is not null and p_hasta <= cur then raise exception 'Ese periodo ya estaba cerrado'; end if;
  update fin_config set cerrado_hasta = p_hasta where congregacion_id = cid;
  perform fin_log(cid, 'periodo_cerrado', jsonb_build_object('hasta', p_hasta));
end $$;

create or replace function public.fin_ajustes(p_miembros_ven boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion();
begin
  if mi_rol() <> 'admin' then raise exception 'Solo el administrador puede cambiar esto'; end if;
  update fin_config set miembros_ven_ofrendas = coalesce(p_miembros_ven, false) where congregacion_id = cid;
  if not found then raise exception 'Primero configura las finanzas'; end if;
  perform fin_log(cid, 'visibilidad', jsonb_build_object('miembros_ven_ofrendas', coalesce(p_miembros_ven, false)));
end $$;

create or replace function public.fin_asignar_tesorero(p_usuario uuid, p_valor boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion();
begin
  if mi_rol() <> 'admin' then raise exception 'Solo el administrador puede nombrar tesoreros'; end if;
  if not exists (select 1 from perfiles where id = p_usuario and congregacion_id = cid and estado = 'activo') then raise exception 'Esa persona no está activa en tu congregación'; end if;
  if p_valor then
    insert into tesoreros(usuario_id, congregacion_id) values (p_usuario, cid) on conflict do nothing;
  else
    delete from tesoreros where usuario_id = p_usuario and congregacion_id = cid;
  end if;
  perform fin_log(cid, case when p_valor then 'tesorero_asignado' else 'tesorero_quitado' end, jsonb_build_object('usuario', p_usuario));
end $$;

create or replace function public.fin_categoria(p_tipo text, p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); nuevo uuid;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso'; end if;
  if p_tipo not in ('ingreso','gasto') then raise exception 'Tipo no válido'; end if;
  insert into fin_categorias(congregacion_id, tipo, nombre) values (cid, p_tipo, btrim(p_nombre))
    on conflict (congregacion_id, tipo, lower(nombre)) do update set activa = true returning id into nuevo;
  return nuevo;
end $$;

-- Lo que ve un miembro si el administrador lo permite: solo ingresos, sin quién registró (la ofrenda es colectiva).
create or replace function public.fin_ofrendas_visibles(p_desde date default (current_date - 90))
returns table (id uuid, fecha date, categoria text, monto numeric, descripcion text, moneda text)
language sql stable security definer set search_path = public as $$
  select m.id, m.fecha, c.nombre, m.monto, m.descripcion, f.moneda
    from fin_movimientos m
    join fin_config f on f.congregacion_id = m.congregacion_id
    left join fin_categorias c on c.id = m.categoria_id
   where m.congregacion_id = mi_congregacion() and f.miembros_ven_ofrendas and fin_habilitado(m.congregacion_id)
     and m.tipo = 'ingreso' and m.anulado_en is null and m.fecha >= p_desde
   order by m.fecha desc, m.creado_en desc limit 200;
$$;

revoke all on function public.fin_configurar(text, numeric, date), public.fin_registrar(text, uuid, numeric, date, text), public.fin_anular(uuid, text),
  public.fin_cerrar_periodo(date), public.fin_ajustes(boolean), public.fin_asignar_tesorero(uuid, boolean), public.fin_categoria(text, text),
  public.fin_ofrendas_visibles(date) from public, anon;
grant execute on function public.fin_configurar(text, numeric, date), public.fin_registrar(text, uuid, numeric, date, text), public.fin_anular(uuid, text),
  public.fin_cerrar_periodo(date), public.fin_ajustes(boolean), public.fin_asignar_tesorero(uuid, boolean), public.fin_categoria(text, text),
  public.fin_ofrendas_visibles(date) to authenticated;
