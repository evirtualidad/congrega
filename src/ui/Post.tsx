import React from 'react';
import { View } from 'react-native';
import { Card } from './Chrome';
import { Icon, IconName } from './Icon';
import { Badge } from './Controls';
import { PopOnChange, Press } from './Motion';
import { Txt } from './Txt';
import { F, useTheme } from '../theme';

/** Tarjeta de publicación: toda la tarjeta abre el detalle; los botones de dentro responden por su cuenta. */
export function PostCard({ onOpen, label, pinned, urgent, children }: { onOpen: () => void; label: string; pinned?: boolean; urgent?: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Press onPress={onOpen} scaleTo={0.99} accessibilityRole="button" accessibilityLabel={label}>
      <Card style={{ padding: 18, paddingBottom: 8, gap: 12, borderRadius: 32, overflow: 'hidden', ...(urgent ? { borderColor: c.danger, borderWidth: 1.5 } : pinned ? { borderColor: c.accent, borderWidth: 1.5 } : null) }}>
        {(pinned || urgent) && <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: urgent ? c.danger : c.accent }} />}
        {children}
      </Card>
    </Press>
  );
}

/** Encabezado: avatar, nombre y subtítulo; a la derecha el pin (si está fijada), una etiqueta de estado y el menú ⋯. */
export function PostHeader({
  avatar,
  name,
  sub,
  badge,
  pinned,
  onMenu,
  menuLabel,
}: {
  avatar: React.ReactNode;
  name: string;
  sub: string;
  badge?: { label: string; tone?: 'accent' | 'success' | 'warn' | 'danger' | 'neutral'; icon?: IconName } | null;
  /** Publicación fijada: círculo con solo el ícono, igual de grande que el botón ⋯. */
  pinned?: boolean;
  onMenu?: (() => void) | null;
  menuLabel?: string;
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {avatar}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="bodyS" numberOfLines={1} style={{ fontFamily: F.bB }}>
          {name}
        </Txt>
        <Txt v="tiny" color="inkFaint" numberOfLines={1}>
          {sub}
        </Txt>
      </View>
      {pinned && (
        <View
          accessible
          accessibilityLabel="Fijado"
          style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceAlt }}
        >
          <Icon name="pin" size={18} color={c.accent} />
        </View>
      )}
      {badge && <Badge label={badge.label} tone={badge.tone ?? 'accent'} icon={badge.icon} />}
      {onMenu && (
        <Press
          onPress={onMenu}
          scaleTo={0.9}
          accessibilityRole="button"
          accessibilityLabel={menuLabel ?? 'Opciones'}
          hitSlop={6}
          style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceAlt }}
        >
          <Icon name="more" size={20} color={c.inkSoft} />
        </Press>
      )}
    </View>
  );
}

/** Ícono + contador, sin cápsula. Sin `onPress` es solo informativo (p. ej. el ojo). */
export function Stat({
  icon,
  count,
  on,
  onColor,
  label,
  text,
  onPress,
  render,
}: {
  icon?: IconName;
  count: number;
  on: boolean;
  onColor: string;
  label: string;
  text?: string;
  onPress?: () => void;
  /** Ícono propio (las manos); recibe el color ya resuelto. */
  render?: (color: string) => React.ReactNode;
}) {
  const { c } = useTheme();
  const color = on ? onColor : c.inkSoft;
  const body = (
    <>
      <PopOnChange trigger={on}>
        {render ? render(color) : <Icon name={icon!} size={22} color={color} fill={on && icon === 'heart' ? onColor : 'none'} stroke={on ? 2.2 : 1.9} />}
      </PopOnChange>
      <PopOnChange trigger={count}>
        <Txt v="smallS" style={{ color }}>
          {text ?? count}
        </Txt>
      </PopOnChange>
    </>
  );
  const style = { minHeight: 36, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 7, paddingRight: 4 };
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${label}: ${count}`} style={style}>
        {body}
      </View>
    );
  }
  return (
    <Press onPress={onPress} scaleTo={0.92} hitSlop={8} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} style={style}>
      {body}
    </Press>
  );
}
