-- =====================================================================
-- Congrega · esquema multi-tenant para Supabase (PostgreSQL)
-- Aislamiento por congregacion_id con Row Level Security.
-- Ejecutar en el SQL Editor de Supabase o como migración.
-- Después ejecuta migrations/20261115_ajustes_cliente.sql (RPCs para la app, permisos, realtime, crear_congregacion).
--
-- Autenticación "teléfono + contraseña": se usa Supabase Auth con un correo
-- sintético por usuario (<telefono>.<codigo>@congrega.app). El usuario nunca
-- lo ve; en la app solo escribe teléfono y contraseña. Así no se paga SMS/OTP.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------- Tipos ----------
create type rol_usuario      as enum ('admin', 'lider', 'miembro');
-- suspendido: sin acceso pero se conserva todo. eliminado: baja definitiva (se conserva la autoría del contenido).
create type estado_usuario   as enum ('pendiente', 'activo', 'rechazado', 'suspendido', 'eliminado');
create type plan_congregacion as enum ('gratis', 'premium');
create type estado_contenido as enum ('borrador', 'pendiente', 'publicado', 'rechazado');

-- ---------- Congregaciones ----------
create table congregaciones (
  id           uuid primary key default gen_random_uuid(),
  nombre       text not null,
  ciudad       text,
  codigo       text not null unique check (codigo = upper(codigo) and length(codigo) = 6),
  plan         plan_congregacion not null default 'gratis',
  activa       boolean not null default true,         -- el Super Admin puede suspender
  limite_miembros      int not null default 50,        -- null = ilimitado (premium)
  limite_comunicados   int not null default 10,        -- por mes
  limite_peticiones    int not null default 15,        -- por mes
  creada_en    timestamptz not null default now()
);

-- Super Admin de plataforma: lista de usuarios de auth con acceso global.
create table super_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------- Perfiles (1 por usuario de auth) ----------
create table perfiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  nombre           text not null,
  telefono         text not null,
  rol              rol_usuario    not null default 'miembro',
  estado           estado_usuario not null default 'pendiente',
  fcm_token        text,
  creado_en        timestamptz not null default now(),
  constraint telefono_valido check (telefono ~ '^[0-9]{8,15}$')
);
-- Un teléfono = una cuenta por congregación; los eliminados liberan el número para volver a registrarse.
create unique index perfiles_telefono_unico on perfiles (congregacion_id, telefono) where estado <> 'eliminado';
create index on perfiles (congregacion_id, estado);

-- ---------- Comunicados ----------
create table comunicados (
  id               uuid primary key default gen_random_uuid(),
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  autor_id         uuid not null references perfiles(id),
  titulo           text not null check (length(titulo) between 1 and 120),
  texto            text not null,
  imagenes         text[] not null default '{}' check (cardinality(imagenes) <= 3),
  estado           estado_contenido not null default 'borrador',
  creado_en        timestamptz not null default now(),
  publicado_en     timestamptz,
  -- Caducidad: duracion_dias null = permanente. Cuenta desde la publicación (en borrador aún no corre).
  duracion_dias    int check (duracion_dias is null or duracion_dias between 1 and 365) default 7,
  expira_en        timestamptz,
  -- Borrado lógico (manual o por caducidad): la fila queda para que el cupo mensual no se "devuelva".
  eliminado_en     timestamptz
);
create index on comunicados (congregacion_id, estado, creado_en desc);
create index on comunicados (expira_en) where eliminado_en is null and expira_en is not null;

create table comunicado_likes (
  comunicado_id uuid references comunicados(id) on delete cascade,
  usuario_id    uuid references perfiles(id) on delete cascade,
  primary key (comunicado_id, usuario_id)
);
create table comunicado_lecturas (
  comunicado_id uuid references comunicados(id) on delete cascade,
  usuario_id    uuid references perfiles(id) on delete cascade,
  primary key (comunicado_id, usuario_id)
);

-- ---------- Peticiones de oración ----------
create table peticiones (
  id               uuid primary key default gen_random_uuid(),
  congregacion_id  uuid not null references congregaciones(id) on delete cascade,
  autor_id         uuid not null references perfiles(id),
  titulo           text not null check (length(titulo) between 1 and 100),
  descripcion      text not null,
  anonima          boolean not null default false,
  estado           estado_contenido not null default 'pendiente',
  creada_en        timestamptz not null default now(),
  -- Las peticiones SIEMPRE caducan (máx. 30 días). Cuenta desde que se aprueban.
  duracion_dias    int not null default 7 check (duracion_dias between 1 and 30),
  aprobada_en      timestamptz,
  expira_en        timestamptz,
  eliminado_en     timestamptz
);
create index on peticiones (congregacion_id, estado, creada_en desc);
create index on peticiones (expira_en) where eliminado_en is null and expira_en is not null;

-- "Estoy orando": se guarda quién, pero los miembros solo ven el conteo (vista más abajo).
create table peticion_oraciones (
  peticion_id uuid references peticiones(id) on delete cascade,
  usuario_id  uuid references perfiles(id) on delete cascade,
  primary key (peticion_id, usuario_id)
);

-- =====================================================================
-- Funciones auxiliares (security definer evita recursión en RLS)
-- =====================================================================
create or replace function mi_congregacion() returns uuid
language sql stable security definer set search_path = public as $$
  select congregacion_id from perfiles where id = auth.uid() and estado = 'activo'
$$;

create or replace function mi_rol() returns rol_usuario
language sql stable security definer set search_path = public as $$
  select rol from perfiles where id = auth.uid() and estado = 'activo'
$$;

create or replace function es_moderador() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(mi_rol() in ('admin', 'lider'), false)
$$;

create or replace function es_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from super_admins where user_id = auth.uid())
$$;

-- Validar un código antes de registrarse (el usuario aún no tiene sesión).
create or replace function validar_codigo(p_codigo text)
returns table (id uuid, nombre text, ciudad text)
language sql stable security definer set search_path = public as $$
  select id, nombre, ciudad from congregaciones
  where codigo = upper(trim(p_codigo)) and activa
$$;
grant execute on function validar_codigo(text) to anon, authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table congregaciones      enable row level security;
alter table perfiles            enable row level security;
alter table comunicados         enable row level security;
alter table comunicado_likes    enable row level security;
alter table comunicado_lecturas enable row level security;
alter table peticiones          enable row level security;
alter table peticion_oraciones  enable row level security;
alter table super_admins        enable row level security;

-- Congregaciones
create policy "ver mi congregación" on congregaciones for select
  using (id = mi_congregacion() or es_super_admin());
create policy "admin edita su congregación" on congregaciones for update
  using (id = mi_congregacion() and mi_rol() = 'admin');
create policy "super admin gestiona" on congregaciones for all
  using (es_super_admin()) with check (es_super_admin());

-- Perfiles
create policy "ver mi perfil" on perfiles for select using (id = auth.uid());
create policy "ver perfiles de mi congregación" on perfiles for select
  using (congregacion_id = mi_congregacion());
-- El registro crea el perfil como 'pendiente' y 'miembro'; nadie se autopromueve.
create policy "crear mi perfil pendiente" on perfiles for insert
  with check (id = auth.uid() and estado = 'pendiente' and rol = 'miembro');
-- Líderes y admin resuelven solicitudes; el admin además gestiona a todos (nivel, datos, suspensión, baja).
-- Qué puede cambiar cada uno lo decide el trigger proteger_perfil.
create policy "moderadores gestionan perfiles" on perfiles for update
  using (congregacion_id = mi_congregacion() and es_moderador())
  with check (congregacion_id = mi_congregacion());
create policy "actualizar mi token" on perfiles for update
  using (id = auth.uid()) with check (id = auth.uid());
create policy "super admin ve todo" on perfiles for select using (es_super_admin());

-- Reglas de cambios en perfiles (la UI las repite, pero la verdad está aquí).
create or replace function proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  yo rol_usuario := mi_rol();
  otros_admins int;
begin
  if es_super_admin() or auth.uid() is null then return new; end if;  -- Edge Functions con service role

  if new.congregacion_id <> old.congregacion_id then
    raise exception 'No se puede cambiar de congregación';
  end if;

  -- Cada quien solo puede cambiar su token de notificaciones.
  if auth.uid() = new.id then
    if (new.rol, new.estado, new.nombre, new.telefono) is distinct from (old.rol, old.estado, old.nombre, old.telefono) then
      raise exception 'No puedes cambiar tu propio nivel, estado o datos';
    end if;
    return new;
  end if;

  if yo = 'admin' then
    -- Debe quedar al menos un administrador activo.
    if old.rol = 'admin' and old.estado = 'activo' and (new.rol <> 'admin' or new.estado <> 'activo') then
      select count(*) into otros_admins from perfiles
        where congregacion_id = old.congregacion_id and rol = 'admin' and estado = 'activo' and id <> old.id;
      if otros_admins = 0 then raise exception 'Debe quedar al menos un administrador'; end if;
    end if;
    return new;
  end if;

  if yo = 'lider' then
    -- El líder solo acepta o rechaza solicitudes pendientes; no toca nivel ni datos.
    if old.estado = 'pendiente' and new.estado in ('activo', 'rechazado') and new.rol = old.rol
       and (new.nombre, new.telefono) is not distinct from (old.nombre, old.telefono) then
      return new;
    end if;
  end if;
  raise exception 'No tienes permiso para este cambio';
end $$;
create trigger trg_proteger_perfil before update on perfiles
  for each row execute function proteger_perfil();

-- Comunicados. Visibles: publicados, no borrados y no vencidos. Los moderadores además ven borradores.
-- Gestión: el admin sobre todos; el líder solo sobre los suyos. "Eliminar" = poner eliminado_en (no hay DELETE).
create policy "leer comunicados" on comunicados for select
  using (
    congregacion_id = mi_congregacion()
    and eliminado_en is null
    and (
      (estado = 'publicado' and (expira_en is null or expira_en > now()))
      or (estado = 'borrador' and es_moderador())
    )
  );
create policy "moderadores crean comunicados" on comunicados for insert
  with check (congregacion_id = mi_congregacion() and es_moderador() and autor_id = auth.uid());
create policy "admin o autor editan comunicados" on comunicados for update
  using (congregacion_id = mi_congregacion() and (mi_rol() = 'admin' or (es_moderador() and autor_id = auth.uid())))
  with check (congregacion_id = mi_congregacion());

-- Recalcula la caducidad y blinda campos. Se llama "trg_z_*" para correr después de validar_limites.
create or replace function calcular_caducidad_comunicado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.eliminado_en is not null and new.eliminado_en is null then
      raise exception 'Un comunicado eliminado no se puede restaurar';
    end if;
    if (new.autor_id, new.congregacion_id, new.creado_en) is distinct from (old.autor_id, old.congregacion_id, old.creado_en) then
      raise exception 'Campos inmutables';
    end if;
  end if;
  if new.estado = 'publicado' then
    new.publicado_en := coalesce(new.publicado_en, now());
    new.expira_en := case when new.duracion_dias is null then null
                          else new.publicado_en + make_interval(days => new.duracion_dias) end;
  else
    new.expira_en := null;
  end if;
  return new;
end $$;
create trigger trg_z_caducidad_comunicados before insert or update on comunicados
  for each row execute function calcular_caducidad_comunicado();

-- Likes y lecturas: cada quien gestiona los suyos dentro de su congregación.
create policy "ver likes" on comunicado_likes for select
  using (exists (select 1 from comunicados c where c.id = comunicado_id and c.congregacion_id = mi_congregacion()));
create policy "dar like" on comunicado_likes for insert with check (usuario_id = auth.uid());
create policy "quitar like" on comunicado_likes for delete using (usuario_id = auth.uid());

create policy "ver lecturas" on comunicado_lecturas for select
  using (exists (select 1 from comunicados c where c.id = comunicado_id and c.congregacion_id = mi_congregacion()));
create policy "marcar leído" on comunicado_lecturas for insert with check (usuario_id = auth.uid());
create policy "desmarcar leído" on comunicado_lecturas for delete using (usuario_id = auth.uid());

-- Peticiones. Visibles: publicadas, no borradas y no vencidas; el autor y los moderadores ven además las pendientes.
create policy "leer peticiones" on peticiones for select
  using (
    congregacion_id = mi_congregacion()
    and eliminado_en is null
    and (
      (estado = 'publicado' and (expira_en is null or expira_en > now()))
      or (estado in ('pendiente', 'rechazado') and (autor_id = auth.uid() or es_moderador()))
    )
  );
create policy "crear petición pendiente" on peticiones for insert
  with check (congregacion_id = mi_congregacion() and autor_id = auth.uid() and estado = 'pendiente');
create policy "gestionar peticiones" on peticiones for update
  using (congregacion_id = mi_congregacion() and (es_moderador() or autor_id = auth.uid()))
  with check (congregacion_id = mi_congregacion());

-- Quién puede qué:
--   admin: editar y eliminar cualquiera; moderar.
--   líder: moderar y editar pendientes.
--   autor: editar la suya mientras está pendiente; eliminar la suya.
create or replace function proteger_peticion() returns trigger
language plpgsql security definer set search_path = public as $$
declare yo rol_usuario := mi_rol(); es_autor boolean := (auth.uid() = old.autor_id);
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.autor_id, new.congregacion_id, new.creada_en) is distinct from (old.autor_id, old.congregacion_id, old.creada_en) then
    raise exception 'Campos inmutables';
  end if;
  if old.eliminado_en is not null then raise exception 'La petición ya fue eliminada'; end if;

  -- Eliminar (borrado lógico): admin o autor.
  if new.eliminado_en is not null then
    if yo = 'admin' or es_autor then return new; end if;
    raise exception 'No puedes eliminar esta petición';
  end if;

  -- Moderar (cambiar estado): admin o líder.
  if new.estado <> old.estado and yo not in ('admin', 'lider') then
    raise exception 'Solo un líder o administrador puede aprobar o rechazar';
  end if;

  -- Editar contenido: admin siempre; líder y autor solo si está pendiente.
  if (new.titulo, new.descripcion, new.duracion_dias, new.anonima) is distinct from (old.titulo, old.descripcion, old.duracion_dias, old.anonima) then
    if yo <> 'admin' and not (old.estado = 'pendiente' and (yo = 'lider' or es_autor)) then
      raise exception 'No puedes editar esta petición';
    end if;
  end if;
  -- El anonimato solo lo cambia quien la escribió.
  if new.anonima <> old.anonima and not es_autor then
    raise exception 'Solo el autor puede cambiar el anonimato';
  end if;
  return new;
end $$;
create trigger trg_proteger_peticion before update on peticiones
  for each row execute function proteger_peticion();

-- Caducidad: cuenta desde la aprobación; si cambia la duración de una publicada, se recalcula.
create or replace function calcular_caducidad_peticion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'publicado' then
    new.aprobada_en := coalesce(new.aprobada_en, now());
    new.expira_en := new.aprobada_en + make_interval(days => new.duracion_dias);
  else
    new.aprobada_en := null;
    new.expira_en := null;
  end if;
  return new;
end $$;
create trigger trg_z_caducidad_peticiones before insert or update on peticiones
  for each row execute function calcular_caducidad_peticion();

-- Oraciones: cada quien inserta/borra la suya; nadie lista quién oró (solo el conteo).
create policy "orar" on peticion_oraciones for insert with check (usuario_id = auth.uid());
create policy "dejar de orar" on peticion_oraciones for delete using (usuario_id = auth.uid());
create policy "ver mi oración" on peticion_oraciones for select using (usuario_id = auth.uid());

-- Peticiones sin exponer al autor cuando son anónimas + conteo de oraciones.
create or replace view peticiones_publicas with (security_invoker = false) as
select
  p.id, p.congregacion_id, p.titulo, p.descripcion, p.anonima, p.estado, p.creada_en,
  p.duracion_dias, p.aprobada_en, p.expira_en,
  case when p.anonima then null else p.autor_id end as autor_id,
  case when p.anonima then null else pf.nombre end  as autor_nombre,
  (select count(*) from peticion_oraciones o where o.peticion_id = p.id)::int as oraciones,
  exists (select 1 from peticion_oraciones o where o.peticion_id = p.id and o.usuario_id = auth.uid()) as yo_oro
from peticiones p
join perfiles pf on pf.id = p.autor_id
where p.congregacion_id = mi_congregacion()
  and p.eliminado_en is null
  and (
    (p.estado = 'publicado' and p.expira_en > now())
    or (p.estado in ('pendiente', 'rechazado') and (p.autor_id = auth.uid() or es_moderador()))
  );
grant select on peticiones_publicas to authenticated;

-- =====================================================================
-- Límites del plan gratuito (se validan en la base, no solo en la app)
-- =====================================================================
create or replace function validar_limites() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c congregaciones%rowtype;
  usados int;
begin
  select * into c from congregaciones where id = new.congregacion_id;
  if c.plan = 'premium' then return new; end if;

  -- Condiciones anidadas (plpgsql no hace cortocircuito: new.estado cambia de tipo según la tabla).
  if tg_table_name = 'perfiles' then
    if new.estado = 'activo' and (tg_op = 'INSERT' or old.estado <> 'activo') then
      select count(*) into usados from perfiles where congregacion_id = c.id and estado = 'activo';
      if usados >= c.limite_miembros then
        raise exception 'Límite del plan gratis: % miembros activos', c.limite_miembros;
      end if;
    end if;

  elsif tg_table_name = 'comunicados' then
    if new.estado = 'publicado' and (tg_op = 'INSERT' or old.estado <> 'publicado') then
      select count(*) into usados from comunicados
        where congregacion_id = c.id and estado = 'publicado'
          and date_trunc('month', coalesce(publicado_en, creado_en)) = date_trunc('month', now());
      if usados >= c.limite_comunicados then
        raise exception 'Límite del plan gratis: % comunicados al mes', c.limite_comunicados;
      end if;
    end if;

  elsif tg_table_name = 'peticiones' then
    if tg_op = 'INSERT' then
      select count(*) into usados from peticiones
        where congregacion_id = c.id and estado <> 'rechazado'
          and date_trunc('month', creada_en) = date_trunc('month', now());
      if usados >= c.limite_peticiones then
        raise exception 'Límite del plan gratis: % peticiones al mes', c.limite_peticiones;
      end if;
    end if;
  end if;
  return new;
end $$;

create trigger trg_limite_perfiles    before insert or update on perfiles    for each row execute function validar_limites();
create trigger trg_limite_comunicados before insert or update on comunicados for each row execute function validar_limites();
create trigger trg_limite_peticiones  before insert on peticiones            for each row execute function validar_limites();

-- =====================================================================
-- Notificaciones push (solo 3 eventos). Los triggers llaman a la Edge Function "push"
-- con pg_net. Define antes: alter database postgres set app.push_url = 'https://<ref>.functions.supabase.co/push';
-- y app.push_secret = '<secreto compartido>'.
-- =====================================================================
create extension if not exists pg_net;

create or replace function notificar_push(evento text, registro_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url     := current_setting('app.push_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', current_setting('app.push_secret')),
    body    := jsonb_build_object('evento', evento, 'id', registro_id)
  );
end $$;

-- 1) Usuario aprobado -> push individual
create or replace function trg_push_usuario() returns trigger language plpgsql as $$
begin
  if old.estado = 'pendiente' and new.estado = 'activo' then
    perform notificar_push('usuario_aprobado', new.id);
  end if;
  return new;
end $$;
create trigger push_usuario_aprobado after update on perfiles
  for each row execute function trg_push_usuario();

-- 2) Comunicado publicado -> push masivo
create or replace function trg_push_comunicado() returns trigger language plpgsql as $$
begin
  if new.estado = 'publicado' and (tg_op = 'INSERT' or old.estado <> 'publicado') then
    perform notificar_push('comunicado_publicado', new.id);
  end if;
  return new;
end $$;
create trigger push_comunicado after insert or update on comunicados
  for each row execute function trg_push_comunicado();

-- 3) Petición aprobada -> push masivo
create or replace function trg_push_peticion() returns trigger language plpgsql as $$
begin
  if old.estado <> 'publicado' and new.estado = 'publicado' then
    perform notificar_push('peticion_publicada', new.id);
  end if;
  return new;
end $$;
create trigger push_peticion after update on peticiones
  for each row execute function trg_push_peticion();

-- =====================================================================
-- Storage: bucket "comunicados" (público para lectura, escritura solo moderadores)
-- Ruta de archivo: <congregacion_id>/<comunicado_id>/<n>.jpg
-- =====================================================================
insert into storage.buckets (id, name, public) values ('comunicados', 'comunicados', true)
on conflict (id) do nothing;

create policy "moderadores suben imágenes" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'comunicados'
    and (storage.foldername(name))[1] = mi_congregacion()::text
    and es_moderador()
  );
create policy "moderadores borran imágenes" on storage.objects for delete to authenticated
  using (
    bucket_id = 'comunicados'
    and (storage.foldername(name))[1] = mi_congregacion()::text
    and es_moderador()
  );

-- =====================================================================
-- Caducidad automática (no depende de ningún administrador)
-- 1) Las lecturas ya ocultan lo vencido al instante (RLS y vista filtran por expira_en).
-- 2) Cada 10 minutos pg_cron marca como eliminado lo vencido y limpia filas muy viejas.
-- 3) Cada hora una Edge Function borra del Storage las imágenes de comunicados eliminados.
-- Las filas eliminadas se conservan ~35 días: así el cupo mensual del plan gratis no se "devuelve"
-- al borrar o vencer. Pasado el mes ya no cuentan y se purgan.
-- =====================================================================
create extension if not exists pg_cron;

create or replace function purgar_caducados() returns void
language plpgsql security definer set search_path = public as $$
begin
  update comunicados set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  update peticiones set eliminado_en = now()
    where eliminado_en is null and expira_en is not null and expira_en <= now();
  delete from comunicados where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from peticiones  where eliminado_en < now() - interval '35 days';
end $$;
revoke all on function purgar_caducados() from public, anon, authenticated;

select cron.schedule('purgar-caducados', '*/10 * * * *', $$select purgar_caducados()$$);
-- Limpieza de imágenes (Edge Function "purgar-imagenes", protegida con el mismo secreto):
select cron.schedule('purgar-imagenes', '5 * * * *', $$
  select net.http_post(
    url     := replace(current_setting('app.push_url'), '/push', '/purgar-imagenes'),
    headers := jsonb_build_object('x-push-secret', current_setting('app.push_secret'))
  )
$$);

-- ───── Borrado lógico por RPC (ver migrations/20261116_eliminar_rpc.sql) ─────
-- Borrado lógico por RPC. Hacerlo con UPDATE eliminado_en = now() falla con
-- "new row violates row-level security policy": la política de lectura exige eliminado_en IS NULL
-- y Postgres la aplica también a la fila ya actualizada. Estas funciones validan el permiso igual que
-- las políticas/triggers (admin, o autor) y hacen el borrado con privilegios de la función.

create or replace function eliminar_comunicado(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c comunicados%rowtype;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into c from comunicados where id = p_id and eliminado_en is null;
  if not found or c.congregacion_id <> mi_congregacion() then raise exception 'Comunicado no encontrado'; end if;
  if not (mi_rol() = 'admin' or (es_moderador() and c.autor_id = auth.uid())) then
    raise exception 'No tienes permiso para eliminar este comunicado';
  end if;
  update comunicados set eliminado_en = now() where id = p_id;
end $$;

create or replace function eliminar_peticion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p peticiones%rowtype;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into p from peticiones where id = p_id and eliminado_en is null;
  if not found or p.congregacion_id <> mi_congregacion() then raise exception 'Petición no encontrada'; end if;
  if not (mi_rol() = 'admin' or p.autor_id = auth.uid()) then
    raise exception 'No tienes permiso para eliminar esta petición';
  end if;
  update peticiones set eliminado_en = now() where id = p_id;
end $$;

revoke all on function eliminar_comunicado(uuid), eliminar_peticion(uuid) from public, anon;
grant execute on function eliminar_comunicado(uuid), eliminar_peticion(uuid) to authenticated;

-- ───── Portal de Super Admin (ver migrations/20261116_portal.sql) ─────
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
      new.plan_vence_en, new.contacto, new.notas)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas) then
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

-- ───── Gracia y solo lectura (ver migrations/20261116_gracia_solo_lectura.sql) ─────
-- =====================================================================
-- Gracia de 10 días y modo solo lectura cuando vence el premium.
--   · Al pasar de premium a gratis se abre una gracia de 10 días (todo sigue funcionando).
--   · Terminada la gracia, si la congregación supera los límites del plan gratis (miembros activos > límite),
--     entra en SOLO LECTURA: se puede leer, marcar "leído", dar me gusta y orar; no se crean ni editan comunicados,
--     no se crean ni aprueban peticiones y no se aprueban miembros. Eliminar sí se permite.
--   · Sale de solo lectura al renovar (pago en el portal) o al bajar a los miembros permitidos.
--   · Si la congregación cabe en el plan gratis, nunca se bloquea.
-- Todo se impone en la base de datos (triggers), no solo en la app.
-- =====================================================================
alter table congregaciones
  add column if not exists gracia_hasta timestamptz,
  add column if not exists aviso_gracia_para timestamptz,
  add column if not exists aviso_bloqueo_para timestamptz;

create or replace function trg_gracia_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan = 'gratis' and old.plan = 'premium' then
    new.gracia_hasta := now() + interval '10 days';
    new.aviso_gracia_para := null;
    new.aviso_bloqueo_para := null;
  elsif new.plan = 'premium' then
    new.gracia_hasta := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_a_gracia on congregaciones;
create trigger trg_a_gracia before update on congregaciones for each row execute function trg_gracia_plan();

create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para, new.gracia_hasta, new.aviso_gracia_para, new.aviso_bloqueo_para)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para, old.gracia_hasta, old.aviso_gracia_para, old.aviso_bloqueo_para) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;
revoke execute on function proteger_congregacion(), trg_gracia_plan() from public, anon, authenticated;

create or replace function solo_lectura(p_cong uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from congregaciones c
    where c.id = p_cong and c.activa and c.plan = 'gratis'
      and c.gracia_hasta is not null and c.gracia_hasta <= now()
      and (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo') > c.limite_miembros
  )
$$;
revoke all on function solo_lectura(uuid) from public, anon, authenticated;

create or replace function bloquear_solo_lectura() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int;
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if not solo_lectura(new.congregacion_id) then return new; end if;
  if tg_op = 'UPDATE' and new.eliminado_en is distinct from old.eliminado_en then return new; end if;  -- eliminar sí
  select limite_miembros into lim from congregaciones where id = new.congregacion_id;
  raise exception 'Tu congregación está en modo solo lectura: el plan Premium venció y supera los % miembros del plan gratis. El administrador debe renovar o reducir los miembros.', lim;
end $$;
revoke execute on function bloquear_solo_lectura() from public, anon, authenticated;

drop trigger if exists trg_bloqueo_comunicados on comunicados;
create trigger trg_bloqueo_comunicados before insert or update on comunicados for each row execute function bloquear_solo_lectura();
drop trigger if exists trg_bloqueo_peticiones on peticiones;
create trigger trg_bloqueo_peticiones before insert or update on peticiones for each row execute function bloquear_solo_lectura();

-- La app necesita saber la gracia y si está en solo lectura.
drop function if exists mi_congregacion_info();
create function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int,
               plan_vence_en timestamptz, gracia_hasta timestamptz, solo_lectura boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones,
         c.plan_vence_en, c.gracia_hasta, solo_lectura(c.id)
  from congregaciones c join perfiles p on p.congregacion_id = c.id
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;
revoke all on function mi_congregacion_info() from public, anon;
grant execute on function mi_congregacion_info() to authenticated;

-- Avisos diarios (9:00 Honduras): premium por vencer, gracia por terminar (2 días) y paso a solo lectura.
create or replace function avisar_vencimientos() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, plan_vence_en from congregaciones
           where plan = 'premium' and activa and plan_vence_en is not null
             and plan_vence_en > now() and plan_vence_en <= now() + interval '5 days'
             and aviso_para is distinct from plan_vence_en loop
    perform notificar_push('plan_por_vencer', r.id);
    update congregaciones set aviso_para = r.plan_vence_en where id = r.id;
  end loop;

  for r in select c.id, c.gracia_hasta from congregaciones c
           where c.plan = 'gratis' and c.activa and c.gracia_hasta > now() and c.gracia_hasta <= now() + interval '2 days'
             and c.aviso_gracia_para is distinct from c.gracia_hasta
             and (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo') > c.limite_miembros loop
    perform notificar_push('gracia_por_terminar', r.id);
    update congregaciones set aviso_gracia_para = r.gracia_hasta where id = r.id;
  end loop;

  for r in select c.id, c.gracia_hasta from congregaciones c
           where c.plan = 'gratis' and c.activa and solo_lectura(c.id) and c.aviso_bloqueo_para is distinct from c.gracia_hasta loop
    perform notificar_push('solo_lectura', r.id);
    update congregaciones set aviso_bloqueo_para = r.gracia_hasta where id = r.id;
  end loop;
end $$;
revoke all on function avisar_vencimientos() from public, anon, authenticated;

-- Portal: estado de gracia y solo lectura por congregación.
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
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
revoke all on function portal_resumen() from public, anon, authenticated;
grant execute on function portal_resumen() to authenticated;
-- Un token de notificaciones pertenece a un solo perfil: si el mismo teléfono entra con otra cuenta,
-- el token se libera del perfil anterior (así no llegan avisos de la congregación vieja).
create or replace function liberar_token() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fcm_token is not null then
    update perfiles set fcm_token = null where fcm_token = new.fcm_token and id <> new.id;
  end if;
  return new;
end $$;

drop trigger if exists trg_liberar_token on perfiles;
create trigger trg_liberar_token before insert or update of fcm_token on perfiles
  for each row execute function liberar_token();

-- Garantía final en la base de datos.
create unique index if not exists perfiles_fcm_token_unico on perfiles (fcm_token) where fcm_token is not null;

-- La liberación es una actualización anidada (profundidad > 1) que solo cambia fcm_token: se permite.
create or replace function proteger_perfil() returns trigger
language plpgsql as $$
declare
  yo rol_usuario := mi_rol();
  otros_admins int;
begin
  if es_super_admin() or auth.uid() is null then return new; end if;  -- Edge Functions con service role
  if pg_trigger_depth() > 1 and (to_jsonb(new) - 'fcm_token') = (to_jsonb(old) - 'fcm_token') then return new; end if;

  if new.congregacion_id <> old.congregacion_id then
    raise exception 'No se puede cambiar de congregación';
  end if;

  -- Cada quien solo puede cambiar su token de notificaciones.
  if auth.uid() = new.id then
    if (new.rol, new.estado, new.nombre, new.telefono) is distinct from (old.rol, old.estado, old.nombre, old.telefono) then
      raise exception 'No puedes cambiar tu propio nivel, estado o datos';
    end if;
    return new;
  end if;

  if yo = 'admin' then
    -- Debe quedar al menos un administrador activo.
    if old.rol = 'admin' and old.estado = 'activo' and (new.rol <> 'admin' or new.estado <> 'activo') then
      select count(*) into otros_admins from perfiles
        where congregacion_id = old.congregacion_id and rol = 'admin' and estado = 'activo' and id <> old.id;
      if otros_admins = 0 then raise exception 'Debe quedar al menos un administrador'; end if;
    end if;
    return new;
  end if;

  if yo = 'lider' then
    -- El líder solo acepta o rechaza solicitudes pendientes; no toca nivel ni datos.
    if old.estado = 'pendiente' and new.estado in ('activo', 'rechazado') and new.rol = old.rol
       and (new.nombre, new.telefono) is not distinct from (old.nombre, old.telefono) then
      return new;
    end if;
  end if;
  raise exception 'No tienes permiso para este cambio';
end $$;
revoke execute on function liberar_token() from public, anon, authenticated;
alter function proteger_perfil() set search_path = public;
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
