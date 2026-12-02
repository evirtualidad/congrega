import React from 'react';
import { Text, View } from 'react-native';
import type { LayoutChangeEvent, StyleProp, TextStyle } from 'react-native';
import { F, Palette, useTheme } from '../theme';

const V = {
  hero: { fontFamily: F.d300, fontSize: 36, lineHeight: 41, letterSpacing: -0.45 },
  heroB: { fontFamily: F.d700, fontSize: 36, lineHeight: 41, letterSpacing: -0.55 },
  title: { fontFamily: F.d700, fontSize: 21, lineHeight: 27, letterSpacing: -0.15 },
  h3: { fontFamily: F.d700, fontSize: 17.5, lineHeight: 23, letterSpacing: -0.05 },
  num: { fontFamily: F.d700, fontSize: 32, lineHeight: 38, letterSpacing: -0.4 },
  body: { fontFamily: F.b, fontSize: 15.5, lineHeight: 23 },
  bodyS: { fontFamily: F.bS, fontSize: 15.5, lineHeight: 22 },
  small: { fontFamily: F.bM, fontSize: 14, lineHeight: 19 },
  smallS: { fontFamily: F.bS, fontSize: 14, lineHeight: 19 },
  tiny: { fontFamily: F.bM, fontSize: 12.5, lineHeight: 16 },
  btn: { fontFamily: F.bS, fontSize: 15.5, lineHeight: 20, letterSpacing: 0.1 },
} as const;

export type Variant = keyof typeof V;
type ColorKey = keyof Pick<
  Palette,
  'ink' | 'inkSoft' | 'inkFaint' | 'accent' | 'accentInk' | 'success' | 'warn' | 'danger' | 'successInk'
>;

export function Txt({
  v = 'body',
  color = 'ink',
  style,
  children,
  numberOfLines,
  align,
  onLayout,
}: {
  v?: Variant;
  color?: ColorKey;
  style?: StyleProp<TextStyle>;
  children?: React.ReactNode;
  numberOfLines?: number;
  align?: 'left' | 'center' | 'right';
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const { c } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      onLayout={onLayout}
      maxFontSizeMultiplier={1.5}
      style={[V[v], { color: c[color], textAlign: align }, style]}
    >
      {children}
    </Text>
  );
}

/** Encabezado editorial: primera línea ligera, segunda en negrita (patrón de las referencias). */
export function Hero({ a, b }: { a: string; b: string }) {
  return (
    <View>
      <Txt v="hero">{a}</Txt>
      <Txt v="heroB">{b}</Txt>
    </View>
  );
}
