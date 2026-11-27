-- Ajustes aplicados sobre schema.sql para conectar la app (ya aplicados en el proyecto Congrega).
-- Ejecuta este archivo DESPUÉS de schema.sql en una instalación nueva.

-- 1) Push tolerante: sin configurar no hace nada.
create or replace function notificar_push(evento text, registro_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u text := current_setting('app.push_url', true);
        s text := current_setting('app.push_secret', true);
begin
  if coalesce(u, '') = '' then return; end if;
  perform net.http_post(
    url     := u,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', coalesce(s, '')),
    body    := jsonb_build_object('evento', evento, 'id', registro_id)
  );
end $$;

create or replace function trg_push_usuario() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.estado = 'pendiente' and new.estado = 'activo' then perform notificar_push('usuario_aprobado', new.id); end if;
  return new;
end $$;
create or replace function trg_push_comunicado() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'publicado' and (tg_op = 'INSERT' or old.estado <> 'publicado') then perform notificar_push('comunicado_publicado', new.id); end if;
  return new;
end $$;
create or replace function trg_push_peticion() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.estado <> 'publicado' and new.estado = 'publicado' then perform notificar_push('peticion_publicada', new.id); end if;
  return new;
end $$;

-- 2) Limpieza de imágenes: llamada HTTP tolerante.
create or replace function purgar_imagenes_http() returns void
language plpgsql security definer set search_path = public as $$
declare u text := current_setting('app.push_url', true);
begin
  if coalesce(u, '') = '' then return; end if;
  perform net.http_post(url := replace(u, '/push', '/purgar-imagenes'),
    headers := jsonb_build_object('x-push-secret', coalesce(current_setting('app.push_secret', true), '')));
end $$;
select cron.unschedule('purgar-imagenes');
select cron.schedule('purgar-imagenes', '5 * * * *', $$select purgar_imagenes_http()$$);

-- 3) Peticiones: los miembros NO leen la tabla (expondría el autor de las anónimas); leen la vista peticiones_publicas.
drop policy if exists "leer peticiones" on peticiones;
create policy "leer peticiones propias o moderador" on peticiones for select
  using (
    congregacion_id = mi_congregacion()
    and eliminado_en is null
    and (autor_id = auth.uid() or es_moderador())
    and (estado <> 'publicado' or expira_en > now())
  );

-- 4) RPCs para el cliente
create or replace function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones
  from congregaciones c join perfiles p on p.congregacion_id = c.id
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;

-- Uso del mes: cuenta también lo borrado o vencido (no se "devuelve" cupo).
create or replace function mi_uso() returns table (miembros int, comunicados int, peticiones int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from perfiles where congregacion_id = mi_congregacion() and estado = 'activo')::int,
    (select count(*) from comunicados where congregacion_id = mi_congregacion() and estado = 'publicado'
       and date_trunc('month', coalesce(publicado_en, creado_en)) = date_trunc('month', now()))::int,
    (select count(*) from peticiones where congregacion_id = mi_congregacion() and estado <> 'rechazado'
       and date_trunc('month', creada_en) = date_trunc('month', now()))::int
$$;

-- 5) Alta de congregación + primer administrador (Super Admin: solo desde el SQL Editor).
--    select crear_congregacion('Iglesia X', 'Ciudad', 'ABC123', 'Nombre Apellido', '99990001', 'contraseña');
create or replace function crear_congregacion(p_nombre text, p_ciudad text, p_codigo text,
  p_admin_nombre text, p_admin_telefono text, p_admin_password text) returns uuid
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  cid uuid; uid uuid := gen_random_uuid();
  cod text := upper(trim(p_codigo));
  tel text := regexp_replace(p_admin_telefono, '\D', '', 'g');
  em  text;
begin
  if length(cod) <> 6 then raise exception 'El código debe tener 6 caracteres'; end if;
  if length(p_admin_password) < 6 then raise exception 'Contraseña de al menos 6 caracteres'; end if;
  em := lower(tel || '.' || cod || '@congrega.app');
  insert into congregaciones (nombre, ciudad, codigo) values (trim(p_nombre), trim(p_ciudad), cod) returning id into cid;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    crypt(p_admin_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into perfiles (id, congregacion_id, nombre, telefono, rol, estado) values (uid, cid, trim(p_admin_nombre), tel, 'admin', 'activo');
  return cid;
end $$;

-- 6) Permisos de ejecución: solo lo que el cliente necesita.
revoke execute on function calcular_caducidad_comunicado(), calcular_caducidad_peticion(), proteger_perfil(), proteger_peticion(),
  validar_limites(), notificar_push(text, uuid), trg_push_usuario(), trg_push_comunicado(), trg_push_peticion(),
  purgar_caducados(), purgar_imagenes_http(), crear_congregacion(text, text, text, text, text, text)
  from public, anon, authenticated;
revoke execute on function mi_congregacion(), mi_rol(), es_moderador(), es_super_admin(), mi_congregacion_info(), mi_uso() from public, anon;
grant execute on function mi_congregacion(), mi_rol(), es_moderador(), es_super_admin(), mi_congregacion_info(), mi_uso() to authenticated;
grant execute on function validar_codigo(text) to anon, authenticated;

-- 7) Realtime (RLS aplica a cada suscriptor)
do $$ declare t text; begin
  foreach t in array array['comunicados','peticiones','perfiles','comunicado_likes','comunicado_lecturas'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
