import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Mark } from '../ui/Art';
import { Button } from '../ui/Controls';
import { Press, Reveal } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { useInsets } from '../ui/Chrome';
import { EASE, reduceMotion } from '../ui/motion-tokens';
import { useTheme } from '../theme';
import type { Palette } from '../theme';

/** Se guarda al terminar o saltar: el onboarding solo aparece la primera vez que se abre la app. */
export const ONBOARD_KEY = 'congrega.onboarded.v1';
export const markOnboarded = () => AsyncStorage.setItem(ONBOARD_KEY, '1').catch(() => {});

const SLIDES = [
  { a: 'Tu congregación,', b: 'a un toque.', body: 'Comunicados, peticiones y avisos de tu iglesia, siempre contigo.' },
  { a: 'Entérate de', b: 'todo al instante.', body: 'Recibe los comunicados de tus líderes y una notificación cuando haya algo nuevo.' },
  { a: 'Oren', b: 'unos por otros.', body: 'Comparte peticiones de oración y mira cuántos hermanos están orando contigo.' },
  { a: 'Entra con', b: 'tu código.', body: 'Pídele a tu líder el código de la congregación. Un administrador aprobará tu acceso.' },
];

/** Ilustraciones en código, con los mismos colores y formas del resto de la app (arcos, luz, colinas). */
function Layer({ style, children }: { style?: object; children: React.ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 300 300">
        {children}
      </Svg>
    </Animated.View>
  );
}

/**
 * Una sola pieza se mueve por diapositiva, y solo cuando esa diapositiva está a la vista:
 * 1 sale el sol · 2 suena la campana · 3 se enciende la llama · 4 se confirma el acceso.
 * Entrada ~600 ms y luego un movimiento lento y suave; con "Reducir movimiento" todo queda quieto.
 */
function useLive(active: boolean, ambient: 'breathe' | 'ring' | 'none') {
  const enter = useRef(new Animated.Value(reduceMotion() ? 1 : 0)).current;
  const amb = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion()) {
      enter.setValue(1);
      return;
    }
    if (!active) {
      enter.setValue(0);
      amb.setValue(0);
      return;
    }
    const e = Animated.timing(enter, { toValue: 1, duration: 650, delay: 180, easing: EASE.out, useNativeDriver: true });
    e.start();
    let loop: Animated.CompositeAnimation | null = null;
    if (ambient === 'breathe') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(amb, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(amb, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
    } else if (ambient === 'ring') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.delay(1100),
          Animated.timing(amb, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
          Animated.delay(2600),
          Animated.timing(amb, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );
    }
    const id = setTimeout(() => loop?.start(), 900);
    return () => {
      clearTimeout(id);
      e.stop();
      loop?.stop();
    };
  }, [active, ambient, enter, amb]);
  return { enter, amb };
}

function Illustration({ i, c, dark, active }: { i: number; c: Palette; dark: boolean; active: boolean }) {
  const t = c.tints;
  const paper = dark ? c.surface : '#FFFFFF';
  const sun = useLive(active && i === 0, 'breathe');
  const bell = useLive(active && i === 1, 'ring');
  const fire = useLive(active && i === 2, 'breathe');
  const ok = useLive(active && i === 3, 'none');
  const ink = dark ? '#2A1B00' : '#5A3A00';
  return (
    <View style={{ width: '100%', height: '100%' }}>
    <Svg width="100%" height="100%" viewBox="0 0 300 300">
      {i === 0 && (
        <>
          <Circle cx={96} cy={170} r={86} fill={t[0]} />
          <Circle cx={206} cy={170} r={86} fill={t[2]} />
          <Circle cx={150} cy={96} r={70} fill={t[1]} />
          <Path d="M92 262V132a58 58 0 0 1 116 0V262z" fill={c.accent} />
          <Path d="M92 262V222Q124 202 152 218T208 210V262z" fill={paper} opacity={0.6} />
        </>
      )}
      {i === 1 && (
        <>
          <Circle cx={150} cy={150} r={118} fill={t[0]} />
          <Rect x={62} y={60} width={176} height={104} rx={20} fill={paper} transform="rotate(-6 150 112)" opacity={0.7} />
          <Rect x={54} y={100} width={192} height={118} rx={22} fill={paper} />
          <Rect x={76} y={124} width={96} height={12} rx={6} fill={c.accent} />
          <Rect x={76} y={148} width={140} height={9} rx={4.5} fill={c.line} />
          <Rect x={76} y={166} width={118} height={9} rx={4.5} fill={c.line} />
          <Rect x={76} y={190} width={54} height={14} rx={7} fill={c.accentSoft} />
        </>
      )}
      {i === 2 && (
        <>
          <Circle cx={150} cy={160} r={124} fill={t[2]} opacity={0.55} />
          <Circle cx={150} cy={160} r={88} fill={t[2]} />
          <Circle cx={62} cy={106} r={20} fill={t[0]} />
          <Circle cx={244} cy={96} r={14} fill={t[1]} />
          <Circle cx={238} cy={218} r={18} fill={t[3]} />
          <Circle cx={50} cy={214} r={12} fill={t[4]} />
          <Path d="M60 270Q150 232 240 270" stroke={c.accent} strokeWidth={10} strokeLinecap="round" fill="none" opacity={0.85} />
        </>
      )}
      {i === 3 && (
        <>
          <Circle cx={150} cy={150} r={120} fill={t[1]} />
          <Rect x={34} y={104} width={232} height={92} rx={26} fill={paper} />
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <Rect
              key={k}
              x={50 + k * 36}
              y={124}
              width={28}
              height={52}
              rx={10}
              fill={k < 3 ? c.accentSoft : 'transparent'}
              stroke={k < 3 ? c.accent : c.line}
              strokeWidth={2}
            />
          ))}
          <Circle cx={72} cy={64} r={14} fill={c.flame} />
        </>
      )}
    </Svg>
    {i === 0 && (
      <Layer
        style={{
          opacity: sun.enter,
          transform: [
            { translateY: sun.enter.interpolate({ inputRange: [0, 1], outputRange: [46, 0] }) },
            { scale: sun.amb.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) },
          ],
        }}
      >
        <Circle cx={150} cy={134} r={24} fill={c.flame} />
      </Layer>
    )}
    {i === 1 && (
      <Layer
        style={{
          opacity: bell.enter,
          transformOrigin: '78.7% 34.7%',
          transform: [
            { scale: bell.enter.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
            { rotate: bell.amb.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: ['0deg', '14deg', '-12deg', '8deg', '-4deg', '0deg'] }) },
          ],
        }}
      >
        <Circle cx={236} cy={104} r={22} fill={c.flame} />
        <Path d="M236 92a10 10 0 0 0-10 10v6l-4 6h28l-4-6v-6a10 10 0 0 0-10-10z" fill={ink} />
        <Circle cx={236} cy={118} r={3.6} fill={ink} />
      </Layer>
    )}
    {i === 2 && (
      <Layer
        style={{
          opacity: fire.enter,
          transformOrigin: '50% 87%',
          transform: [
            { scale: fire.enter.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
            { scaleY: fire.amb.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
          ],
        }}
      >
        <Path d="M150 70C186 118 204 148 204 180a54 54 0 0 1-108 0C96 148 114 118 150 70z" fill={c.flame} />
        <Path d="M150 130C168 156 176 170 176 188a26 26 0 0 1-52 0C124 170 132 156 150 130z" fill={dark ? '#FFE9A8' : '#FFF4CC'} />
      </Layer>
    )}
    {i === 3 && (
      <Layer
        style={{
          opacity: ok.enter,
          transformOrigin: '78.7% 68.7%',
          transform: [{ scale: ok.enter.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.4, 1.12, 1] }) }],
        }}
      >
        <Circle cx={236} cy={206} r={26} fill={c.success} />
        <Path d="M224 206l8 8 15-17" stroke={c.successInk} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Layer>
    )}
    </View>
  );
}

export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { c, dark } = useTheme();
  const { top, bottom } = useInsets();
  const { height } = useWindowDimensions();
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(0);
  const [ph, setPh] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const pager = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  const last = idx === SLIDES.length - 1;
  const small = height < 700;
  const artSize = Math.min(w * 0.86, small ? 250 : 340);

  const next = () => {
    if (last) return onDone();
    pager.current?.scrollTo({ x: (idx + 1) * w, animated: true });
  };
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (w) setIdx(Math.round(e.nativeEvent.contentOffset.x / w));
  };
  const progress = w ? Animated.divide(x, w) : new Animated.Value(0);

  return (
    <View style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      <View style={{ paddingTop: top + 8, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: top + 56 }}>
        <Reveal index={0} from={-10} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Mark size={30} color={c.accent} light="#E3E4FF" sun={c.flame} />
          <Txt v="h3">Congrega</Txt>
        </Reveal>
        <Press
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Saltar introducción"
          style={{ padding: 10, opacity: last ? 0 : 1 }}
          disabled={last}
        >
          <Txt v="smallS" color="inkSoft">
            Saltar
          </Txt>
        </Press>
      </View>

      {w > 0 && (
        <Animated.ScrollView
          ref={(r) => {
            pager.current = r as unknown as { scrollTo: (o: { x: number; animated: boolean }) => void } | null;
          }}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
            useNativeDriver: true,
            listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => settle(e),
          })}
          onMomentumScrollEnd={settle}
          onLayout={(e: LayoutChangeEvent) => setPh(e.nativeEvent.layout.height)}
          style={{ flex: 1 }}
        >
          {SLIDES.map((s, i) => {
            const shift = x.interpolate({ inputRange: [(i - 1) * w, i * w, (i + 1) * w], outputRange: [w * 0.32, 0, -w * 0.32] });
            const fade = x.interpolate({ inputRange: [(i - 0.7) * w, i * w, (i + 0.7) * w], outputRange: [0, 1, 0], extrapolate: 'clamp' });
            const grow = x.interpolate({ inputRange: [(i - 1) * w, i * w, (i + 1) * w], outputRange: [0.86, 1, 0.86] });
            return (
              <View key={i} style={{ width: w, height: ph || undefined, paddingHorizontal: 24 }}>
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Animated.View style={{ width: artSize, height: artSize, opacity: fade, transform: [{ translateX: shift }, { scale: grow }] }}>
                    <Illustration i={i} c={c} dark={dark} active={idx === i} />
                  </Animated.View>
                </View>
                <Animated.View style={{ paddingBottom: 12, opacity: fade, transform: [{ translateX: Animated.multiply(shift, 0.5) }] }}>
                  <Hero a={s.a} b={s.b} />
                  <Txt color="inkSoft" style={{ marginTop: 14, maxWidth: 340 }}>
                    {s.body}
                  </Txt>
                </Animated.View>
              </View>
            );
          })}
        </Animated.ScrollView>
      )}

      <View style={{ paddingHorizontal: 24, paddingBottom: bottom + 20, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 22 + (SLIDES.length - 1) * 16, height: 8 }} accessibilityLabel={`Paso ${idx + 1} de ${SLIDES.length}`}>
          {SLIDES.map((_, k) => (
            <View key={k} style={{ position: 'absolute', left: k * 16, width: 8, height: 8, borderRadius: 4, backgroundColor: c.line }} />
          ))}
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              width: 22,
              height: 8,
              borderRadius: 4,
              backgroundColor: c.accent,
              transform: [{ translateX: Animated.multiply(progress, 16) }],
            }}
          />
        </View>
        <Button label={last ? 'Empezar' : 'Siguiente'} icon="arrowRight" onPress={next} style={{ minWidth: 168 }} />
      </View>
    </View>
  );
}
