import { Linking } from 'react-native';

/** Número de WhatsApp (solo dígitos, con código de país) que recibe las solicitudes de cambio de paquete.
 *  Honduras (504). */
export const SOPORTE_WHATSAPP = '50433952666';

export type Pack = { clave: string; nombre: string; miembros_max: number | null; precio_usd: number };

export const packLimit = (p: Pack) => (p.miembros_max ? `Hasta ${p.miembros_max} miembros` : 'Más de 400 miembros');
export const packPrice = (p: Pack) => (p.miembros_max ? `US$ ${p.precio_usd}` : `Desde US$ ${p.precio_usd}`);

export type Period = 1 | 6 | 12;
export const PERIODS: { m: Period; label: string; paid: number; note: string }[] = [
  { m: 1, label: '1 mes', paid: 1, note: '' },
  { m: 6, label: '6 meses', paid: 5, note: '1 gratis' },
  { m: 12, label: '12 meses', paid: 10, note: '2 gratis' },
];
export const periodTotal = (p: Pack, per: Period) => p.precio_usd * (PERIODS.find((x) => x.m === per)?.paid ?? 1);

/** Abre WhatsApp con la solicitud de cambio de paquete ya escrita. */
export function requestPack(congName: string, code: string, adminName: string, current: string, wanted: Pack, per: Period) {
  const total = periodTotal(wanted, per);
  const text =
    `Hola, soy ${adminName}, administrador de ${congName} (código ${code}) en Congrega.\n` +
    `Quiero cambiar mi paquete de ${current} a ${wanted.nombre} (${packLimit(wanted).toLowerCase()}) por ${per === 1 ? '1 mes' : per + ' meses'}: ` +
    `${wanted.miembros_max ? '' : 'desde '}US$ ${total}${per > 1 ? ` (${PERIODS.find((x) => x.m === per)!.note})` : ''}.\n` +
    `¿Me envías el enlace de pago?`;
  void Linking.openURL(`https://wa.me/${SOPORTE_WHATSAPP}?text=${encodeURIComponent(text)}`);
}
