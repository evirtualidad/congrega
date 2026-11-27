export function timeAgo(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  return new Date(ts).toLocaleDateString('es', { day: 'numeric', month: 'short' });
}

export const firstName = (name: string) => name.split(' ')[0];

/** Texto y urgencia del tiempo que le queda a un comunicado o petición. */
export function expiryInfo(expiresAt: number | null, now = Date.now()): { label: string; soon: boolean; permanent: boolean } {
  if (expiresAt == null) return { label: 'Permanente', soon: false, permanent: true };
  const ms = expiresAt - now;
  const h = Math.ceil(ms / 3_600_000);
  if (ms <= 0) return { label: 'Venciendo', soon: true, permanent: false };
  if (h < 1) return { label: 'Se elimina en minutos', soon: true, permanent: false };
  if (h < 24) return { label: `Se elimina en ${h} h`, soon: true, permanent: false };
  const d = Math.ceil(h / 24);
  return { label: d === 1 ? 'Se elimina mañana' : `Se elimina en ${d} días`, soon: false, permanent: false };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtTime = (ts: number) => new Date(ts).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' });
export const fmtDayLong = (ts: number) => cap(new Date(ts).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }));
export const fmtMonthYear = (y: number, m: number) => cap(new Date(y, m, 1).toLocaleDateString('es', { month: 'long', year: 'numeric' }));
export const monthShort = (ts: number) => new Date(ts).toLocaleDateString('es', { month: 'short' }).replace('.', '').toUpperCase();
const startOfDay = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** "Hoy", "Mañana" o el día de la semana y la fecha. */
export function eventDayLabel(ts: number, now = Date.now()): string {
  const diff = Math.round((startOfDay(ts) - startOfDay(now)) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  return fmtDayLong(ts);
}
export const sameDay = (a: number, b: number) => startOfDay(a) === startOfDay(b);
export { startOfDay };

export const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
/** Minutos desde las 00:00 → "10:00 a. m." */
export const fmtMinutes = (min: number) => fmtTime(new Date(2000, 0, 1, 0, min).getTime());
