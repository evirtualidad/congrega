// Edge Function "purgar-imagenes": borra del Storage las imágenes de comunicados y eventos eliminados o vencidos.
// La programa pg_cron cada hora (ver schema.sql) con el secreto compartido guardado en Vault.
// Despliegue: supabase functions deploy purgar-imagenes --no-verify-jwt
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  const { data: ok } = await admin.rpc('push_secreto_valido', { p: req.headers.get('x-push-secret') ?? '' });
  if (!ok) return new Response('forbidden', { status: 403 });

  const out: Record<string, { filas: number; imagenes: number }> = {};
  for (const tabla of ['comunicados', 'eventos']) {
    const { data: filas, error } = await admin
      .from(tabla)
      .select('id, imagenes')
      .not('eliminado_en', 'is', null)
      .neq('imagenes', '{}')
      .limit(200);
    if (error) return new Response(`${tabla}: ${error.message}`, { status: 500 });

    let borradas = 0;
    for (const f of filas ?? []) {
      // Los dos tipos de contenido comparten el bucket "comunicados".
      const { error: e } = await admin.storage.from('comunicados').remove(f.imagenes);
      if (!e) {
        await admin.from(tabla).update({ imagenes: [] }).eq('id', f.id);
        borradas += f.imagenes.length;
      }
    }
    out[tabla] = { filas: filas?.length ?? 0, imagenes: borradas };
  }
  return new Response(JSON.stringify(out));
});
