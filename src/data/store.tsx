import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BUCKET, publicUrl, supabase } from '../lib/supabase';
import { clearPush, listenPush, registerForPush } from '../lib/push';
import {
  Announcement,
  Congregation,
  DAY,
  FREE_LIMITS,
  ImageRef,
  Prayer,
  CalEvent,
  WeeklyEvent,
  Group,
  eventEnd,
  nextOccurrence,
  REPORT_REASONS,
  Report,
  ReportReason,
  Role,
  User,
  UserStatus,
} from './types';

/**
 * Capa de datos de Congrega sobre Supabase. No hay datos locales: todo viene de la base y se protege con RLS.
 * Las reglas de permisos de la UI (canManageAnn, etc.) son solo comodidad; la verdad está en las políticas
 * y triggers de la base (ver supabase/schema.sql).
 */

type Result = { ok: boolean; error?: string };
export type ToastData = { id: number; kind: 'push' | 'success' | 'error'; title?: string; message: string };
export type SheetKind = null | 'password' | 'announcement' | 'prayer' | 'member' | 'event' | 'weekly' | 'group' | 'groupMembers' | 'groupRoles' | 'memberRoles';

export type DialogData = {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  /** Solo informativo (un botón "Entendido"). */
  info?: boolean;
  /** Texto destacado y seleccionable (p. ej. una contraseña temporal). */
  code?: string;
  /** Botones extra encima del principal (no cierran el cuadro). */
  actions?: { label: string; icon?: string; variant?: 'soft' | 'success' | 'ghost'; onPress: () => void }[];
  onConfirm: () => void;
};
export type MenuItem = { label: string; icon: string; danger?: boolean; onPress: () => void };
export type MenuData = { title?: string; items: MenuItem[] };
export type ViewerData = { images: ImageRef[]; index: number };
export interface FinConfig {
  currency: string;
  membersSee: boolean;
  closedUntil: string | null;
}
export interface FinProject {
  id: string;
  name: string;
  description: string;
  goal: number;
  deadline: string | null;
  closed: boolean;
  raised: number;
  mine: number;
  managerId: string | null;
  managerName: string;
  count: number;
}
export type AnnInput = { title: string; body: string; images: ImageRef[]; durationDays: number | null; groupId?: string | null; urgent?: boolean };
export type GroupInput = { name: string; description: string; color: number };
export type EventInput = { title: string; body: string; place: string; startsAt: number; endsAt: number | null; images: ImageRef[]; groupId?: string | null };
export type WeeklyInput = { title: string; body: string; place: string; weekday: number; startMin: number; endMin: number | null; groupId?: string | null };
/** Qué contenido está abierto en la vista de detalle. */
export type DetailTarget = { kind: 'announcement' | 'event' | 'prayer'; id: string } | null;
export type PrayerInput = { title: string; body: string; anonymous: boolean; durationDays: number };

/* ───────── Mapeo base de datos (español) ↔ app ───────── */

const ROLE_IN: Record<string, Role> = { admin: 'admin', lider: 'leader', miembro: 'member' };
const ROLE_OUT: Record<Role, string> = { admin: 'admin', leader: 'lider', member: 'miembro' };
const STATUS_IN: Record<string, UserStatus> = {
  pendiente: 'pending', activo: 'active', rechazado: 'rejected', suspendido: 'suspended', eliminado: 'removed',
};
const ts = (s: string | null | undefined) => (s ? Date.parse(s) : null);
const onlyDigits = (s: string) => s.replace(/\D/g, '');
const first = (name: string) => name.split(' ')[0];
const syntheticEmail = (phone: string, code: string) => `${phone}.${code}@congrega.app`.toLowerCase();
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/* eslint-disable @typescript-eslint/no-explicit-any */
const toUser = (r: any): User => ({
  id: r.id,
  congregationId: r.congregacion_id,
  name: r.nombre,
  phone: r.telefono ?? '', // solo líderes y administradores ven los teléfonos de otros
  role: ROLE_IN[r.rol] ?? 'member',
  status: STATUS_IN[r.estado] ?? 'pending',
  createdAt: ts(r.creado_en) ?? Date.now(),
});
const toAnn = (r: any, s?: any): Announcement => ({
  id: r.id,
  congregationId: r.congregacion_id,
  authorId: r.autor_id,
  title: r.titulo,
  body: r.texto,
  images: (r.imagenes ?? []).map((p: string): ImageRef => ({ kind: 'uri', uri: publicUrl(p), path: p })),
  status: r.estado === 'publicado' ? 'published' : 'draft',
  createdAt: ts(r.creado_en) ?? Date.now(),
  durationDays: r.duracion_dias,
  publishedAt: ts(r.publicado_en),
  expiresAt: ts(r.expira_en),
  likeCount: s?.likes ?? 0,
  readCount: s?.lecturas ?? 0,
  iLiked: !!s?.yo_like,
  iRead: !!s?.yo_leido,
  pinnedAt: ts(r.fijado_en),
  urgent: !!r.urgente,
  groupId: r.grupo_id ?? null,
});
/** Últimos comunicados (+ los fijados antiguos) con sus conteos; evita traer la lista de quién leyó o dio me gusta. */
async function loadAnns(): Promise<Announcement[] | null> {
  const [recent, pinned] = await Promise.all([
    supabase.from('comunicados').select('*').order('creado_en', { ascending: false }).limit(100),
    supabase.from('comunicados').select('*').not('fijado_en', 'is', null),
  ]);
  if (recent.error || !recent.data) return null;
  const map = new Map<string, any>();
  for (const r of [...(pinned.data ?? []), ...recent.data]) map.set(r.id, r);
  const rows = [...map.values()].sort((a, b) => (a.creado_en < b.creado_en ? 1 : -1));
  if (!rows.length) return [];
  const { data: st } = await supabase.rpc('comunicado_stats', { p_ids: rows.map((r) => r.id) });
  const byId = new Map<string, any>((st ?? []).map((s: any) => [s.id, s]));
  return rows.map((r) => toAnn(r, byId.get(r.id)));
}
const PRAYER_STATUS: Record<string, Prayer['status']> = { pendiente: 'pending', publicado: 'approved', rechazado: 'rejected' };
const toPrayer = (r: any, extra?: { count: number; iPray: boolean }): Prayer => ({
  id: r.id,
  congregationId: r.congregacion_id,
  authorId: r.autor_id ?? '',
  title: r.titulo,
  body: r.descripcion,
  anonymous: r.anonima,
  status: PRAYER_STATUS[r.estado] ?? 'pending',
  createdAt: ts(r.creada_en) ?? Date.now(),
  durationDays: r.duracion_dias,
  approvedAt: ts(r.aprobada_en),
  expiresAt: ts(r.expira_en),
  prayingCount: extra?.count ?? 0,
  iPray: extra?.iPray ?? false,
  pinnedAt: ts(r.fijado_en),
  answeredAt: ts(r.respondida_en),
  testimony: r.testimonio ?? '',
});

const toEvent = (r: any): CalEvent => ({
  id: r.id,
  congregationId: r.congregacion_id,
  authorId: r.autor_id,
  authorName: r.autor_nombre ?? '',
  title: r.titulo,
  body: r.descripcion ?? '',
  place: r.lugar ?? '',
  startsAt: ts(r.inicia_en) ?? Date.now(),
  endsAt: ts(r.termina_en),
  going: r.confirmados ?? 0,
  iGo: !!r.yo_voy,
  images: (r.imagenes ?? []).map((p: string): ImageRef => ({ kind: 'uri', uri: publicUrl(p), path: p })),
  groupId: r.grupo_id ?? null,
});

const toWeekly = (r: any): WeeklyEvent => ({
  id: r.id,
  congregationId: r.congregacion_id,
  authorId: r.autor_id,
  title: r.titulo,
  body: r.descripcion ?? '',
  place: r.lugar ?? '',
  weekday: r.dia_semana,
  startMin: r.inicio_min,
  endMin: r.fin_min ?? null,
  groupId: r.grupo_id ?? null,
});

const toGroup = (r: any, members: any[], roles: any[], assigned: any[]): Group => ({
  id: r.id,
  congregationId: r.congregacion_id,
  name: r.nombre,
  description: r.descripcion ?? '',
  color: r.color ?? 0,
  members: members
    .filter((m) => m.grupo_id === r.id)
    .map((m) => ({ userId: m.usuario_id, leader: !!m.es_lider, roleIds: assigned.filter((a) => a.grupo_id === r.id && a.usuario_id === m.usuario_id).map((a) => a.cargo_id) })),
  roles: roles.filter((x) => x.grupo_id === r.id).map((x) => ({ id: x.id, groupId: x.grupo_id, name: x.nombre })),
});

const toReport = (r: any): Report => ({
  id: r.id,
  kind: r.tipo === 'comunicado' ? 'announcement' : 'prayer',
  contentId: r.contenido_id,
  reason: REPORT_REASONS.find((x) => x.db === r.motivo)?.key ?? 'other',
  createdAt: new Date(r.creado_en).getTime(),
});

/** Convierte cualquier error en un mensaje corto y útil para la persona. */
/** Copia local de lo último que se vio, para poder leer la app sin internet (solo lectura). */
const CACHE_KEY = 'congrega.cache.v1';
interface Snapshot {
  uid: string;
  savedAt: number;
  me: User;
  cong: Congregation | null;
  users: User[];
  anns: Announcement[];
  prayers: Prayer[];
  events: CalEvent[];
  weekly: WeeklyEvent[];
  groups: Group[];
  blocked: string[];
  usage: typeof EMPTY_USAGE;
}
async function readSnapshot(): Promise<Snapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}

function msg(e: unknown): string {
  const m = String((e as any)?.message ?? e ?? '');
  if (/Límite del plan gratis[^\n]*/.test(m)) return (m.match(/Límite del plan gratis[^\n"]*/) as RegExpMatchArray)[0].replace('Límite del plan gratis:', 'Llegaste al límite del plan gratis:') + '.';
  if (/modo solo lectura/.test(m)) return 'Tu congregación está en modo solo lectura: el plan Premium venció. El administrador debe renovar el plan.';
  if (/row-level security|permission denied|No tienes permiso|No puedes/i.test(m)) return /No puedes[^\n"]*/.test(m) ? (m.match(/No puedes[^\n"]*/) as RegExpMatchArray)[0] + '.' : 'No tienes permiso para hacer esto.';
  const custom = m.match(/(Solo el administrador[^\n"]*|Para liderar un grupo[^\n"]*|Esa persona no está[^\n"]*|Ese cargo ya existe[^\n"]*|Un grupo puede tener[^\n"]*|Esa persona no es integrante[^\n"]*|No administras ese grupo|Grupo no encontrado|El grupo no se puede cambiar)/);
  if (custom) return custom[0].replace(/\.?$/, '.');
  if (/network|fetch|Failed to fetch|timeout/i.test(m)) return 'No pudimos conectar. Revisa tu internet e intenta de nuevo.';
  return 'Algo salió mal. Intenta de nuevo.';
}

async function adminCall(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; password?: string }> {
  const { data, error } = await supabase.functions.invoke('admin-miembros', { body });
  if (error) {
    let m = 'No pudimos completar la acción. Intenta de nuevo.';
    try {
      const j = await (error as any).context?.json?.();
      if (j?.error) m = j.error;
    } catch {
      /* respuesta sin cuerpo */
    }
    return { ok: false, error: m };
  }
  return data?.ok ? { ok: true, password: data.password } : { ok: false, error: data?.error ?? 'No pudimos completar la acción.' };
}

async function uploadLocal(congId: string, annId: string, images: ImageRef[]): Promise<string[]> {
  const paths: string[] = [];
  let n = 0;
  for (const img of images) {
    if (img.kind !== 'uri') continue;
    if (img.path) {
      paths.push(img.path);
      continue;
    }
    const buf = await (await fetch(img.uri)).arrayBuffer();
    const path = `${congId}/${annId}/${Date.now()}-${n++}.jpg`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, buf, { contentType: 'image/jpeg' });
    if (error) {
      if (paths.length) await supabase.storage.from(BUCKET).remove(paths.filter((p) => p.includes(annId)));
      throw error;
    }
    paths.push(path);
  }
  return paths;
}
const removeFiles = (paths: string[]) => (paths.length ? supabase.storage.from(BUCKET).remove(paths).catch(() => {}) : Promise.resolve());

/** Los fijados van primero (el último en fijarse arriba); el resto conserva su orden. */
/** Un comunicado urgente se mantiene arriba durante 24 h desde que se publica. */
const isHot = (a: { urgent: boolean; publishedAt: number | null; createdAt: number }, now: number) => a.urgent && now - (a.publishedAt ?? a.createdAt) < 86_400_000;
const urgentFirst = (a: Announcement, b: Announcement, now: number) => (isHot(b, now) ? 1 : 0) - (isHot(a, now) ? 1 : 0);
const pinFirst = (a: { pinnedAt: number | null }, b: { pinnedAt: number | null }) =>
  (b.pinnedAt != null ? 1 : 0) - (a.pinnedAt != null ? 1 : 0) || (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0);

const alive = (x: { deleted?: boolean; expiresAt: number | null }, now: number) =>
  !x.deleted && (x.expiresAt == null || x.expiresAt > now);

type AppCtx = {
  ready: boolean;
  loaded: boolean;
  // sesión
  me: User | null;
  cong: Congregation | null;
  joining: Congregation | null;
  isMod: boolean;
  isAdmin: boolean;
  /** Sin conexión: momento (ms) de la última vez que se sincronizó lo que se ve; null = en línea. Solo lectura. */
  offlineSince: number | null;
  /** Finanzas: configuración (null = aún no se activa), quiénes son tesoreros y qué puede hacer esta persona. */
  finCfg: FinConfig | null;
  finProjects: FinProject[];
  treasurerIds: string[];
  canFinance: boolean;
  showFinance: boolean;
  checkCode: (code: string) => Promise<Result>;
  leaveCode: () => void;
  login: (phone: string, password: string) => Promise<Result>;
  register: (name: string, phone: string, password: string) => Promise<Result>;
  logout: () => void;
  refresh: () => Promise<void>;
  // datos
  now: number;
  users: User[];
  members: User[];
  published: Announcement[];
  drafts: Announcement[];
  prayersApproved: Prayer[];
  prayersPending: Prayer[];
  myPrayers: Prayer[];
  pendingUsers: User[];
  eventsUpcoming: CalEvent[];
  /** Horarios fijos que se repiten cada semana, ordenados por cuál ocurre primero. */
  eventsWeekly: WeeklyEvent[];
  eventsPast: CalEvent[];
  usage: { members: number; announcements: number; prayers: number; limits: typeof FREE_LIMITS };
  authorOf: (id: string) => User | undefined;
  findAnnouncement: (id: string) => Announcement | undefined;
  findPrayer: (id: string) => Prayer | undefined;
  findEvent: (id: string) => CalEvent | undefined;
  findWeekly: (id: string) => WeeklyEvent | undefined;
  /** Grupos y ministerios que puedo ver (los míos; el administrador ve todos). */
  groups: Group[];
  findGroup: (id: string) => Group | undefined;
  /** ¿Puedo publicar y manejar integrantes en este grupo? (administrador o líder del grupo) */
  canLeadGroup: (g: Group) => boolean;
  createGroup: (i: GroupInput) => Promise<Result & { id?: string }>;
  updateGroup: (id: string, i: GroupInput) => Promise<Result>;
  deleteGroup: (id: string) => void;
  addToGroup: (groupId: string, userIds: string[]) => Promise<Result>;
  removeFromGroup: (groupId: string, userId: string) => void;
  setGroupLeader: (groupId: string, userId: string, leader: boolean) => void;
  createGroupRole: (groupId: string, name: string) => Promise<Result>;
  deleteGroupRole: (groupId: string, roleId: string) => void;
  setMemberRole: (groupId: string, userId: string, roleId: string, on: boolean) => void;
  /** Grupo con el que se abrió la hoja de publicar (para que el contenido nazca dentro del grupo). */
  sheetGroupId: string | null;
  canManageWeekly: (w: WeeklyEvent) => boolean;
  detail: DetailTarget;
  openDetail: (kind: 'announcement' | 'event' | 'prayer', id: string) => void;
  closeDetail: () => void;
  canManageEvent: (e: CalEvent) => boolean;
  findUser: (id: string) => User | undefined;
  // permisos (la base los vuelve a verificar)
  canManageAnn: (a: Announcement) => boolean;
  canEditPrayer: (p: Prayer) => boolean;
  canDeletePrayer: (p: Prayer) => boolean;
  // comunicados
  toggleLike: (id: string) => void;
  toggleRead: (id: string) => void;
  createAnnouncement: (i: AnnInput, publish: boolean) => Promise<Result>;
  updateAnnouncement: (id: string, i: AnnInput, publish?: boolean) => Promise<Result>;
  publishDraft: (id: string) => Promise<Result>;
  discardDraft: (id: string) => void;
  deleteAnnouncement: (id: string) => void;
  // peticiones
  createPrayer: (i: PrayerInput) => Promise<Result>;
  updatePrayer: (id: string, i: PrayerInput) => Promise<Result>;
  moderatePrayer: (id: string, approve: boolean) => void;
  deletePrayer: (id: string) => void;
  togglePraying: (id: string) => void;
  /** Marca una petición publicada como respondida (o la devuelve a "en oración"). El testimonio solo lo escribe su autor. */
  answerPrayer: (id: string, answered: boolean, testimony?: string) => Promise<Result>;
  canAnswerPrayer: (p: Prayer) => boolean;
  /** Solo el administrador: fija o quita el fijado de un comunicado publicado o una petición aprobada. */
  togglePin: (kind: 'announcement' | 'prayer', id: string) => void;
  // eventos
  createEvent: (i: EventInput) => Promise<Result>;
  updateEvent: (id: string, i: EventInput) => Promise<Result>;
  deleteEvent: (id: string) => void;
  createWeekly: (i: WeeklyInput) => Promise<Result>;
  updateWeekly: (id: string, i: WeeklyInput) => Promise<Result>;
  deleteWeekly: (id: string) => void;
  toggleGoing: (id: string) => void;
  /** Solo líderes y administradores: nombres de quienes confirmaron. */
  attendeesOf: (id: string) => Promise<string[]>;
  attendeeList: (id: string) => Promise<{ id: string; name: string }[]>;
  // miembros
  approveUser: (id: string, role: Role) => Promise<Result>;
  rejectUser: (id: string) => void;
  updateUser: (id: string, i: { name: string; phone: string; role: Role }) => Promise<Result>;
  resetPassword: (id: string) => Promise<string | null>;
  /** El administrador restableció su contraseña: debe crear una propia antes de usar la app. */
  mustChangePassword: boolean;
  changePassword: (password: string, current?: string) => Promise<Result>;
  setSuspended: (id: string, suspended: boolean) => Promise<Result>;
  removeUser: (id: string) => Promise<Result>;
  // reportes, bloqueos y cuenta
  blockedIds: string[];
  reports: Report[];
  reportCount: number;
  reportContent: (kind: 'announcement' | 'prayer', id: string, reason: ReportReason) => Promise<Result>;
  resolveReport: (id: string, remove: boolean) => void;
  blockUser: (id: string) => Promise<Result>;
  unblockUser: (id: string) => void;
  deleteAccount: () => Promise<Result>;
  // UI global
  toast: ToastData | null;
  showToast: (t: Omit<ToastData, 'id'>) => void;
  dismissToast: () => void;
  /** Notificación tocada que pide abrir algo (hoy: un grupo). La pantalla principal la consume y la limpia. */
  pushTap: { tipo: 'grupo'; id: string } | null;
  clearPushTap: () => void;
  sheet: SheetKind;
  sheetId: string | null;
  openSheet: (s: SheetKind, id?: string, groupId?: string | null) => void;
  dialog: DialogData | null;
  askConfirm: (d: DialogData) => void;
  closeDialog: () => void;
  menu: MenuData | null;
  openMenu: (m: MenuData) => void;
  closeMenu: () => void;
  viewer: ViewerData | null;
  openViewer: (images: ImageRef[], index: number) => void;
  closeViewer: () => void;
};

const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

const EMPTY_USAGE = { members: 0, announcements: 0, prayers: 0 };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false); // ya llegaron los datos de la congregación (evita mostrar «aún no hay…» mientras cargan)
  const [mustChange, setMustChange] = useState(false);
  const changedPw = useRef(new Set<string>()); // quienes ya cambiaron la clave en esta sesión (evita un valor viejo del token)
  const [me, setMe] = useState<User | null>(null);
  const [cong, setCong] = useState<Congregation | null>(null);
  const [joining, setJoining] = useState<Congregation | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [anns, setAnns] = useState<Announcement[]>([]);
  const [prayers, setPrayers] = useState<Prayer[]>([]);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [weekly, setWeekly] = useState<WeeklyEvent[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [sheetGroupId, setSheetGroupId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailTarget>(null);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [usageRaw, setUsageRaw] = useState(EMPTY_USAGE);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pushTap, setPushTap] = useState<{ tipo: 'grupo'; id: string } | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogData | null>(null);
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [viewer, setViewer] = useState<ViewerData | null>(null);
  const [now, setNow] = useState(Date.now());
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [finCfg, setFinCfg] = useState<FinConfig | null>(null);
  const [treasurerIds, setTreasurerIds] = useState<string[]>([]);
  const [finProjects, setFinProjects] = useState<FinProject[]>([]);

  const meRef = useRef<User | null>(null);
  meRef.current = me;

  const showToast: AppCtx['showToast'] = useCallback((t) => setToast({ ...t, id: Date.now() }), []);

  const clearSession = useCallback(() => {
    AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
    setOfflineSince(null);
    setFinCfg(null);
    setFinProjects([]);
    setTreasurerIds([]);
    setMustChange(false);
    setLoaded(false);
    setMe(null);
    setCong(null);
    setJoining(null);
    setUsers([]);
    setAnns([]);
    setPrayers([]);
    setEvents([]);
    setWeekly([]);
    setGroups([]);
    setSheetGroupId(null);
    setDetail(null);
    setBlockedIds([]);
    setReports([]);
    setUsageRaw(EMPTY_USAGE);
    setSheet(null);
    setSheetId(null);
    setDialog(null);
    setMenu(null);
    setViewer(null);
  }, []);

  /** Sin internet: muestra la última copia guardada (solo si es de esta misma persona). Devuelve si pudo. */
  const hydrate = useCallback(async (): Promise<boolean> => {
    const snap = await readSnapshot();
    if (!snap) return false;
    if (meRef.current) {
      if (meRef.current.id !== snap.uid) return false;
      setOfflineSince((s) => s ?? snap.savedAt);
      return true;
    }
    setMe(snap.me);
    setCong(snap.cong);
    setUsers(snap.users);
    setAnns(snap.anns);
    setPrayers(snap.prayers);
    setEvents(snap.events);
    setWeekly(snap.weekly);
    setGroups(snap.groups);
    setBlockedIds(snap.blocked);
    setUsageRaw(snap.usage);
    setLoaded(true);
    setOfflineSince(snap.savedAt);
    return true;
  }, []);

  /** Carga la sesión: perfil → congregación → (si está activo) todo el contenido. */
  const doRefresh = useCallback(async () => {
    try {
      const { data: sess, error: serr } = await supabase.auth.getSession();
      const uid = sess.session?.user.id;
      if (!uid && serr && !meRef.current) {
        // Sin internet al abrir y la sesión no se pudo renovar: se muestra la última copia guardada.
        if (await hydrate()) return;
      }
      setMustChange(!!(sess.session?.user.app_metadata as any)?.clave_temporal && !changedPw.current.has(sess.session!.user.id));
      if (!uid) {
        if (meRef.current) clearSession();
        return;
      }
      const { data: plist, error: perr } = await supabase.rpc('perfiles_visibles'); // sin fcm_token; teléfonos solo para líderes/admins
      const prow = (plist as any[] | null)?.find((x) => x.id === uid) ?? null;
      if (perr) {
        // sin conexión: se conserva lo que hay, o la última copia guardada si se acaba de abrir la app
        if (!(await hydrate())) setOfflineSince((s) => s ?? Date.now());
        return;
      }
      if (!prow) {
        await supabase.auth.signOut();
        clearSession();
        return;
      }
      const user = toUser(prow);
      if (user.status === 'suspended' || user.status === 'removed' || user.status === 'rejected') {
        await supabase.auth.signOut();
        clearSession();
        showToast({
          kind: 'error',
          message: user.status === 'rejected' ? 'Tu solicitud no fue aceptada. Habla con un líder de tu congregación.' : 'Tu acceso fue suspendido por el administrador.',
        });
        return;
      }
      const wasPending = meRef.current?.status === 'pending';
      const { data: ci } = await supabase.rpc('mi_congregacion_info');
      const c = (ci as any[] | null)?.[0];
      const congregation: Congregation | null = c
        ? {
            id: c.id, name: c.nombre, city: c.ciudad ?? '', code: c.codigo, plan: c.plan === 'premium' ? 'premium' : 'free',
            planExpiresAt: c.plan === 'premium' && c.plan_vence_en ? new Date(c.plan_vence_en).getTime() : undefined,
            trial: !!c.en_prueba,
            blocked: !!c.bloqueada,
            pack: c.paquete ? { key: c.paquete, name: c.paquete_nombre, max: c.paquete_max ?? null, price: Number(c.paquete_precio) } : undefined,
            limits: { members: c.limite_miembros, announcements: c.limite_comunicados, prayers: c.limite_peticiones },
          }
        : null;
      setMe(user);
      if (congregation) setCong(congregation);
      if (congregation?.blocked) return; // sin suscripción: no hay nada que cargar hasta que se renueve

      if (user.status !== 'active') return;
      if (wasPending) showToast({ kind: 'push', title: 'Congrega', message: `${congregation?.name ?? 'Tu congregación'} aprobó tu acceso. Ya puedes entrar.` });

      const [a, pv, pt, us, bl, rp, ev, wk, gr, gm, gc, ga, fc, ts_, fpv] = await Promise.all([
        loadAnns(),
        supabase.from('peticiones_publicas').select('*').eq('estado', 'publicado'),
        supabase.from('peticiones').select('*').order('creada_en', { ascending: false }).limit(200), // RLS: las propias y, si eres moderador, todas
        supabase.rpc('mi_uso'),
        supabase.from('bloqueos').select('bloqueado_id'),
        supabase.from('reportes').select('*').eq('estado', 'abierto'), // RLS: solo líderes y administradores
        supabase.from('eventos_vista').select('*').order('inicia_en', { ascending: true }),
        supabase.from('eventos_semanales').select('*'),
        supabase.from('grupos').select('*').order('nombre', { ascending: true }), // RLS: los míos (el admin ve todos)
        supabase.from('grupo_miembros').select('*'),
        supabase.from('grupo_cargos').select('*').order('nombre', { ascending: true }),
        supabase.from('grupo_miembro_cargos').select('*'),
        supabase.from('fin_config').select('*').maybeSingle(),
        supabase.from('tesoreros').select('usuario_id'),
        supabase.rpc('fin_proyectos_vista'),
      ]);
      if (!fc.error) setFinCfg(fc.data ? { currency: fc.data.moneda, membersSee: !!fc.data.miembros_ven_ofrendas, closedUntil: fc.data.cerrado_hasta ?? null } : null);
      if (!fpv.error)
        setFinProjects(
          ((fpv.data as any[]) ?? []).map((r) => ({
            id: r.id,
            name: r.nombre,
            description: r.descripcion ?? '',
            goal: Number(r.meta),
            deadline: r.fecha_limite ?? null,
            closed: !!r.cerrado,
            raised: Number(r.recaudado),
            mine: Number(r.mi_aporte),
            managerId: r.encargado_id ?? null,
            managerName: r.encargado_nombre ?? '',
            count: Number(r.aportes),
          })),
        );
      if (ts_.data) setTreasurerIds(ts_.data.map((r: any) => r.usuario_id));
      if (gr.data) setGroups(gr.data.map((r: any) => toGroup(r, gm.data ?? [], gc.data ?? [], ga.data ?? [])));
      if (ev.data) setEvents(ev.data.map(toEvent));
      if (wk.data) setWeekly(wk.data.map(toWeekly));
      if (bl.data) setBlockedIds(bl.data.map((r: any) => r.bloqueado_id));
      if (rp.data) setReports(rp.data.map(toReport));
      if (plist) setUsers((plist as any[]).map(toUser));
      if (a) setAnns(a);
      setLoaded(true);
      if (pv.data || pt.data) {
        const map = new Map<string, Prayer>();
        for (const r of pv.data ?? []) map.set(r.id, toPrayer(r, { count: r.oraciones, iPray: r.yo_oro }));
        for (const r of pt.data ?? []) {
          const prev = map.get(r.id);
          map.set(r.id, toPrayer(r, prev ? { count: prev.prayingCount, iPray: prev.iPray } : undefined));
        }
        setPrayers([...map.values()]);
      }
      const row = (us.data as any[] | null)?.[0];
      if (row) setUsageRaw({ members: row.miembros, announcements: row.comunicados, prayers: row.peticiones });
      setOfflineSince(null);
      if (a && gr.data && ev.data) {
        const prayerList: Prayer[] = [];
        const pm = new Map<string, Prayer>();
        for (const r of pv.data ?? []) pm.set(r.id, toPrayer(r, { count: r.oraciones, iPray: r.yo_oro }));
        for (const r of pt.data ?? []) {
          const prev = pm.get(r.id);
          pm.set(r.id, toPrayer(r, prev ? { count: prev.prayingCount, iPray: prev.iPray } : undefined));
        }
        prayerList.push(...pm.values());
        const snap: Snapshot = {
          uid,
          savedAt: Date.now(),
          me: user,
          cong: congregation,
          users: ((plist as any[]) ?? []).map(toUser),
          anns: a.slice(0, 60),
          prayers: prayerList.slice(0, 100),
          events: ev.data.map(toEvent),
          weekly: (wk.data ?? []).map(toWeekly),
          groups: gr.data.map((r: any) => toGroup(r, gm.data ?? [], gc.data ?? [], ga.data ?? [])),
          blocked: (bl.data ?? []).map((r: any) => r.bloqueado_id),
          usage: row ? { members: row.miembros, announcements: row.comunicados, prayers: row.peticiones } : EMPTY_USAGE,
        };
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(snap)).catch(() => {});
      }
    } catch {
      /* sin conexión: se conserva lo que hay en pantalla */
    }
  }, [clearSession, hydrate, showToast]);

  // Una sola carga a la vez; si piden otra mientras corre, se encola una (no se pierden cambios).
  const running = useRef<Promise<void> | null>(null);
  const queued = useRef<Promise<void> | null>(null);
  const refresh = useCallback((): Promise<void> => {
    if (!running.current) {
      running.current = doRefresh().finally(() => {
        running.current = null;
      });
      return running.current;
    }
    if (!queued.current) {
      queued.current = running.current.then(() => {
        queued.current = null;
        return refresh();
      });
    }
    return queued.current;
  }, [doRefresh]);

  // Arranque: restaurar sesión guardada.
  useEffect(() => {
    let live = true;
    (async () => {
      await refresh();
      if (live) setReady(true);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') clearSession();
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, [refresh, clearSession]);

  // Reloj: oculta al instante lo vencido (el servidor también lo oculta y lo borra). Solo redibuja la app cuando algo cambia de verdad
  // (algo vence, un evento termina, cambia la hora que muestra una etiqueta) y no corre con la app en segundo plano.
  const clockData = useRef({ anns, prayers, events, weekly });
  clockData.current = { anns, prayers, events, weekly };
  useEffect(() => {
    const H = 3_600_000;
    const id = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      setNow((prev) => {
        const next = Date.now();
        const { anns: A, prayers: P, events: E, weekly: W } = clockData.current;
        const exp = (t: number | null) => t != null && (t <= next ? t > prev : Math.ceil((t - prev) / H) !== Math.ceil((t - next) / H));
        const changed =
          A.some((a) => exp(a.expiresAt)) ||
          P.some((p) => exp(p.expiresAt)) ||
          E.some((e) => { const t = eventEnd(e); return t > prev && t <= next; }) ||
          W.some((w) => { const a = nextOccurrence(w, prev), b = nextOccurrence(w, next); return a.start !== b.start || a.end !== b.end; });
        return changed ? next : prev;
      });
    }, 30_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setNow(Date.now()));
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);

  // Actualizaciones: cambios en vivo de MI congregación + consulta cada 3 min (solo con la app abierta) + al volver a la app.
  // Los "me gusta"/lecturas y los grupos no se escuchan en vivo: entran con la consulta periódica (no escala escuchar tablas sin filtro).
  const userId = me?.id;
  const congId = me?.congregationId;
  useEffect(() => {
    if (!userId || !congId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(() => void refresh(), 1500);
    };
    const ch = supabase.channel('congrega-cambios');
    for (const table of ['comunicados', 'peticiones']) { // 'perfiles' no: el tiempo real enviaría teléfonos; se actualiza con la consulta y los avisos push
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `congregacion_id=eq.${congId}` }, soon);
    }
    ch.subscribe();
    // Los comunicados y peticiones llegan en vivo; el resto (eventos, grupos, "me gusta") entra con esta consulta cada 3 min.
    // Al volver a la app se consulta de inmediato, salvo que ya se haya hecho hace menos de 30 s.
    let last = Date.now();
    const pull = () => {
      last = Date.now();
      void refresh();
    };
    const poll = setInterval(() => AppState.currentState === 'active' && pull(), 180_000);
    const app = AppState.addEventListener('change', (s) => s === 'active' && Date.now() - last > 30_000 && pull());
    return () => {
      clearTimeout(t);
      clearInterval(poll);
      app.remove();
      void supabase.removeChannel(ch);
    };
  }, [userId, congId, refresh]);

  // Push: registra el dispositivo al entrar (también en "pendiente", para recibir el aviso de aprobación).
  useEffect(() => {
    if (!userId) return;
    void registerForPush(userId);
    return listenPush(userId, (tap) => {
      void refresh();
      if (tap?.tipo === 'grupo' && tap.id) setPushTap({ tipo: 'grupo', id: tap.id });
    });
  }, [userId, refresh]);

  const isMod = me?.role === 'admin' || me?.role === 'leader';
  const isAdmin = me?.role === 'admin';
  const finOn = cong?.plan === 'premium' && !cong.trial;
  const canFinance = finOn && !!me && (isAdmin || treasurerIds.includes(me.id));
  const showFinance = finOn && (canFinance || (!!finCfg && (finCfg.membersSee || finProjects.length > 0)));
  const cid = me?.congregationId ?? '';
  const limits = cong?.limits ?? FREE_LIMITS;
  const limited = cong?.plan !== 'premium';

  const scoped = useMemo(() => {
    const blocked = new Set(blockedIds);
    const us = users.filter((x) => x.status !== 'removed');
    return {
      users: us,
      members: us.filter((x) => x.status === 'active' || x.status === 'suspended'),
      published: anns
        .filter((a) => a.status === 'published' && alive(a, now) && !blocked.has(a.authorId))
        .sort((a, b) => urgentFirst(a, b, now) || pinFirst(a, b) || (b.publishedAt ?? b.createdAt) - (a.publishedAt ?? a.createdAt)),
      drafts: anns.filter((a) => a.status === 'draft' && !a.deleted).sort((a, b) => b.createdAt - a.createdAt),
      prayersApproved: prayers
        .filter((p) => p.status === 'approved' && alive(p, now) && !(p.authorId && blocked.has(p.authorId)))
        .sort((a, b) => pinFirst(a, b) || (b.approvedAt ?? b.createdAt) - (a.approvedAt ?? a.createdAt)),
      prayersPending: prayers.filter((p) => p.status === 'pending' && !p.deleted).sort((a, b) => a.createdAt - b.createdAt),
      myPrayers: prayers
        .filter((p) => p.authorId === me?.id && !p.deleted && (p.status !== 'approved' || alive(p, now)))
        .sort((a, b) => b.createdAt - a.createdAt),
      eventsWeekly: weekly.filter((w) => !w.deleted).sort((a, b) => nextOccurrence(a, now).start - nextOccurrence(b, now).start),
      eventsUpcoming: events.filter((e) => !e.deleted && eventEnd(e) > now).sort((a, b) => a.startsAt - b.startsAt),
      eventsPast: events.filter((e) => !e.deleted && eventEnd(e) <= now).sort((a, b) => b.startsAt - a.startsAt),
      pendingUsers: us.filter((x) => x.status === 'pending').sort((a, b) => a.createdAt - b.createdAt),
    };
  }, [users, anns, prayers, events, weekly, blockedIds, me?.id, now]);

  const usage = { ...usageRaw, limits };
  const adminsLeft = (excludeId: string) => users.filter((x) => x.role === 'admin' && x.status === 'active' && x.id !== excludeId).length;

  const canManageAnn = (a: Announcement) => !!me && (isAdmin || (me.role === 'leader' && a.authorId === me.id));
  const canEditPrayer = (p: Prayer) => !!me && (isAdmin || (p.status === 'pending' && (isMod || p.authorId === me.id)));
  const canManageWeekly = (w: WeeklyEvent) => !!me && (isAdmin || (me.role === 'leader' && w.authorId === me.id));
  const weeklyErr = (i: WeeklyInput) =>
    !i.title.trim() ? 'Escribe el nombre del evento.' : i.endMin != null && i.endMin <= i.startMin ? 'La hora de fin debe ser después de la hora de inicio.' : '';
  const canLeadGroup = (g: Group) => !!me && (isAdmin || (me.role === 'leader' && g.members.some((m) => m.userId === me.id && m.leader)));
  const groupErr = (i: GroupInput) => (!i.name.trim() ? 'Escribe el nombre del grupo.' : '');
  const canManageEvent = (e: CalEvent) => !!me && (isAdmin || (me.role === 'leader' && e.authorId === me.id));
  const canDeletePrayer = (p: Prayer) => !!me && (isAdmin || p.authorId === me.id);

  const eventErr = (i: EventInput) =>
    !i.title.trim()
      ? 'Escribe el nombre del evento.'
      : i.endsAt != null && i.endsAt <= i.startsAt
        ? 'La hora de fin debe ser después de la hora de inicio.'
        : '';
  const fail = (error: string): Result => ({ ok: false, error });
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const annErr = (i: AnnInput) => (!i.title.trim() || !i.body.trim() ? 'Escribe un título y un texto para el comunicado.' : '');
  const limitAnn = () => (limited && usage.announcements >= limits.announcements ? `Llegaste al límite del plan gratis: ${limits.announcements} comunicados al mes.` : '');

  /** Ejecuta una operación y, si falla, avisa y recarga el estado real. */
  const run = async (op: () => PromiseLike<{ error: any }>, okMsg?: string): Promise<Result> => {
    try {
      const { error } = await op();
      if (error) throw error;
      if (okMsg) showToast({ kind: 'success', message: okMsg });
      void refresh();
      return { ok: true };
    } catch (e) {
      void refresh();
      return fail(msg(e));
    }
  };
  const runToast = async (op: () => PromiseLike<{ error: any }>, okMsg: string) => {
    const r = await run(op, okMsg);
    if (!r.ok) showToast({ kind: 'error', message: r.error ?? '' });
  };

  const value: AppCtx = {
    ready,
    loaded,
    mustChangePassword: mustChange,
    me,
    cong,
    joining,
    isMod,
    isAdmin,
    offlineSince,
    finCfg,
    finProjects,
    treasurerIds,
    canFinance,
    showFinance,
    ...scoped,
    blockedIds,
    reports,
    reportCount: new Set(reports.map((r) => `${r.kind}:${r.contentId}`)).size,
    now,
    usage,
    refresh,
    authorOf: (id) => users.find((x) => x.id === id),
    findAnnouncement: (id) => anns.find((a) => a.id === id),
    findPrayer: (id) => prayers.find((p) => p.id === id),
    findEvent: (id) => events.find((e) => e.id === id),
    findWeekly: (id) => weekly.find((w) => w.id === id),
    canManageWeekly,
    groups,
    findGroup: (id) => groups.find((g) => g.id === id),
    canLeadGroup,
    sheetGroupId,
    createGroup: async (i) => {
      if (!isAdmin) return fail('Solo el administrador puede crear grupos.');
      const bad = groupErr(i);
      if (bad) return fail(bad);
      try {
        const { data, error } = await supabase.rpc('crear_grupo', { p_nombre: i.name.trim(), p_descripcion: i.description.trim(), p_color: i.color });
        if (error) throw error;
        showToast({ kind: 'success', message: 'Grupo creado. Ahora agrega a sus integrantes.' });
        void refresh();
        return { ok: true, id: data as string };
      } catch (err) {
        return fail(msg(err));
      }
    },
    updateGroup: async (id, i) => {
      if (!isAdmin) return fail('Solo el administrador puede editar grupos.');
      const bad = groupErr(i);
      if (bad) return fail(bad);
      return run(
        () => supabase.from('grupos').update({ nombre: i.name.trim(), descripcion: i.description.trim() || null, color: i.color }).eq('id', id),
        'Cambios guardados.',
      );
    },
    deleteGroup: (id) => {
      if (!isAdmin) return;
      setGroups((s) => s.filter((g) => g.id !== id));
      void runToast(() => supabase.rpc('eliminar_grupo', { p_id: id }), 'Grupo eliminado.');
    },
    addToGroup: async (groupId, userIds) => {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !canLeadGroup(g)) return fail('No tienes permiso para agregar integrantes.');
      for (const uid of userIds) {
        const { error } = await supabase.rpc('agregar_a_grupo', { p_grupo: groupId, p_usuario: uid });
        if (error) {
          void refresh();
          return fail(msg(error));
        }
      }
      void refresh();
      return { ok: true };
    },
    removeFromGroup: (groupId, userId) => {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !canLeadGroup(g)) return;
      setGroups((s) => s.map((x) => (x.id === groupId ? { ...x, members: x.members.filter((m) => m.userId !== userId) } : x)));
      void runToast(() => supabase.rpc('quitar_de_grupo', { p_grupo: groupId, p_usuario: userId }), 'Integrante quitado.');
    },
    setGroupLeader: (groupId, userId, leader) => {
      if (!isAdmin) return;
      setGroups((s) => s.map((x) => (x.id === groupId ? { ...x, members: x.members.map((m) => (m.userId === userId ? { ...m, leader } : m)) } : x)));
      void runToast(() => supabase.rpc('definir_lider_grupo', { p_grupo: groupId, p_usuario: userId, p_lider: leader }), leader ? 'Ahora es líder del grupo.' : 'Ya no es líder del grupo.');
    },
    createGroupRole: async (groupId, name) => {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !canLeadGroup(g)) return fail('No tienes permiso para crear cargos.');
      const n = name.trim();
      if (!n) return fail('Escribe el nombre del cargo.');
      if (g.roles.some((r) => r.name.toLowerCase() === n.toLowerCase())) return fail('Ese cargo ya existe en el grupo.');
      return run(() => supabase.rpc('crear_cargo_grupo', { p_grupo: groupId, p_nombre: n }));
    },
    deleteGroupRole: (groupId, roleId) => {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !canLeadGroup(g)) return;
      setGroups((s) => s.map((x) => (x.id === groupId ? { ...x, roles: x.roles.filter((r) => r.id !== roleId), members: x.members.map((m) => ({ ...m, roleIds: m.roleIds.filter((i) => i !== roleId) })) } : x)));
      void runToast(() => supabase.rpc('eliminar_cargo_grupo', { p_cargo: roleId }), 'Cargo eliminado.');
    },
    setMemberRole: (groupId, userId, roleId, on) => {
      const g = groups.find((x) => x.id === groupId);
      if (!g || !canLeadGroup(g)) return;
      setGroups((s) => s.map((x) => (x.id === groupId ? { ...x, members: x.members.map((m) => (m.userId === userId ? { ...m, roleIds: on ? [...new Set([...m.roleIds, roleId])] : m.roleIds.filter((i) => i !== roleId) } : m)) } : x)));
      void runToast(() => supabase.rpc('asignar_cargo_grupo', { p_cargo: roleId, p_usuario: userId, p_asignar: on }), on ? 'Cargo asignado.' : 'Cargo quitado.');
    },
    detail,
    openDetail: (kind, id) => setDetail({ kind, id }),
    closeDetail: () => setDetail(null),
    canManageEvent,
    findUser: (id) => users.find((x) => x.id === id),
    canManageAnn,
    canEditPrayer,
    canDeletePrayer,

    /* ───── acceso ───── */
    checkCode: async (code) => {
      const c = code.trim().toUpperCase();
      try {
        const { data, error } = await supabase.rpc('validar_codigo', { p_codigo: c });
        if (error) throw error;
        const row = (data as any[])?.[0];
        if (!row) return fail('No encontramos esa congregación. Revisa el código con tu líder.');
        setJoining({ id: row.id, name: row.nombre, city: row.ciudad ?? '', code: c, plan: 'free', limits: FREE_LIMITS });
        return { ok: true };
      } catch (e) {
        return fail(msg(e));
      }
    },
    leaveCode: () => setJoining(null),

    login: async (phone, password) => {
      if (!joining) return fail('Escribe primero el código de tu congregación.');
      const p = onlyDigits(phone);
      const { error } = await supabase.auth.signInWithPassword({ email: syntheticEmail(p, joining.code), password });
      if (error) {
        if (/banned/i.test(error.message)) return fail('Tu acceso está suspendido. Habla con el administrador de tu congregación.');
        if (/network|fetch/i.test(error.message)) return fail(msg(error));
        return fail('Teléfono o contraseña incorrectos.');
      }
      await refresh();
      if (!meRef.current) {
        // refresh cerró la sesión (suspendido, rechazado o eliminado)
        return fail('Tu acceso no está disponible. Habla con un líder de tu congregación.');
      }
      return { ok: true };
    },

    register: async (name, phone, password) => {
      if (!joining) return fail('Escribe primero el código de tu congregación.');
      const p = onlyDigits(phone);
      if (name.trim().split(/\s+/).length < 2) return fail('Escribe tu nombre completo (nombre y apellido).');
      if (p.length < 8) return fail('Escribe un teléfono de al menos 8 dígitos.');
      if (password.length < 8) return fail('La contraseña debe tener al menos 8 caracteres.');
      const { data, error } = await supabase.functions.invoke('registrar', {
        body: { codigo: joining.code, nombre: name, telefono: p, password },
      });
      if (error) {
        let m = 'No pudimos crear la cuenta. Intenta de nuevo.';
        try {
          const j = await (error as any).context?.json?.();
          if (j?.error) m = j.error;
        } catch {
          /* sin cuerpo */
        }
        return fail(m);
      }
      if (!data?.ok) return fail(data?.error ?? 'No pudimos crear la cuenta.');
      const { error: e2 } = await supabase.auth.signInWithPassword({ email: syntheticEmail(p, joining.code), password });
      if (e2) return fail('Tu cuenta se creó, pero no pudimos iniciar sesión. Prueba con Ingresar.');
      await refresh();
      return { ok: true };
    },

    logout: () => {
      const uid = meRef.current?.id;
      void (async () => {
        if (uid) await clearPush(uid);
        await supabase.auth.signOut();
      })();
      clearSession();
      setToast(null);
    },

    /* ───── comunicados ───── */
    toggleLike: (id) => {
      if (!me) return;
      const a = anns.find((x) => x.id === id);
      if (!a) return;
      const on = a.iLiked;
      setAnns((s) => s.map((x) => (x.id === id ? { ...x, iLiked: !on, likeCount: Math.max(0, x.likeCount + (on ? -1 : 1)) } : x)));
      void run(() =>
        on
          ? supabase.from('comunicado_likes').delete().match({ comunicado_id: id, usuario_id: me.id })
          : supabase.from('comunicado_likes').insert({ comunicado_id: id, usuario_id: me.id }),
      );
    },
    toggleRead: (id) => {
      if (!me) return;
      const a = anns.find((x) => x.id === id);
      if (!a) return;
      const on = a.iRead;
      setAnns((s) => s.map((x) => (x.id === id ? { ...x, iRead: !on, readCount: Math.max(0, x.readCount + (on ? -1 : 1)) } : x)));
      void run(() =>
        on
          ? supabase.from('comunicado_lecturas').delete().match({ comunicado_id: id, usuario_id: me.id })
          : supabase.from('comunicado_lecturas').insert({ comunicado_id: id, usuario_id: me.id }),
      );
    },

    createAnnouncement: async (i, publish) => {
      if (!me || !isMod) return { ok: false };
      const e = annErr(i) || (publish ? limitAnn() : '');
      if (e) return fail(e);
      const id = uuid();
      try {
        const paths = await uploadLocal(cid, id, i.images.slice(0, 3));
        const { error } = await supabase.from('comunicados').insert({
          id,
          congregacion_id: cid,
          autor_id: me.id,
          titulo: i.title.trim(),
          texto: i.body.trim(),
          imagenes: paths,
          estado: publish ? 'publicado' : 'borrador',
          duracion_dias: i.durationDays,
          grupo_id: i.groupId ?? null,
          urgente: !!i.urgent && isAdmin,
        });
        if (error) {
          await removeFiles(paths);
          throw error;
        }
      } catch (err) {
        return fail(msg(err));
      }
      showToast({ kind: 'success', message: publish ? 'Comunicado publicado.' : 'Borrador guardado. Lo encuentras en Perfil, en Centro de aprobación.' });
      void refresh();
      return { ok: true };
    },

    updateAnnouncement: async (id, i, publish) => {
      const a = anns.find((x) => x.id === id);
      if (!a || !canManageAnn(a)) return fail('No tienes permiso para editar este comunicado.');
      const e = annErr(i);
      if (e) return fail(e);
      const goingLive = !!publish && a.status === 'draft';
      if (goingLive && limitAnn()) return fail(limitAnn());
      try {
        const paths = await uploadLocal(cid, id, i.images.slice(0, 3));
        const patch: Record<string, unknown> = {
          titulo: i.title.trim(),
          texto: i.body.trim(),
          imagenes: paths,
          duracion_dias: i.durationDays,
        };
        if (a.status === 'draft' && isAdmin) patch.urgente = !!i.urgent;
        if (goingLive) patch.estado = 'publicado';
        const { error } = await supabase.from('comunicados').update(patch).eq('id', id);
        if (error) throw error;
        const old = a.images.flatMap((x) => (x.kind === 'uri' && x.path ? [x.path] : []));
        await removeFiles(old.filter((p) => !paths.includes(p)));
      } catch (err) {
        return fail(msg(err));
      }
      showToast({ kind: 'success', message: goingLive ? 'Comunicado publicado.' : 'Cambios guardados.' });
      void refresh();
      return { ok: true };
    },

    publishDraft: async (id) => {
      const a = anns.find((x) => x.id === id);
      if (!a || !isMod) return fail('No tienes permiso.');
      if (limitAnn()) return fail(limitAnn());
      const r = await run(() => supabase.from('comunicados').update({ estado: 'publicado' }).eq('id', id), 'Comunicado publicado.');
      return r;
    },
    discardDraft: (id) => {
      const a = anns.find((x) => x.id === id);
      setAnns((s) => s.map((x) => (x.id === id ? { ...x, deleted: true } : x)));
      void (async () => {
        const r = await run(() => supabase.rpc('eliminar_comunicado', { p_id: id }), 'Borrador descartado.');
        if (!r.ok) return showToast({ kind: 'error', message: r.error ?? '' });
        if (a) void removeFiles(a.images.flatMap((x) => (x.kind === 'uri' && x.path ? [x.path] : [])));
      })();
    },
    deleteAnnouncement: (id) => {
      const a = anns.find((x) => x.id === id);
      if (!a || !canManageAnn(a)) return;
      setAnns((s) => s.map((x) => (x.id === id ? { ...x, deleted: true } : x)));
      void (async () => {
        const r = await run(() => supabase.rpc('eliminar_comunicado', { p_id: id }), 'Comunicado eliminado.');
        if (!r.ok) return showToast({ kind: 'error', message: r.error ?? '' });
        void removeFiles(a.images.flatMap((x) => (x.kind === 'uri' && x.path ? [x.path] : [])));
      })();
    },

    /* ───── peticiones ───── */
    createPrayer: async (i) => {
      if (!me) return { ok: false };
      if (!i.title.trim() || !i.body.trim()) return fail('Escribe un título y cuéntanos tu petición.');
      if (limited && usage.prayers >= limits.prayers) return fail(`Tu congregación llegó al límite del plan gratis: ${limits.prayers} peticiones al mes.`);
      return run(
        () =>
          supabase.from('peticiones').insert({
            congregacion_id: cid,
            autor_id: me.id,
            titulo: i.title.trim(),
            descripcion: i.body.trim(),
            anonima: i.anonymous,
            duracion_dias: i.durationDays,
          }),
        'Petición enviada. Un líder la revisará antes de publicarla.',
      );
    },
    updatePrayer: async (id, i) => {
      const p = prayers.find((x) => x.id === id);
      if (!p || !canEditPrayer(p)) return fail('No tienes permiso para editar esta petición.');
      if (!i.title.trim() || !i.body.trim()) return fail('Escribe un título y cuéntanos la petición.');
      const patch: Record<string, unknown> = { titulo: i.title.trim(), descripcion: i.body.trim(), duracion_dias: i.durationDays };
      if (p.authorId === me?.id) patch.anonima = i.anonymous; // el anonimato solo lo cambia su autor
      return run(() => supabase.from('peticiones').update(patch).eq('id', id), 'Cambios guardados.');
    },
    canAnswerPrayer: (p) => !!me && p.status === 'approved' && (isMod || p.authorId === me.id),
    answerPrayer: async (id, answered, testimony) => {
      const p = prayers.find((x) => x.id === id);
      if (!p || p.status !== 'approved' || !me || !(isMod || p.authorId === me.id)) return fail('No puedes marcar esta petición.');
      const patch: Record<string, unknown> = { respondida_en: answered ? new Date().toISOString() : null };
      if (p.authorId === me.id) patch.testimonio = answered ? (testimony ?? '').trim().slice(0, 400) || null : null;
      return run(() => supabase.from('peticiones').update(patch).eq('id', id), answered ? '¡Gloria a Dios! Petición marcada como respondida.' : 'La petición volvió a estar en oración.');
    },
    moderatePrayer: (id, approve) => {
      if (!isMod) return;
      void runToast(
        () => supabase.from('peticiones').update({ estado: approve ? 'publicado' : 'rechazado' }).eq('id', id),
        approve ? 'Petición aprobada.' : 'Petición rechazada.',
      );
    },
    deletePrayer: (id) => {
      const p = prayers.find((x) => x.id === id);
      if (!p || !canDeletePrayer(p)) return;
      setPrayers((s) => s.map((x) => (x.id === id ? { ...x, deleted: true } : x)));
      void runToast(() => supabase.rpc('eliminar_peticion', { p_id: id }), 'Petición eliminada.');
    },
    togglePin: (kind, id) => {
      if (!isAdmin) return;
      const cur = kind === 'announcement' ? anns.find((x) => x.id === id)?.pinnedAt : prayers.find((x) => x.id === id)?.pinnedAt;
      const pin = cur == null;
      void runToast(
        () => supabase.rpc('fijar_contenido', { p_tipo: kind === 'announcement' ? 'comunicado' : 'peticion', p_id: id, p_fijar: pin }),
        pin ? 'Fijado arriba de la lista.' : 'Ya no está fijado.',
      );
    },
    /* ───── eventos ───── */
    createEvent: async (i) => {
      if (!me || !isMod) return fail('Solo líderes y administradores pueden crear eventos.');
      const bad = eventErr(i);
      if (bad) return fail(bad);
      if (i.startsAt < Date.now() - 60_000) return fail('La fecha y la hora ya pasaron. Elige una a futuro.');
      const id = uuid();
      try {
        const paths = await uploadLocal(cid, id, i.images.slice(0, 3));
        const { error } = await supabase.from('eventos').insert({
          id,
          congregacion_id: cid,
          autor_id: me.id,
          titulo: i.title.trim(),
          descripcion: i.body.trim() || null,
          lugar: i.place.trim() || null,
          inicia_en: new Date(i.startsAt).toISOString(),
          termina_en: i.endsAt ? new Date(i.endsAt).toISOString() : null,
          imagenes: paths,
          grupo_id: i.groupId ?? null,
        });
        if (error) {
          await removeFiles(paths);
          throw error;
        }
      } catch (err) {
        return fail(msg(err));
      }
      showToast({ kind: 'success', message: 'Evento publicado. Avisamos a la congregación.' });
      void refresh();
      return { ok: true };
    },
    updateEvent: async (id, i) => {
      const e = events.find((x) => x.id === id);
      if (!e || !canManageEvent(e)) return fail('No tienes permiso para editar este evento.');
      const bad = eventErr(i);
      if (bad) return fail(bad);
      try {
        const paths = await uploadLocal(cid, id, i.images.slice(0, 3));
        const { error } = await supabase
          .from('eventos')
          .update({
            titulo: i.title.trim(),
            descripcion: i.body.trim() || null,
            lugar: i.place.trim() || null,
            inicia_en: new Date(i.startsAt).toISOString(),
            termina_en: i.endsAt ? new Date(i.endsAt).toISOString() : null,
            imagenes: paths,
          })
          .eq('id', id);
        if (error) throw error;
        const old = e.images.flatMap((x) => (x.kind === 'uri' && x.path ? [x.path] : []));
        await removeFiles(old.filter((p) => !paths.includes(p)));
      } catch (err) {
        return fail(msg(err));
      }
      showToast({ kind: 'success', message: 'Cambios guardados.' });
      void refresh();
      return { ok: true };
    },
    deleteEvent: (id) => {
      const e = events.find((x) => x.id === id);
      if (!e || !canManageEvent(e)) return;
      setEvents((s) => s.map((x) => (x.id === id ? { ...x, deleted: true } : x)));
      void (async () => {
        const r = await run(() => supabase.rpc('eliminar_evento', { p_id: id }), 'Evento eliminado.');
        if (!r.ok) return showToast({ kind: 'error', message: r.error ?? '' });
        void removeFiles(e.images.flatMap((x) => (x.kind === 'uri' && x.path ? [x.path] : [])));
      })();
    },

    /* ───── horarios fijos semanales ───── */
    createWeekly: async (i) => {
      if (!me || !isMod) return fail('Solo líderes y administradores pueden crear eventos.');
      const bad = weeklyErr(i);
      if (bad) return fail(bad);
      return run(
        () =>
          supabase.from('eventos_semanales').insert({
            congregacion_id: cid,
            autor_id: me.id,
            titulo: i.title.trim(),
            descripcion: i.body.trim() || null,
            lugar: i.place.trim() || null,
            dia_semana: i.weekday,
            inicio_min: i.startMin,
            fin_min: i.endMin,
            grupo_id: i.groupId ?? null,
          }),
        'Horario fijo guardado.',
      );
    },
    updateWeekly: async (id, i) => {
      const w = weekly.find((x) => x.id === id);
      if (!w || !canManageWeekly(w)) return fail('No tienes permiso para editar este evento.');
      const bad = weeklyErr(i);
      if (bad) return fail(bad);
      return run(
        () =>
          supabase
            .from('eventos_semanales')
            .update({
              titulo: i.title.trim(),
              descripcion: i.body.trim() || null,
              lugar: i.place.trim() || null,
              dia_semana: i.weekday,
              inicio_min: i.startMin,
              fin_min: i.endMin,
            })
            .eq('id', id),
        'Cambios guardados.',
      );
    },
    deleteWeekly: (id) => {
      const w = weekly.find((x) => x.id === id);
      if (!w || !canManageWeekly(w)) return;
      setWeekly((s) => s.map((x) => (x.id === id ? { ...x, deleted: true } : x)));
      void runToast(() => supabase.rpc('eliminar_evento_semanal', { p_id: id }), 'Horario eliminado.');
    },
    toggleGoing: (id) => {
      if (!me) return;
      const e = events.find((x) => x.id === id);
      if (!e) return;
      const on = e.iGo;
      setEvents((s) => s.map((x) => (x.id === id ? { ...x, iGo: !on, going: Math.max(0, x.going + (on ? -1 : 1)) } : x)));
      void run(() =>
        on
          ? supabase.from('evento_asistencias').delete().match({ evento_id: id, usuario_id: me.id })
          : supabase.from('evento_asistencias').insert({ evento_id: id, usuario_id: me.id }),
      );
    },
    attendeeList: async (id) => {
      const { data } = await supabase.rpc('asistentes_evento', { p_id: id });
      return ((data as { usuario_id: string; nombre: string }[] | null) ?? []).map((x) => ({ id: x.usuario_id, name: x.nombre }));
    },
    attendeesOf: async (id) => {
      const { data } = await supabase.rpc('asistentes_evento', { p_id: id });
      return ((data as { nombre: string }[] | null) ?? []).map((x) => x.nombre);
    },
    togglePraying: (id) => {
      if (!me) return;
      const p = prayers.find((x) => x.id === id);
      if (!p) return;
      const on = p.iPray;
      setPrayers((s) => s.map((x) => (x.id === id ? { ...x, iPray: !on, prayingCount: Math.max(0, x.prayingCount + (on ? -1 : 1)) } : x)));
      void run(() =>
        on
          ? supabase.from('peticion_oraciones').delete().match({ peticion_id: id, usuario_id: me.id })
          : supabase.from('peticion_oraciones').insert({ peticion_id: id, usuario_id: me.id }),
      );
    },

    /* ───── miembros ───── */
    approveUser: async (id, role) => {
      if (!isMod) return fail('No tienes permiso.');
      if (limited && usage.members >= limits.members) return fail(`Llegaste al límite del plan gratis: ${limits.members} miembros activos.`);
      const target = users.find((x) => x.id === id);
      // El líder solo puede aceptar (sin tocar el nivel); el administrador además elige el nivel.
      const patch: Record<string, unknown> = isAdmin ? { estado: 'activo', rol: ROLE_OUT[role] } : { estado: 'activo' };
      return run(() => supabase.from('perfiles').update(patch).eq('id', id), `${first(target?.name ?? '')} fue aceptado.`);
    },
    rejectUser: (id) => {
      if (!isMod) return;
      void runToast(() => supabase.from('perfiles').update({ estado: 'rechazado' }).eq('id', id), 'Solicitud rechazada.');
    },

    updateUser: async (id, i) => {
      const t = users.find((x) => x.id === id);
      if (!isAdmin || !t) return fail('Solo el administrador puede modificar miembros.');
      const p = onlyDigits(i.phone);
      if (i.name.trim().split(/\s+/).length < 2) return fail('Escribe el nombre completo (nombre y apellido).');
      if (p.length < 8) return fail('Escribe un teléfono de al menos 8 dígitos.');
      if (users.some((x) => x.id !== id && x.phone === p && x.status !== 'removed')) return fail('Ese teléfono ya pertenece a otro miembro.');
      if (i.role !== t.role) {
        if (t.id === me?.id) return fail('No puedes cambiar tu propio nivel.');
        if (t.role === 'admin' && adminsLeft(t.id) === 0) return fail('Debe quedar al menos un administrador.');
      }
      const r = await adminCall({ accion: 'actualizar', id, nombre: i.name.trim(), telefono: p, rol: ROLE_OUT[i.role] });
      if (!r.ok) return fail(r.error ?? '');
      showToast({ kind: 'success', message: 'Cambios guardados.' });
      void refresh();
      return { ok: true };
    },
    changePassword: async (password, current) => {
      if (password.length < 8 || password.length > 72) return fail('La contraseña debe tener entre 8 y 72 caracteres.');
      if (current !== undefined) {
        // Cambio voluntario desde Perfil: se confirma la contraseña actual.
        if (!me || !cong) return fail('Tu sesión no está disponible.');
        const { error: e0 } = await supabase.auth.signInWithPassword({ email: syntheticEmail(onlyDigits(me.phone), cong.code), password: current });
        if (e0) return fail(/network|fetch/i.test(e0.message) ? msg(e0) : 'La contraseña actual no es correcta.');
        if (current === password) return fail('Elige una contraseña distinta a la actual.');
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (/different|same/i.test(error.message)) return fail('Elige una contraseña distinta a la temporal.');
        return fail(msg(error));
      }
      await supabase.rpc('clave_cambiada'); // quita la marca de contraseña temporal en el servidor
      if (meRef.current) changedPw.current.add(meRef.current.id);
      setMustChange(false);
      void supabase.auth.refreshSession();
      showToast({ kind: 'success', message: 'Contraseña actualizada.' });
      return { ok: true };
    },
    resetPassword: async (id) => {
      const r = await adminCall({ accion: 'restablecer', id });
      if (!r.ok) {
        showToast({ kind: 'error', message: r.error ?? '' });
        return null;
      }
      return r.password ?? null;
    },
    setSuspended: async (id, suspended) => {
      const t = users.find((x) => x.id === id);
      if (!isAdmin || !t) return fail('Solo el administrador puede hacer esto.');
      if (t.id === me?.id) return fail('No puedes suspender tu propia cuenta.');
      if (suspended && t.role === 'admin' && adminsLeft(t.id) === 0) return fail('Debe quedar al menos un administrador activo.');
      if (!suspended && limited && usage.members >= limits.members) return fail(`Llegaste al límite del plan gratis: ${limits.members} miembros activos.`);
      const r = await adminCall({ accion: suspended ? 'suspender' : 'reactivar', id });
      if (!r.ok) return fail(r.error ?? '');
      showToast({ kind: 'success', message: suspended ? `${first(t.name)} fue suspendido.` : `${first(t.name)} recuperó su acceso.` });
      void refresh();
      return { ok: true };
    },
    reportContent: async (kind, id, reason) => {
      const db = REPORT_REASONS.find((x) => x.key === reason)?.db ?? 'otro';
      return run(
        () => supabase.rpc('reportar_contenido', { p_tipo: kind === 'announcement' ? 'comunicado' : 'peticion', p_id: id, p_motivo: db }),
        'Gracias. Enviamos tu reporte a los líderes de tu congregación.',
      );
    },
    resolveReport: (id, remove) => {
      if (!isMod) return;
      void runToast(() => supabase.rpc('resolver_reporte', { p_id: id, p_quitar: remove }), remove ? 'Contenido eliminado.' : 'Reporte descartado.');
    },
    blockUser: async (id) => {
      if (!me || id === me.id) return fail('No puedes bloquearte a ti mismo.');
      const t = users.find((x) => x.id === id);
      setBlockedIds((s) => (s.includes(id) ? s : [...s, id]));
      return run(() => supabase.from('bloqueos').insert({ usuario_id: me.id, bloqueado_id: id }), `Bloqueaste a ${first(t?.name ?? 'este miembro')}. Ya no verás su contenido.`);
    },
    unblockUser: (id) => {
      if (!me) return;
      setBlockedIds((s) => s.filter((x) => x !== id));
      void runToast(() => supabase.from('bloqueos').delete().eq('usuario_id', me.id).eq('bloqueado_id', id), 'Desbloqueado.');
    },
    deleteAccount: async () => {
      const { data, error } = await supabase.functions.invoke('eliminar-cuenta');
      if (error) {
        let m = 'No pudimos eliminar la cuenta. Intenta de nuevo.';
        try {
          const j = await (error as any).context?.json?.();
          if (j?.error) m = j.error;
        } catch {
          /* respuesta sin cuerpo */
        }
        return fail(m);
      }
      if (!data?.ok) return fail(data?.error ?? 'No pudimos eliminar la cuenta. Intenta de nuevo.');
      const uid = meRef.current?.id;
      if (uid) await clearPush(uid).catch(() => {});
      await supabase.auth.signOut().catch(() => {});
      clearSession();
      setToast(null);
      return { ok: true };
    },

    removeUser: async (id) => {
      const t = users.find((x) => x.id === id);
      if (!isAdmin || !t) return fail('Solo el administrador puede hacer esto.');
      if (t.id === me?.id) return fail('No puedes eliminar tu propia cuenta.');
      if (t.role === 'admin' && adminsLeft(t.id) === 0) return fail('Debe quedar al menos un administrador.');
      const r = await adminCall({ accion: 'eliminar', id });
      if (!r.ok) return fail(r.error ?? '');
      showToast({ kind: 'success', message: `${first(t.name)} fue eliminado de la congregación.` });
      void refresh();
      return { ok: true };
    },

    toast,
    showToast,
    dismissToast: () => setToast(null),
    pushTap,
    clearPushTap: () => setPushTap(null),
    sheet,
    sheetId,
    openSheet: (s, id, groupId) => {
      setSheet(s);
      setSheetId(s ? id ?? null : null);
      setSheetGroupId(s ? groupId ?? null : null);
    },
    dialog,
    askConfirm: setDialog,
    closeDialog: () => setDialog(null),
    menu,
    openMenu: setMenu,
    closeMenu: () => setMenu(null),
    viewer,
    openViewer: (images, index) => setViewer({ images, index }),
    closeViewer: () => setViewer(null),
  };

  void DAY;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
