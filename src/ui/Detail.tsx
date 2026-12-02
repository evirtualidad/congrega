import React from 'react';
import { View } from 'react-native';
import { Sheet } from './Chrome';
import { Avatar } from './Cards';
import { Ticket, TicketAttend } from './Ticket';
import { ImageCarousel } from './Carousel';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { eventDayLabel, fmtDayLong, fmtTime, timeAgo } from '../data/format';
import { ROLE_LABEL, eventEnd } from '../data/types';
import { Stat } from './Post';
import { ExpiryTag } from './Expiry';
import { Badge, Button, Field } from './Controls';
import { addEventToCalendar, shareEventText } from '../lib/shareEvent';
import { PrayStat, PrayerAvatar } from '../screens/PrayerScreen';
import { AttendButton, goingText } from '../screens/EventsScreen';

/** Vista de detalle: abre un comunicado o un evento con texto completo y fotos en grande (carrusel si hay varias). */
export function DetailSheet() {
  const app = useApp();
  const target = app.detail;
  // Se conserva el último contenido mientras la hoja se cierra con animación.
  const last = React.useRef(target);
  if (target) last.current = target;
  const t = target ?? last.current;

  const ann = t?.kind === 'announcement' ? app.findAnnouncement(t.id) : undefined;
  const ev = t?.kind === 'event' ? app.findEvent(t.id) : undefined;
  const pr = t?.kind === 'prayer' ? app.findPrayer(t.id) : undefined;
  const exists = !!(ann || ev || pr);

  // Si el elemento desaparece (lo eliminaron o venció), se cierra sola.
  React.useEffect(() => {
    if (target && !exists) app.closeDetail();
  }, [target, exists]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet visible={!!target && exists} onClose={app.closeDetail} title={ann ? 'Comunicado' : pr ? 'Petición de oración' : 'Evento'}>
      {ann && <AnnouncementDetail id={ann.id} />}
      {ev && <EventDetail id={ev.id} />}
      {pr && <PrayerDetail id={pr.id} />}
    </Sheet>
  );
}

function AnnouncementDetail({ id }: { id: string }) {
  const { c } = useTheme();
  const app = useApp();
  const a = app.findAnnouncement(id)!;
  const me = app.me!;
  const author = app.authorOf(a.authorId);
  const liked = a.iLiked;
  const read = a.iRead;

  // Abrir el comunicado cuenta como visto (el ojo de la tarjeta).
  React.useEffect(() => {
    if (!read) app.toggleRead(id);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={author?.name ?? '?'} size={42} />
        <View style={{ flex: 1 }}>
          <Txt v="smallS">{author?.name}</Txt>
          <Txt v="tiny" color="inkSoft">
            {`${author ? ROLE_LABEL[author.role] : ''} · ${timeAgo(a.publishedAt ?? a.createdAt)}`}
          </Txt>
        </View>
      </View>
      <Txt v="title">{a.title}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {a.urgent && <Badge label="Urgente" tone="danger" icon="flame" />}
        {a.pinnedAt != null && <Badge label="Fijado" tone="accent" icon="pin" />}
        <ExpiryTag expiresAt={a.expiresAt} />
      </View>
      <ImageCarousel images={a.images} onOpen={(i) => app.openViewer(a.images, i)} />
      <Txt color="inkSoft">{a.body}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Stat icon="heart" count={a.likeCount} on={liked} onColor={c.danger} label={liked ? 'Quitar me gusta' : 'Me gusta'} onPress={() => app.toggleLike(a.id)} />
        <Stat icon="eye" count={a.readCount} on={read} onColor={c.success} label="Personas que lo vieron" />
      </View>
      {app.isMod && <Reach readCount={a.readCount} total={a.groupId ? (app.findGroup(a.groupId)?.members.length ?? 0) : app.members.filter((m) => m.status === 'active').length} scope={a.groupId ? 'del grupo' : 'de la congregación'} />}
    </View>
  );
}

/** Alcance del comunicado para líderes y administradores: cuántos de los que deberían verlo ya lo vieron. */
function Reach({ readCount, total, scope }: { readCount: number; total: number; scope: string }) {
  const { c } = useTheme();
  if (total <= 0) return null;
  const n = Math.min(readCount, total);
  const pct = Math.round((n / total) * 100);
  return (
    <View style={{ gap: 8, padding: 14, borderRadius: R.card, backgroundColor: c.surfaceAlt }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt v="smallS">
          Leído por {n} de {total}
        </Txt>
        <Txt v="smallS" color="inkSoft">
          {pct}%
        </Txt>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: c.success }} />
      </View>
      <Txt v="tiny" color="inkSoft">
        Miembros activos {scope}. Solo lo ven líderes y administradores.
      </Txt>
    </View>
  );
}

function PrayerDetail({ id }: { id: string }) {
  const { c } = useTheme();
  const app = useApp();
  const p = app.findPrayer(id)!;
  const author = app.authorOf(p.authorId);
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <PrayerAvatar anonymous={p.anonymous} name={author?.name} size={42} />
        <View style={{ flex: 1 }}>
          <Txt v="smallS">{p.anonymous ? 'Anónimo' : author?.name}</Txt>
          <Txt v="tiny" color="inkSoft">
            {timeAgo(p.approvedAt ?? p.createdAt)}
          </Txt>
        </View>
      </View>
      <Txt v="title">{p.title}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {p.answeredAt != null && <Badge label="Respondida" tone="success" icon="sparkle" />}
        {p.status === 'approved' && p.pinnedAt != null && <Badge label="Fijada" tone="accent" icon="pin" />}
        {p.status === 'approved' && <ExpiryTag expiresAt={p.expiresAt} />}
        {p.status === 'pending' && <Badge label={`Dura ${p.durationDays} días al publicarse`} tone="neutral" icon="clock" />}
      </View>
      <Txt color="inkSoft">{p.body}</Txt>
      {p.answeredAt != null && !!p.testimony && (
        <View style={{ backgroundColor: c.successSoft, borderRadius: R.card, padding: 16, gap: 6 }}>
          <Txt v="smallS" color="success">
            Testimonio
          </Txt>
          <Txt>{p.testimony}</Txt>
        </View>
      )}
      {p.status === 'approved' && (
        <View style={{ flexDirection: 'row' }}>
          <PrayStat p={p} withText />
        </View>
      )}
      <AnswerPrayer p={p} />
    </View>
  );
}

/** Marcar una petición como respondida; quien la escribió puede dejar un testimonio corto. */
function AnswerPrayer({ p }: { p: import('../data/types').Prayer }) {
  const app = useApp();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  if (!app.canAnswerPrayer(p)) return null;
  const mine = p.authorId === app.me?.id;
  const go = async (answered: boolean) => {
    if (busy) return;
    setBusy(true);
    const r = await app.answerPrayer(p.id, answered, text);
    setBusy(false);
    if (r.ok) setOpen(false);
  };
  if (p.answeredAt != null) return <Button small variant="soft" label="Volver a en oración" disabled={busy} onPress={() => go(false)} />;
  if (!open) return <Button variant="soft" icon="sparkle" label="Marcar como respondida" onPress={() => (mine ? setOpen(true) : go(true))} />;
  return (
    <View style={{ gap: 10 }}>
      <Field label="Testimonio (opcional)" value={text} onChangeText={setText} placeholder="Cuéntanos cómo respondió Dios" multiline maxLength={400} />
      <Txt v="tiny" color="inkSoft">
        Lo verá toda tu congregación{p.anonymous ? ', sin tu nombre porque la petición es anónima' : ''}.
      </Txt>
      <Button label={busy ? 'Guardando…' : 'Marcar como respondida'} icon="check" disabled={busy} onPress={() => go(true)} />
    </View>
  );
}

function EventDetail({ id }: { id: string }) {
  const { c } = useTheme();
  const app = useApp();
  const e = app.findEvent(id)!;
  const past = eventEnd(e) <= Date.now();
  const hours = `${fmtTime(e.startsAt)}${e.endsAt ? ` a ${fmtTime(e.endsAt)}` : ''}`;
  const [people, setPeople] = React.useState<{ id: string; name: string }[]>([]);
  React.useEffect(() => {
    let alive = true;
    void app.attendeeList(e.id).then((l) => alive && setPeople(l));
    return () => {
      alive = false;
    };
  }, [e.id, e.going]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = people.slice(0, 6);
  const rest = Math.max(0, e.going - shown.length);
  return (
    <View style={{ gap: 16 }}>
      <Ticket ts={e.startsAt} dim={past}>
        <Txt v="title">{e.title}</Txt>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="clock" size={16} color={c.inkSoft} />
          <Txt v="bodyS" style={{ flex: 1 }}>
            {`${eventDayLabel(e.startsAt)}, ${fmtDayLong(e.startsAt)} · ${hours}`}
          </Txt>
        </View>
        {!!e.place && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Icon name="mapPin" size={16} color={c.inkSoft} />
            <Txt v="bodyS" style={{ flex: 1 }}>
              {e.place}
            </Txt>
          </View>
        )}
        {!past && <TicketAttend e={e} />}
      </Ticket>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {!past && (
          <Button
            small
            variant="soft"
            icon="calendar"
            label="Al calendario"
            style={{ flex: 1 }}
            onPress={() => void addEventToCalendar(e).then((ok) => !ok && app.showToast({ kind: 'error', message: 'Este dispositivo no permite compartir archivos.' })).catch(() => app.showToast({ kind: 'error', message: 'No se pudo crear el evento.' }))}
          />
        )}
        <Button small variant="soft" icon="send" label="Compartir" style={{ flex: 1 }} onPress={() => void shareEventText(e, app.cong?.name).catch(() => {})} />
      </View>
      {e.images.length > 0 && <ImageCarousel images={e.images} onOpen={(i) => app.openViewer(e.images, i)} />}
      {!!e.body && <Txt color="inkSoft">{e.body}</Txt>}
      <View style={{ gap: 10 }}>
        <Txt v="h3">{past ? 'Asistieron' : 'Asistirán'}</Txt>
        {e.going === 0 ? (
          <Txt v="small" color="inkSoft">
            {past ? 'Nadie confirmó asistencia.' : 'Sé la primera persona en confirmar.'}
          </Txt>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {shown.map((u, i) => (
                <View key={u.id} style={{ marginLeft: i === 0 ? 0 : -10, borderRadius: 24, borderWidth: 2, borderColor: c.bg }}>
                  <Avatar name={u.name} size={40} />
                </View>
              ))}
              {rest > 0 && (
                <View style={{ marginLeft: shown.length ? -10 : 0, width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceAlt, borderWidth: 2, borderColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt v="smallS">+{rest}</Txt>
                </View>
              )}
            </View>
            <Txt v="small" color="inkSoft">
              {people.length > 0 ? attendeeNames(people.map((u) => u.name), e.iGo, e.going) : goingText(e, past)}
            </Txt>
          </>
        )}
      </View>
      <Txt v="tiny" color="inkFaint">
        Publicado por {e.authorName}
      </Txt>
    </View>
  );
}

/** "Tú, Ana y 3 más" (la API devuelve primero a quien consulta). */
function attendeeNames(names: string[], iGo: boolean, total: number) {
  const first = (n: string) => n.split(' ')[0];
  const list = names.map(first);
  if (iGo && list.length) list[0] = 'Tú';
  const head = list.slice(0, 2);
  const more = total - head.length;
  if (more > 0) return `${head.join(', ')} y ${more} ${more === 1 ? 'más' : 'más'}`;
  return head.length === 2 ? `${head[0]} y ${head[1]}` : head[0];
}
