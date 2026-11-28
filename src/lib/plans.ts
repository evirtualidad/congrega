import { Linking } from 'react-native';

/** Número de WhatsApp (solo dígitos, con código de país) que recibe las solicitudes de cambio de paquete.
 *  Vacío = WhatsApp deja elegir el contacto. */
export const SOPORTE_WHATSAPP = '';

export type Pack = { clave: string; nombre: string; miembros_max: number | null; precio_usd: number };

export const packLimit = (p: Pack) => (p.miembros_max ? `Hasta ${p.miembros_max} miembros` : 'Más de 400 miembros');
export const packPrice = (p: Pack) => (p.miembros_max ? `US$ ${p.precio_usd}` : `Desde US$ ${p.precio_usd}`);

/** Abre WhatsApp con la solicitud de cambio de paquete ya escrita. */
export function requestPack(congName: string, code: string, adminName: string, current: string, wanted: Pack) {
  const text =
    `Hola, soy ${adminName}, administrador de ${congName} (código ${code}) en Congrega.\n` +
    `Quiero cambiar mi paquete de ${current} a ${wanted.nombre} (${packLimit(wanted).toLowerCase()}, ${packPrice(wanted)} al mes).\n` +
    `¿Me envías el enlace de pago?`;
  void Linking.openURL(`https://wa.me/${SOPORTE_WHATSAPP}?text=${encodeURIComponent(text)}`);
}
