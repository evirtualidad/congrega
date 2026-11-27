// Edge Function "admin-miembros": acciones sobre miembros que necesitan la clave de servicio
// (cambiar la contraseña o el correo sintético en Auth, bloquear sesiones). Solo la puede usar un
// administrador activo, y solo sobre miembros de su propia congregación.
//
// Despliegue: supabase functions deploy admin-miembros --no-verify-jwt   (valida el JWT por su cuenta; así responde el preflight CORS en web)
// Cuerpo: { accion: 'actualizar'|'restablecer'|'suspender'|'reactivar'|'eliminar', id: uuid,
//           nombre?: string, telefono?: string, rol?: 'admin'|'lider'|'miembro' }
import { createClient } from 'jsr:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const tempPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
};
const BAN = '876000h'; // ~100 años = bloqueado

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  // 1) Quién llama: se valida el JWT del usuario, no se confía en el cuerpo.
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: auth } = await userClient.auth.getUser();
  if (!auth?.user) return json({ error: 'Sesión inválida' }, 401);

  const admin = createClient(url, service);
  const { data: yo } = await admin.from('perfiles').select('id, congregacion_id, rol, estado').eq('id', auth.user.id).single();
  if (!yo || yo.estado !== 'activo' || yo.rol !== 'admin') return json({ error: 'Solo el administrador puede hacer esto' }, 403);

  // 2) Sobre quién: debe ser de la misma congregación.
  const body = await req.json().catch(() => ({}));
  const { data: t } = await admin.from('perfiles').select('*').eq('id', body.id).single();
  if (!t || t.congregacion_id !== yo.congregacion_id || t.estado === 'eliminado') return json({ error: 'Miembro no encontrado' }, 404);

  const esYo = t.id === yo.id;
  const otrosAdmins = async () => {
    const { count } = await admin.from('perfiles').select('id', { count: 'exact', head: true })
      .eq('congregacion_id', yo.congregacion_id).eq('rol', 'admin').eq('estado', 'activo').neq('id', t.id);
    return count ?? 0;
  };
  const { data: cong } = await admin.from('congregaciones').select('codigo, plan, limite_miembros').eq('id', yo.congregacion_id).single();
  const email = (tel: string) => `${tel}.${cong!.codigo}@congrega.app`.toLowerCase();

  switch (body.accion) {
    case 'actualizar': {
      const nombre = String(body.nombre ?? t.nombre).trim();
      const telefono = String(body.telefono ?? t.telefono).replace(/\D/g, '');
      const rol = body.rol ?? t.rol;
      if (nombre.split(/\s+/).length < 2) return json({ error: 'Escribe nombre y apellido' }, 400);
      if (!/^[0-9]{8,15}$/.test(telefono)) return json({ error: 'Teléfono inválido' }, 400);
      if (!['admin', 'lider', 'miembro'].includes(rol)) return json({ error: 'Nivel inválido' }, 400);
      if (rol !== t.rol) {
        if (esYo) return json({ error: 'No puedes cambiar tu propio nivel' }, 400);
        if (t.rol === 'admin' && (await otrosAdmins()) === 0) return json({ error: 'Debe quedar al menos un administrador' }, 400);
      }
      if (telefono !== t.telefono) {
        const { data: dup } = await admin.from('perfiles').select('id').eq('congregacion_id', yo.congregacion_id)
          .eq('telefono', telefono).neq('estado', 'eliminado').neq('id', t.id).maybeSingle();
        if (dup) return json({ error: 'Ese teléfono ya pertenece a otro miembro' }, 409);
        // El teléfono es parte del correo sintético con el que inicia sesión.
        const { error } = await admin.auth.admin.updateUserById(t.id, { email: email(telefono), email_confirm: true });
        if (error) return json({ error: error.message }, 400);
      }
      const { error } = await admin.from('perfiles').update({ nombre, telefono, rol }).eq('id', t.id);
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }

    case 'restablecer': {
      const pw = tempPassword();
      // clave_temporal: la app obliga a crear una contraseña propia en el primer ingreso.
      const { error } = await admin.auth.admin.updateUserById(t.id, { password: pw, app_metadata: { clave_temporal: true } });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, password: pw }); // se muestra una sola vez al administrador
    }

    case 'suspender': {
      if (esYo) return json({ error: 'No puedes suspender tu propia cuenta' }, 400);
      if (t.rol === 'admin' && (await otrosAdmins()) === 0) return json({ error: 'Debe quedar al menos un administrador' }, 400);
      await admin.from('perfiles').update({ estado: 'suspendido' }).eq('id', t.id);
      await admin.auth.admin.updateUserById(t.id, { ban_duration: BAN }); // cierra el acceso a Auth
      return json({ ok: true });
    }

    case 'reactivar': {
      if (t.estado !== 'suspendido') return json({ error: 'El miembro no está suspendido' }, 400);
      if (cong!.plan !== 'premium') {
        const { count } = await admin.from('perfiles').select('id', { count: 'exact', head: true })
          .eq('congregacion_id', yo.congregacion_id).eq('estado', 'activo');
        if ((count ?? 0) >= cong!.limite_miembros) return json({ error: 'Límite de miembros del plan gratis' }, 400);
      }
      await admin.auth.admin.updateUserById(t.id, { ban_duration: 'none' });
      await admin.from('perfiles').update({ estado: 'activo' }).eq('id', t.id);
      return json({ ok: true });
    }

    case 'eliminar': {
      if (esYo) return json({ error: 'No puedes eliminar tu propia cuenta' }, 400);
      if (t.rol === 'admin' && (await otrosAdmins()) === 0) return json({ error: 'Debe quedar al menos un administrador' }, 400);
      // No se borra el usuario de Auth (rompería la autoría del contenido): se bloquea y se libera su correo
      // sintético para que el teléfono pueda volver a registrarse.
      await admin.auth.admin.updateUserById(t.id, { email: `eliminado.${t.id}@congrega.app`, ban_duration: BAN });
      await admin.from('perfiles').update({ estado: 'eliminado', fcm_token: null }).eq('id', t.id);
      return json({ ok: true });
    }
  }
  return json({ error: 'Acción desconocida' }, 400);
});
