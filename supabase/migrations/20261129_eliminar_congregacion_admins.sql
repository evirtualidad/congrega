-- Eliminar congregaciones (con 30 días de gracia) y gestionar sus administradores desde el portal.

alter table congregaciones add column if not exists eliminada_en timestamptz;

-- Los pagos se conservan (sin identificar) aunque la congregación se borre.
alter table pagos alter column congregacion_id drop not null;
alter table pagos drop constraint if exists pagos_congregacion_id_fkey;
alter table pagos add constraint pagos_congregacion_id_fkey foreign key (congregacion_id) references congregaciones(id) on delete set null;

-- Una congregación eliminada no deja entrar a nadie.
create or replace function mi_congregacion() returns uuid
language sql stable security definer set search_path to 'public' as $$
  select p.congregacion_id from perfiles p join congregaciones c on c.id = p.congregacion_id
  where p.id = auth.uid() and p.estado = 'activo' and c.plan <> 'gratis' and c.eliminada_en is null
$$;
create or replace function solo_lectura(p_cong uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from congregaciones c where c.id = p_cong and ((c.activa and c.plan = 'gratis') or c.eliminada_en is not null))
$$;

-- Solo el propietario puede marcar una congregación como eliminada.
create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para, new.gracia_hasta, new.aviso_gracia_para, new.aviso_bloqueo_para, new.en_prueba, new.paquete, new.eliminada_en)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para, old.gracia_hasta, old.aviso_gracia_para, old.aviso_bloqueo_para, old.en_prueba, old.paquete, old.eliminada_en) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;

-- Administradores y miembros de una congregación (el portal no puede leer perfiles directamente: el teléfono está protegido por columna).
create or replace function portal_admins(p_cong uuid)
returns table (id uuid, nombre text, telefono text, estado text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return query select p.id, p.nombre, p.telefono, p.estado::text from perfiles p
    where p.congregacion_id = p_cong and p.rol = 'admin' and p.estado <> 'eliminado' order by p.creado_en;
end $$;

create or replace function portal_miembros(p_cong uuid)
returns table (id uuid, nombre text, telefono text, rol text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return query select p.id, p.nombre, p.telefono, p.rol::text from perfiles p
    where p.congregacion_id = p_cong and p.estado = 'activo' and p.rol <> 'admin' order by p.nombre;
end $$;

-- Nombra administrador a un miembro. p_anterior: null = los demás siguen como administradores;
-- 'lider' o 'miembro' = los administradores actuales pasan a ese nivel (cambio de administrador).
create or replace function portal_cambiar_admin(p_cong uuid, p_nuevo uuid, p_anterior text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  if p_anterior is not null and p_anterior not in ('lider', 'miembro') then raise exception 'Nivel no válido'; end if;
  if not exists (select 1 from perfiles where id = p_nuevo and congregacion_id = p_cong and estado = 'activo') then
    raise exception 'Ese miembro no está activo en esta congregación';
  end if;
  update perfiles set rol = 'admin' where id = p_nuevo;
  if p_anterior is not null then
    update perfiles set rol = p_anterior::rol_usuario where congregacion_id = p_cong and rol = 'admin' and estado = 'activo' and id <> p_nuevo;
  end if;
end $$;

-- Quita el nivel de administrador a uno, siempre que quede al menos otro.
create or replace function portal_quitar_admin(p_cong uuid, p_usuario uuid, p_nivel text default 'lider')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  if p_nivel not in ('lider', 'miembro') then raise exception 'Nivel no válido'; end if;
  if not exists (select 1 from perfiles where congregacion_id = p_cong and rol = 'admin' and estado = 'activo' and id <> p_usuario) then
    raise exception 'Debe quedar al menos un administrador';
  end if;
  update perfiles set rol = p_nivel::rol_usuario where id = p_usuario and congregacion_id = p_cong and rol = 'admin';
end $$;

-- Crea una cuenta nueva de administrador (para quien aún no está en la congregación).
create or replace function portal_nuevo_admin(p_cong uuid, p_nombre text, p_telefono text, p_password text, p_anterior text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, auth as $$
declare c congregaciones%rowtype; uid uuid := gen_random_uuid(); tel text := regexp_replace(p_telefono, '\D', '', 'g'); em text;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  if p_anterior is not null and p_anterior not in ('lider', 'miembro') then raise exception 'Nivel no válido'; end if;
  select * into c from congregaciones where id = p_cong and eliminada_en is null;
  if not found then raise exception 'Congregación no encontrada'; end if;
  if length(trim(p_nombre)) < 3 then raise exception 'Escribe el nombre del administrador'; end if;
  if length(tel) < 8 then raise exception 'Escribe un teléfono válido'; end if;
  if length(p_password) < 6 or length(p_password) > 72 then raise exception 'La contraseña debe tener entre 6 y 72 caracteres'; end if;
  em := lower(tel || '.' || c.codigo || '@congrega.app');
  if exists (select 1 from perfiles where congregacion_id = p_cong and telefono = tel and estado <> 'eliminado')
     or exists (select 1 from auth.users where email = em) then
    raise exception 'Ese teléfono ya está registrado en esta congregación; nómbralo administrador desde la lista de miembros';
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    crypt(p_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into perfiles (id, congregacion_id, nombre, telefono, rol, estado) values (uid, p_cong, trim(p_nombre), tel, 'admin', 'activo');
  if p_anterior is not null then
    update perfiles set rol = p_anterior::rol_usuario where congregacion_id = p_cong and rol = 'admin' and estado = 'activo' and id <> uid;
  end if;
  return jsonb_build_object('id', uid, 'codigo', c.codigo);
end $$;

-- Eliminación con 30 días de gracia: primero hay que suspenderla.
create or replace function portal_eliminar_congregacion(p_cong uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare c congregaciones%rowtype;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  select * into c from congregaciones where id = p_cong;
  if not found then raise exception 'Congregación no encontrada'; end if;
  if c.activa then raise exception 'Primero suspende la congregación'; end if;
  update congregaciones set eliminada_en = coalesce(eliminada_en, now()) where id = p_cong;
  return (select eliminada_en + interval '30 days' from congregaciones where id = p_cong);
end $$;

create or replace function portal_restaurar_congregacion(p_cong uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  update congregaciones set eliminada_en = null where id = p_cong and eliminada_en is not null;
end $$;

-- Borrado definitivo. Día 30: el contenido se marca como eliminado (las imágenes se borran del almacenamiento en la hora siguiente).
-- Día 31: se borran la congregación, sus miembros y sus cuentas. Los pagos se conservan sin identificar.
create or replace function purgar_congregaciones() returns void
language plpgsql security definer set search_path = public, auth as $$
declare r record; uids uuid[];
begin
  for r in select id from congregaciones where eliminada_en is not null and eliminada_en < now() - interval '30 days' loop
    update comunicados set eliminado_en = coalesce(eliminado_en, now()) where congregacion_id = r.id;
    update eventos set eliminado_en = coalesce(eliminado_en, now()) where congregacion_id = r.id;
    update eventos_semanales set eliminado_en = coalesce(eliminado_en, now()) where congregacion_id = r.id;
  end loop;
  for r in select id from congregaciones where eliminada_en is not null and eliminada_en < now() - interval '31 days' loop
    select coalesce(array_agg(id), '{}') into uids from perfiles where congregacion_id = r.id;
    update pagos set nota = null, referencia = null where congregacion_id = r.id;
    delete from congregaciones where id = r.id;
    delete from auth.users where id = any(uids);
  end loop;
end $$;

revoke all on function portal_admins(uuid), portal_miembros(uuid), portal_cambiar_admin(uuid, uuid, text), portal_quitar_admin(uuid, uuid, text),
  portal_nuevo_admin(uuid, text, text, text, text), portal_eliminar_congregacion(uuid), portal_restaurar_congregacion(uuid) from public, anon;
grant execute on function portal_admins(uuid), portal_miembros(uuid), portal_cambiar_admin(uuid, uuid, text), portal_quitar_admin(uuid, uuid, text),
  portal_nuevo_admin(uuid, text, text, text, text), portal_eliminar_congregacion(uuid), portal_restaurar_congregacion(uuid) to authenticated;
revoke all on function purgar_congregaciones() from public, anon, authenticated;

select cron.schedule('purgar-congregaciones', '30 3 * * *', 'select purgar_congregaciones()');

-- portal_resumen: agrega eliminada_en
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
        'eliminada_en', c.eliminada_en,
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
        'ultimo_comunicado', (select max(coalesce(m.publicado_en, m.creado_en)) from comunicados m where m.congregacion_id = c.id and m.estado = 'publicado'),
        'ultimo_acceso', (select max(u.last_sign_in_at) from perfiles p join auth.users u on u.id = p.id where p.congregacion_id = c.id),
        'admin_nombre', (select p.nombre from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'admin_telefono', (select p.telefono from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'ultimo_pago', (select to_jsonb(g) from (select monto, moneda, fecha_pago from pagos g where g.congregacion_id = c.id order by fecha_pago desc, creado_en desc limit 1) g)
      ) as x from congregaciones c
    ) t
  ), '[]'::jsonb);
end $$;
