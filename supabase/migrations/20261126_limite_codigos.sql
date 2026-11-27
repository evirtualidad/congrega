-- Límite de intentos fallidos al probar códigos de invitación (evita adivinar congregaciones por fuerza bruta).
create table if not exists public.intentos_codigo (
  clave text not null,
  creado_en timestamptz not null default now()
);
create index if not exists intentos_codigo_idx on public.intentos_codigo (clave, creado_en);
alter table public.intentos_codigo enable row level security; -- sin políticas: solo las funciones de abajo la tocan

create or replace function public.codigo_permitido(p_clave text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_clave is null or p_clave in ('', 'rpc:', 'reg:')
      or (select count(*) from intentos_codigo where clave = p_clave and creado_en > now() - interval '10 minutes') < 15
$$;
create or replace function public.codigo_fallo(p_clave text) returns void
language sql volatile security definer set search_path = public as $$
  insert into intentos_codigo (clave) select p_clave where p_clave is not null and p_clave not in ('', 'rpc:', 'reg:')
$$;
revoke all on function public.codigo_permitido(text), public.codigo_fallo(text) from public, anon, authenticated;
grant execute on function public.codigo_permitido(text), public.codigo_fallo(text) to service_role;

create or replace function public.validar_codigo(p_codigo text)
returns table(id uuid, nombre text, ciudad text)
language plpgsql volatile security definer set search_path = public as $$
declare k text;
begin
  k := 'rpc:' || trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1));
  if not codigo_permitido(k) then raise exception 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'; end if;
  return query select c.id, c.nombre, c.ciudad from congregaciones c where c.codigo = upper(trim(p_codigo)) and c.activa;
  if not found then perform codigo_fallo(k); end if;
end $$;

select cron.schedule('limpiar-intentos-codigo', '40 4 * * *', $$delete from public.intentos_codigo where creado_en < now() - interval '1 day'$$);
