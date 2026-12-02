import React from 'react';
import Svg, { G, Path, Rect } from 'react-native-svg';

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  heart:
    'M12 20.5s-7.5-4.6-9.2-9.4C1.7 7.8 3.6 4.5 7 4.5c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.3 3.3 4.2 6.6-1.7 4.8-9.2 9.4-9.2 9.4z',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  chevronRight: 'M9 5l7 7-7 7',
  chevronLeft: 'M15 5l-7 7 7 7',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  send: 'M21 3 10 14M21 3l-7 18-4-7-7-4z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  hash: 'M5 9h15M4 15h15M10 3 8 21M16 3l-2 18',
  phone:
    'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff:
    'M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-3 3.8M6.5 7.6C4.4 9 3 11 2.5 12c1 2 4.5 6 9.5 6 1.5 0 2.8-.3 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  badge:
    'M12 3l2.4 1.8 3-.2 1 2.8 2.5 1.7-.9 2.9.9 2.9-2.5 1.7-1 2.8-3-.2L12 21l-2.4-1.8-3 .2-1-2.8-2.5-1.7.9-2.9-.9-2.9 2.5-1.7 1-2.8 3 .2zM8.5 12.2l2.4 2.4 4.6-4.8',
  shield: 'M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  arrowUpRight: 'M7 17 17 7M8 7h9v9',
  sparkle:
    'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  flame: 'M12 2.5c.8 3.2 5.5 5.6 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.2 1-3.6 2.2-4.8.1 2 1 3.2 2.3 3.6-.6-3.2-.4-6.2 1-9.3z',
  refresh: 'M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  copy: 'M9 9h11v11H9zM5 15V4h11',
  book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.3 3.3-5 6.5-5s5.9 1.7 6.5 5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c2 .5 3.2 2.2 3.5 5',
  key: 'M14.5 14.5a4.5 4.5 0 1 0-3.9-2.3L3 20v1.5h2.5V20H7v-1.5h1.5L11 16a4.5 4.5 0 0 0 3.5-1.5zM16.5 8h.01',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  infinity: 'M12 12c-1.5-2.2-3-3.5-4.8-3.5a3.5 3.5 0 0 0 0 7C9 15.5 10.5 14.2 12 12zm0 0c1.5 2.2 3 3.5 4.8 3.5a3.5 3.5 0 0 0 0-7C15 8.5 13.5 9.8 12 12z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  flag: 'M5 21V4M5 4h12l-2.5 4L17 12H5',
  minus: 'M5 12h14',
  paperclip: 'M20.5 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.5-7.5',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  mapPin: 'M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.5-6 10-6 10zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  wallet: 'M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h2',
  pin: 'M9 4h6l-.8 5.5L17 13H7l2.8-3.5zM12 13v8',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01',
} as const;

export type IconName = keyof typeof P;

export function Icon({
  name,
  size = 22,
  color = '#000',
  stroke = 1.9,
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  color?: string;
  stroke?: number;
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={P[name]}
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={fill}
      />
    </Svg>
  );
}

const HAND_L = 'M11.6 2.8C11.6 2.1 10.8 1.9 10.5 2.5C8.9 5.6 7.5 9.2 7.3 12.3C7.2 13.9 8 15.1 9.1 16.2L11.6 18.6Z';
const HAND_R = 'M12.4 2.8C12.4 2.1 13.2 1.9 13.5 2.5C15.1 5.6 16.5 9.2 16.7 12.3C16.8 13.9 16 15.1 14.9 16.2L12.4 18.6Z';

/** Manos orando: de contorno si aún no oraste, rellenas si ya lo hiciste. `bg` es el color del fondo (para los dedos). */
export function PrayHands({ size = 22, color, on, bg }: { size?: number; color: string; on: boolean; bg: string }) {
  const f = on ? color : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <G stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d={HAND_L} fill={f} />
        <Path d={HAND_R} fill={f} />
        <Path d="M9.8 7.3C9.2 9 9 10.5 9.2 12M14.2 7.3C14.8 9 15 10.5 14.8 12" stroke={on ? bg : color} strokeWidth={1.5} />
        <G transform="rotate(38 6.9 19.25)">
          <Rect x={3.4} y={17.8} width={7} height={2.9} rx={1.3} fill={f} />
        </G>
        <G transform="rotate(-38 17.1 19.25)">
          <Rect x={13.6} y={17.8} width={7} height={2.9} rx={1.3} fill={f} />
        </G>
      </G>
    </Svg>
  );
}
