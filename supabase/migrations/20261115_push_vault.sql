-- Cableado de push y limpieza de imágenes (ya aplicado en el proyecto Congrega).
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_secret', 'Secreto compartido: triggers de la base -> Edge Functions')
where not exists (select 1 from vault.secrets where name = 'push_secret');
-- Cambia la URL por la de tu proyecto:
select vault.create_secret('https://<tu-ref>.supabase.co/functions/v1', 'functions_base_url', 'URL base de las Edge Functions')
where not exists (select 1 from vault.secrets where name = 'functions_base_url');

create or replace function push_secreto_valido(p text) returns boolean
language sql stable security definer set search_path = public, vault as $$
  select coalesce(p, '') <> '' and exists (select 1 from vault.decrypted_secrets where name = 'push_secret' and decrypted_secret = p)
$$;
revoke all on function push_secreto_valido(text) from public, anon, authenticated;
grant execute on function push_secreto_valido(text) to service_role;

create or replace function llamar_funcion(nombre text, cuerpo jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public, vault as $$
declare s text; u text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_secret';
  select decrypted_secret into u from vault.decrypted_secrets where name = 'functions_base_url';
  if s is null or u is null then return; end if;
  perform net.http_post(url := u || '/' || nombre,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', s), body := cuerpo);
end $$;
revoke all on function llamar_funcion(text, jsonb) from public, anon, authenticated;

create or replace function notificar_push(evento text, registro_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin perform llamar_funcion('push', jsonb_build_object('evento', evento, 'id', registro_id)); end $$;
create or replace function purgar_imagenes_http() returns void
language plpgsql security definer set search_path = public as $$
begin perform llamar_funcion('purgar-imagenes'); end $$;
revoke execute on function notificar_push(text, uuid), purgar_imagenes_http() from public, anon, authenticated;
