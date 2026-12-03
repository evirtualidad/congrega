-- Etapa 5: comunicado urgente (solo administradores, máximo uno cada 24 h por congregación)
alter table public.comunicados add column if not exists urgente boolean not null default false;

create or replace function public.validar_urgente() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.estado = 'publicado' and new.urgente is distinct from old.urgente then
    raise exception 'Un comunicado ya publicado no puede cambiar su estado de urgente';
  end if;
  if new.urgente and new.estado = 'publicado' and (tg_op = 'INSERT' or old.estado <> 'publicado' or not old.urgente) then
    if auth.uid() is not null and not exists (select 1 from perfiles where id = auth.uid() and rol = 'admin') then
      raise exception 'Solo un administrador puede publicar un comunicado urgente';
    end if;
    if exists (select 1 from comunicados c where c.congregacion_id = new.congregacion_id and c.urgente and c.estado = 'publicado'
               and c.eliminado_en is null and c.id <> new.id and coalesce(c.publicado_en, c.creado_en) > now() - interval '24 hours') then
      raise exception 'Ya se publicó un comunicado urgente en las últimas 24 horas';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.validar_urgente() from public, anon, authenticated;
drop trigger if exists trg_validar_urgente on public.comunicados;
create trigger trg_validar_urgente before insert or update on public.comunicados for each row execute function public.validar_urgente();
