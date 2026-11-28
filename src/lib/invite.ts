import { Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/** Mensaje de invitación listo para enviar por WhatsApp o copiar. */
export const inviteText = (congName: string, code: string) =>
  `Te invito a ${congName} en Congrega, la app de nuestra congregación. Descárgala, toca "Unirme" e ingresa con el código ${code}. Un líder aprobará tu acceso.`;

/** Abre WhatsApp con la invitación escrita; la persona elige a quién enviarla. */
export function inviteWhatsApp(congName: string, code: string) {
  void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(inviteText(congName, code))}`);
}

export const copyCode = (code: string) => Clipboard.setStringAsync(code);
