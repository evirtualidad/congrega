import { Share } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { fmtDayLong, fmtMinutes, fmtTime, WEEKDAYS } from '../data/format';
import { eventEnd, nextOccurrence } from '../data/types';
import type { CalEvent, WeeklyEvent } from '../data/types';

const pad = (n: number) => String(n).padStart(2, '0');
/** Fecha-hora local sin zona ("flotante"): el calendario la muestra a la hora escrita. */
const local = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
};
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Las líneas del .ics no pasan de 75 bytes: se pliegan con un espacio. */
const fold = (line: string) => (line.length <= 73 ? line : line.match(/.{1,73}/g)!.join('\r\n '));
const SLUG = (s: string) => s.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'evento';

interface Cal {
  uid: string;
  title: string;
  body: string;
  place: string;
  start: number;
  end: number;
  weekly?: boolean;
}

export function buildIcs(e: Cal): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Congrega//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.uid}@congrega`,
    `DTSTAMP:${stamp()}`,
    `DTSTART:${local(e.start)}`,
    `DTEND:${local(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.place ? [`LOCATION:${esc(e.place)}`] : []),
    ...(e.body ? [`DESCRIPTION:${esc(e.body)}`] : []),
    ...(e.weekly ? ['RRULE:FREQ=WEEKLY'] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

async function shareIcs(c: Cal): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const f = new File(Paths.cache, `${SLUG(c.title)}.ics`);
  if (f.exists) f.delete();
  f.create();
  f.write(buildIcs(c));
  await Sharing.shareAsync(f.uri, { mimeType: 'text/calendar', UTI: 'public.calendar-event', dialogTitle: 'Agregar al calendario' });
  return true;
}

const oneOff = (e: CalEvent): Cal => ({ uid: e.id, title: e.title, body: e.body, place: e.place, start: e.startsAt, end: eventEnd(e) });
const weeklyCal = (w: WeeklyEvent): Cal => {
  const o = nextOccurrence(w);
  return { uid: w.id, title: w.title, body: w.body, place: w.place, start: o.start, end: o.end, weekly: true };
};

export const addEventToCalendar = (e: CalEvent) => shareIcs(oneOff(e));
export const addWeeklyToCalendar = (w: WeeklyEvent) => shareIcs(weeklyCal(w));

export function shareEventText(e: CalEvent, congregation?: string) {
  const hours = `${fmtTime(e.startsAt)}${e.endsAt ? ` a ${fmtTime(e.endsAt)}` : ''}`;
  const message = [`📅 ${e.title}`, `${fmtDayLong(e.startsAt)} · ${hours}`, e.place ? `📍 ${e.place}` : '', e.body ? `\n${e.body}` : '', congregation ? `\n${congregation} · Congrega` : '']
    .filter((x) => x !== '')
    .join('\n');
  return Share.share({ message });
}

export function shareWeeklyText(w: WeeklyEvent, congregation?: string) {
  const time = `${fmtMinutes(w.startMin)}${w.endMin != null ? ` a ${fmtMinutes(w.endMin)}` : ''}`;
  const message = [`📅 ${w.title}`, `Cada ${WEEKDAYS[w.weekday].toLowerCase()} · ${time}`, w.place ? `📍 ${w.place}` : '', w.body ? `\n${w.body}` : '', congregation ? `\n${congregation} · Congrega` : '']
    .filter((x) => x !== '')
    .join('\n');
  return Share.share({ message });
}
