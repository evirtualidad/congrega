import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

/**
 * Cliente de Supabase. La URL y la clave PÚBLICA (publishable) son seguras dentro de la app:
 * lo que protege los datos son las políticas RLS de la base. NUNCA pongas aquí la clave secreta
 * (sb_secret_...) ni la service_role: esa solo vive en el servidor (Edge Functions).
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://mupgwygwtnywaasifwjx.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_jlFt1IdNJINQYh0GgM6bmQ_yxHxSW69';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// En el celular, renovar la sesión solo mientras la app está abierta (recomendación de Supabase).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => {
    if (s === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export const BUCKET = 'comunicados';
export const publicUrl = (path: string) => supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
