// Edge Function "push": envía las notificaciones (solo 3 eventos) cuando la base de datos lo pide.
//   usuario_aprobado     → individual
//   comunicado_publicado → toda la congregación (menos el autor); si es de un grupo, solo sus integrantes
//   peticion_publicada   → toda la congregación (menos el autor)
//   evento_creado        → toda la congregación (menos el autor); si es de un grupo, solo sus integrantes
//   evento_reprogramado  → ídem
//   grupo_agregado / grupo_lider / grupo_cargo → solo la persona agregada al grupo, nombrada líder o con un cargo nuevo
//   evento_recordatorio  → solo quienes confirmaron "Asistiré" (unas 24 h antes)
//   plan_por_vencer      → administradores de la congregación (5 días antes de vencer el premium)
//   plan_vencido         → administradores de la congregación (el premium venció y volvió a gratis)
//   gracia_por_terminar  → administradores (quedan 2 días de gracia y la congregación supera los límites del plan gratis)
//   solo_lectura         → administradores (terminó la gracia: la congregación pasó a solo lectura)
// Tokens Android (FCM nativo) → FCM HTTP v1 con la cuenta de servicio (secreto FCM_SERVICE_ACCOUNT).
// Tokens iOS (ExponentPushToken[...]) → API de Expo Push.
// La llama un trigger de Postgres (pg_net) con el secreto compartido guardado en Vault: x-push-secret.
//
// Despliegue: supabase functions deploy push --no-verify-jwt
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

type Msg = { title: string; body: string; data: Record<string, string> };

/** Nombre del grupo y ids de sus integrantes (para avisar solo a ellos). */
async function datosGrupo(grupoId: string): Promise<{ nombre: string; ids: string[] } | null> {
  const { data: g } = await admin.from('grupos').select('nombre, eliminado_en').eq('id', grupoId).single();
  if (!g || g.eliminado_en) return null;
  const { data: m } = await admin.from('grupo_miembros').select('usuario_id').eq('grupo_id', grupoId);
  return { nombre: g.nombre, ids: (m ?? []).map((x: { usuario_id: string }) => x.usuario_id) };
}

/* ───────── FCM HTTP v1 ───────── */
const b64url = (b: ArrayBuffer | string) => {
  const s = typeof b === 'string' ? btoa(unescape(encodeURIComponent(b))) : btoa(String.fromCharCode(...new Uint8Array(b)));
  return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
async function fcmAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${b64url(sig)}` }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('FCM auth: ' + JSON.stringify(j));
  return j.access_token;
}

// El token OAuth dura 1 h: se reutiliza entre llamadas mientras la instancia siga viva (evita ~1 s por envío).
let cached: { token: string; exp: number } | null = null;
async function getAccess(sa: { client_email: string; private_key: string }) {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const token = await fcmAccessToken(sa);
  cached = { token, exp: Date.now() + 55 * 60_000 };
  return token;
}

async function sendFcm(tokens: string[], m: Msg): Promise<{ sent: number; dead: string[]; error?: string; detalle?: string[] }> {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return { sent: 0, dead: [], error: 'Falta el secreto FCM_SERVICE_ACCOUNT' };
  const sa = JSON.parse(raw);
  const access = await getAccess(sa);
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let sent = 0;
  const dead: string[] = [];
  const detalle: string[] = [];
  const one = async (token: string) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: m.title, body: m.body },
          data: m.data,
          android: { priority: 'HIGH', notification: { channel_id: 'default', color: '#6366F1' } },
        },
      }),
    });
    if (r.ok) sent++;
    else {
      if (detalle.length < 3) detalle.push(`${r.status} ${(await r.text()).slice(0, 200)}`);
      if (r.status === 404 || r.status === 400) dead.push(token); // token vencido o inválido
    }
  };
  for (let i = 0; i < tokens.length; i += 20) await Promise.all(tokens.slice(i, i + 20).map(one));
  return { sent, dead, detalle };
}

/* ───────── Expo Push (iOS) ───────── */
async function sendExpo(tokens: string[], m: Msg): Promise<{ sent: number; dead: string[] }> {
  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const r = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(chunk.map((to) => ({ to, title: m.title, body: m.body, data: m.data, sound: 'default', channelId: 'default' }))),
    });
    const j = await r.json().catch(() => ({ data: [] }));
    (j.data ?? []).forEach((t: { status: string; details?: { error?: string } }, k: number) => {
      if (t.status === 'ok') sent++;
      else if (t.details?.error === 'DeviceNotRegistered') dead.push(chunk[k]);
    });
  }
  return { sent, dead };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const { data: ok } = await admin.rpc('push_secreto_valido', { p: req.headers.get('x-push-secret') ?? '' });
  if (!ok) return json({ error: 'No autorizado' }, 403);

  const { evento, id, usuario_id: usuarioId, cargo_id: cargoId } = await req.json().catch(() => ({}));
  let msg: Msg;
  let congregacionId: string;
  let excluir: string | null = null;
  let soloA: string | null = null;
  let soloAdmins = false;
  let soloLista: string[] | null = null;

  if (evento === 'usuario_aprobado') {
    const { data: p } = await admin.from('perfiles').select('id, congregacion_id, estado').eq('id', id).single();
    if (!p || p.estado !== 'activo') return json({ omitido: 'no activo' });
    const { data: c } = await admin.from('congregaciones').select('nombre').eq('id', p.congregacion_id).single();
    msg = { title: 'Congrega', body: `${c?.nombre ?? 'Tu congregación'} aprobó tu acceso. Ya puedes entrar.`, data: { tipo: 'aprobado' } };
    congregacionId = p.congregacion_id;
    soloA = p.id;
  } else if (evento === 'grupo_agregado' || evento === 'grupo_lider' || evento === 'grupo_cargo') {
    const g = await datosGrupo(id);
    if (!g || !usuarioId || !g.ids.includes(usuarioId)) return json({ omitido: 'sin grupo o integrante' });
    const { data: p } = await admin.from('perfiles').select('id, congregacion_id, estado').eq('id', usuarioId).single();
    if (!p || p.estado !== 'activo') return json({ omitido: 'no activo' });
    let cargo = '';
    if (evento === 'grupo_cargo') {
      const { data: cg } = await admin.from('grupo_cargos').select('nombre').eq('id', cargoId).single();
      cargo = cg?.nombre ?? '';
    }
    msg =
      evento === 'grupo_cargo'
        ? { title: 'Nuevo cargo en tu grupo', body: `Ahora eres ${cargo || 'parte del equipo'} en ${g.nombre}.`, data: { tipo: 'grupo', id } }
        : evento === 'grupo_lider'
        ? { title: 'Eres líder de un grupo', body: `Ahora lideras el grupo ${g.nombre}.`, data: { tipo: 'grupo', id } }
        : { title: 'Te agregaron a un grupo', body: `Ahora formas parte de ${g.nombre}.`, data: { tipo: 'grupo', id } };
    congregacionId = p.congregacion_id;
    soloA = p.id;
  } else if (evento === 'comunicado_publicado') {
    const { data: c } = await admin.from('comunicados').select('id, titulo, congregacion_id, autor_id, estado, eliminado_en, grupo_id').eq('id', id).single();
    if (!c || c.estado !== 'publicado' || c.eliminado_en) return json({ omitido: 'no publicado' });
    msg = { title: 'Nuevo comunicado', body: c.titulo, data: { tipo: 'comunicado', id: c.id } };
    congregacionId = c.congregacion_id;
    excluir = c.autor_id;
    if (c.grupo_id) {
      const g = await datosGrupo(c.grupo_id);
      if (!g) return json({ omitido: 'grupo eliminado' });
      msg.title = `Nuevo comunicado · ${g.nombre}`;
      soloLista = g.ids;
      if (!soloLista.length) return json({ omitido: 'grupo sin integrantes' });
    }
  } else if (evento === 'peticion_publicada') {
    const { data: p } = await admin.from('peticiones').select('id, titulo, congregacion_id, autor_id, estado, eliminado_en').eq('id', id).single();
    if (!p || p.estado !== 'publicado' || p.eliminado_en) return json({ omitido: 'no publicada' });
    msg = { title: 'Nueva petición de oración', body: p.titulo, data: { tipo: 'peticion', id: p.id } };
    congregacionId = p.congregacion_id;
    excluir = p.autor_id;
  } else if (['evento_creado', 'evento_reprogramado', 'evento_recordatorio'].includes(evento)) {
    const { data: e } = await admin.from('eventos').select('id, titulo, lugar, inicia_en, congregacion_id, autor_id, eliminado_en, grupo_id').eq('id', id).single();
    if (!e || e.eliminado_en) return json({ omitido: 'evento eliminado' });
    const inicio = new Date(e.inicia_en);
    if (inicio.getTime() < Date.now()) return json({ omitido: 'ya pasó' });
    const tz = 'America/Tegucigalpa';
    const dia = inicio.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    const hora = inicio.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit', timeZone: tz });
    const cuando = `${dia}, ${hora}${e.lugar ? ` · ${e.lugar}` : ''}`;
    const titulo = evento === 'evento_creado' ? 'Nuevo evento' : evento === 'evento_reprogramado' ? 'Evento reprogramado' : 'Recordatorio de evento';
    msg = { title: titulo, body: `${e.titulo} — ${cuando}`, data: { tipo: 'evento', id: e.id } };
    congregacionId = e.congregacion_id;
    if (evento === 'evento_recordatorio') {
      const { data: as } = await admin.from('evento_asistencias').select('usuario_id').eq('evento_id', e.id);
      soloLista = (as ?? []).map((a: { usuario_id: string }) => a.usuario_id);
      if (!soloLista.length) return json({ omitido: 'nadie confirmó' });
    } else {
      excluir = e.autor_id;
      if (e.grupo_id) {
        const g = await datosGrupo(e.grupo_id);
        if (!g) return json({ omitido: 'grupo eliminado' });
        msg.title = `${titulo} · ${g.nombre}`;
        soloLista = g.ids;
        if (!soloLista.length) return json({ omitido: 'grupo sin integrantes' });
      }
    }
  } else if (['plan_por_vencer', 'plan_vencido', 'gracia_por_terminar', 'solo_lectura'].includes(evento)) {
    const { data: c } = await admin.from('congregaciones').select('id, plan, plan_vence_en, limite_miembros').eq('id', id).single();
    if (!c) return json({ omitido: 'sin congregación' });
    if (evento === 'plan_por_vencer') {
      if (c.plan !== 'premium' || !c.plan_vence_en) return json({ omitido: 'sin vencimiento' });
      const dias = Math.max(0, Math.ceil((new Date(c.plan_vence_en).getTime() - Date.now()) / 86400000));
      const fecha = new Date(c.plan_vence_en).toLocaleDateString('es', { day: 'numeric', month: 'long', timeZone: 'America/Tegucigalpa' });
      msg = {
        title: 'Tu plan Premium está por vencer',
        body: `Vence ${dias <= 1 ? 'mañana' : `en ${dias} días`} (${fecha}). Renueva para mantener los límites ampliados.`,
        data: { tipo: 'plan' },
      };
    } else {
      if (c.plan !== 'gratis') return json({ omitido: 'sigue premium' });
      const { count } = await admin.from('perfiles').select('id', { count: 'exact', head: true }).eq('congregacion_id', c.id).eq('estado', 'activo');
      const excedida = (count ?? 0) > c.limite_miembros;
      if (evento === 'plan_vencido') {
        msg = {
          title: 'Tu plan Premium venció',
          body: excedida
            ? `Tienes 10 días de gracia para renovar. Después, la congregación pasará a solo lectura (supera los ${c.limite_miembros} miembros del plan gratis).`
            : 'Tu congregación volvió al plan gratis. Todo tu contenido se conserva.',
          data: { tipo: 'plan' },
        };
      } else if (evento === 'gracia_por_terminar') {
        if (!excedida) return json({ omitido: 'cabe en el plan gratis' });
        msg = { title: 'Tu gracia termina en 2 días', body: 'Renueva el plan Premium para no pasar a solo lectura.', data: { tipo: 'plan' } };
      } else {
        if (!excedida) return json({ omitido: 'cabe en el plan gratis' });
        msg = {
          title: 'Tu congregación está en solo lectura',
          body: `No se puede publicar ni aprobar hasta que renueves el plan o bajes a ${c.limite_miembros} miembros activos.`,
          data: { tipo: 'plan' },
        };
      }
    }
    congregacionId = c.id;
    soloAdmins = true;
  } else {
    return json({ error: 'Evento desconocido' }, 400);
  }

  let q = admin.from('perfiles').select('id, fcm_token').eq('congregacion_id', congregacionId).eq('estado', 'activo').not('fcm_token', 'is', null);
  if (soloA) q = q.eq('id', soloA);
  if (soloAdmins) q = q.eq('rol', 'admin');
  if (soloLista) q = q.in('id', soloLista);
  if (excluir) q = q.neq('id', excluir);
  const { data: dest } = await q;
  const filas = (dest ?? []) as { id: string; fcm_token: string }[];
  if (!filas.length) return json({ enviados: 0, destinatarios: 0 });

  const expo = filas.filter((f) => f.fcm_token.startsWith('ExponentPushToken') || f.fcm_token.startsWith('ExpoPushToken')).map((f) => f.fcm_token);
  const fcm = filas.filter((f) => !expo.includes(f.fcm_token)).map((f) => f.fcm_token);

  const out: Record<string, unknown> = { destinatarios: filas.length };
  const dead: string[] = [];
  try {
    if (fcm.length) {
      const r = await sendFcm(fcm, msg);
      out.fcm = r.error ?? r.sent;
      if (r.detalle?.length) out.fcm_detalle = r.detalle;
      dead.push(...r.dead);
    }
    if (expo.length) {
      const r = await sendExpo(expo, msg);
      out.expo = r.sent;
      dead.push(...r.dead);
    }
  } catch (e) {
    out.error = String(e);
  }
  if (dead.length) await admin.from('perfiles').update({ fcm_token: null }).in('fcm_token', dead); // limpia tokens muertos
  return json(out);
});
