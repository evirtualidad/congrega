-- Etapa 1 de la auditoría: endurecimiento.
-- 1) trg_prueba_nueva es solo una función de trigger: nadie debe poder llamarla por /rest/v1/rpc.
--    Los triggers siguen disparándose: no necesitan EXECUTE en el momento de ejecutarse.
revoke all on function public.trg_prueba_nueva() from public, anon, authenticated;

-- 2) Estas dos vistas son SECURITY DEFINER A PROPÓSITO (el linter las marca como críticas, es un falso positivo):
--    ocultan el autor de las peticiones anónimas y los teléfonos, y filtran por mi_congregacion() y por grupo.
--    Para alguien sin sesión mi_congregacion() es nulo y no devuelven filas. No las cambies a security_invoker.
comment on view public.eventos_vista is 'SECURITY DEFINER a propósito: filtra por mi_congregacion() y en_grupo(); no exponer tablas base. No convertir a security_invoker.';
comment on view public.peticiones_publicas is 'SECURITY DEFINER a propósito: oculta autor de peticiones anónimas y filtra por mi_congregacion(). No convertir a security_invoker.';

-- 3) Índices de las claves foráneas de paquete (aviso del linter).
create index if not exists congregaciones_paquete_idx on public.congregaciones (paquete);
create index if not exists pagos_paquete_idx on public.pagos (paquete);
