import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { supabase } from './supabase';

/**
 * Notificaciones push.
 * - Android: token nativo de FCM (Firebase Cloud Messaging) → la función `push` lo envía directo a FCM v1.
 * - iOS: token de Expo Push (necesita `extra.eas.projectId` y las credenciales de Apple en EAS) → la función `push` lo envía por Expo.
 * El token se guarda en perfiles.fcm_token. No funciona en Expo Go ni en web: hace falta una development build.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// Expo Go: en iPhone sí recibe push (token de Expo, requiere projectId); en Android (SDK 53+) no, hace falta una development build.
export const pushSupported = () =>
  Platform.OS !== 'web' && !(Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient);

async function saveToken(userId: string, token: string | null) {
  await supabase.from('perfiles').update({ fcm_token: token }).eq('id', userId);
}

/** Pide permiso, obtiene el token del dispositivo y lo guarda en el perfil. Devuelve el token o null. */
export async function registerForPush(userId: string): Promise<string | null> {
  if (!pushSupported()) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Congrega',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 120, 200],
        lightColor: '#6366F1',
      });
      await Notifications.setNotificationChannelAsync('urgent', {
        name: 'Avisos urgentes',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 400, 200, 400, 200, 400],
        lightColor: '#EF4444',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') {
      if (__DEV__) console.log('[push] permiso de notificaciones denegado');
      return null;
    }

    let token: string | null = null;
    if (Platform.OS === 'android') {
      token = (await Notifications.getDevicePushTokenAsync()).data as string;
    } else {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId || !Device.isDevice) {
        if (__DEV__) console.log('[push] iOS sin token: ' + (!projectId ? 'falta extra.eas.projectId en app.json (ejecuta eas init)' : 'no es un dispositivo real'));
        return null;
      }
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    }
    if (token) await saveToken(userId, token);
    if (__DEV__) console.log('[push] token guardado: ' + (token ? token.slice(0, 24) + '…' : 'ninguno'));
    return token;
  } catch (e) {
    if (__DEV__) console.log('[push] error al registrar:', e);
    return null; // sin permiso, sin Google Play Services o sin red: la app sigue funcionando sin push
  }
}

/** Al cerrar sesión, este dispositivo deja de recibir las notificaciones de esa cuenta. */
export async function clearPush(userId: string) {
  if (!pushSupported()) return;
  try {
    await saveToken(userId, null);
  } catch {
    /* sin red */
  }
}

let lastTapId: string | null = null;

/**
 * Avisa a la app cuando llega o se toca una notificación (para refrescar datos) y cuando FCM renueva el token.
 * Al tocarla entrega también su `data` (tipo e id) para que la app abra el sitio correcto, incluso si estaba cerrada.
 */
export function listenPush(userId: string, onEvent: (tap?: { tipo?: string; id?: string }) => void) {
  if (!pushSupported()) return () => {};
  const handleTap = (r: Notifications.NotificationResponse | null) => {
    if (!r || r.notification.request.identifier === lastTapId) return;
    lastTapId = r.notification.request.identifier;
    const d = (r.notification.request.content.data ?? {}) as { tipo?: string; id?: string };
    onEvent({ tipo: d.tipo, id: d.id });
  };
  const a = Notifications.addNotificationReceivedListener(() => onEvent());
  const b = Notifications.addNotificationResponseReceivedListener(handleTap);
  void Notifications.getLastNotificationResponseAsync().then(handleTap).catch(() => {});
  const c = Notifications.addPushTokenListener((t) => {
    if (Platform.OS === 'android' && typeof t.data === 'string') void saveToken(userId, t.data);
  });
  return () => {
    a.remove();
    b.remove();
    c.remove();
  };
}
