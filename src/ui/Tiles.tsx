import React from 'react';
import { View } from 'react-native';
import { Badge } from './Controls';
import { Icon, IconName } from './Icon';
import { Press } from './Motion';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';

/** Acceso rápido en cuadrícula: icono grande, título y una línea de apoyo. Dos por fila. */
export function QuickTile({ icon, title, hint, badge, tint = 0, onPress }: { icon: IconName; title: string; hint?: string; badge?: number; tint?: number; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={title} scaleTo={0.97} style={{ width: '48%', flexGrow: 1 }}>
      <View style={{ minHeight: 112, borderRadius: R.card, padding: 14, gap: 10, justifyContent: 'space-between', backgroundColor: c.tints[tint % c.tints.length] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={21} color={c.accent} stroke={2} />
          </View>
          {!!badge && badge > 0 && <Badge label={String(badge)} tone="warn" />}
        </View>
        <View>
          <Txt v="h3" numberOfLines={1}>
            {title}
          </Txt>
          {!!hint && (
            <Txt v="tiny" color="inkSoft" numberOfLines={2}>
              {hint}
            </Txt>
          )}
        </View>
      </View>
    </Press>
  );
}

export function TileGrid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{children}</View>;
}
