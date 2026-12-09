import { Animated, Easing } from 'react-native';

/** 0 = barras visibles, 1 = ocultas. Lo mueve el Inicio al leer hacia abajo; Main lo usa para esconder el dock y ganar espacio. */
export const chromeHide = new Animated.Value(0);
let hidden = false;

export function setChromeHidden(h: boolean) {
  if (hidden === h) return;
  hidden = h;
  Animated.timing(chromeHide, { toValue: h ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
}

export const isChromeHidden = () => hidden;
