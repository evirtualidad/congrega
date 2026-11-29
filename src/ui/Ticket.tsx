import React from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Icon } from './Icon';
import { PopOnChange, Press } from './Motion';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { monthShort, sameDay, WEEKDAYS_SHORT } from '../data/format';
import type { CalEvent } from '../data/types';

export const YELLOW = '#FFD23F';
const NOTCH = 20;

/** Entrada de evento: fecha a la izquierda, línea de corte con muescas y los datos a la derecha. */
export function Ticket({ ts, dim, children }: { ts: number; dim?: boolean; children: React.ReactNode }) {
  const { c, dark } = useTheme();
  const today = sameDay(ts, Date.now());
  const d = new Date(ts);
  const bg = dark ? c.surfaceAlt : '#FFFFFF';
  const dash = dark ? 'rgba(255,255,255,0.22)' : 'rgba(20,21,27,0.18)';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignSelf: 'stretch',
        backgroundColor: bg,
        borderRadius: R.card,
        overflow: 'hidden',
        borderWidth: dark ? 0 : 1,
        borderColor: c.line,
        opacity: dim ? 0.8 : 1,
      }}
    >
      <View style={{ width: 84, alignItems: 'center', justifyContent: 'center', paddingVertical: 18, gap: 4 }}>
        <Txt v="tiny" style={{ color: today ? (dark ? YELLOW : c.warn) : c.inkFaint, letterSpacing: 0.8 }}>
          {today ? 'HOY' : WEEKDAYS_SHORT[d.getDay()].toUpperCase()}
        </Txt>
        <Txt v="num" style={{ fontSize: 36, lineHeight: 44, color: c.ink }}>
          {d.getDate()}
        </Txt>
        <Txt v="small" color="inkSoft" style={{ marginTop: 2 }}>
          {monthShort(ts)}
        </Txt>
      </View>

      {/* Línea de corte: posición absoluta, así no influye en la altura del ticket */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 83, top: 14, bottom: 14, width: 2, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: -6, width: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: dash, borderRadius: 1 }} />
      </View>
      <View style={{ position: 'absolute', left: 84 - NOTCH / 2 + 1, top: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: c.bg }} />
      <View style={{ position: 'absolute', left: 84 - NOTCH / 2 + 1, bottom: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: c.bg }} />

      <View style={{ flex: 1, padding: 16, paddingLeft: 20, gap: 8, minWidth: 0 }}>{children}</View>
    </View>
  );
}

/** "Confirmar asistencia" a todo el ancho de la columna de datos, en amarillo. */
export function TicketAttend({ e }: { e: CalEvent }) {
  const { dark, c } = useTheme();
  const app = useApp();
  const ink = '#1A1A1A';
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: e.iGo }}
      accessibilityLabel="Asistiré"
      scaleTo={0.97}
      onPress={() => {
        if (!e.iGo) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        app.toggleGoing(e.id);
      }}
      style={{
        height: 44,
        borderRadius: R.pill,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: e.iGo ? 'transparent' : YELLOW,
        borderWidth: 1.5,
        borderColor: e.iGo ? (dark ? YELLOW : c.warn) : YELLOW,
      }}
    >
      <PopOnChange trigger={e.iGo}>
        <Icon name="check" size={18} color={e.iGo ? (dark ? YELLOW : c.warn) : ink} stroke={2.4} />
      </PopOnChange>
      <Txt v="smallS" style={{ color: e.iGo ? (dark ? YELLOW : c.warn) : ink }}>
        {e.iGo ? 'Asistiré' : 'Confirmar asistencia'}
      </Txt>
    </Press>
  );
}
