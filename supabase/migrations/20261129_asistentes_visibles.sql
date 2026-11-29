-- Quién asistirá: ahora lo ve cualquier miembro activo de la congregación (solo nombres, sin teléfonos).
create or replace function asistentes_evento(p_id uuid)
returns table (usuario_id uuid, nombre text)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.nombre
  from evento_asistencias a
  join eventos e on e.id = a.evento_id
  join perfiles p on p.id = a.usuario_id
  where a.evento_id = p_id and e.congregacion_id = mi_congregacion() and e.eliminado_en is null
    and p.estado = 'activo'
  order by (p.id = (select auth.uid())) desc, p.nombre
$$;
revoke all on function asistentes_evento(uuid) from public, anon;
grant execute on function asistentes_evento(uuid) to authenticated;
