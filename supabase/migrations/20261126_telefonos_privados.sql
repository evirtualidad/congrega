-- Teléfonos: solo los ven líderes y administradores (y cada quien el suyo).
-- La app nueva pide los perfiles con esta función; la protección total llega al aplicar 20261126_ocultar_token_NO_APLICAR_AUN.sql
create or replace function public.perfiles_visibles()
returns table(id uuid, congregacion_id uuid, nombre text, telefono text, rol text, estado text, creado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.congregacion_id, p.nombre,
         case when p.id = (select auth.uid()) or es_moderador() then p.telefono end,
         p.rol::text, p.estado::text, p.creado_en
  from perfiles p
  where p.id = (select auth.uid()) or p.congregacion_id = mi_congregacion()
$$;
revoke all on function public.perfiles_visibles() from public, anon;
grant execute on function public.perfiles_visibles() to authenticated;
