-- =====================================================================
-- Gracia de 10 días y modo solo lectura cuando vence el premium.
--   · Al pasar de premium a gratis se abre una gracia de 10 días (todo sigue funcionando).
--   · Terminada la gracia, si la congregación supera los límites del plan gratis (miembros activos > límite),
--     entra en SOLO LECTURA: se puede leer, marcar "leído", dar me gusta y orar; no se crean ni editan comunicados,
--     no se crean ni aprueban peticiones y no se aprueban miembros. Eliminar sí se permite.
--   · Sale de solo lectura al renovar (pago en el portal) o al bajar a los miembros permitidos.
--   · Si la congregación cabe en el plan gratis, nunca se bloquea.
-- Todo se impone en la base de datos (triggers), no solo en la app.
-- =====================================================================
alter table congregaciones
  add column if not exists gracia_hasta timestamptz,
  add column if not exists aviso_gracia_para timestamptz,
  add column if not exists aviso_bloqueo_para timestamptz;

create or replace function trg_gracia_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan = 'gratis' and old.plan = 'premium' then
    new.gracia_hasta := now() + interval '10 days';
    new.aviso_gracia_para := null;
    new.aviso_bloqueo_para := null;
  elsif new.plan = 'premium' then
    new.gracia_hasta := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_a_gracia on congregaciones;
create trigger trg_a_gracia before update on congregaciones for each row execute function trg_gracia_plan();

create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para, new.gracia_hasta, new.aviso_gracia_para, new.aviso_bloqueo_para)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para, old.gracia_hasta, old.aviso_gracia_para, old.aviso_bloqueo_para) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;
revoke execute on function proteger_congregacion(), trg_gracia_plan() from public, anon, authenticated;

create or replace function solo_lectura(p_cong uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from congregaciones c
    where c.id = p_cong and c.activa and c.plan = 'gratis'
      and c.gracia_hasta is not null and c.gracia_hasta <= now()
      and (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo') > c.limite_miembros
  )
$$;
revoke all on function solo_lectura(uuid) from public, anon, authenticated;

create or replace function bloquear_solo_lectura() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim int;
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if not solo_lectura(new.congregacion_id) then return new; end if;
  if tg_op = 'UPDATE' and new.eliminado_en is distinct from old.eliminado_en then return new; end if;  -- eliminar sí
  select limite_miembros into lim from congregaciones where id = new.congregacion_id;
  raise exception 'Tu congregación está en modo solo lectura: el plan Premium venció y supera los % miembros del plan gratis. El administrador debe renovar o reducir los miembros.', lim;
end $$;
revoke execute on function bloquear_solo_lectura() from public, anon, authenticated;

drop trigger if exists trg_bloqueo_comunicados on comunicados;
create trigger trg_bloqueo_comunicados before insert or update on comunicados for each row execute function bloquear_solo_lectura();
drop trigger if exists trg_bloqueo_peticiones on peticiones;
create trigger trg_bloqueo_peticiones before insert or update on peticiones for each row execute function bloquear_solo_lectura();

-- La app necesita saber la gracia y si está en solo lectura.
drop function if exists mi_congregacion_info();
create function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int,
               plan_vence_en timestamptz, gracia_hasta timestamptz, solo_lectura boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones,
         c.plan_vence_en, c.gracia_hasta, solo_lectura(c.id)
  from congregaciones c join perfiles p on p.congregacion_id = c.id
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;
revoke all on function mi_congregacion_info() from public, anon;
grant execute on function mi_congregacion_info() to authenticated;

-- Avisos diarios (9:00 Honduras): premium por vencer, gracia por terminar (2 días) y paso a solo lectura.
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

  for r in select c.id, c.gracia_hasta from congregaciones c
           where c.plan = 'gratis' and c.activa and c.gracia_hasta > now() and c.gracia_hasta <= now() + interval '2 days'
             and c.aviso_gracia_para is distinct from c.gracia_hasta
             and (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo') > c.limite_miembros loop
    perform notificar_push('gracia_por_terminar', r.id);
    update congregaciones set aviso_gracia_para = r.gracia_hasta where id = r.id;
  end loop;

  for r in select c.id, c.gracia_hasta from congregaciones c
           where c.plan = 'gratis' and c.activa and solo_lectura(c.id) and c.aviso_bloqueo_para is distinct from c.gracia_hasta loop
    perform notificar_push('solo_lectura', r.id);
    update congregaciones set aviso_bloqueo_para = r.gracia_hasta where id = r.id;
  end loop;
end $$;
revoke all on function avisar_vencimientos() from public, anon, authenticated;

-- Portal: estado de gracia y solo lectura por congregación.
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
        'plan_vence_en', c.plan_vence_en, 'gracia_hasta', c.gracia_hasta, 'solo_lectura', solo_lectura(c.id),
        'contacto', c.contacto, 'notas', c.notas, 'creada_en', c.creada_en,
        'limite_miembros', c.limite_miembros, 'limite_comunicados', c.limite_comunicados, 'limite_peticiones', c.limite_peticiones,
        'miembros', (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'activo'),
        'pendientes', (select count(*) from perfiles p where p.congregacion_id = c.id and p.estado = 'pendiente'),
        'comunicados_mes', (select count(*) from comunicados m where m.congregacion_id = c.id and m.estado = 'publicado'
            and date_trunc('month', coalesce(m.publicado_en, m.creado_en)) = date_trunc('month', now())),
        'peticiones_mes', (select count(*) from peticiones m where m.congregacion_id = c.id and m.estado <> 'rechazado'
            and date_trunc('month', m.creada_en) = date_trunc('month', now())),
        'admin_nombre', (select p.nombre from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'admin_telefono', (select p.telefono from perfiles p where p.congregacion_id = c.id and p.rol = 'admin' and p.estado = 'activo' order by p.creado_en limit 1),
        'ultimo_pago', (select to_jsonb(g) from (select monto, moneda, fecha_pago from pagos g where g.congregacion_id = c.id order by fecha_pago desc, creado_en desc limit 1) g)
      ) as x from congregaciones c
    ) t
  ), '[]'::jsonb);
end $$;
revoke all on function portal_resumen() from public, anon, authenticated;
grant execute on function portal_resumen() to authenticated;
