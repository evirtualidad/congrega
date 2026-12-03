export const CURRENCIES = ['HNL', 'USD', 'GTQ', 'MXN', 'CRC', 'COP', 'EUR'];
export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const fromYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};
export const monthKey = (s: string) => s.slice(0, 7);
export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es', {
    month: 'long',
    year: 'numeric',
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const shiftMonth = (key: string, d: number) => {
  const [y, m] = key.split('-').map(Number);
  const n = new Date(y, m - 1 + d, 1);
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
};
export const dayLabel = (s: string) => {
  const t = new Date(fromYmd(s)).toLocaleDateString('es', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const money = (n: number, cur: string) => {
  try {
    return new Intl.NumberFormat('es', {
      style: 'currency',
      currency: cur,
    }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
};
/** "3,000.50" o "3000,50" → 3000.5 */
export const parseAmount = (v: string) => {
  let s = v.trim().replace(/\s/g, '');
  if (/,\d{1,2}$/.test(s) && !s.includes('.')) s = s.replace(',', '.');
  s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
export const errText = (e: any) => {
  const m = String(e?.message ?? '');
  if (/network|fetch|timeout/i.test(m)) return 'No pudimos conectar. Revisa tu internet e intenta de nuevo.';
  if (/violates|function|syntax|relation|column/i.test(m) || !m) return 'Algo salió mal. Intenta de nuevo.';
  return m;
};
