import React from 'react';
import { View } from 'react-native';
import { R, useTheme } from '../theme';
import { expiryInfo } from '../data/format';
import type { DurationOption } from '../data/types';
import { Badge } from './Controls';
import { Press } from './Motion';
import { Txt } from './Txt';
import { useApp } from '../data/store';

/** Etiqueta con el tiempo que le queda; se pone ámbar cuando falta menos de un día. */
export function ExpiryTag({ expiresAt }: { expiresAt: number | null }) {
  const app = useApp();
  const e = expiryInfo(expiresAt, app.now);
  return <Badge label={e.label} tone={e.soon ? 'warn' : 'neutral'} icon={e.permanent ? 'infinity' : 'clock'} />;
}

/** Elige cuánto tiempo permanece publicado algo. */
export function DurationPicker({
  label,
  options,
  value,
  onChange,
  help,
}: {
  label: string;
  options: DurationOption[];
  value: number | null;
  onChange: (v: number | null) => void;
  help?: string;
}) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Txt v="smallS" color="inkSoft">
        {label}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => {
          const on = o.days === value;
          return (
            <Press
              key={o.label}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              onPress={() => onChange(o.days)}
              scaleTo={0.94}
              style={{
                height: 42,
                paddingHorizontal: 16,
                borderRadius: R.pill,
                justifyContent: 'center',
                backgroundColor: on ? c.accent : c.surfaceAlt,
                borderWidth: 1,
                borderColor: on ? c.accent : c.line,
              }}
            >
              <Txt v="smallS" style={{ color: on ? c.accentInk : c.ink }}>
                {o.label}
              </Txt>
            </Press>
          );
        })}
      </View>
      {!!help && (
        <Txt v="small" color="inkSoft">
          {help}
        </Txt>
      )}
    </View>
  );
}
