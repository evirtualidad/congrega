-- =====================================================================
-- Portal de administración (Super Admin): pagos manuales, vencimiento del plan y gestión de congregaciones.
-- Todo lo del portal exige es_super_admin(); ningún administrador de iglesia puede usarlo.
-- =====================================================================

-- 1) Datos de cobro/contacto por congregación
alter table congregaciones
  add column if not exists plan_vence_en timestamptz,  -- null en premium = sin vencimiento (cortesía)
  add column if not exists contacto text,              -- a quién cobrarle (nombre / teléfono / correo)
  add column if not exists notas text;

-- 2) Seguridad: el administrador de una iglesia solo puede cambiar el nombre y la ciudad.
--    (Antes la política "admin edita su congregación" le dejaba cambiarse a sí mismo el plan y los límites.)
create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_congregacion on congregaciones;
create trigger trg_proteger_congregacion before update on congregaciones
  for each row execute function proteger_congregacion();
revoke execute on function proteger_congregacion() from public, anon, authenticated;

-- 3) Pagos (registro manual)
create table if not exists pagos (
  id               uuid primary key default gen_random_uuid(),
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  monto            numeric(12,2) not null check (monto > 0),
  moneda           text not null default 'USD',
  metodo           text,
  referencia       text,
  nota             text,
  meses            int not null check (meses between 1 and 36),
  fecha_pago       date not null default current_date,
  vence_resultante timestamptz not null,
  creado_en        timestamptz not null default now()
);
create index if not exists pagos_cong_idx on pagos (congregacion_id, fecha_pago desc);
alter table pagos enable row level security;
drop policy if exists "super admin gestiona pagos" on pagos;
create policy "super admin gestiona pagos" on pagos for all using (es_super_admin()) with check (es_super_admin());

-- 4) El plan premium vence solo: al pasar la fecha vuelve a gratis (el contenido existente se conserva;
--    solo se vuelven a aplicar los límites al crear cosas nuevas).
create or replace function purgar_caducados() returns void
language plpgsql security definer set search_path = public as $$
begin
  update comunicados set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  update peticiones set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  delete from comunicados where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from peticiones  where eliminado_en < now() - interval '35 days';
  update congregaciones set plan = 'gratis'
    where plan = 'premium' and plan_vence_en is not null and plan_vence_en <= now();
end $$;
revoke all on function purgar_caducados() from public, anon, authenticated;

-- 5) RPCs del portal
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
        'plan_vence_en', c.plan_vence_en, 'contacto', c.contacto, 'notas', c.notas, 'creada_en', c.creada_en,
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

create or replace function portal_registrar_pago(p_cong uuid, p_monto numeric, p_moneda text, p_metodo text,
  p_referencia text, p_nota text, p_meses int, p_fecha date) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare base timestamptz; vence timestamptz; c congregaciones%rowtype;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  select * into c from congregaciones where id = p_cong;
  if not found then raise exception 'Congregación no encontrada'; end if;
  -- Si ya está al día, el nuevo periodo se suma al final del actual; si no, cuenta desde hoy.
  base := case when c.plan = 'premium' and c.plan_vence_en is not null and c.plan_vence_en > now() then c.plan_vence_en else now() end;
  vence := base + make_interval(months => p_meses);
  insert into pagos (congregacion_id, monto, moneda, metodo, referencia, nota, meses, fecha_pago, vence_resultante)
    values (p_cong, p_monto, upper(coalesce(nullif(trim(p_moneda), ''), 'USD')), nullif(trim(p_metodo), ''),
            nullif(trim(p_referencia), ''), nullif(trim(p_nota), ''), p_meses, coalesce(p_fecha, current_date), vence);
  update congregaciones set plan = 'premium', plan_vence_en = vence where id = p_cong;
  return vence;
end $$;

create or replace function portal_crear_congregacion(p_nombre text, p_ciudad text, p_codigo text,
  p_admin_nombre text, p_admin_telefono text, p_admin_password text, p_contacto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cod text := upper(trim(coalesce(p_codigo, ''))); cid uuid; tries int := 0;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  if length(trim(p_nombre)) < 3 then raise exception 'Escribe el nombre de la congregación'; end if;
  if length(trim(p_admin_nombre)) < 3 then raise exception 'Escribe el nombre del administrador'; end if;
  if cod = '' then
    loop  -- código aleatorio sin caracteres confusos (0/O, 1/I)
      cod := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
      exit when not exists (select 1 from congregaciones where codigo = cod);
      tries := tries + 1; if tries > 20 then raise exception 'No se pudo generar un código'; end if;
    end loop;
  elsif exists (select 1 from congregaciones where codigo = cod) then
    raise exception 'Ese código ya existe';
  end if;
  cid := crear_congregacion(p_nombre, p_ciudad, cod, p_admin_nombre, p_admin_telefono, p_admin_password);
  update congregaciones set contacto = nullif(trim(p_contacto), '') where id = cid;
  return jsonb_build_object('id', cid, 'codigo', cod);
end $$;

create or replace function portal_restablecer_clave(p_usuario uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  if length(p_password) < 6 or length(p_password) > 72 then raise exception 'La contraseña debe tener entre 6 y 72 caracteres'; end if;
  if not exists (select 1 from perfiles where id = p_usuario) then raise exception 'Usuario no encontrado'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_usuario;
end $$;

-- Alta del propietario de la plataforma. SOLO desde el SQL Editor (no es ejecutable por la API):
--   select crear_super_admin('tu@correo.com', 'tu-contraseña-larga');
create or replace function crear_super_admin(p_email text, p_password text) returns uuid
language plpgsql security definer set search_path = public, extensions, auth as $$
declare uid uuid := gen_random_uuid(); em text := lower(trim(p_email));
begin
  if length(p_password) < 10 then raise exception 'Usa una contraseña de al menos 10 caracteres'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    crypt(p_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into super_admins (user_id) values (uid);
  return uid;
end $$;

revoke all on function portal_resumen(), portal_registrar_pago(uuid, numeric, text, text, text, text, int, date),
  portal_crear_congregacion(text, text, text, text, text, text, text), portal_restablecer_clave(uuid, text),
  crear_super_admin(text, text) from public, anon, authenticated;
grant execute on function portal_resumen(), portal_registrar_pago(uuid, numeric, text, text, text, text, int, date),
  portal_crear_congregacion(text, text, text, text, text, text, text), portal_restablecer_clave(uuid, text) to authenticated;
