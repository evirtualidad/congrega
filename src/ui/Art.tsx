import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { ImageRef } from '../data/types';
import { Press } from './Motion';

/** Paletas de las ilustraciones: [oscuro, medio, claro, luz] */
const TONES = [
  ['#6366F1', '#A5A8FF', '#E3E4FF', '#FFE9A8'],
  ['#2FA36B', '#8FE0B5', '#DDF4E6', '#FFF1B8'],
  ['#F2845C', '#FFB38E', '#FFE5D6', '#6366F1'],
  ['#3B82F6', '#8DBBFF', '#DDEBFF', '#FFE29A'],
  ['#8B5CF6', '#C4A8FF', '#EDE4FF', '#FFB38E'],
];

/** Ilustraciones generadas en código (sin descargas), inspiradas en luz, vitrales y colinas. */
export function Art({ variant, tone }: { variant: number; tone: number }) {
  const p = TONES[tone % TONES.length];
  const v = variant % 5;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
      <Rect width={400} height={300} fill={p[2]} />
      {v === 0 && (
        <>
          <Circle cx={200} cy={190} r={130} fill={p[3]} />
          <Circle cx={200} cy={190} r={84} fill={p[1]} />
          <Path d="M0 232 Q100 170 200 216 T400 200 V300 H0Z" fill={p[0]} opacity={0.75} />
          <Path d="M0 266 Q120 226 240 256 T400 246 V300 H0Z" fill={p[0]} />
        </>
      )}
      {v === 1 && (
        <>
          <Path d="M104 300V130A96 96 0 0 1 296 130V300Z" fill={p[0]} />
          <Path d="M104 160H200V226H104Z" fill={p[1]} />
          <Path d="M200 226H296V300H200Z" fill={p[1]} />
          <Path d="M200 160H296V226H200Z" fill={p[3]} opacity={0.9} />
          <Circle cx={200} cy={110} r={36} fill={p[3]} />
          <Path d="M200 34V300M104 160H296M104 226H296" stroke={p[2]} strokeWidth={5} />
        </>
      )}
      {v === 2 && (
        <>
          <Circle cx={316} cy={76} r={38} fill={p[3]} />
          <Path d="M0 124 Q100 74 200 124 T400 124 V300 H0Z" fill={p[1]} />
          <Path d="M0 176 Q100 126 200 176 T400 176 V300 H0Z" fill={p[0]} opacity={0.8} />
          <Path d="M0 228 Q100 178 200 228 T400 228 V300 H0Z" fill={p[0]} />
        </>
      )}
      {v === 3 && (
        <>
          <Circle cx={158} cy={160} r={92} fill={p[0]} opacity={0.92} />
          <Circle cx={244} cy={160} r={92} fill={p[1]} opacity={0.9} />
          <Circle cx={201} cy={102} r={72} fill={p[3]} opacity={0.92} />
        </>
      )}
      {v === 4 && (
        <>
          <Path d="M322 54l7 20 20 7-20 7-7 20-7-20-20-7 20-7z" fill={p[3]} />
          <Path d="M0 212 Q90 116 184 200 T400 168 V300 H0Z" fill={p[1]} />
          <Path d="M0 262 Q140 192 262 252 T400 232 V300 H0Z" fill={p[0]} />
        </>
      )}
    </Svg>
  );
}

export function Thumb({ img }: { img: ImageRef }) {
  if (img.kind === 'uri') {
    return <Image source={{ uri: img.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={160} cachePolicy="disk" recyclingKey={img.uri} />;
  }
  return <Art variant={img.variant} tone={img.tone} />;
}

/** Galería de 1 a 3 imágenes: una grande, dos mitades o grande + dos apiladas. Cada una se puede ampliar al tocarla. */
export function Gallery({ images, height = 224, onOpen }: { images: ImageRef[]; height?: number; onOpen?: (index: number) => void }) {
  const n = Math.min(images.length, 3);
  if (n === 0) return null;
  const gap = 6;
  const tile = (i: number, flex: number) => (
    <Press
      key={i}
      onPress={onOpen ? () => onOpen(i) : undefined}
      disabled={!onOpen}
      scaleTo={0.97}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Ampliar imagen ${i + 1} de ${n}`}
      style={{ flex, borderRadius: 16, overflow: 'hidden' }}
    >
      <Thumb img={images[i]} />
    </Press>
  );
  return (
    <View style={{ height, flexDirection: 'row', gap }}>
      {n === 1 && tile(0, 1)}
      {n === 2 && [tile(0, 1), tile(1, 1)]}
      {n === 3 && (
        <>
          {tile(0, 1.25)}
          <View style={{ flex: 1, gap }}>
            {tile(1, 1)}
            {tile(2, 1)}
          </View>
        </>
      )}
    </View>
  );
}

export function Mark({ size = 28, color, light, sun }: { size?: number; color: string; light: string; sun?: string }) {
  // Ventana en arco con sol y colinas: el mismo símbolo del ícono de la app.
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4.5 21V11.5a7.5 7.5 0 0 1 15 0V21z" fill={color} />
      <Circle cx={12} cy={10.8} r={3.2} fill={sun ?? light} />
      <Path d="M4.5 21V17.2Q9 14.6 13 16.6T19.5 15.4V21z" fill={light} opacity={0.55} />
    </Svg>
  );
}

/** Tres círculos que se cruzan: la comunidad. Decoración de la pantalla de acceso. */
export function Venn({ size = 260, colors }: { size?: number; colors: string[] }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 260 260">
      <Circle cx={96} cy={140} r={80} fill={colors[0]} opacity={0.95} />
      <Circle cx={166} cy={140} r={80} fill={colors[1]} opacity={0.9} />
      <Circle cx={131} cy={86} r={66} fill={colors[2]} opacity={0.92} />
    </Svg>
  );
}
