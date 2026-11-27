// Edge Function "eliminar-cuenta": la persona borra su propia cuenta desde la app (Apple 5.1.1(v) / Google Play).
// Se valida el JWT de quien llama; solo puede borrarse a sí misma.
//  - El único administrador activo de una congregación no puede borrarse (la dejaría sin responsable).
//  - Se anonimiza el perfil (nombre y teléfono), se quitan su token y su actividad (likes, lecturas, oraciones, bloqueos)
//    y se bloquea el acceso en Auth. Lo que publicó se conserva sin su nombre, para no romper la historia de la congregación.
//  - Sus borradores y peticiones sin aprobar se eliminan.
//
// Despliegue: supabase functions deploy eliminar-cuenta --no-verify-jwt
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
const BAN = '876000h';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: auth } = await userClient.auth.getUser();
  if (!auth?.user) return json({ error: 'Sesión inválida' }, 401);
  const id = auth.user.id;

  const admin = createClient(url, service);
  const { data: yo } = await admin.from('perfiles').select('id, congregacion_id, rol, estado').eq('id', id).single();
  if (!yo || yo.estado === 'eliminado') return json({ error: 'La cuenta ya no existe' }, 404);

  if (yo.rol === 'admin' && yo.estado === 'activo') {
    const { count } = await admin.from('perfiles').select('id', { count: 'exact', head: true })
      .eq('congregacion_id', yo.congregacion_id).eq('rol', 'admin').eq('estado', 'activo').neq('id', id);
    if ((count ?? 0) === 0) {
      return json({ error: 'Eres el único administrador de tu congregación. Nombra a otro administrador antes de eliminar tu cuenta, o escríbenos para cerrar la congregación.' }, 400);
    }
  }

  const ahora = new Date().toISOString();
  await admin.from('comunicados').update({ eliminado_en: ahora }).eq('autor_id', id).eq('estado', 'borrador').is('eliminado_en', null);
  await admin.from('peticiones').update({ eliminado_en: ahora }).eq('autor_id', id).neq('estado', 'publicado').is('eliminado_en', null);
  await admin.from('comunicado_likes').delete().eq('usuario_id', id);
  await admin.from('comunicado_lecturas').delete().eq('usuario_id', id);
  await admin.from('peticion_oraciones').delete().eq('usuario_id', id);
  await admin.from('bloqueos').delete().or(`usuario_id.eq.${id},bloqueado_id.eq.${id}`);

  // Primero Auth (libera el correo sintético y bloquea el acceso); si falla, no se toca el perfil.
  const { error: e1 } = await admin.auth.admin.updateUserById(id, { email: `eliminado.${id}@congrega.app`, ban_duration: BAN });
  if (e1) return json({ error: 'No pudimos eliminar la cuenta. Intenta de nuevo.' }, 500);

  const { error: e2 } = await admin.from('perfiles')
    .update({ estado: 'eliminado', nombre: 'Miembro eliminado', telefono: `eliminado-${id.slice(0, 8)}`, fcm_token: null })
    .eq('id', id);
  if (e2) return json({ error: 'No pudimos eliminar la cuenta. Intenta de nuevo.' }, 500);
  return json({ ok: true });
});
