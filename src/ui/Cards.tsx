import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { F, R, useTheme } from '../theme';
import { Icon } from './Icon';
import { Press } from './Motion';
import { Txt } from './Txt';

const AVATAR_COLORS = ['#5B5FEF', '#D6336C', '#D9780F', '#0F9D6B', '#0A8FB5', '#7C4DDB', '#D64545', '#2F6FDB'];

export function Avatar({ name, size = 40, tint }: { name: string; size?: number; tint?: number }) {
  const { c } = useTheme();
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  // Color propio por persona: depende de todo el nombre, así dos personas con las mismas iniciales casi nunca coinciden.
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const bg = tint !== undefined ? c.tints[tint % c.tints.length] : AVATAR_COLORS[h % AVATAR_COLORS.length];
  const fg = tint !== undefined ? c.ink : '#FFFFFF';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Txt v="smallS" style={{ fontSize: size * 0.36, lineHeight: size * 0.44, fontFamily: F.d700, color: fg }}>
        {initials}
      </Txt>
    </View>
  );
}

/** Pieza central de la app: "Estoy orando" enciende una vela que sigue parpadeando mientras esté encendida. */
export function PrayButton({ lit, count, onPress }: { lit: boolean; count: number; onPress: () => void }) {
  const { c } = useTheme();
  const glow = useRef(new Animated.Value(lit ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const flick = useRef(new Animated.Value(0)).current;
  const bump = useRef(new Animated.Value(1)).current;
  const firstCount = useRef(true);

  useEffect(() => {
    Animated.timing(glow, { toValue: lit ? 1 : 0, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    if (!lit) {
      flick.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flick, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(flick, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [lit, glow, flick]);

  useEffect(() => {
    if (firstCount.current) {
      firstCount.current = false;
      return;
    }
    bump.setValue(1.18);
    Animated.spring(bump, { toValue: 1, friction: 8, tension: 200, useNativeDriver: true }).start();
  }, [count, bump]);

  const press = () => {
    if (!lit) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      pop.setValue(0.6);
      Animated.spring(pop, { toValue: 1, friction: 7, tension: 170, useNativeDriver: true }).start();
      ring.setValue(0);
      Animated.timing(ring, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
    onPress();
  };

  const label = count === 0 ? 'Sé la primera persona en orar' : count === 1 ? '1 persona orando' : `${count} personas orando`;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ selected: lit }}
        accessibilityLabel="Estoy orando"
        onPress={press}
        scaleTo={0.94}
        style={{
          height: 48,
          borderRadius: R.pill,
          paddingLeft: 10,
          paddingRight: 18,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: lit ? c.warnSoft : c.surface,
          borderWidth: 1.5,
          borderColor: lit ? c.flame : c.line,
        }}
      >
        <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={{
              position: 'absolute',
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: c.flame,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.3] }),
              transform: [{ scale: flick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) }],
            }}
          />
          <Animated.View
            style={{
              position: 'absolute',
              width: 32,
              height: 32,
              borderRadius: 16,
              borderWidth: 2,
              borderColor: c.flame,
              opacity: ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.7, 0] }),
              transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2.4] }) }],
            }}
          />
          <Animated.View
            style={{
              transform: [
                { scale: pop },
                { scale: flick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
                { rotate: flick.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
              ],
            }}
          >
            <Icon name="flame" size={22} color={lit ? c.flame : c.inkFaint} fill={lit ? c.flame : 'none'} stroke={lit ? 1.6 : 1.9} />
          </Animated.View>
        </View>
        <Txt v="smallS" color={lit ? 'warn' : 'ink'}>
          Estoy orando
        </Txt>
      </Press>
      <Animated.View style={{ flex: 1, transform: [{ scale: bump }], transformOrigin: 'left center' }}>
        <Txt v="small" color="inkSoft">
          {label}
        </Txt>
      </Animated.View>
    </View>
  );
}
