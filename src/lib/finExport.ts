import { Share } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { dayLabel, money } from './finFormat';

/** Una celda CSV: entre comillas y sin que una hoja de cálculo la tome por fórmula. */
const cell = (v: string | number | null | undefined) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export const toCsv = (head: string[], rows: (string | number | null | undefined)[][]) => '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'reporte';

/** Guarda el CSV y abre el menú de compartir del teléfono. Devuelve false si no se puede compartir. */
export async function shareCsv(name: string, csv: string): Promise<boolean> {
  const file = new File(Paths.cache, `${slug(name)}.csv`);
  if (file.exists) file.delete();
  file.create();
  file.write(csv);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: name, UTI: 'public.comma-separated-values-text' });
  return true;
}

export const movementsCsv = (
  rows: { fecha: string; tipo: string; categoria: string; descripcion: string | null; monto: number; anulado_en: string | null; anulado_motivo: string | null }[],
) =>
  toCsv(
    ['Fecha', 'Tipo', 'Categoría', 'Detalle', 'Monto', 'Estado', 'Motivo de anulación'],
    rows.map((m) => [
      m.fecha,
      m.tipo === 'gasto' ? 'Gasto' : m.tipo === 'saldo_inicial' ? 'Saldo inicial' : 'Ingreso',
      m.categoria,
      m.descripcion,
      m.monto.toFixed(2),
      m.anulado_en ? 'Anulado' : 'Vigente',
      m.anulado_motivo,
    ]),
  );

export const aportesCsv = (rows: { fecha: string; nombre: string; monto: number; nota: string | null; anulado_en: string | null; anulado_motivo: string | null }[]) =>
  toCsv(
    ['Fecha', 'Aportante', 'Monto', 'Nota', 'Estado', 'Motivo de anulación'],
    rows.map((a) => [a.fecha, a.nombre, a.monto.toFixed(2), a.nota, a.anulado_en ? 'Anulado' : 'Vigente', a.anulado_motivo]),
  );

/** Recibo en texto de un aporte, listo para enviar por WhatsApp u otra app. */
export function shareReceipt(o: {
  congregation: string;
  project: string;
  person: string;
  amount: number;
  date: string;
  total: number;
  raised: number;
  goal: number;
  currency: string;
}) {
  const left = Math.max(0, o.goal - o.raised);
  const message = [
    `🧾 Recibo de aporte — ${o.congregation}`,
    '',
    `Proyecto: ${o.project}`,
    `Aportante: ${o.person}`,
    `Monto: ${money(o.amount, o.currency)}`,
    `Fecha: ${dayLabel(o.date)}`,
    '',
    `Total aportado por ti a este proyecto: ${money(o.total, o.currency)}`,
    left > 0 ? `Avance del proyecto: faltan ${money(left, o.currency)} para la meta.` : '¡La meta del proyecto está cumplida!',
    '',
    '¡Dios te bendiga por tu generosidad!',
  ].join('\n');
  return Share.share({ message });
}
