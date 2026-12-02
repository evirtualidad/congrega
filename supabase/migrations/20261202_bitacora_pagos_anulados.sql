-- Etapa 4: bitácora de acciones del portal + pagos anulados (sin borrar la fila)

create table if not exists public.bitacora (
  id bigserial primary key,
  creado_en timestamptz not null default now(),
  actor uuid,
  actor_email text,
  accion text not null,
  congregacion_id uuid,
  congregacion_nombre text,
  detalle jsonb not null default '{}'::jsonb
);
create index if not exists bitacora_creado_idx on public.bitacora (creado_en desc);
create index if not exists bitacora_cong_idx on public.bitacora (congregacion_id);
alter table public.bitacora enable row level security;
drop policy if exists "super admin lee bitacora" on public.bitacora;
create policy "super admin lee bitacora" on public.bitacora for select using (public.es_super_admin());
revoke all on public.bitacora from anon, authenticated;
grant select on public.bitacora to authenticated;

create or replace function public.log_bitacora(p_accion text, p_cong uuid, p_detalle jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.bitacora(actor, actor_email, accion, congregacion_id, congregacion_nombre, detalle)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_accion, p_cong,
          (select nombre from public.congregaciones where id = p_cong), coalesce(p_detalle, '{}'::jsonb));
end $$;
revoke all on function public.log_bitacora(text, uuid, jsonb) from public, anon, authenticated;

-- pagos: anulación lógica
alter table public.pagos add column if not exists anulado_en timestamptz;
alter table public.pagos add column if not exists anulado_motivo text;
alter table public.pagos add column if not exists anulado_por uuid;

create or replace function public.portal_anular_pago(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.pagos;
begin
  if not public.es_super_admin() then raise exception 'No autorizado'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Indica el motivo'; end if;
  update public.pagos set anulado_en = now(), anulado_motivo = btrim(p_motivo), anulado_por = auth.uid()
   where id = p_id and anulado_en is null returning * into v;
  if v.id is null then raise exception 'El pago no existe o ya estaba anulado'; end if;
  perform public.log_bitacora('pago_anulado', v.congregacion_id,
    jsonb_build_object('pago', v.id, 'monto', v.monto, 'moneda', v.moneda, 'motivo', btrim(p_motivo)));
end $$;
revoke all on function public.portal_anular_pago(uuid, text) from public, anon;
grant execute on function public.portal_anular_pago(uuid, text) to authenticated;

-- Los super admin ya no pueden borrar pagos: solo anular.
drop policy if exists "super admin gestiona pagos" on public.pagos;
create policy "super admin ve pagos" on public.pagos for select using (public.es_super_admin());
create policy "super admin registra pagos" on public.pagos for insert with check (public.es_super_admin());

-- Registro desde el portal de acciones que no pasan por una tabla auditada
create or replace function public.portal_registrar_accion(p_accion text, p_cong uuid, p_detalle jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_super_admin() then raise exception 'No autorizado'; end if;
  if p_accion not in ('admin_cambiado','admin_creado','admin_quitado','clave_restablecida','congregacion_creada') then
    raise exception 'Acción no válida';
  end if;
  perform public.log_bitacora(p_accion, p_cong, p_detalle);
end $$;
revoke all on function public.portal_registrar_accion(text, uuid, jsonb) from public, anon;
grant execute on function public.portal_registrar_accion(text, uuid, jsonb) to authenticated;

-- Triggers: pagos registrados y cambios de estado en congregaciones
create or replace function public.trg_log_pago() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.es_super_admin() then
    perform public.log_bitacora('pago_registrado', new.congregacion_id,
      jsonb_build_object('pago', new.id, 'monto', new.monto, 'moneda', new.moneda, 'meses', new.meses, 'metodo', new.metodo));
  end if;
  return new;
end $$;
revoke all on function public.trg_log_pago() from public, anon, authenticated;
drop trigger if exists log_pago on public.pagos;
create trigger log_pago after insert on public.pagos for each row execute function public.trg_log_pago();

create or replace function public.trg_log_congregacion() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.es_super_admin() then return new; end if;
  if new.eliminada_en is distinct from old.eliminada_en then
    perform public.log_bitacora(case when new.eliminada_en is null then 'congregacion_restaurada' else 'congregacion_eliminada' end, new.id, '{}'::jsonb);
  end if;
  if new.activa is distinct from old.activa then
    perform public.log_bitacora(case when new.activa then 'congregacion_reactivada' else 'congregacion_suspendida' end, new.id, '{}'::jsonb);
  end if;
  if new.paquete is distinct from old.paquete or new.plan is distinct from old.plan
     or new.plan_vence_en is distinct from old.plan_vence_en then
    perform public.log_bitacora('plan_modificado', new.id,
      jsonb_build_object('plan', jsonb_build_array(old.plan, new.plan), 'paquete', jsonb_build_array(old.paquete, new.paquete),
                         'vence', jsonb_build_array(old.plan_vence_en, new.plan_vence_en)));
  end if;
  return new;
end $$;
revoke all on function public.trg_log_congregacion() from public, anon, authenticated;
drop trigger if exists log_congregacion on public.congregaciones;
create trigger log_congregacion after update on public.congregaciones for each row execute function public.trg_log_congregacion();
