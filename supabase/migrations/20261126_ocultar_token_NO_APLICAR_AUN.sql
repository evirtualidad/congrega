-- APLICAR SOLO cuando todos los celulares usen la V2 (que pide los perfiles con perfiles_visibles(), sin select('*') en perfiles).
-- Después de esto ningún miembro puede leer el teléfono (salvo líderes/admins por la función) ni el token de notificaciones de otro.
-- Además, cuando la app oficial antigua ya no se use, quitar 'perfiles' de la publicación de tiempo real:
--   alter publication supabase_realtime drop table public.perfiles;
revoke select on public.perfiles from authenticated, anon;
grant select (id, congregacion_id, nombre, rol, estado, creado_en) on public.perfiles to authenticated;
