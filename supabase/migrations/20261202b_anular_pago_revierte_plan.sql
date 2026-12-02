-- Anular un pago puede revertir también el vencimiento del plan.
drop function if exists public.portal_anular_pago(uuid, text);
create or replace function public.portal_anular_pago(p_id uuid, p_motivo text, p_revertir boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.pagos; prev public.pagos; c public.congregaciones; nuevo_vence timestamptz; revertido boolean := false;
begin
  if not public.es_super_admin() then raise exception 'No autorizado'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indica el motivo'; end if;
  update public.pagos set anulado_en = now(), anulado_motivo = btrim(p_motivo), anulado_por = auth.uid()
   where id = p_id and anulado_en is null returning * into v;
  if v.id is null then raise exception 'El pago no existe o ya estaba anulado'; end if;

  if p_revertir and v.congregacion_id is not null
     and not exists (select 1 from public.pagos x where x.congregacion_id = v.congregacion_id and x.anulado_en is null
                     and (x.fecha_pago, x.creado_en) > (v.fecha_pago, v.creado_en)) then
    select * into c from public.congregaciones where id = v.congregacion_id;
    select * into prev from public.pagos x where x.congregacion_id = v.congregacion_id and x.anulado_en is null
      order by x.fecha_pago desc, x.creado_en desc limit 1;
    if prev.id is not null then
      nuevo_vence := prev.vence_resultante;
      update public.congregaciones set plan_vence_en = nuevo_vence, paquete = coalesce(prev.paquete, paquete),
        plan = case when nuevo_vence > now() then 'premium'::plan_congregacion else 'gratis'::plan_congregacion end, en_prueba = false
       where id = c.id;
    else
      nuevo_vence := c.creada_en + interval '14 days';
      update public.congregaciones set plan_vence_en = nuevo_vence,
        plan = case when nuevo_vence > now() then 'premium'::plan_congregacion else 'gratis'::plan_congregacion end,
        en_prueba = (nuevo_vence > now()), gracia_hasta = null
       where id = c.id;
    end if;
    revertido := true;
  end if;

  perform public.log_bitacora('pago_anulado', v.congregacion_id,
    jsonb_build_object('pago', v.id, 'monto', v.monto, 'moneda', v.moneda, 'motivo', btrim(p_motivo), 'plan_revertido', revertido));
  return jsonb_build_object('revertido', revertido);
end $$;
revoke all on function public.portal_anular_pago(uuid, text, boolean) from public, anon;
grant execute on function public.portal_anular_pago(uuid, text, boolean) to authenticated;
