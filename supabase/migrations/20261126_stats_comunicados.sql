-- Conteos de "me gusta" y lecturas sin traer la lista de personas (la app dejaba de escalar con los arreglos anidados).
-- security invoker: respeta las mismas reglas de acceso que antes.
create or replace function public.comunicado_stats(p_ids uuid[])
returns table(id uuid, likes int, lecturas int, yo_like boolean, yo_leido boolean)
language sql stable security invoker set search_path = public as $$
  select c.id,
    (select count(*)::int from comunicado_likes l where l.comunicado_id = c.id),
    (select count(*)::int from comunicado_lecturas r where r.comunicado_id = c.id),
    exists (select 1 from comunicado_likes l where l.comunicado_id = c.id and l.usuario_id = (select auth.uid())),
    exists (select 1 from comunicado_lecturas r where r.comunicado_id = c.id and r.usuario_id = (select auth.uid()))
  from comunicados c
  where c.id = any(p_ids)
$$;
revoke all on function public.comunicado_stats(uuid[]) from public, anon;
grant execute on function public.comunicado_stats(uuid[]) to authenticated;
