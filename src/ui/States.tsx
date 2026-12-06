import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, RefreshControl, View } from 'react-native';
import { Button } from './Controls';
import { Card } from './Chrome';
import { Icon, IconName } from './Icon';
import { Pop } from './Motion';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';

/** Estado vacío: un círculo de color con su icono, qué falta y, si se puede, el botón para resolverlo. */
export function EmptyState({
  icon,
  tint,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  tint: number;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 28, paddingHorizontal: 12 }}>
      <Pop>
        <View style={{ width: 92, height: 92, borderRadius: 46, backgroundColor: c.tints[tint], alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={26} color={c.accent} stroke={2} />
          </View>
        </View>
      </Pop>
      <Txt v="h3" align="center">
        {title}
      </Txt>
      <Txt color="inkSoft" align="center" style={{ maxWidth: 300 }}>
        {text}
      </Txt>
      {actionLabel && onAction ? (
        <View style={{ marginTop: 6 }}>
          <Button label={actionLabel} icon="plus" small onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

/** Bloque gris que late suavemente mientras llegan los datos. */
export function Skeleton({ w, h, r = 8, style }: { w?: number | `${number}%`; h: number; r?: number; style?: object }) {
  const { c } = useTheme();
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.5, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[{ width: w ?? '100%', height: h, borderRadius: r, backgroundColor: c.surfaceAlt, opacity: v }, style]} />;
}

/** Tres tarjetas fantasma con la forma de los comunicados. */
export function FeedSkeleton() {
  return (
    <View style={{ gap: 18 }} accessibilityLabel="Cargando comunicados">
      {[0, 1, 2].map((i) => (
        <Card key={i} style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Skeleton w={40} h={40} r={20} />
            <View style={{ flex: 1, gap: 8 }}>
              <Skeleton w="45%" h={12} />
              <Skeleton w="30%" h={10} />
            </View>
          </View>
          <Skeleton w="80%" h={18} />
          {i === 0 ? <Skeleton h={150} r={R.ctrl} /> : null}
          <View style={{ gap: 8 }}>
            <Skeleton h={12} />
            <Skeleton w="70%" h={12} />
          </View>
        </Card>
      ))}
    </View>
  );
}

/** Deslizar hacia abajo para actualizar: se pasa como `refreshControl` a cualquier ScrollView. */
export function usePullRefresh(tint?: string) {
  const { c } = useTheme();
  const app = useApp();
  const [on, setOn] = useState(false);
  return (
    <RefreshControl
      refreshing={on}
      tintColor={tint ?? c.accent}
      colors={[c.accent]}
      progressBackgroundColor={c.surface}
      onRefresh={() => {
        setOn(true);
        void app.refresh().finally(() => setOn(false));
      }}
    />
  );
}
