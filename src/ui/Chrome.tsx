import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  LayoutChangeEvent,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { F, R, lift, useTheme } from '../theme';
import { Icon, IconName } from './Icon';
import { Txt } from './Txt';
import { Pop, Press } from './Motion';
import type { ToastData } from '../data/store';

export const TAB_SPACE = 28; // la barra ya no tapa el contenido: queda debajo de él

/** Color de la barra de pestañas (oscura en ambos temas; el contenido la cubre con esquinas inferiores redondeadas). */
export const useBarColor = () => {
  const { c, dark } = useTheme();
  return dark ? c.surfaceAlt : '#1B1C24';
};

export function useInsets() {
  const i = useSafeAreaInsets();
  return { top: Math.max(i.top, 14), bottom: Math.max(i.bottom, 12) };
}

/** Alto del teclado en pantalla (0 si está oculto). Funciona igual en iOS y Android (también con edge-to-edge). */
export function useKeyboardHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', (e) => {
      setH(Math.max(0, e.endCoordinates.height));
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h;
}

/**
 * Espacio que hay que dejar abajo para que el teclado no tape el contenido, sin duplicarlo.
 * En algunos teléfonos Android la ventana ya se encoge cuando sale el teclado y en otros (y en iPhone) no:
 * se mide cuánto se encogió de verdad el contenedor y solo se agrega lo que falta.
 * Uso: `const kb = useKeyboardInset();` → `<View onLayout={kb.onLayout} style={{ flex: 1, paddingBottom: kb.inset }}>`.
 */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  const [open, setOpen] = useState(false);
  const base = useRef(0); // alto del contenedor con el teclado oculto
  const cur = useRef(0); // alto actual del contenedor
  const kbH = useRef(0); // alto del teclado (0 = oculto)
  const calc = useCallback(() => {
    if (kbH.current === 0) return setInset(0);
    const shrunk = Math.max(0, base.current - cur.current);
    setInset(Math.max(0, kbH.current - shrunk));
  }, []);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    let t: ReturnType<typeof setTimeout> | undefined;
    const show = Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', (e) => {
      kbH.current = Math.max(0, e.endCoordinates.height);
      setOpen(kbH.current > 0);
      clearTimeout(t);
      if (ios) calc();
      else t = setTimeout(calc, 80); // deja que Android termine de redimensionar la ventana
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      clearTimeout(t);
      kbH.current = 0;
      setOpen(false);
      setInset(0);
    });
    return () => {
      clearTimeout(t);
      show.remove();
      hide.remove();
    };
  }, [calc]);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      cur.current = h;
      if (kbH.current === 0) base.current = h;
      else calc();
    },
    [calc],
  );
  return { inset, onLayout, open };
}

/** Altura del teclado y coordenada Y (en pantalla) donde empieza. */
export function useKeyboardFrame() {
  const [f, setF] = useState({ h: 0, y: 0 });
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', (e) => {
      setF({ h: Math.max(0, e.endCoordinates.height), y: e.endCoordinates.screenY });
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setF({ h: 0, y: 0 }));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return f;
}

export type TabDef = { key: string; label: string; icon: IconName; badge?: number };

const PAD = 6;
const GAP = 4;
const H = 44;
const RATIO = 2.1; // la pestaña activa mide 2.1 veces una inactiva

/**
 * Dock flotante. Una sola variable `pos` (posición fraccionaria de la pestaña activa) gobierna todo:
 * la píldora se desliza, la pestaña que sale se encoge, la que entra se expande, los íconos se mezclan
 * y la etiqueta se despliega. Así el movimiento es continuo y reversible a mitad de camino.
 */
export function TabBar({ tabs, value, onChange, onReselect }: { tabs: TabDef[]; value: string; onChange: (k: string) => void; onReselect?: (k: string) => void }) {
  const { c } = useTheme();
  const barColor = useBarColor();
  const { bottom } = useInsets();
  const n = tabs.length;
  const idx = Math.max(0, tabs.findIndex((t) => t.key === value));
  const [w, setW] = useState(0);
  const [lw, setLw] = useState<Record<string, number>>({});
  const pos = useRef(new Animated.Value(idx)).current;

  useEffect(() => {
    Animated.spring(pos, { toValue: idx, useNativeDriver: false, damping: 20, stiffness: 210, mass: 0.9 }).start();
  }, [idx, pos]);

  const inner = Math.max(0, w - 2 - PAD * 2);
  const u = w ? (inner - GAP * (n - 1)) / (n - 1 + RATIO) : 0;
  const near = (j: number, reach = 1) =>
    pos.interpolate({ inputRange: [j - reach, j, j + reach], outputRange: [0, 1, 0], extrapolate: 'clamp' });

  return (
    <View style={{ paddingTop: 8, paddingBottom: Math.max(Math.round(bottom * 0.5), 8) }}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H + PAD * 2, marginHorizontal: 12 }}>
        {w > 0 && (
          <Animated.View
            style={{
              position: 'absolute',
              top: PAD,
              left: PAD,
              width: u * RATIO,
              height: H,
              borderRadius: H / 2,
              backgroundColor: c.accent,
              transform: [{ translateX: Animated.multiply(pos, u + GAP) }],
            }}
          />
        )}
        <View style={{ flexDirection: 'row', padding: PAD, gap: GAP }}>
          {tabs.map((t, j) => {
            const on = near(j);
            const labelOn = near(j, 0.7);
            const active = t.key === value;
            const labelW = lw[t.key] ?? 0;
            return (
              <Animated.View
                key={t.key}
                style={{
                  height: H,
                  width: w
                    ? pos.interpolate({
                        inputRange: [j - 1, j, j + 1],
                        outputRange: [u, u * RATIO, u],
                        extrapolate: 'clamp',
                      })
                    : undefined,
                }}
              >
                <Pressable
                  accessibilityRole="tab"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (active) {
                      onReselect?.(t.key);
                      return;
                    }
                    Haptics.selectionAsync().catch(() => {});
                    onChange(t.key);
                  }}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
                >
                  <Animated.View
                    style={{
                      width: 24,
                      height: 24,
                      transform: [{ scale: on.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }],
                    }}
                  >
                    <Animated.View style={{ position: 'absolute', opacity: on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
                      <Icon name={t.icon} size={24} color="rgba(255,255,255,0.58)" />
                    </Animated.View>
                    <Animated.View style={{ position: 'absolute', opacity: on }}>
                      <Icon name={t.icon} size={24} color={c.accentInk} />
                    </Animated.View>
                    {!!t.badge && (
                      <Animated.View
                        style={{
                          position: 'absolute',
                          top: -7,
                          right: -10,
                          minWidth: 18,
                          height: 18,
                          borderRadius: 9,
                          backgroundColor: c.danger,
                          alignItems: 'center',
                          justifyContent: 'center',
                          paddingHorizontal: 4,
                          borderWidth: 2,
                          borderColor: barColor,
                          opacity: on.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                        }}
                      >
                        <Txt v="tiny" style={{ color: '#fff', fontSize: 10.5, lineHeight: 13, fontFamily: F.bB }}>
                          {t.badge}
                        </Txt>
                      </Animated.View>
                    )}
                  </Animated.View>
                  <Animated.View
                    style={{
                      overflow: 'hidden',
                      opacity: labelOn,
                      width: labelOn.interpolate({ inputRange: [0, 1], outputRange: [0, labelW] }),
                      marginLeft: labelOn.interpolate({ inputRange: [0, 1], outputRange: [0, 8] }),
                    }}
                  >
                    <Txt v="smallS" color="accentInk" numberOfLines={1} style={{ width: labelW }}>
                      {t.label}
                    </Txt>
                  </Animated.View>
                </Pressable>
                {/* medición invisible del ancho del texto */}
                <Txt
                  v="smallS"
                  numberOfLines={1}
                  style={{ position: 'absolute', opacity: 0, left: 0, top: 0 }}
                  onLayout={(e) => {
                    const lwNew = Math.ceil(e.nativeEvent.layout.width) + 2;
                    setLw((s) => (s[t.key] === lwNew ? s : { ...s, [t.key]: lwNew }));
                  }}
                >
                  {t.label}
                </Txt>
              </Animated.View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Botón de acción flotante extendido: entra con rebote y se hunde al tocarlo. */
export function Fab({ label, icon = 'plus', onPress }: { label: string; icon?: IconName; onPress: () => void }) {
  const { c } = useTheme();
  const { bottom } = useInsets();
  return (
    <Pop delay={200} style={{ position: 'absolute', right: 20, bottom: 20 }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={[
          {
            height: 58,
            paddingLeft: 18,
            paddingRight: 22,
            borderRadius: 29,
            backgroundColor: c.ink,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          },
          lift(c, 3),
        ]}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: '#FFD23F',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={18} color="#1A1A1A" stroke={2.4} />
        </View>
        <Txt v="btn" style={{ color: c.bg }}>
          {label}
        </Txt>
      </Press>
    </Pop>
  );
}

/** Hoja inferior propia: sube con resorte y se cierra arrastrándola hacia abajo. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { c } = useTheme();
  const { height } = useWindowDimensions();
  const { top, bottom } = useInsets();
  const kbf = useKeyboardFrame();
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const [room, setRoom] = useState({ h: height, bottom: height }); // alto y borde inferior (en pantalla) del contenedor
  const measure = () =>
    box.current?.measureInWindow((_x: number, py: number, _w: number, h: number) => {
      if (h > 0) setRoom((r) => (Math.abs(r.h - h) < 0.5 && Math.abs(r.bottom - (py + h)) < 0.5 ? r : { h, bottom: py + h }));
    });
  // Android con edge-to-edge puede achicar el contenedor por sí solo; iOS no. Se cuenta solo el tramo del teclado que de verdad lo tapa.
  const kb = kbf.h > 0 ? Math.max(0, Math.min(kbf.h, room.bottom - (kbf.y || room.bottom - kbf.h))) : 0;
  const avail = room.h - kb;
  const [mounted, setMounted] = useState(visible);
  const y = useRef(new Animated.Value(height)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 3,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 100 || g.vy > 0.8) closeRef.current();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 3 }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;

  useEffect(() => {
    if (visible) {
      drag.setValue(0);
      setMounted(true);
      Animated.parallel([
        Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 190, mass: 0.95 }),
        Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(y, { toValue: height, duration: 260, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start(({ finished }) => finished && setMounted(false));
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mounted) measure();
  }, [mounted, kbf.h, kbf.y]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: c.scrim,
            opacity: Animated.multiply(fade, drag.interpolate({ inputRange: [0, 320], outputRange: [1, 0.25], extrapolate: 'clamp' })),
          },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Cerrar" />
      </Animated.View>
      <View
        ref={box}
        collapsable={false}
        onLayout={measure}
        style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: kb, pointerEvents: 'box-none' }}
      >
        <Animated.View
          style={{
            transform: [{ translateY: Animated.add(y, drag) }],
            backgroundColor: c.bg,
            borderTopLeftRadius: 34,
            borderTopRightRadius: 34,
            // Con teclado abierto la hoja nunca pasa de lo que queda libre: el título y el botón de cerrar siguen visibles.
            maxHeight: Math.max(220, Math.min(height * 0.92, avail - top - 8)),
            paddingBottom: kb ? 8 : bottom + 8,
          }}
        >
          <View {...pan.panHandlers}>
            <View style={{ alignItems: 'center', paddingTop: 10 }}>
              <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: c.line }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingTop: 14, paddingBottom: 8 }}>
              <Txt v="title">{title}</Txt>
              <Press
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="x" size={18} color={c.ink} />
              </Press>
            </View>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingVertical: 8, gap: 18 }}>
            {children}
          </ScrollView>
          {footer && <View style={{ paddingHorizontal: 22, paddingTop: 10 }}>{footer}</View>}
        </Animated.View>
      </View>
    </View>
  );
}

/** Aviso superior: simula la notificación push y confirma acciones. */
export function Toast({ toast, onDone }: { toast: ToastData | null; onDone: () => void }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const y = useRef(new Animated.Value(-160)).current;
  const [shown, setShown] = useState<ToastData | null>(null);

  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    y.setValue(-160);
    Animated.spring(y, { toValue: 0, friction: 10, tension: 120, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(y, { toValue: -160, duration: 260, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(onDone);
    }, 4200);
    return () => clearTimeout(t);
  }, [toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown) return null;
  const isPush = shown.kind === 'push';
  const err = shown.kind === 'error';
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: 14,
          right: 14,
          top: top + 6,
          transform: [{ translateY: y }],
          borderRadius: 22,
          padding: 14,
          flexDirection: 'row',
          gap: 12,
          alignItems: 'center',
          backgroundColor: c.ink,
          pointerEvents: 'box-none',
        },
        lift(c, 3),
      ]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: isPush ? 11 : 19,
          backgroundColor: err ? c.danger : isPush ? c.accent : c.success,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={err ? 'x' : isPush ? 'flame' : 'check'} size={20} color={isPush ? c.accentInk : err ? '#fff' : c.successInk} stroke={2.4} />
      </View>
      <View style={{ flex: 1 }}>
        {shown.title && (
          <Txt v="smallS" style={{ color: c.bg }}>
            {shown.title}
          </Txt>
        )}
        <Txt v="small" style={{ color: c.bg, opacity: 0.9 }}>
          {shown.message}
        </Txt>
      </View>
    </Animated.View>
  );
}

export function Card({ children, tint, style }: { children: React.ReactNode; tint?: number; style?: object }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: tint === undefined ? c.surface : c.tints[tint],
          borderRadius: R.card,
          padding: 18,
          borderWidth: 1,
          borderColor: c.line,
        },
        tint === undefined ? lift(c, 2) : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}
