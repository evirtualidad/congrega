export type Role = 'admin' | 'leader' | 'member';
export type UserStatus = 'pending' | 'active' | 'rejected' | 'suspended' | 'removed';

export interface Congregation {
  id: string;
  name: string;
  city: string;
  code: string;
  plan: 'free' | 'premium';
  planExpiresAt?: number; // vencimiento del premium (ms); sin valor = no vence
  trial?: boolean; // prueba de 14 días (todavía sin suscripción pagada)
  blocked?: boolean; // sin suscripción vigente (prueba o pago vencidos): la app queda bloqueada
  pack?: { key: string; name: string; max: number | null; price: number }; // paquete (Vela, Antorcha, Faro, Sol)
  limits: { members: number; announcements: number; prayers: number };
}

export interface User {
  id: string;
  congregationId: string;
  name: string;
  phone: string;
  role: Role;
  status: UserStatus;
  createdAt: number;
}

export type ImageRef =
  | { kind: 'art'; variant: number; tone: number }
  /** path = ruta en Storage (imagen ya subida); sin path = archivo local por subir. */
  | { kind: 'uri'; uri: string; path?: string };

export interface Announcement {
  id: string;
  congregationId: string;
  authorId: string;
  title: string;
  body: string;
  images: ImageRef[];
  status: 'draft' | 'published';
  createdAt: number;
  /** Duración elegida en días; null = permanente. En borrador cuenta desde que se publica. */
  durationDays: number | null;
  publishedAt: number | null;
  /** null = no caduca. */
  expiresAt: number | null;
  /** Borrado (a mano o por caducidad). Se conserva para que el cupo mensual no se "devuelva". */
  deleted?: boolean;
  /** Conteos y estado propio (el servidor ya no envía la lista de personas). */
  likeCount: number;
  readCount: number;
  iLiked: boolean;
  iRead: boolean;
  /** Comunicado urgente: notificación prioritaria y aviso destacado. Solo lo publica un administrador. */
  urgent: boolean;
  /** Momento en que el administrador lo fijó; null = no está fijado. */
  pinnedAt: number | null;
  /** Grupo o ministerio al que pertenece; null = para toda la congregación. */
  groupId?: string | null;
}

export interface Prayer {
  id: string;
  congregationId: string;
  authorId: string;
  title: string;
  body: string;
  anonymous: boolean;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  /** Siempre tiene límite (máx. 30 días); cuenta desde que se aprueba. */
  durationDays: number;
  approvedAt: number | null;
  expiresAt: number | null;
  deleted?: boolean;
  /** Cuántos están orando y si yo lo estoy (la lista de quién ora no se expone). */
  prayingCount: number;
  iPray: boolean;
  /** Momento en que el administrador la fijó; null = no está fijada. */
  pinnedAt: number | null;
  /** Cuándo se marcó como respondida (null = sigue en oración) y el testimonio opcional de quien la escribió. */
  answeredAt: number | null;
  testimony: string;
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrador',
  leader: 'Líder',
  member: 'Miembro',
};

export const FREE_LIMITS = { members: 25, announcements: 5, prayers: 10 };

export const DAY = 86_400_000;

export interface DurationOption {
  label: string;
  days: number | null;
}
export const ANNOUNCEMENT_DURATIONS: DurationOption[] = [
  { label: '1 día', days: 1 },
  { label: '3 días', days: 3 },
  { label: '1 semana', days: 7 },
  { label: '2 semanas', days: 14 },
  { label: '1 mes', days: 30 },
  { label: 'Permanente', days: null },
];
export const PRAYER_DURATIONS: DurationOption[] = [
  { label: '3 días', days: 3 },
  { label: '1 semana', days: 7 },
  { label: '2 semanas', days: 14 },
  { label: '1 mes', days: 30 },
];
export const DEFAULT_ANNOUNCEMENT_DAYS = 7;
export const DEFAULT_PRAYER_DAYS = 7;

export type ReportReason = 'offensive' | 'harassment' | 'false' | 'other';
export const REPORT_REASONS: { key: ReportReason; label: string; db: string }[] = [
  { key: 'offensive', label: 'Contenido ofensivo', db: 'ofensivo' },
  { key: 'harassment', label: 'Acoso o falta de respeto', db: 'acoso' },
  { key: 'false', label: 'Información falsa o spam', db: 'falso' },
  { key: 'other', label: 'Otro motivo', db: 'otro' },
];
export interface Report {
  id: string;
  kind: 'announcement' | 'prayer';
  contentId: string;
  reason: ReportReason;
  createdAt: number;
}

/** Evento del calendario (se llama CalEvent para no chocar con el Event del DOM). */
export interface CalEvent {
  id: string;
  congregationId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  place: string;
  startsAt: number;
  /** null = sin hora de fin; se considera en curso unas 3 h después del inicio. */
  endsAt: number | null;
  /** Cuántos confirmaron "Asistiré" y si yo lo hice. */
  going: number;
  iGo: boolean;
  /** Adjuntos: solo se ven al abrir el evento (la tarjeta dice cuántos hay). */
  images: ImageRef[];
  groupId?: string | null;
  deleted?: boolean;
}

/** Un evento sigue "en curso" hasta su hora de fin, o 3 h después del inicio si no tiene. */
export const eventEnd = (e: Pick<CalEvent, 'startsAt' | 'endsAt'>) => e.endsAt ?? e.startsAt + 3 * 3_600_000;

/** Horario fijo que se repite cada semana (un culto, una reunión de oración). */
export interface WeeklyEvent {
  id: string;
  congregationId: string;
  authorId: string;
  title: string;
  body: string;
  place: string;
  /** 0 = domingo … 6 = sábado. */
  weekday: number;
  /** Minutos desde las 00:00 (hora local). */
  startMin: number;
  endMin: number | null;
  groupId?: string | null;
  deleted?: boolean;
}

/** La próxima vez que ocurre (o la que está en curso). Una reunión sin hora de fin se considera en curso 3 h. */
export function nextOccurrence(w: Pick<WeeklyEvent, 'weekday' | 'startMin' | 'endMin'>, now = Date.now()): { start: number; end: number } {
  const t = new Date(now);
  for (let add = 0; add < 8; add++) {
    const day = new Date(t.getFullYear(), t.getMonth(), t.getDate() + add);
    if (day.getDay() !== w.weekday) continue;
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, w.startMin).getTime();
    const end = w.endMin != null ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, w.endMin).getTime() : start + 3 * 3_600_000;
    if (end > now) return { start, end };
  }
  return { start: now, end: now };
}

/** Grupo o ministerio (jóvenes, alabanza, célula…). Su contenido solo lo ven sus integrantes y el administrador. */
export interface GroupMember {
  userId: string;
  /** Líder del grupo: puede publicar y agregar o quitar integrantes. */
  leader: boolean;
  /** Cargos que tiene en el grupo (baterista, sonido…). */
  roleIds: string[];
}
/** Cargo propio de un grupo; lo crea el administrador o el líder del grupo. */
export interface GroupRole {
  id: string;
  groupId: string;
  name: string;
}
export interface Group {
  id: string;
  congregationId: string;
  name: string;
  description: string;
  /** Índice del color (0-5) de la paleta de tintes. */
  color: number;
  members: GroupMember[];
  roles: GroupRole[];
}
