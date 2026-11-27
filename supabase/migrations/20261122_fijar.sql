-- Fijar comunicados y peticiones (solo administrador, máximo 3 por tipo y congregación).
alter table comunicados add column if not exists fijado_en timestamptz;
alter table peticiones add column if not exists fijado_en timestamptz;
create index if not exists comunicados_fijados_idx on comunicados (congregacion_id) where fijado_en is not null;
create index if not exists peticiones_fijadas_idx on peticiones (congregacion_id) where fijado_en is not null;

-- La vista peticiones_publicas recibe fijado_en como última columna (ver schema.sql).
-- fijado_en solo cambia a través de fijar_contenido(); el trigger proteger_fijado lo impone.
create or replace function proteger_fijado()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.fijar_ok', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    if new.fijado_en is not null then raise exception 'Solo el administrador puede fijar contenido'; end if;
  elsif new.fijado_en is distinct from old.fijado_en then
    raise exception 'Solo el administrador puede fijar contenido';
  end if;
  return new;
end $$;
create or replace trigger trg_proteger_fijado before insert or update on comunicados for each row execute function proteger_fijado();
create or replace trigger trg_proteger_fijado before insert or update on peticiones for each row execute function proteger_fijado();
revoke all on function proteger_fijado() from public, anon, authenticated;
-- La función fijar_contenido(p_tipo, p_id, p_fijar) está definida en la base (security definer, solo admin).
