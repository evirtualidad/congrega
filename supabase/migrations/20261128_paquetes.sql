-- Paquetes por tamaño (todas las funciones en todos): Vela, Antorcha, Faro y Sol. Precios en USD al mes.
-- Pasarse del tamaño del paquete NO bloquea: solo se avisa al administrador para que suba de paquete.

create table if not exists paquetes (
  clave text primary key,
  nombre text not null,
  orden int not null,
  miembros_max int,              -- null = sin tope (Sol)
  precio_usd numeric(8,2) not null
);
insert into paquetes (clave, nombre, orden, miembros_max, precio_usd) values
  ('vela', 'Vela', 1, 50, 8),
  ('antorcha', 'Antorcha', 2, 150, 15),
  ('faro', 'Faro', 3, 400, 30),
  ('sol', 'Sol', 4, null, 50)
on conflict (clave) do update set nombre = excluded.nombre, orden = excluded.orden, miembros_max = excluded.miembros_max, precio_usd = excluded.precio_usd;

alter table paquetes enable row level security;
drop policy if exists "ver paquetes" on paquetes;
create policy "ver paquetes" on paquetes for select to authenticated using (true);
drop policy if exists "super admin gestiona paquetes" on paquetes;
create policy "super admin gestiona paquetes" on paquetes for all to authenticated using (es_super_admin()) with check (es_super_admin());

alter table congregaciones add column if not exists paquete text not null default 'vela' references paquetes(clave);
alter table pagos add column if not exists paquete text references paquetes(clave);

create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para, new.gracia_hasta, new.aviso_gracia_para, new.aviso_bloqueo_para, new.en_prueba, new.paquete)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para, old.gracia_hasta, old.aviso_gracia_para, old.aviso_bloqueo_para, old.en_prueba, old.paquete) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;

-- Paquete más chico que cubre a n miembros activos
create or replace function paquete_sugerido(n int) returns text
language sql stable set search_path = public as $$
  select coalesce((select clave from paquetes where miembros_max is not null and miembros_max >= n order by orden limit 1), 'sol')
$$;

drop function if exists mi_congregacion_info();
create function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int,
               plan_vence_en timestamptz, en_prueba boolean, bloqueada boolean,
               paquete text, paquete_nombre text, paquete_max int, paquete_precio numeric)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones,
         c.plan_vence_en, c.en_prueba, solo_lectura(c.id), k.clave, k.nombre, k.miembros_max, k.precio_usd
  from congregaciones c join perfiles p on p.congregacion_id = c.id join paquetes k on k.clave = c.paquete
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;
revoke all on function mi_congregacion_info() from public, anon;
grant execute on function mi_congregacion_info() to authenticated;

drop function if exists portal_registrar_pago(uuid, numeric, text, text, text, text, int, date);
create function portal_registrar_pago(p_cong uuid, p_monto numeric, p_moneda text, p_metodo text,
  p_referencia text, p_nota text, p_meses int, p_fecha date, p_paquete text default null)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare base timestamptz; vence timestamptz; c congregaciones%rowtype; pk text;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  select * into c from congregaciones where id = p_cong;
  if not found then raise exception 'Congregación no encontrada'; end if;
  pk := coalesce(nullif(trim(p_paquete), ''), c.paquete);
  if not exists (select 1 from paquetes where clave = pk) then raise exception 'Paquete desconocido'; end if;
  base := case when c.plan = 'premium' and not c.en_prueba and c.plan_vence_en is not null and c.plan_vence_en > now() then c.plan_vence_en else now() end;
  vence := base + make_interval(months => p_meses);
  insert into pagos (congregacion_id, monto, moneda, metodo, referencia, nota, meses, fecha_pago, vence_resultante, paquete)
    values (p_cong, p_monto, upper(coalesce(nullif(trim(p_moneda), ''), 'USD')), nullif(trim(p_metodo), ''),
            nullif(trim(p_referencia), ''), nullif(trim(p_nota), ''), p_meses, coalesce(p_fecha, current_date), vence, pk);
  update congregaciones set plan = 'premium', plan_vence_en = vence, en_prueba = false, gracia_hasta = null, paquete = pk where id = p_cong;
  return vence;
end $$;
revoke all on function portal_registrar_pago(uuid, numeric, text, text, text, text, int, date, text) from public, anon;
grant execute on function portal_registrar_pago(uuid, numeric, text, text, text, text, int, date, text) to authenticated;

-- Portal: el resumen incluye el paquete y el sugerido según los miembros activos
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
        'en_prueba', c.en_prueba, 'paquete', c.paquete,
        'paquete_sugerido', paquete_sugerido((select count(*)::int from perfiles p where p.congregacion_id = c.id and p.estado = 'activo')),
        'plan_vence_en', c.plan_vence_en, 'gracia_hasta', c.gracia_hasta, 'solo_lectura', solo_lectura(c.id),
        'contacto', c.contacto, 'notas', c.notas, 'creada_en', c.creada_en,
        'limite_miembros', c.limite_miembros, 'limite_comunicados', c.limite_comunicados, 'limite_peticiones', c.limite_peticiones,
        'miembros', (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo'),
        'pendientes', (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'pendiente'),
        'comunicados_mes', (select count(*) from comunicados m where m.congregacion_id = c.id and m.estado = 'publicado'
            and date_trunc('month', coalesce(m.publicado_en, m.creado_en)) = date_trunc('month', now())),
        'peticiones_mes', (select count(*) from peticiones m where m.congregacion_id = c.id and m.estado <> 'rechazado'
            and date_trunc('month', m.creada_en) = date_trunc('month', now())),
        'admin_nombre', (select p.nombre from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'admin_telefono', (select p.telefono from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'ultimo_pago', (select to_jsonb(g) from (select monto, moneda, fecha_pago from pagos g where g.congregacion_id = c.id order by fecha_pago desc, creado_en desc limit 1) g)
      ) as x from congregaciones c
    ) t
  ), '[]'::jsonb);
end $$;
