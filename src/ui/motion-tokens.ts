import { AccessibilityInfo, Easing } from 'react-native';

/**
 * Tiempos y curvas de Congrega. Pocas, y siempre las mismas:
 *  - fast (140 ms): respuesta a un toque.
 *  - base (240 ms): cambios de sección, hojas, diálogos.
 *  - slow (320 ms): entrada de una pantalla o de sus tarjetas, una sola vez.
 * Nada pasa de 320 ms salvo las ilustraciones del onboarding y los medidores.
 */
export const T = { fast: 140, base: 240, slow: 320 } as const;
export const EASE = {
  out: Easing.out(Easing.cubic),
  in: Easing.in(Easing.cubic),
  inOut: Easing.inOut(Easing.cubic),
} as const;

/** Si la persona activó "Reducir movimiento" en su teléfono, las entradas y los bucles se omiten. */
let reduced = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => {
    reduced = !!v;
  })
  .catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
  reduced = !!v;
});
export const reduceMotion = () => reduced;
/** Duración efectiva: 0 con "Reducir movimiento". */
export const dur = (ms: number) => (reduced ? 0 : ms);
