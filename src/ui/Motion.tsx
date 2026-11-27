import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Pressable } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { EASE, T, dur, reduceMotion } from './motion-tokens';

/**
 * Movimiento de Congrega.
 * Todo usa Animated con driver nativo (transform/opacity) para que se vea igual y fluido en iOS y Android.
 * Principio: el movimiento responde a una acción (tocar, cambiar de sección, enviar) o presenta una pantalla
 * UNA sola vez al entrar (no se repite al volver a una sección); nada se mueve en bucle salvo la pantalla de espera.
 * Tiempos: ver motion-tokens.ts. Respeta "Reducir movimiento" del teléfono.
 */

/** Si es false, los <Reveal> de esa sección aparecen ya puestos (se usa al volver a una sección ya vista). */
export const RevealContext = createContext(true);

const APressable = Animated.createAnimatedComponent(Pressable);

/** Hace que el siguiente cambio de layout (aparecer, desaparecer, reordenar) se deslice en vez de saltar. */
export function smooth() {
  LayoutAnimation.configureNext({
    duration: dur(220),
    create: { type: 'easeInEaseOut', property: 'opacity' },
    update: { type: 'easeInEaseOut' },
    delete: { type: 'easeInEaseOut', property: 'opacity' },
  });
}

/** Pressable con rebote elástico al tocar. No pases `transform` en el estilo. */
export function Press({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number }) {
  const s = useRef(new Animated.Value(1)).current;
  // Reacción corta y sin rebote: se siente el toque, no un resorte.
  const to = (v: number) =>
    Animated.timing(s, { toValue: reduceMotion() ? 1 : Math.max(v, 0.96), duration: v === 1 ? T.base : 90, easing: EASE.out, useNativeDriver: true }).start();
  return (
    <APressable
      {...rest}
      onPressIn={(e) => {
        to(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
      style={[style, { transform: [{ scale: s }] }]}
    >
      {children as React.ReactNode}
    </APressable>
  );
}

/** Entrada escalonada: sube y aparece. `index` define el orden; `delay` suma espera (ms). */
export function Reveal({
  children,
  index = 0,
  delay = 0,
  from = 12,
  style,
}: {
  children: React.ReactNode;
  index?: number;
  delay?: number;
  from?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const play = useContext(RevealContext) && !reduceMotion();
  const v = useRef(new Animated.Value(play ? 0 : 1)).current;
  useEffect(() => {
    if (!play) return;
    // Escalonado corto: las primeras 5 piezas entran en cascada; el resto aparece junto con la quinta.
    Animated.timing(v, {
      toValue: 1,
      duration: T.slow,
      delay: delay + Math.min(index, 5) * 45,
      easing: EASE.out,
      useNativeDriver: true,
    }).start();
  }, [v, index, delay, play]);
  const dy = Math.min(from, 14);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Aparece con un rebote (miniaturas, botón flotante). */
export function Pop({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(reduceMotion() ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion()) return;
    Animated.sequence([
      Animated.delay(delay),
      Animated.spring(v, { toValue: 1, friction: 9, tension: 110, useNativeDriver: true }),
    ]).start();
  }, [v, delay]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Rebota cada vez que cambia `trigger` (corazón, check). No anima en el primer render. */
export function PopOnChange({ trigger, children }: { trigger: unknown; children: React.ReactNode }) {
  const s = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduceMotion()) return;
    s.setValue(0.75);
    Animated.spring(s, { toValue: 1, friction: 6, tension: 220, useNativeDriver: true }).start();
  }, [trigger, s]);
  return <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>;
}

/** Número que cuenta hasta su valor. */
export function useCount(target: number, duration = 500) {
  const [n, setN] = useState(0);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, {
      toValue: target,
      duration: dur(duration),
      delay: reduceMotion() ? 0 : 100,
      easing: EASE.out,
      useNativeDriver: false,
    }).start();
    return () => v.removeListener(id);
  }, [target, duration, v]);
  return n;
}

/** Parallax del titular: al bajar, se desvanece, se encoge y se queda atrás. */
export function useScrollFx() {
  const y = useRef(new Animated.Value(0)).current;
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true });
  const hero = {
    opacity: y.interpolate({ inputRange: [0, 150], outputRange: [1, 0.3], extrapolate: 'clamp' }),
    transformOrigin: 'left top',
    transform: [
      { translateY: y.interpolate({ inputRange: [0, 300], outputRange: [0, 40], extrapolateLeft: 'clamp' }) },
      { scale: y.interpolate({ inputRange: [-150, 0, 300], outputRange: [1.03, 1, 0.95], extrapolate: 'clamp' }) },
    ],
  };
  return { onScroll, hero, y };
}

/** Sacudida horizontal para errores. */
export function useShake() {
  const x = useRef(new Animated.Value(0)).current;
  const shake = () =>
    Animated.sequence(
      [-11, 11, -8, 8, -4, 0].map((v) => Animated.timing(x, { toValue: v, duration: 55, useNativeDriver: true })),
    ).start();
  return { x, shake };
}

/** Cambio de fase (acceso, en revisión, app): la pantalla nueva aparece creciendo desde el 96 %. */
export function Enter({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(reduceMotion() ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: dur(T.slow), easing: EASE.out, useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View style={{ flex: 1, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}
