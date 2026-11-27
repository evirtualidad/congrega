-- Aviso push a quien es agregado a un grupo (o nombrado líder).
create or replace function trg_push_grupo_miembro() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare ev text;
begin
  if new.usuario_id is not distinct from auth.uid() then return new; end if;
  if tg_op = 'INSERT' then ev := case when new.es_lider then 'grupo_lider' else 'grupo_agregado' end;
  elsif new.es_lider and not old.es_lider then ev := 'grupo_lider';
  else return new; end if;
  perform llamar_funcion('push', jsonb_build_object('evento', ev, 'id', new.grupo_id, 'usuario_id', new.usuario_id));
  return new;
end $$;

drop trigger if exists push_grupo_miembro on grupo_miembros;
create trigger push_grupo_miembro after insert or update on grupo_miembros
  for each row execute function trg_push_grupo_miembro();

revoke execute on function trg_push_grupo_miembro() from public, anon, authenticated;
