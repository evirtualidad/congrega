-- Rendimiento a escala (sin cambios visibles para la app)

-- 1) Reglas de acceso: auth.uid() se evalúa una vez por consulta, no por fila.
do $$
declare p record; nq text; nw text; sql text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public'
      and ((qual ~ 'auth\.uid\(\)' and qual !~* 'select auth\.uid\(\)')
        or (with_check ~ 'auth\.uid\(\)' and with_check !~* 'select auth\.uid\(\)'))
  loop
    nq := case when p.qual is null then null else regexp_replace(p.qual, 'auth\.uid\(\)', '(select auth.uid())', 'g') end;
    nw := case when p.with_check is null then null else regexp_replace(p.with_check, 'auth\.uid\(\)', '(select auth.uid())', 'g') end;
    sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || case when nq is not null then ' using (' || nq || ')' else '' end
      || case when nw is not null then ' with check (' || nw || ')' else '' end;
    execute sql;
  end loop;
end $$;

-- 2) Índices en llaves foráneas (borrados en cascada y búsquedas por usuario/autor).
create index if not exists comunicado_lecturas_usuario_idx on public.comunicado_lecturas (usuario_id);
create index if not exists comunicado_likes_usuario_idx on public.comunicado_likes (usuario_id);
create index if not exists comunicados_autor_idx on public.comunicados (autor_id);
create index if not exists eventos_autor_idx on public.eventos (autor_id);
create index if not exists eventos_semanales_autor_idx on public.eventos_semanales (autor_id);
create index if not exists grupo_miembro_cargos_miembro_idx on public.grupo_miembro_cargos (grupo_id, usuario_id);
create index if not exists peticion_oraciones_usuario_idx on public.peticion_oraciones (usuario_id);
create index if not exists peticiones_autor_idx on public.peticiones (autor_id);

-- 3) El historial de tareas programadas se limpia solo.
select cron.schedule('limpiar-historial-cron', '30 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
