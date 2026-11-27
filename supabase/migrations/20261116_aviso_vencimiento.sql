-- Aviso de vencimiento del plan premium (push a los administradores 5 días antes y al vencer) + fecha visible en la app.
alter table congregaciones add column if not exists aviso_para timestamptz;

drop function if exists mi_congregacion_info();
create function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int, plan_vence_en timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones, c.plan_vence_en
  from congregaciones c join perfiles p on p.congregacion_id = c.id
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;
revoke all on function mi_congregacion_info() from public, anon;
grant execute on function mi_congregacion_info() to authenticated;

create or replace function avisar_vencimientos() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, plan_vence_en from congregaciones
           where plan = 'premium' and activa and plan_vence_en is not null
             and plan_vence_en > now() and plan_vence_en <= now() + interval '5 days'
             and aviso_para is distinct from plan_vence_en loop
    perform notificar_push('plan_por_vencer', r.id);
    update congregaciones set aviso_para = r.plan_vence_en where id = r.id;
  end loop;
end $$;
revoke all on function avisar_vencimientos() from public, anon, authenticated;

create or replace function purgar_caducados() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  update comunicados set eliminado_en = now() where eliminado_en is null and expira_en is not null and expira_en <= now();
  update peticiones set eliminado_en = now() where eliminado_en is null and expira_en is not null and expira_en <= now();
  delete from comunicados where eliminado_en < now() - interval '35 days' and imagenes = '{}';
  delete from peticiones  where eliminado_en < now() - interval '35 days';
  for r in update congregaciones set plan = 'gratis'
           where plan = 'premium' and plan_vence_en is not null and plan_vence_en <= now() returning id loop
    perform notificar_push('plan_vencido', r.id);
  end loop;
end $$;
revoke all on function purgar_caducados() from public, anon, authenticated;

select cron.schedule('avisar-vencimientos', '0 15 * * *', $$select avisar_vencimientos()$$);  -- 9:00 hora de Honduras
-- (proteger_congregacion también incluye aviso_para; ver 20261116_portal.sql)
