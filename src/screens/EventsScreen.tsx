import React, { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Badge, Button, IconButton, Segmented } from '../ui/Controls';
import { addWeeklyToCalendar, shareWeeklyText } from '../lib/shareEvent';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Icon } from '../ui/Icon';
import { PopOnChange, Press, Reveal, smooth, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { eventDayLabel, fmtMinutes, fmtTime, monthShort, WEEKDAYS, WEEKDAYS_SHORT } from '../data/format';
import { eventEnd, nextOccurrence } from '../data/types';
import type { CalEvent, WeeklyEvent } from '../data/types';
import { useEventMenu, useWeeklyMenu } from './menus';
import { EmptyState, usePullRefresh } from '../ui/States';
import { Ticket, TicketAttend } from '../ui/Ticket';

export function EventsScreen() {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const [tab, setTab] = useState<'next' | 'weekly' | 'past'>('next');
  const list = tab === 'past' ? app.eventsPast : app.eventsUpcoming;
  const pull = usePullRefresh();

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        refreshControl={pull}
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <Animated.View style={[{ gap: 12 }, fx.hero]}>
            <Hero a="Eventos" b="de tu congregación" />
            <Txt color="inkSoft">
              {tab === 'weekly'
                ? 'Cultos y reuniones que se repiten cada semana.'
                : app.eventsUpcoming.length === 0
                  ? 'Aquí verás cultos, reuniones y actividades.'
                  : app.eventsUpcoming.length === 1
                    ? '1 evento por delante.'
                    : `${app.eventsUpcoming.length} eventos por delante.`}
            </Txt>
          </Animated.View>
        </Reveal>

        <Reveal index={1}>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { key: 'next', label: 'Próximos', count: app.eventsUpcoming.length },
              { key: 'weekly', label: 'Semanales', count: app.eventsWeekly.length },
              { key: 'past', label: 'Pasados' },
            ]}
          />
        </Reveal>

        {tab === 'weekly' ? (
          <>
            {app.eventsWeekly.length === 0 && (
              <Reveal key="empty-weekly" index={0}>
                <EmptyState
                  icon="repeat"
                  tint={4}
                  title="Aún no hay horarios fijos"
                  text={app.isMod ? 'Agrega tus cultos y reuniones de cada semana, una sola vez: día y hora.' : 'Cuando tu congregación agregue sus cultos y reuniones semanales, los verás aquí.'}
                  actionLabel={app.isMod ? 'Nuevo horario' : undefined}
                  onAction={app.isMod ? () => app.openSheet('weekly') : undefined}
                />
              </Reveal>
            )}
            {app.eventsWeekly.map((w, i) => (
              <Reveal key={`weekly-${w.id}`} index={i + 2} from={26}>
                <WeeklyCard w={w} tint={i % c.tints.length} />
              </Reveal>
            ))}
          </>
        ) : null}

        {tab !== 'weekly' && list.length === 0 && (
          <Reveal key={`empty-${tab}`} index={0}>
            <EmptyState
              icon="calendar"
              tint={4}
              title={tab === 'next' ? 'No hay eventos próximos' : 'Todavía no hay eventos pasados'}
              text={tab === 'next' ? (app.isMod ? 'Agenda el primero: un culto, una reunión o una actividad.' : 'Cuando tu congregación agende algo, lo verás aquí.') : 'Los eventos que ya ocurrieron se guardan aquí por un tiempo.'}
              actionLabel={tab === 'next' && app.isMod ? 'Nuevo evento' : undefined}
              onAction={tab === 'next' && app.isMod ? () => app.openSheet('event') : undefined}
            />
          </Reveal>
        )}

        {tab !== 'weekly' && list.length > 0 && (
          <Reveal key={`head-${tab}`} index={1}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="calendar" size={18} color={c.accent} stroke={2.1} />
              <Txt v="h3">{tab === 'next' ? 'Eventos' : 'Eventos pasados'}</Txt>
            </View>
          </Reveal>
        )}

        {tab !== 'weekly' && list.map((e, i) => (
          <Reveal key={`${tab}-${e.id}`} index={i + 2} from={26}>
            <EventCard e={e} tint={i % c.tints.length} past={tab === 'past'} />
          </Reveal>
        ))}
      </Animated.ScrollView>
      {app.isMod && (tab === 'weekly' ? <Fab label="Nuevo horario" icon="repeat" onPress={() => app.openSheet('weekly')} /> : <Fab label="Nuevo evento" icon="calendar" onPress={() => app.openSheet('event')} />)}
    </View>
  );
}

function DateTile({ ts, tint }: { ts: number; tint: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 58, height: 66, borderRadius: R.ctrl, backgroundColor: c.tints[tint], alignItems: 'center', justifyContent: 'center' }}>
      <Txt v="tiny" color="inkSoft" style={{ letterSpacing: 0.6 }}>
        {monthShort(ts)}
      </Txt>
      <Txt v="num" style={{ fontSize: 28, lineHeight: 32 }}>
        {new Date(ts).getDate()}
      </Txt>
    </View>
  );
}

/** Botón "Asistiré": lo usan la tarjeta y la vista de detalle. */
export function AttendButton({ e }: { e: CalEvent }) {
  const { c } = useTheme();
  const app = useApp();
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: e.iGo }}
      accessibilityLabel="Asistiré"
      scaleTo={0.94}
      onPress={() => {
        if (!e.iGo) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        app.toggleGoing(e.id);
      }}
      style={{
        height: 46,
        paddingHorizontal: 16,
        borderRadius: R.pill,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: e.iGo ? c.successSoft : c.surfaceAlt,
      }}
    >
      <PopOnChange trigger={e.iGo}>
        <Icon name="check" size={19} color={e.iGo ? c.success : c.inkSoft} stroke={e.iGo ? 2.4 : 1.9} />
      </PopOnChange>
      <Txt v="smallS" style={{ color: e.iGo ? c.success : c.inkSoft }}>
        {e.iGo ? 'Asistiré' : 'Confirmar asistencia'}
      </Txt>
    </Press>
  );
}

/** "Sé la primera persona en confirmar", "12 personas asistirán"… */
export function goingText(e: CalEvent, past: boolean): string {
  if (e.going === 0) return past ? 'Nadie confirmó' : 'Sé la primera persona en confirmar';
  if (e.going === 1) return past ? '1 persona asistió' : '1 persona asistirá';
  return `${e.going} personas ${past ? 'asistieron' : 'asistirán'}`;
}

export const attachmentsText = (n: number) => (n === 1 ? '1 adjunto' : `${n} adjuntos`);

export function EventCard({ e, tint, past }: { e: CalEvent; tint: number; past: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const openMenu = useEventMenu(e);
  const group = e.groupId ? app.findGroup(e.groupId) : undefined;
  const live = !past && e.startsAt <= Date.now() && eventEnd(e) > Date.now();
  const when = `${eventDayLabel(e.startsAt)} · ${fmtTime(e.startsAt)}${e.endsAt ? ` a ${fmtTime(e.endsAt)}` : ''}`;

  return (
    <Press
      onPress={() => app.openDetail('event', e.id)}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`Abrir evento ${e.title}`}
    >
      <Ticket ts={e.startsAt} dim={past}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Txt v="h3" style={{ flex: 1 }}>
            {e.title}
          </Txt>
          {openMenu && <IconButton icon="more" label="Opciones del evento" size={32} onPress={openMenu} />}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="clock" size={15} color={c.inkSoft} />
          <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
            {`${fmtTime(e.startsAt)}${e.endsAt ? ` a ${fmtTime(e.endsAt)}` : ''}`}
          </Txt>
        </View>
        {!!e.place && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="mapPin" size={15} color={c.inkSoft} />
            <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
              {e.place}
            </Txt>
          </View>
        )}
        {(live || e.images.length > 0 || group) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {group && <Badge label={group.name} tone="accent" icon="users" />}
            {live && <Badge label="Ocurriendo ahora" tone="success" icon="sparkle" />}
            {e.images.length > 0 && <Badge label={attachmentsText(e.images.length)} icon="paperclip" />}
          </View>
        )}
        {!past && <TicketAttend e={e} />}
      </Ticket>
    </Press>
  );
}

/** Horario fijo: "Cada domingo · 10:00 a. m.". Va en su propio apartado, separado de los eventos sueltos. */
export function WeeklyCard({ w, tint }: { w: WeeklyEvent; tint: number }) {
  const { c } = useTheme();
  const openMenu = useWeeklyMenu(w);
  const app = useApp();
  const group = w.groupId ? app.findGroup(w.groupId) : undefined;
  const [open, setOpen] = useState(false);
  const next = nextOccurrence(w);
  const live = next.start <= Date.now() && next.end > Date.now();
  const sameDayAhead = !live && eventDayLabel(next.start) === 'Hoy';
  const time = `${fmtMinutes(w.startMin)}${w.endMin != null ? ` a ${fmtMinutes(w.endMin)}` : ''}`;

  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
        <View style={{ width: 58, height: 66, borderRadius: R.ctrl, backgroundColor: c.tints[tint], alignItems: 'center', justifyContent: 'center' }}>
          <Txt v="tiny" color="inkSoft" style={{ letterSpacing: 0.6 }}>
            CADA
          </Txt>
          <Txt v="num" style={{ fontSize: 24, lineHeight: 30 }}>
            {WEEKDAYS_SHORT[w.weekday].toUpperCase()}
          </Txt>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt v="h3">{w.title}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="clock" size={15} color={c.inkSoft} />
            <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
              {`${WEEKDAYS[w.weekday]} · ${time}`}
            </Txt>
          </View>
          {!!w.place && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="mapPin" size={15} color={c.inkSoft} />
              <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
                {w.place}
              </Txt>
            </View>
          )}
        </View>
        {openMenu && <IconButton icon="more" label="Opciones del horario" size={36} onPress={openMenu} />}
      </View>

      {!!w.body && (
        <Pressable onPress={() => setOpen(!open)} accessibilityLabel={open ? 'Mostrar menos' : 'Leer más'}>
          <Txt color="inkSoft" numberOfLines={open ? undefined : 2}>
            {w.body}
          </Txt>
        </Pressable>
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          small
          variant="soft"
          icon="calendar"
          label="Al calendario"
          style={{ flex: 1 }}
          onPress={() => void addWeeklyToCalendar(w).then((ok) => !ok && app.showToast({ kind: 'error', message: 'Este dispositivo no permite compartir archivos.' })).catch(() => app.showToast({ kind: 'error', message: 'No se pudo crear el evento.' }))}
        />
        <Button small variant="soft" icon="send" label="Compartir" style={{ flex: 1 }} onPress={() => void shareWeeklyText(w, app.cong?.name).catch(() => {})} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {group && <Badge label={group.name} tone="accent" icon="users" />}
        {live ? <Badge label="Ocurriendo ahora" tone="success" icon="sparkle" /> : sameDayAhead ? <Badge label="Hoy" tone="accent" icon="calendar" /> : null}
        <Txt v="small" color="inkSoft">
          {live ? 'En curso' : `Próxima vez: ${eventDayLabel(next.start)}`}
        </Txt>
      </View>
    </Card>
  );
}
