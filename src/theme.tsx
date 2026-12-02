import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';
import type { ViewStyle } from 'react-native';

/**
 * Sistema visual de Congrega.
 * Claro: fondo #F8F9FA, acento índigo #6366F1, pasteles suaves (como la referencia clara).
 * Oscuro: grafito azulado con acento periwinkle y "luz de vela" mantequilla (referencia oscura).
 */
export type Palette = {
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkSoft: string;
  inkFaint: string;
  line: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  success: string;
  successInk: string;
  successSoft: string;
  warn: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  /** lila, menta, mantequilla, durazno, cielo */
  tints: string[];
  shadow: string;
  scrim: string;
  flame: string;
};

export const light: Palette = {
  bg: '#F8F9FA',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F4',
  ink: '#14151B',
  inkSoft: '#4F5463',
  inkFaint: '#6B7080',
  line: 'rgba(20,21,27,0.08)',
  accent: '#6366F1',
  accentInk: '#FFFFFF',
  accentSoft: '#E8E9FE',
  success: '#1B9A57',
  successInk: '#FFFFFF',
  successSoft: '#DAF3E4',
  warn: '#A8700F',
  warnSoft: '#FCEFC8',
  danger: '#CF3F58',
  dangerSoft: '#FCE3E8',
  tints: ['#E8E9FE', '#DAF3E4', '#FCEFC8', '#FCE3D6', '#DBEAFF'],
  shadow: 'rgba(60,64,120,0.10)',
  scrim: 'rgba(12,13,24,0.46)',
  flame: '#FFA81F',
};

export const dark: Palette = {
  bg: '#0D0E12',
  surface: '#1C1E27',
  surfaceAlt: '#262935',
  ink: '#F3F4F8',
  inkSoft: '#B6BAC8',
  inkFaint: '#9096A9',
  line: 'rgba(255,255,255,0.10)',
  accent: '#B5B8FF',
  accentInk: '#15163D',
  accentSoft: '#272955',
  success: '#7DE3AB',
  successInk: '#0A2A1A',
  successSoft: '#173526',
  warn: '#FFE08A',
  warnSoft: '#3A3218',
  danger: '#FF8FA3',
  dangerSoft: '#3B1D26',
  tints: ['#23254C', '#17362B', '#3A3319', '#3D2B22', '#1B2D47'],
  shadow: 'rgba(0,0,0,0.45)',
  scrim: 'rgba(0,0,0,0.62)',
  flame: '#FFC14D',
};

/** Tipografía: Bricolage Grotesque (títulos, peso ligero contra bold) + Figtree (lectura). */
export const F = {
  d300: 'PlusJakartaSans_300Light',
  d700: 'PlusJakartaSans_700Bold',
  d800: 'PlusJakartaSans_800ExtraBold',
  b: 'PlusJakartaSans_400Regular',
  bM: 'PlusJakartaSans_500Medium',
  bS: 'PlusJakartaSans_600SemiBold',
  bB: 'PlusJakartaSans_700Bold',
};

/** Radios con jerarquía: teselas 28, tarjetas 24, controles/miniaturas 16, píldoras 999. */
export const R = { tile: 28, card: 24, ctrl: 16, pill: 999 };

export type Mode = 'auto' | 'light' | 'dark';

type ThemeCtx = {
  c: Palette;
  dark: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
};

const Ctx = createContext<ThemeCtx>({ c: light, dark: false, mode: 'auto', setMode: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [mode, setModeState] = useState<Mode>('auto');
  // La elección de tema se recuerda entre aperturas de la app.
  useEffect(() => {
    AsyncStorage.getItem('congrega.tema')
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'auto') setModeState(v);
      })
      .catch(() => {});
  }, []);
  const setMode = useCallback((m: Mode) => {
    setModeState(m);
    AsyncStorage.setItem('congrega.tema', m).catch(() => {});
  }, []);
  const isDark = mode === 'auto' ? scheme === 'dark' : mode === 'dark';
  const value = useMemo(
    () => ({ c: isDark ? dark : light, dark: isDark, mode, setMode }),
    [isDark, mode, setMode],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

/** Sombra idéntica en iOS y Android (boxShadow), teñida con el color de la marca. */
export function lift(c: Palette, level: 1 | 2 | 3 = 1): ViewStyle {
  const s = {
    1: `0px 2px 10px ${c.shadow}`,
    2: `0px 10px 28px ${c.shadow}`,
    3: `0px 18px 40px ${c.shadow}`,
  }[level];
  return { boxShadow: s };
}
