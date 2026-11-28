-- Prueba de 14 días y bloqueo total sin suscripción (reemplaza el plan gratis con gracia y solo lectura).
--   · Toda congregación nueva nace en premium con vencimiento a 14 días y en_prueba = true.
--   · 3 días antes de terminar la prueba (5 si es una suscripción pagada) los administradores reciben un aviso.
--   · Al vencer pasa a plan 'gratis' = SIN suscripción: la app se bloquea por completo (no entra ni lee nadie).
--   · Registrar un pago en el portal desbloquea y arranca la suscripción mensual (la prueba restante no se suma).

alter table congregaciones add column if not exists en_prueba boolean not null default false;

-- 1) Congregaciones nuevas = prueba de 14 días
create or replace function trg_prueba_nueva() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan = 'gratis' and new.plan_vence_en is null then
    new.plan := 'premium';
    new.plan_vence_en := now() + interval '14 days';
    new.en_prueba := true;
  end if;
  return new;
end $$;
drop trigger if exists trg_a_prueba on congregaciones;
create trigger trg_a_prueba before insert on congregaciones for each row execute function trg_prueba_nueva();

-- 2) Ya no hay gracia
create or replace function trg_gracia_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.gracia_hasta := null;
  return new;
end $$;

-- 3) Solo el Super Admin cambia el plan (ahora también en_prueba)
create or replace function proteger_congregacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.codigo, new.plan, new.activa, new.limite_miembros, new.limite_comunicados, new.limite_peticiones,
      new.plan_vence_en, new.contacto, new.notas, new.aviso_para, new.gracia_hasta, new.aviso_gracia_para, new.aviso_bloqueo_para, new.en_prueba)
     is distinct from
     (old.codigo, old.plan, old.activa, old.limite_miembros, old.limite_comunicados, old.limite_peticiones,
      old.plan_vence_en, old.contacto, old.notas, old.aviso_para, old.gracia_hasta, old.aviso_gracia_para, old.aviso_bloqueo_para, old.en_prueba) then
    raise exception 'Solo el administrador de la plataforma puede cambiar el plan, los límites o el código';
  end if;
  return new;
end $$;

-- 4) "solo_lectura" ahora significa BLOQUEADA: congregación activa sin suscripción vigente.
create or replace function solo_lectura(p_cong uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from congregaciones c where c.id = p_cong and c.activa and c.plan = 'gratis')
$$;

-- Con la congregación bloqueada, mi_congregacion() es null: ninguna política deja leer ni escribir sus datos.
create or replace function mi_congregacion() returns uuid
language sql stable security definer set search_path = public as $$
  select p.congregacion_id from perfiles p join congregaciones c on c.id = p.congregacion_id
  where p.id = auth.uid() and p.estado = 'activo' and c.plan <> 'gratis'
$$;

create or replace function bloquear_solo_lectura() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if not solo_lectura(new.congregacion_id) then return new; end if;
  if tg_op = 'UPDATE' and new.eliminado_en is distinct from old.eliminado_en then return new; end if;
  raise exception 'Tu congregación no tiene una suscripción activa. El administrador debe renovarla.';
end $$;

-- 5) Información de la congregación para la app (incluye si está en prueba y si está bloqueada)
drop function if exists mi_congregacion_info();
create function mi_congregacion_info()
returns table (id uuid, nombre text, ciudad text, codigo text, plan plan_congregacion,
               limite_miembros int, limite_comunicados int, limite_peticiones int,
               plan_vence_en timestamptz, en_prueba boolean, bloqueada boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.nombre, c.ciudad, c.codigo, c.plan, c.limite_miembros, c.limite_comunicados, c.limite_peticiones,
         c.plan_vence_en, c.en_prueba, solo_lectura(c.id)
  from congregaciones c join perfiles p on p.congregacion_id = c.id
  where p.id = auth.uid() and p.estado in ('pendiente', 'activo')
$$;
revoke all on function mi_congregacion_info() from public, anon;
grant execute on function mi_congregacion_info() to authenticated;

-- 6) Pago: arranca la suscripción mensual; si estaba en prueba, los días restantes no se suman
create or replace function portal_registrar_pago(p_cong uuid, p_monto numeric, p_moneda text, p_metodo text,
  p_referencia text, p_nota text, p_meses int, p_fecha date)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare base timestamptz; vence timestamptz; c congregaciones%rowtype;
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  select * into c from congregaciones where id = p_cong;
  if not found then raise exception 'Congregación no encontrada'; end if;
  base := case when c.plan = 'premium' and not c.en_prueba and c.plan_vence_en is not null and c.plan_vence_en > now() then c.plan_vence_en else now() end;
  vence := base + make_interval(months => p_meses);
  insert into pagos (congregacion_id, monto, moneda, metodo, referencia, nota, meses, fecha_pago, vence_resultante)
    values (p_cong, p_monto, upper(coalesce(nullif(trim(p_moneda), ''), 'USD')), nullif(trim(p_metodo), ''),
            nullif(trim(p_referencia), ''), nullif(trim(p_nota), ''), p_meses, coalesce(p_fecha, current_date), vence);
  update congregaciones set plan = 'premium', plan_vence_en = vence, en_prueba = false, gracia_hasta = null where id = p_cong;
  return vence;
end $$;

-- 7) Avisos diarios: 3 días antes en prueba, 5 días antes en suscripción pagada
create or replace function avisar_vencimientos() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id, plan_vence_en from congregaciones
           where plan = 'premium' and activa and plan_vence_en is not null
             and plan_vence_en > now()
             and plan_vence_en <= now() + case when en_prueba then interval '3 days' else interval '5 days' end
             and aviso_para is distinct from plan_vence_en loop
    perform notificar_push('plan_por_vencer', r.id);
    update congregaciones set aviso_para = r.plan_vence_en where id = r.id;
  end loop;
end $$;

-- 8) Portal: el resumen incluye en_prueba
create or replace function portal_resumen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_super_admin() then raise exception 'Sin acceso'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'creada_en' desc) from (
      select jsonb_build_object(
        'id', c.id, 'nombre', c.nombre, 'ciudad', c.ciudad, 'codigo', c.codigo, 'plan', c.plan, 'activa', c.activa,
        'en_prueba', c.en_prueba,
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
