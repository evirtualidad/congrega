import React from 'react';
import { View } from 'react-native';
import { Card } from './Chrome';
import { Icon, IconName } from './Icon';
import { Press } from './Motion';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { eventDayLabel, fmtTime, monthShort } from '../data/format';
import { inviteWhatsApp } from '../lib/invite';
import { AttendButton } from '../screens/EventsScreen';

type Step = { key: string; icon: IconName; title: string; hint: string; done: boolean; onPress: () => void };

/** Guía para el administrador de una congregación nueva: desaparece sola al completar los pasos. */
export function StartGuide() {
  const { c } = useTheme();
  const app = useApp();
  if (!app.isAdmin || !app.cong) return null;
  const cong = app.cong;
  const steps: Step[] = [
    { key: 'invite', icon: 'send', title: 'Invita a tu gente', hint: 'Comparte el código por WhatsApp', done: app.members.filter((m) => m.status === 'active').length > 1, onPress: () => inviteWhatsApp(cong.name, cong.code) },
    { key: 'post', icon: 'book', title: 'Publica tu primer comunicado', hint: 'Un aviso o el boletín de la semana', done: app.published.length > 0, onPress: () => app.openSheet('announcement') },
    { key: 'event', icon: 'calendar', title: 'Agenda un evento', hint: 'Un culto o una reunión', done: app.eventsUpcoming.length > 0 || app.eventsPast.length > 0 || app.eventsWeekly.length > 0, onPress: () => app.openSheet('event') },
    { key: 'group', icon: 'users', title: 'Crea un grupo', hint: 'Jóvenes, alabanza, células…', done: app.groups.length > 0, onPress: () => app.openSheet('group') },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <Card tint={0} style={{ borderRadius: R.tile, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <Txt v="h3">Pon en marcha tu congregación</Txt>
        <Txt v="smallS" color="inkSoft">
          {done} de {steps.length}
        </Txt>
      </View>
      {steps.map((s) => (
        <Press key={s.key} onPress={s.onPress} disabled={s.done} accessibilityRole="button" accessibilityLabel={`${s.title}${s.done ? ', hecho' : ''}`} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, opacity: s.done ? 0.55 : 1 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: s.done ? c.success : c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={s.done ? 'check' : s.icon} size={17} color={s.done ? c.surface : c.accent} stroke={2.2} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="bodyS" style={s.done ? { textDecorationLine: 'line-through' } : undefined}>
              {s.title}
            </Txt>
            {!s.done && (
              <Txt v="tiny" color="inkSoft">
                {s.hint}
              </Txt>
            )}
          </View>
          {!s.done && <Icon name="chevronRight" size={18} color={c.inkFaint} />}
        </Press>
      ))}
    </Card>
  );
}

/** El siguiente evento del calendario, con "Asistiré" a un toque. */
export function NextEvent() {
  const { c } = useTheme();
  const app = useApp();
  const e = app.eventsUpcoming[0];
  if (!e) return null;
  const live = e.startsAt <= Date.now();
  const where = e.place ? ` · ${e.place}` : '';
  return (
    <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="calendar" size={18} color={c.accent} stroke={2.1} />
      <Txt v="h3">{live ? 'Ocurriendo ahora' : 'Próximo evento'}</Txt>
    </View>
    <Press onPress={() => app.openDetail('event', e.id)} scaleTo={0.99} accessibilityRole="button" accessibilityLabel={`Próximo evento: ${e.title}`}>
      <Card tint={1} style={{ gap: 12, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={{ width: 54, height: 60, borderRadius: R.ctrl, backgroundColor: c.tints[2], alignItems: 'center', justifyContent: 'center' }}>
            <Txt v="tiny" color="inkSoft">
              {monthShort(e.startsAt)}
            </Txt>
            <Txt v="num" style={{ fontSize: 26, lineHeight: 30 }}>
              {new Date(e.startsAt).getDate()}
            </Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="h3" numberOfLines={2}>
              {e.title}
            </Txt>
            <Txt v="small" color="inkSoft" numberOfLines={2}>
              {`${eventDayLabel(e.startsAt)} · ${fmtTime(e.startsAt)}${where}`}
            </Txt>
          </View>
        </View>
        {!live && <AttendButton e={e} />}
      </Card>
    </Press>
    </View>
  );
}
