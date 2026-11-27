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
