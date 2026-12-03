-- Etapa 6C: comprobantes (foto privada) y recordatorio de proyectos por vencer.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "tesorería sube comprobantes" on storage.objects;
create policy "tesorería sube comprobantes" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and (storage.foldername(name))[1] = mi_congregacion()::text and fin_puede(mi_congregacion()));
drop policy if exists "tesorería ve comprobantes" on storage.objects;
create policy "tesorería ve comprobantes" on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and (storage.foldername(name))[1] = mi_congregacion()::text and fin_puede(mi_congregacion()));

create or replace function public.fin_adjuntar_comprobante(p_id uuid, p_ruta text) returns void
language plpgsql security definer set search_path = public as $$
declare cid uuid := mi_congregacion(); v fin_movimientos; cerrado date;
begin
  if not fin_puede(cid) then raise exception 'No tienes permiso'; end if;
  if not fin_habilitado(cid) then raise exception 'Las finanzas están disponibles con el plan pagado'; end if;
  if p_ruta is null or split_part(p_ruta, '/', 1) <> cid::text then raise exception 'Ruta no válida'; end if;
  select * into v from fin_movimientos where id = p_id and congregacion_id = cid;
  if v.id is null then raise exception 'El movimiento no existe'; end if;
  if v.anulado_en is not null then raise exception 'El movimiento está anulado'; end if;
  select cerrado_hasta into cerrado from fin_config where congregacion_id = cid;
  if cerrado is not null and v.fecha <= cerrado then raise exception 'Ese periodo ya está cerrado'; end if;
  update fin_movimientos set comprobante = p_ruta where id = p_id;
  perform fin_log(cid, 'comprobante_adjuntado', jsonb_build_object('movimiento', p_id));
end $$;
revoke all on function public.fin_adjuntar_comprobante(uuid, text) from public, anon;
grant execute on function public.fin_adjuntar_comprobante(uuid, text) to authenticated;

alter table public.fin_proyectos add column if not exists aviso_para date;
create or replace function public.recordar_proyectos() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select p.id, p.fecha_limite from fin_proyectos p
           where p.cerrado_en is null and p.fecha_limite is not null
             and p.fecha_limite >= current_date and p.fecha_limite <= current_date + 3
             and p.aviso_para is distinct from p.fecha_limite
             and coalesce((select sum(a.monto) from fin_aportes a where a.proyecto_id = p.id and a.anulado_en is null), 0) < p.meta
             and fin_habilitado(p.congregacion_id) loop
    perform notificar_push('proyecto_por_vencer', r.id);
    update fin_proyectos set aviso_para = r.fecha_limite where id = r.id;
  end loop;
end $$;
revoke all on function public.recordar_proyectos() from public, anon, authenticated;
select cron.schedule('recordar-proyectos', '0 14 * * *', 'select recordar_proyectos()');
