import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { R, useTheme } from '../theme';
import { fmtMonthYear, startOfDay } from '../data/format';
import { Icon } from './Icon';
import { Press } from './Motion';
import { Txt } from './Txt';

const WEEK = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

/** Calendario mensual simple (sin dependencias nativas). Conserva la hora del valor recibido. */
export function DatePicker({ value, onChange, minDate }: { value: number; onChange: (ts: number) => void; minDate?: number }) {
  const { c } = useTheme();
  const sel = new Date(value);
  const [view, setView] = useState({ y: sel.getFullYear(), m: sel.getMonth() });
  const min = minDate != null ? startOfDay(minDate) : 0;
  const today = startOfDay(Date.now());

  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  const move = (d: number) => setView((v) => {
    const n = new Date(v.y, v.m + d, 1);
    return { y: n.getFullYear(), m: n.getMonth() };
  });
  const prevOk = new Date(view.y, view.m, 1).getTime() > startOfDay(min || today) - 31 * 86_400_000 && new Date(view.y, view.m, 0).getTime() >= min;

  const pick = (day: number) => {
    const d = new Date(value);
    d.setFullYear(view.y, view.m, day);
    onChange(d.getTime());
  };

  return (
    <View style={{ backgroundColor: c.surface, borderRadius: R.card, borderWidth: 1, borderColor: c.line, padding: 12, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={() => move(-1)} disabled={!prevOk} accessibilityLabel="Mes anterior" hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: prevOk ? 1 : 0.3 }}>
          <Icon name="chevronLeft" size={20} color={c.ink} />
        </Pressable>
        <Txt v="smallS">{fmtMonthYear(view.y, view.m)}</Txt>
        <Pressable onPress={() => move(1)} accessibilityLabel="Mes siguiente" hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevronRight" size={20} color={c.ink} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEK.map((w, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', paddingBottom: 4 }}>
            <Txt v="tiny" color="inkFaint">
              {w}
            </Txt>
          </View>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {cells.slice(r * 7, r * 7 + 7).map((day, i) => {
            if (day == null) return <View key={i} style={{ flex: 1, height: 42 }} />;
            const ts = new Date(view.y, view.m, day).getTime();
            const disabled = ts < min;
            const on = startOfDay(value) === ts;
            const isToday = today === ts;
            return (
              <Pressable
                key={i}
                disabled={disabled}
                onPress={() => pick(day)}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled }}
                accessibilityLabel={new Date(ts).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })}
                style={{ flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.accent : 'transparent',
                    borderWidth: isToday && !on ? 1.5 : 0,
                    borderColor: c.accent,
                    opacity: disabled ? 0.3 : 1,
                  }}
                >
                  <Txt v="smallS" style={{ color: on ? c.accentInk : c.ink }}>
                    {day}
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Step({ icon, label, onPress }: { icon: 'plus' | 'minus'; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scaleTo={0.88} hitSlop={6} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={16} color={c.ink} stroke={2.2} />
    </Press>
  );
}

/** Hora con pasos: horas de 1 en 1, minutos de 5 en 5 y a. m. / p. m. Conserva el día del valor recibido. */
export function TimePicker({ value, onChange, label }: { value: number; onChange: (ts: number) => void; label: string }) {
  const { c } = useTheme();
  const d = new Date(value);
  const h24 = d.getHours();
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const min = d.getMinutes();

  const set = (h: number, m: number) => {
    const n = new Date(value);
    n.setHours(h, m, 0, 0);
    onChange(n.getTime());
  };
  const stepH = (dir: number) => set((h24 + dir + 24) % 24, min);
  const stepM = (dir: number) => set(h24, (Math.round(min / 5) * 5 + dir * 5 + 60) % 60);
  const setPm = (v: boolean) => set(v ? (h24 % 12) + 12 : h24 % 12, min);
  const two = (n: number) => String(n).padStart(2, '0');

  return (
    <View style={{ gap: 8 }}>
      <Txt v="smallS" color="inkSoft">
        {label}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: c.surface, borderRadius: R.card, borderWidth: 1, borderColor: c.line, paddingVertical: 10, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Step icon="minus" label="Una hora menos" onPress={() => stepH(-1)} />
          <Txt v="h3" style={{ minWidth: 30, textAlign: 'center' }}>
            {h12}
          </Txt>
          <Step icon="plus" label="Una hora más" onPress={() => stepH(1)} />
        </View>
        <Txt v="h3">:</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Step icon="minus" label="Cinco minutos menos" onPress={() => stepM(-1)} />
          <Txt v="h3" style={{ minWidth: 30, textAlign: 'center' }}>
            {two(min)}
          </Txt>
          <Step icon="plus" label="Cinco minutos más" onPress={() => stepM(1)} />
        </View>
        <View style={{ backgroundColor: c.surfaceAlt, borderRadius: 18, padding: 3, gap: 2 }}>
          {[false, true].map((isPm) => (
            <Pressable
              key={String(isPm)}
              onPress={() => setPm(isPm)}
              accessibilityRole="button"
              hitSlop={{ top: 7, bottom: 7, left: 2, right: 2 }}
              accessibilityState={{ selected: pm === isPm }}
              accessibilityLabel={isPm ? 'p. m.' : 'a. m.'}
              style={{ width: 52, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: pm === isPm ? c.accent : 'transparent' }}
            >
              <Txt v="tiny" style={{ color: pm === isPm ? c.accentInk : c.inkSoft }}>
                {isPm ? 'p. m.' : 'a. m.'}
              </Txt>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
