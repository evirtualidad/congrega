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
