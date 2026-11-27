import React, { useRef, useState } from 'react';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';
import { R, useTheme } from '../theme';
import type { ImageRef } from '../data/types';
import { Thumb } from './Art';
import { Press } from './Motion';
import { Txt } from './Txt';

/**
 * Carrusel de fotos para la vista de detalle: una foto grande por página, se desliza de lado,
 * con contador y puntos. Al tocar una foto se abre el visor de pantalla completa (zoom).
 */
export function ImageCarousel({ images, onOpen, ratio = 0.78 }: { images: ImageRef[]; onOpen: (index: number) => void; ratio?: number }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [index, setIndex] = useState(0);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const many = images.length > 1;
  const h = Math.round(w * ratio);

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!w) return;
    setIndex(Math.max(0, Math.min(images.length - 1, Math.round(e.nativeEvent.contentOffset.x / w))));
  };

  if (!images.length) return null;
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ gap: 10 }}>
      {w > 0 && (
        <View style={{ height: h, borderRadius: R.card, overflow: 'hidden', backgroundColor: c.surfaceAlt }}>
          <ScrollView
            ref={ref}
            horizontal
            pagingEnabled
            snapToInterval={w}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            scrollEnabled={many}
            onMomentumScrollEnd={onEnd}
            scrollEventThrottle={16}
          >
            {images.map((img, i) => (
              <Press
                key={i}
                scaleTo={0.985}
                onPress={() => onOpen(i)}
                accessibilityRole="imagebutton"
                accessibilityLabel={many ? `Ampliar foto ${i + 1} de ${images.length}` : 'Ampliar foto'}
                style={{ width: w, height: h }}
              >
                <Thumb img={img} />
              </Press>
            ))}
          </ScrollView>
          {many && (
            <View
              pointerEvents="none"
              style={{ position: 'absolute', top: 12, right: 12, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Txt v="tiny" style={{ color: '#fff' }}>
                {index + 1} / {images.length}
              </Txt>
            </View>
          )}
        </View>
      )}
      {many && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {images.map((_, i) => (
            <View key={i} style={{ width: i === index ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === index ? c.accent : c.line }} />
          ))}
        </View>
      )}
    </View>
  );
}
