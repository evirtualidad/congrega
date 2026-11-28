-- Aviso push a quien recibe un cargo dentro de un grupo.
create or replace function trg_push_grupo_cargo() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.usuario_id is not distinct from auth.uid() then return new; end if;
  perform llamar_funcion('push', jsonb_build_object('evento', 'grupo_cargo', 'id', new.grupo_id, 'usuario_id', new.usuario_id, 'cargo_id', new.cargo_id));
  return new;
end $$;

drop trigger if exists push_grupo_cargo on grupo_miembro_cargos;
create trigger push_grupo_cargo after insert on grupo_miembro_cargos
  for each row execute function trg_push_grupo_cargo();

revoke execute on function trg_push_grupo_cargo() from public, anon, authenticated;
