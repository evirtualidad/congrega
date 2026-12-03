import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, TextInput, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { F, R, useTheme } from '../theme';
import { Icon, IconName } from './Icon';
import { Press, useShake } from './Motion';
import { Txt } from './Txt';

type BtnVariant = 'primary' | 'soft' | 'ghost' | 'success' | 'danger' | 'dangerSolid';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  small,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c, dark } = useTheme();
  const map = {
    primary: { bg: c.accent, fg: c.accentInk, bd: 'transparent' },
    soft: { bg: c.accentSoft, fg: c.accent, bd: 'transparent' },
    ghost: { bg: 'transparent', fg: c.ink, bd: c.line },
    success: { bg: c.success, fg: c.successInk, bd: 'transparent' },
    danger: { bg: 'transparent', fg: c.danger, bd: c.danger },
    dangerSolid: { bg: c.danger, fg: dark ? '#2A0A12' : '#fff', bd: 'transparent' },
  }[variant];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      scaleTo={0.96}
      style={[
        {
          height: small ? 44 : 56,
          borderRadius: R.pill,
          paddingHorizontal: small ? 18 : 26,
          backgroundColor: map.bg,
          borderWidth: 1.5,
          borderColor: map.bd,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={small ? 18 : 20} color={map.fg} />}
      <Txt v="btn" style={{ color: map.fg }}>
        {label}
      </Txt>
    </Press>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  size = 44,
  filled,
  danger,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  size?: number;
  filled?: boolean;
  /** Ícono en rojo (acciones como cerrar sesión). */
  danger?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.9}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? c.accent : c.surface,
        borderWidth: 1,
        borderColor: c.line,
      }}
    >
      <Icon name={icon} size={size * 0.46} color={filled ? c.accentInk : danger ? c.danger : c.ink} />
    </Press>
  );
}

/** Campo de texto: el borde y el ícono se encienden suavemente al enfocar. */
export function Field({
  label,
  icon,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboardType,
  multiline,
  maxLength,
  onFocus,
}: {
  onFocus?: () => void;
  label?: string;
  icon?: IconName;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad' | 'decimal-pad';
  multiline?: boolean;
  maxLength?: number;
}) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  const f = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(f, { toValue: focus ? 1 : 0, duration: 200, useNativeDriver: false }).start();
  }, [focus, f]);
  return (
    <View style={{ gap: 8 }}>
      {label && (
        <Txt v="smallS" color="inkSoft">
          {label}
        </Txt>
      )}
      <Animated.View
        style={{
          minHeight: multiline ? 132 : 58,
          borderRadius: R.ctrl,
          borderWidth: 1.5,
          borderColor: f.interpolate({ inputRange: [0, 1], outputRange: [c.line, c.accent] }),
          backgroundColor: c.surface,
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          paddingHorizontal: 16,
          paddingVertical: multiline ? 14 : 0,
          gap: 12,
          transform: [{ scale: f.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] }) }],
        }}
      >
        {icon && (
          <View style={{ marginTop: multiline ? 1 : 0 }}>
            <Icon name={icon} size={20} color={focus ? c.accent : c.inkFaint} />
          </View>
        )}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.inkFaint}
          secureTextEntry={secure}
          keyboardType={keyboardType}
          multiline={multiline}
          maxLength={maxLength}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={() => {
            setFocus(true);
            onFocus?.();
          }}
          onBlur={() => setFocus(false)}
          autoCapitalize={secure || keyboardType ? 'none' : 'sentences'}
          style={[
            {
              flex: 1,
              fontFamily: F.bM,
              fontSize: 16.5,
              color: c.ink,
              minHeight: multiline ? 100 : 56,
              paddingVertical: 0,
            },
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          ]}
        />
      </Animated.View>
    </View>
  );
}

function Cell({ ch, active, error }: { ch?: string; active: boolean; error?: boolean }) {
  const { c } = useTheme();
  const s = useRef(new Animated.Value(1)).current;
  const prev = useRef(ch);
  useEffect(() => {
    if (ch && ch !== prev.current) {
      s.setValue(0.7);
      Animated.spring(s, { toValue: 1, friction: 8, tension: 220, useNativeDriver: true }).start();
    }
    prev.current = ch;
  }, [ch, s]);
  // El rebote lo hace solo la casilla; la letra va en una capa aparte y fija, para que nunca dependa de la animación.
  return (
    <View style={{ flex: 1, height: 68 }}>
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          borderRadius: R.ctrl,
          backgroundColor: c.surface,
          borderWidth: 1.5,
          borderColor: error ? c.danger : active ? c.accent : c.line,
          transform: [{ scale: s }],
        }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text allowFontScaling={false} style={{ fontFamily: F.bB, fontSize: 28, lineHeight: 36, textAlign: 'center', color: c.ink }}>
          {ch ?? ''}
        </Text>
      </View>
    </View>
  );
}

/** Código de congregación: seis casillas que rebotan al escribir y se sacuden si hay error. */
export function CodeInput({
  value,
  onChange,
  error,
  length = 6,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: boolean;
  length?: number;
}) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focus, setFocus] = useState(false);
  const { x, shake } = useShake();
  useEffect(() => {
    if (error) shake();
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Código de congregación">
      <Animated.View style={{ flexDirection: 'row', gap: 8, transform: [{ translateX: x }] }}>
        {Array.from({ length }).map((_, i) => (
          <Cell key={i} ch={value[i]} error={error} active={focus && i === Math.min(value.length, length - 1)} />
        ))}
      </Animated.View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, length))}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={length}
        caretHidden
        selectionColor="transparent"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[
          { position: 'absolute', width: '100%', height: '100%', opacity: 0.02, color: 'transparent' },
          Platform.OS === 'web' ? ({ outlineStyle: 'none', cursor: 'pointer' } as object) : null,
        ]}
      />
    </Pressable>
  );
}

/** Selector con una píldora que se desliza hacia la opción elegida. */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  small,
}: {
  options: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  small?: boolean;
}) {
  const { c } = useTheme();
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.key === value));
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: idx, useNativeDriver: true, damping: 19, stiffness: 230, mass: 0.8 }).start();
  }, [idx, x]);
  const segW = w ? (w - 8) / n : 0;
  const h = small ? 38 : 46;
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: R.pill, padding: 4 }}
    >
      {w > 0 && (
        <Animated.View
          style={{
            position: 'absolute',
            top: 4,
            left: 4,
            width: segW,
            height: h,
            borderRadius: R.pill,
            backgroundColor: c.surface,
            boxShadow: `0px 2px 8px ${c.shadow}`,
            transform: [{ translateX: x.interpolate({ inputRange: [0, Math.max(1, n - 1)], outputRange: [0, Math.max(1, n - 1) * segW] }) }],
          }}
        />
      )}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={{ flex: 1, height: h, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            {!!o.count && (
              <View
                style={{
                  minWidth: 22,
                  height: 22,
                  borderRadius: 11,
                  paddingHorizontal: 6,
                  backgroundColor: on ? c.ink : c.inkFaint,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt v="tiny" style={{ color: c.bg, fontFamily: F.bB }}>
                  {o.count}
                </Txt>
              </View>
            )}
            <Txt v="smallS" color={on ? 'ink' : 'inkFaint'} numberOfLines={1}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Interruptor propio: se ve y se mueve igual en iOS y Android. */
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { c } = useTheme();
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: value ? 1 : 0, useNativeDriver: false, damping: 14, stiffness: 220, mass: 0.7 }).start();
  }, [value, x]);
  return (
    <Pressable
      accessibilityRole="switch"
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
    >
      <Animated.View
        style={{
          width: 56,
          height: 34,
          borderRadius: 17,
          padding: 3,
          backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: [c.surfaceAlt, c.accent], extrapolate: 'clamp' }),
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: [c.inkFaint, c.accentInk], extrapolate: 'clamp' }),
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 22] }) }],
          }}
        />
      </Animated.View>
    </Pressable>
  );
}

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'accent' | 'success' | 'warn' | 'danger';
  icon?: IconName;
}) {
  const { c } = useTheme();
  const m = {
    neutral: [c.surfaceAlt, c.inkSoft],
    accent: [c.accentSoft, c.accent],
    success: [c.successSoft, c.success],
    warn: [c.warnSoft, c.warn],
    danger: [c.dangerSoft, c.danger],
  }[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        alignSelf: 'flex-start',
        backgroundColor: m[0],
        borderRadius: R.pill,
        paddingVertical: 5,
        paddingHorizontal: 10,
      }}
    >
      {icon && <Icon name={icon} size={13} color={m[1]} stroke={2.2} />}
      <Txt v="tiny" style={{ color: m[1], fontFamily: F.bS }}>
        {label}
      </Txt>
    </View>
  );
}

/** Encabezado pequeño para separar secciones de una lista (p. ej. "Fijados"). */
export function SectionLabel({ label, icon }: { label: string; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 2 }}>
      {icon && <Icon name={icon} size={16} color={c.inkSoft} stroke={2.1} />}
      <Txt v="smallS" color="inkSoft">
        {label}
      </Txt>
    </View>
  );
}
