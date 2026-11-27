-- Contraseña temporal: al restablecerla, el servidor marca al usuario (app_metadata.clave_temporal) y la app lo obliga a crear una propia.
create or replace function public.clave_cambiada() returns void
language sql security definer set search_path = public, auth as $$
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'clave_temporal' where id = (select auth.uid())
$$;
revoke all on function public.clave_cambiada() from public, anon;
grant execute on function public.clave_cambiada() to authenticated;

-- El restablecimiento desde el portal del dueño también la marca como temporal.
do $$
declare d text;
begin
  select pg_get_functiondef('public.portal_restablecer_clave(uuid,text)'::regprocedure) into d;
  if d not like '%clave_temporal%' then
    execute replace(d, 'updated_at = now() where id = p_usuario', $r$updated_at = now(), raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"clave_temporal": true}'::jsonb where id = p_usuario$r$);
  end if;
end $$;
