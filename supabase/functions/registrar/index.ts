// Edge Function "registrar": alta de un miembro nuevo con teléfono + contraseña.
// Se hace en el servidor para no depender de "confirmar correo" en Auth (el correo es sintético:
// <telefono>.<codigo>@congrega.app), validar el código de congregación y evitar cuentas duplicadas.
// El miembro queda 'pendiente' hasta que un líder o administrador lo acepte.
//
// Despliegue (sin JWT, es previa al inicio de sesión): supabase functions deploy registrar --no-verify-jwt
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MAX_PENDIENTES = 200; // tope contra inundación de solicitudes falsas

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const b = await req.json().catch(() => ({}));
  const codigo = String(b.codigo ?? '').trim().toUpperCase();
  const nombre = String(b.nombre ?? '').trim().replace(/\s+/g, ' ');
  const telefono = String(b.telefono ?? '').replace(/\D/g, '');
  const password = String(b.password ?? '');

  if (nombre.split(' ').length < 2 || nombre.length > 80) return json({ error: 'Escribe tu nombre completo (nombre y apellido).' }, 400);
  if (!/^[0-9]{8,15}$/.test(telefono)) return json({ error: 'Escribe un teléfono de al menos 8 dígitos.' }, 400);
  if (password.length < 8 || password.length > 72) return json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Límite de intentos con códigos que no existen (por IP), igual que validar_codigo.
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const clave = `reg:${ip}`;
  const { data: permitido } = await admin.rpc('codigo_permitido', { p_clave: clave });
  if (permitido === false) return json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }, 429);

  const { data: cong } = await admin.from('congregaciones').select('id, codigo, plan').eq('codigo', codigo).eq('activa', true).maybeSingle();
  if (!cong) {
    await admin.rpc('codigo_fallo', { p_clave: clave });
    return json({ error: 'No encontramos esa congregación. Revisa el código con tu líder.' }, 404);
  }

  if (cong.plan === 'gratis') return json({ error: 'Esta congregación no tiene una suscripción activa por ahora. Habla con tu administrador.' }, 403);

  const { data: dup } = await admin.from('perfiles').select('id').eq('congregacion_id', cong.id).eq('telefono', telefono).neq('estado', 'eliminado').maybeSingle();
  if (dup) return json({ error: 'Ese teléfono ya está registrado. Prueba con Ingresar.' }, 409);

  const { count } = await admin.from('perfiles').select('id', { count: 'exact', head: true }).eq('congregacion_id', cong.id).eq('estado', 'pendiente');
  if ((count ?? 0) >= MAX_PENDIENTES) return json({ error: 'Hay demasiadas solicitudes pendientes. Habla con tu líder.' }, 429);

  const email = `${telefono}.${cong.codigo}@congrega.app`.toLowerCase();
  const { data: created, error: e1 } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (e1 || !created.user) return json({ error: 'No pudimos crear la cuenta. Intenta de nuevo.' }, 400);

  const { error: e2 } = await admin.from('perfiles').insert({
    id: created.user.id, congregacion_id: cong.id, nombre, telefono, rol: 'miembro', estado: 'pendiente',
  });
  if (e2) {
    await admin.auth.admin.deleteUser(created.user.id); // no dejar un usuario de Auth sin perfil
    return json({ error: 'No pudimos crear la cuenta. Intenta de nuevo.' }, 400);
  }
  return json({ ok: true });
});
