import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { R, lift, useTheme } from '../theme';
import { useApp } from '../data/store';
import type { DialogData, MenuData, ViewerData } from '../data/store';
import { Art } from './Art';
import { Button } from './Controls';
import { Sheet, useInsets } from './Chrome';
import { Icon, IconName } from './Icon';
import { Press } from './Motion';
import { Txt } from './Txt';

/** Mantiene el último valor para poder animar la salida después de que el estado pasa a null. */
function useLast<T>(v: T | null) {
  const ref = useRef<T | null>(v);
  if (v) ref.current = v;
  return ref.current;
}

/* ───────────────────────── Confirmación ───────────────────────── */

export function ConfirmDialog() {
  const { c } = useTheme();
  const app = useApp();
  const data: DialogData | null = useLast(app.dialog);
  const open = !!app.dialog;
  const [mounted, setMounted] = useState(open);
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) {
      setMounted(true);
      Animated.spring(v, { toValue: 1, useNativeDriver: true, damping: 15, stiffness: 220 }).start();
    } else if (mounted) {
      Animated.timing(v, { toValue: 0, duration: 170, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(
        ({ finished }) => finished && setMounted(false),
      );
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted || !data) return null;
  const danger = !!data.danger;
  return (
    <View style={[StyleSheet.absoluteFill, { justifyContent: 'center', padding: 28 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={app.closeDialog} accessibilityLabel="Cancelar" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={{
          backgroundColor: c.bg,
          borderRadius: 30,
          padding: 24,
          gap: 14,
          alignItems: 'center',
          ...lift(c, 3),
          opacity: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
        }}
      >
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: danger ? c.dangerSoft : c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={data.info ? 'key' : danger ? 'trash' : 'check'} size={28} color={danger ? c.danger : c.accent} />
        </View>
        <Txt v="title" style={{ textAlign: 'center' }}>
          {data.title}
        </Txt>
        <Txt v="body" color="inkSoft" style={{ textAlign: 'center' }}>
          {data.message}
        </Txt>
        {!!data.code && (
          <View style={{ alignSelf: 'stretch', backgroundColor: c.accentSoft, borderRadius: 20, paddingVertical: 16, paddingHorizontal: 12, alignItems: 'center' }}>
            <Text selectable style={{ fontFamily: 'Figtree_700Bold', fontSize: 30, letterSpacing: 3, color: c.ink }}>
              {data.code}
            </Text>
          </View>
        )}
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 6 }}>
          {data.actions?.map((a) => (
            <Button key={a.label} label={a.label} variant={a.variant ?? 'soft'} icon={a.icon as any} onPress={a.onPress} />
          ))}
          <Button
            label={data.confirmLabel}
            variant={danger ? 'dangerSolid' : 'primary'}
            onPress={() => {
              app.closeDialog();
              data.onConfirm();
            }}
          />
          {!data.info && <Button label="Cancelar" variant="ghost" onPress={app.closeDialog} />}
        </View>
      </Animated.View>
    </View>
  );
}

/* ───────────────────────── Menú de opciones ───────────────────────── */

export function MenuSheet() {
  const { c } = useTheme();
  const app = useApp();
  const data: MenuData | null = useLast(app.menu);
  return (
    <Sheet visible={!!app.menu} onClose={app.closeMenu} title={data?.title ?? 'Opciones'}>
      <View style={{ gap: 8, paddingBottom: 8 }}>
        {data?.items.map((it) => (
          <Press
            key={it.label}
            accessibilityRole="button"
            accessibilityLabel={it.label}
            onPress={() => {
              app.closeMenu();
              // Espera a que la hoja baje para que el diálogo o la hoja siguiente no se encimen.
              setTimeout(it.onPress, 240);
            }}
            scaleTo={0.97}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: R.card, backgroundColor: it.danger ? c.dangerSoft : c.surface, borderWidth: 1, borderColor: c.line }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: it.danger ? c.bg : c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={it.icon as IconName} size={20} color={it.danger ? c.danger : c.accent} />
            </View>
            <Txt v="bodyS" style={{ color: it.danger ? c.danger : c.ink, flex: 1 }}>
              {it.label}
            </Txt>
          </Press>
        ))}
      </View>
    </Sheet>
  );
}

/* ───────────────────────── Visor de imágenes ───────────────────────── */

const MAX_ZOOM = 4;
const DOUBLE_TAP = 2.5;
const dist = (t: readonly { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);

/**
 * Visor a pantalla completa: pellizco para ampliar (hasta 4×), doble toque para acercar o volver,
 * arrastre para moverse con zoom, deslizar de lado para pasar de imagen, deslizar hacia abajo para cerrar.
 */
export function Viewer() {
  const app = useApp();
  const data: ViewerData | null = useLast(app.viewer);
  const open = !!app.viewer;
  const [mounted, setMounted] = useState(open);
  const enter = useRef(new Animated.Value(0)).current;
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { top, bottom } = useInsets();

  // Estado del gesto en refs (no provoca renders); los valores animados dibujan.
  const dx = useRef(new Animated.Value(0)).current; // arrastre de paginación
  const dy = useRef(new Animated.Value(0)).current; // arrastre para cerrar
  const sc = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const g = useRef({ scale: 1, x: 0, y: 0, mode: 'none' as 'none' | 'pan' | 'page' | 'dismiss' | 'pinch', d0: 0, s0: 1, x0: 0, y0: 0, lastTap: 0, moved: false, t0: 0, busy: false });
  const live = useRef({ index: 0, count: 0, w: 0, h: 0 });
  live.current = { index, count: data?.images.length ?? 0, w: size.w, h: size.h };

  const setZoom = (s: number, x: number, y: number, animate: boolean) => {
    const st = g.current;
    st.scale = s;
    st.x = x;
    st.y = y;
    if (animate) {
      Animated.parallel([
        Animated.spring(sc, { toValue: s, useNativeDriver: true, damping: 20, stiffness: 220 }),
        Animated.spring(tx, { toValue: x, useNativeDriver: true, damping: 20, stiffness: 220 }),
        Animated.spring(ty, { toValue: y, useNativeDriver: true, damping: 20, stiffness: 220 }),
      ]).start();
    } else {
      sc.setValue(s);
      tx.setValue(x);
      ty.setValue(y);
    }
  };
  const limit = (s: number, x: number, y: number) => {
    const { w, h } = live.current;
    const mx = (w * (s - 1)) / 2;
    const my = (h * (s - 1)) / 2;
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };

  const close = () => {
    if (g.current.busy) return;
    g.current.busy = true;
    Animated.timing(enter, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      g.current.busy = false;
      app.closeViewer();
    });
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  const goTo = (to: number) => {
    const { w, count } = live.current;
    if (to < 0 || to >= count) {
      Animated.spring(dx, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 200 }).start();
      return;
    }
    const dir = to > live.current.index ? -1 : 1;
    g.current.busy = true;
    Animated.timing(dx, { toValue: dir * w, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => {
      setIndex(to);
      dx.setValue(0);
      setZoom(1, 0, 0, false);
      g.current.busy = false;
    });
  };
  const goRef = useRef(goTo);
  goRef.current = goTo;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const st = g.current;
        st.mode = 'none';
        st.moved = false;
        st.t0 = Date.now();
        st.x0 = st.x;
        st.y0 = st.y;
      },
      onPanResponderMove: (e, gs) => {
        const st = g.current;
        if (st.busy) return;
        const touches = e.nativeEvent.touches;
        if (touches.length >= 2) {
          if (st.mode !== 'pinch') {
            st.mode = 'pinch';
            st.d0 = dist(touches);
            st.s0 = st.scale;
            dx.setValue(0);
            dy.setValue(0);
          }
          const s = Math.max(1, Math.min(MAX_ZOOM, (st.s0 * dist(touches)) / (st.d0 || 1)));
          const l = limit(s, st.x, st.y);
          st.scale = s;
          st.x = l.x;
          st.y = l.y;
          sc.setValue(s);
          tx.setValue(l.x);
          ty.setValue(l.y);
          st.moved = true;
          return;
        }
        if (Math.abs(gs.dx) + Math.abs(gs.dy) > 6) st.moved = true;
        if (st.mode === 'pinch') return;
        if (st.mode === 'none' && st.moved) {
          if (st.scale > 1.02) st.mode = 'pan';
          else st.mode = Math.abs(gs.dx) > Math.abs(gs.dy) ? 'page' : gs.dy > 0 ? 'dismiss' : 'none';
        }
        if (st.mode === 'pan') {
          const l = limit(st.scale, st.x0 + gs.dx, st.y0 + gs.dy);
          st.x = l.x;
          st.y = l.y;
          tx.setValue(l.x);
          ty.setValue(l.y);
        } else if (st.mode === 'page') {
          const { index: i, count } = live.current;
          const edge = (gs.dx > 0 && i === 0) || (gs.dx < 0 && i === count - 1);
          dx.setValue(edge ? gs.dx * 0.3 : gs.dx);
        } else if (st.mode === 'dismiss') {
          dy.setValue(Math.max(0, gs.dy));
        }
      },
      onPanResponderRelease: (_e, gs) => {
        const st = g.current;
        const { w, index: i } = live.current;
        if (st.busy) return;
        if (st.mode === 'pinch') {
          if (st.scale < 1.05) setZoom(1, 0, 0, true);
          st.mode = 'none';
          return;
        }
        if (st.mode === 'page') {
          if (gs.dx < -w * 0.2 || gs.vx < -0.5) goRef.current(i + 1);
          else if (gs.dx > w * 0.2 || gs.vx > 0.5) goRef.current(i - 1);
          else Animated.spring(dx, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 200 }).start();
        } else if (st.mode === 'dismiss') {
          if (gs.dy > 110 || gs.vy > 0.9) closeRef.current();
          else Animated.spring(dy, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 200 }).start();
        } else if (!st.moved && Date.now() - st.t0 < 300) {
          // Toque simple: dos seguidos acercan o regresan.
          const now = Date.now();
          if (now - st.lastTap < 320) {
            st.lastTap = 0;
            if (st.scale > 1.05) setZoom(1, 0, 0, true);
            else {
              const { w: W, h: H } = live.current;
              const px = (e0(_e).locationX ?? W / 2) - W / 2;
              const py = (e0(_e).locationY ?? H / 2) - H / 2;
              const l = limit(DOUBLE_TAP, -px * (DOUBLE_TAP - 1), -py * (DOUBLE_TAP - 1));
              setZoom(DOUBLE_TAP, l.x, l.y, true);
            }
            Haptics.selectionAsync().catch(() => {});
          } else st.lastTap = now;
        }
        st.mode = 'none';
      },
      onPanResponderTerminate: () => {
        Animated.parallel([
          Animated.spring(dx, { toValue: 0, useNativeDriver: true }),
          Animated.spring(dy, { toValue: 0, useNativeDriver: true }),
        ]).start();
        g.current.mode = 'none';
      },
    }),
  ).current;

  useEffect(() => {
    if (open && app.viewer) {
      setMounted(true);
      setIndex(app.viewer.index);
      dx.setValue(0);
      dy.setValue(0);
      setZoom(1, 0, 0, false);
      g.current.busy = false;
      enter.setValue(0);
      Animated.spring(enter, { toValue: 1, useNativeDriver: true, damping: 20, stiffness: 190 }).start();
    } else if (!open && mounted) {
      setMounted(false);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mounted || !data) return null;
  const { w, h } = size;
  const imgH = Math.min(h - top - bottom - 150, w * 1.25);
  const imgW = w;
  const bg = Animated.multiply(enter, dy.interpolate({ inputRange: [0, 260], outputRange: [1, 0.25], extrapolate: 'clamp' }));

  const slide = (i: number) => {
    if (i < 0 || i >= data.images.length) return null;
    const img = data.images[i];
    const cur = i === index;
    const zoomStyle = cur ? { transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] } : null;
    return (
      <Animated.View key={i} pointerEvents="none" style={[{ position: 'absolute', left: (i - index) * w, top: 0, width: w, height: h, alignItems: 'center', justifyContent: 'center' }, zoomStyle]}>
        {img.kind === 'uri' ? (
          <Image source={{ uri: img.uri }} style={{ width: imgW, height: imgH }} contentFit="contain" cachePolicy="disk" />
        ) : (
          <View style={{ width: imgW - 24, height: Math.min(imgH, imgW - 24), borderRadius: 24, overflow: 'hidden' }}>
            <Art variant={img.variant} tone={img.tone} />
          </View>
        )}
      </Animated.View>
    );
  };

  const hasMany = data.images.length > 1;
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#050507', opacity: bg }]} />
      <Animated.View
        {...pan.panHandlers}
        style={{
          ...(StyleSheet.absoluteFill as object),
          opacity: enter.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
          transform: [
            { translateX: dx },
            { translateY: dy },
            { scale: Animated.multiply(enter.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }), dy.interpolate({ inputRange: [0, 300], outputRange: [1, 0.82], extrapolate: 'clamp' })) },
          ],
        }}
      >
        {w > 0 && [index - 1, index, index + 1].map(slide)}
      </Animated.View>

      <Animated.View pointerEvents="box-none" style={{ position: 'absolute', top: top + 10, left: 18, right: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: Animated.multiply(enter, bg) }}>
        <View style={{ height: 36, borderRadius: 18, paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.14)', justifyContent: 'center', opacity: hasMany ? 1 : 0 }}>
          <Txt v="smallS" style={{ color: '#fff' }}>
            {index + 1} de {data.images.length}
          </Txt>
        </View>
        <Press onPress={close} accessibilityRole="button" accessibilityLabel="Cerrar imagen" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="x" size={20} color="#fff" stroke={2.4} />
        </Press>
      </Animated.View>

      <Animated.View pointerEvents="none" style={{ position: 'absolute', bottom: bottom + 22, left: 0, right: 0, alignItems: 'center', gap: 10, opacity: Animated.multiply(enter, bg) }}>
        {hasMany && (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {data.images.map((_, i) => (
              <View key={i} style={{ width: i === index ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? '#fff' : 'rgba(255,255,255,0.4)' }} />
            ))}
          </View>
        )}
        <Txt v="small" style={{ color: 'rgba(255,255,255,0.6)' }}>
          Pellizca o toca dos veces para ampliar{hasMany ? ' · desliza para ver más' : ''}
        </Txt>
      </Animated.View>
    </View>
  );
}

function e0(e: { nativeEvent: { locationX?: number; locationY?: number } }) {
  return e.nativeEvent;
}
