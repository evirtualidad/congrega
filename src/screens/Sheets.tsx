import React, { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Art } from '../ui/Art';
import { Button, Field, Toggle } from '../ui/Controls';
import { Sheet } from '../ui/Chrome';
import { Icon } from '../ui/Icon';
import { Txt } from '../ui/Txt';
import { DurationPicker } from '../ui/Expiry';
import { DatePicker, TimePicker } from '../ui/DateTime';
import { WEEKDAYS, WEEKDAYS_SHORT, eventDayLabel, fmtTime } from '../data/format';
import { MemberSheet } from './Members';
import { Avatar } from '../ui/Cards';
import { ROLE_LABEL } from '../data/types';
import { Pop, Reveal, smooth, useShake } from '../ui/Motion';
import { F, R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { ANNOUNCEMENT_DURATIONS, DAY, DEFAULT_ANNOUNCEMENT_DAYS, DEFAULT_PRAYER_DAYS, PRAYER_DURATIONS } from '../data/types';
import type { ImageRef } from '../data/types';

const MAX_IMAGES = 3;

/** Elige imágenes y las comprime en el dispositivo (ancho máx. 1280 px, JPEG 70 %). */
async function pickCompressed(limit: number): Promise<ImageRef[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (res.canceled) return [];
  const out: ImageRef[] = [];
  for (const a of res.assets.slice(0, limit)) {
    const ctx = ImageManipulator.ImageManipulator.manipulate(a.uri);
    if ((a.width ?? 0) > 1280) ctx.resize({ width: 1280 });
    const rendered = await ctx.renderAsync();
    const saved = await rendered.saveAsync({ compress: 0.7, format: ImageManipulator.SaveFormat.JPEG });
    out.push({ kind: 'uri', uri: saved.uri });
  }
  return out;
}

export function Sheets() {
  const app = useApp();
  return (
    <>
      <AnnouncementSheet open={app.sheet === 'announcement'} />
      <PrayerSheet open={app.sheet === 'prayer'} />
      <EventSheet open={app.sheet === 'event'} />
      <WeeklySheet open={app.sheet === 'weekly'} />
      <MemberSheet open={app.sheet === 'member'} />
      <GroupSheet open={app.sheet === 'group'} />
      <GroupMembersSheet open={app.sheet === 'groupMembers'} />
      <GroupRolesSheet open={app.sheet === 'groupRoles'} />
      <MemberRolesSheet open={app.sheet === 'memberRoles'} />
      <PasswordSheet open={app.sheet === 'password'} />
    </>
  );
}

/** Selector de imágenes (hasta 3): elige, comprime en el teléfono y muestra miniaturas con botón para quitar. */
function ImageField({ images, setImages, onError, label = 'Imágenes' }: { images: ImageRef[]; setImages: React.Dispatch<React.SetStateAction<ImageRef[]>>; onError: (m: string) => void; label?: string }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (images.length >= MAX_IMAGES) return;
    setBusy(true);
    try {
      const picked = await pickCompressed(MAX_IMAGES - images.length);
      setImages((s) => [...s, ...picked].slice(0, MAX_IMAGES));
    } catch {
      onError('No pudimos abrir tus fotos. Revisa el permiso de la app.');
    }
    setBusy(false);
  };
  return (
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt v="smallS" color="inkSoft">
            Imágenes
          </Txt>
          <Txt v="small" color="inkFaint">
            {images.length} de {MAX_IMAGES}
          </Txt>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {images.map((img, i) => (
            <Pop key={`${i}-${img.kind === 'uri' ? img.uri : img.variant}`} style={{ width: 92, height: 92, borderRadius: R.ctrl, overflow: 'hidden' }}>
              {img.kind === 'uri' ? <Image source={{ uri: img.uri }} style={{ width: '100%', height: '100%' }} /> : <Art variant={img.variant} tone={img.tone} />}
              <Pressable
                accessibilityLabel="Quitar imagen"
                onPress={() => {
                  smooth();
                  setImages((s) => s.filter((_, j) => j !== i));
                }}
                style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="x" size={14} color="#fff" stroke={2.6} />
              </Pressable>
            </Pop>
          ))}
          {images.length < MAX_IMAGES && (
            <Pressable
              onPress={add}
              disabled={busy}
              accessibilityLabel="Agregar imagen"
              style={{ width: 92, height: 92, borderRadius: R.ctrl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkFaint, alignItems: 'center', justifyContent: 'center', gap: 4 }}
            >
              <Icon name="image" size={24} color={c.inkSoft} />
              <Txt v="tiny" color="inkSoft">
                Agregar
              </Txt>
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Txt v="tiny" color="inkFaint" style={{ flex: 1 }}>
            Se comprimen en tu teléfono antes de subirse.
          </Txt>
        </View>
      </View>
  );
}

function AnnouncementSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<ImageRef[]>([]);
  const [err, setErr] = useState('');
  const [days, setDays] = useState<number | null>(DEFAULT_ANNOUNCEMENT_DAYS);
  const [urgent, setUrgent] = useState(false);
  const editing = open && app.sheetId ? app.findAnnouncement(app.sheetId) : undefined;
  const isDraft = editing?.status === 'draft';

  useEffect(() => {
    if (!open) {
      setTitle('');
      setBody('');
      setImages([]);
      setErr('');
      setDays(DEFAULT_ANNOUNCEMENT_DAYS);
      setUrgent(false);
    } else if (editing) {
      setTitle(editing.title);
      setBody(editing.body);
      setImages(editing.images);
      setDays(editing.durationDays);
      setUrgent(editing.urgent);
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const left = app.usage.limits.announcements - app.usage.announcements;
  const free = app.cong?.plan !== 'premium';

  const [saving, setSaving] = useState(false);
  const submit = async (publish: boolean) => {
    if (saving) return;
    setSaving(true);
    const input = { title, body, images, durationDays: days, urgent, groupId: editing ? editing.groupId : app.sheetGroupId };
    const r = await (editing ? app.updateAnnouncement(editing.id, input, publish) : app.createAnnouncement(input, publish));
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title={editing ? 'Editar comunicado' : 'Nuevo comunicado'}
      footer={
        editing && !isDraft ? (
          <Button label={saving ? 'Guardando…' : 'Guardar cambios'} icon="check" disabled={saving} onPress={() => submit(false)} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Guardar borrador" variant="soft" disabled={saving} style={{ flex: 1, paddingHorizontal: 12 }} onPress={() => submit(false)} />
            <Button label={saving ? 'Subiendo…' : 'Publicar'} icon="send" disabled={saving} style={{ flex: 1 }} onPress={() => submit(true)} />
          </View>
        )
      }
    >
      <ForGroup groupId={editing ? editing.groupId : app.sheetGroupId} />
      <Reveal index={0} delay={100} from={10}>
        <Field label="Título" value={title} onChangeText={setTitle} placeholder="Ej. Culto de gratitud este domingo" maxLength={80} />
      </Reveal>
      <Reveal index={1} delay={100} from={10}>
        <Field label="Texto" value={body} onChangeText={setBody} placeholder="Escribe el comunicado" multiline />
      </Reveal>

      <ImageField images={images} setImages={setImages} onError={setErr} />

      <DurationPicker
        label="Se elimina automáticamente"
        options={ANNOUNCEMENT_DURATIONS}
        value={days}
        onChange={(v) => setDays(v)}
        help={
          days == null
            ? 'Permanente: se queda hasta que un administrador o su autor lo elimine.'
            : `Se elimina solo ${days === 1 ? '1 día' : `${days} días`} después de publicarse. No hace falta que nadie lo borre.`
        }
      />

      {app.isAdmin && (!editing || isDraft) && (
        <View style={{ gap: 6 }}>
          <Toggle value={urgent} onChange={setUrgent} label="Comunicado urgente" />
          <Txt v="small" color="inkSoft">
            {urgent ? 'Se avisa a todos con una notificación prioritaria y se destaca en el inicio. Solo puede haber uno cada 24 horas; una vez publicado no se puede cambiar.' : 'Úsalo solo para avisos que no pueden esperar.'}
          </Txt>
        </View>
      )}

      {free && !editing && (
        <Txt v="small" color={left <= 2 ? 'danger' : 'inkSoft'}>
          {left > 0 ? `Te quedan ${left} de ${app.usage.limits.announcements} comunicados este mes en el plan gratis.` : 'Ya usaste los comunicados del mes. Puedes guardar borradores.'}
        </Txt>
      )}
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

function PrayerSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [anon, setAnon] = useState(false);
  const [err, setErr] = useState('');
  const [days, setDays] = useState<number>(DEFAULT_PRAYER_DAYS);
  const editing = open && app.sheetId ? app.findPrayer(app.sheetId) : undefined;
  const mine = !editing || editing.authorId === app.me?.id;

  useEffect(() => {
    if (!open) {
      setTitle('');
      setBody('');
      setAnon(false);
      setErr('');
      setDays(DEFAULT_PRAYER_DAYS);
    } else if (editing) {
      setTitle(editing.title);
      setBody(editing.body);
      setAnon(editing.anonymous);
      setDays(editing.durationDays);
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const input = { title, body, anonymous: anon, durationDays: days };
    const r = await (editing ? app.updatePrayer(editing.id, input) : app.createPrayer(input));
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet visible={open} onClose={() => app.openSheet(null)} title={editing ? 'Editar petición' : 'Nueva petición'} footer={<Button label={saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Enviar petición'} icon={editing ? 'check' : 'send'} disabled={saving} onPress={submit} />}>
      <Reveal index={0} delay={100} from={10}>
        <Field label="Título" value={title} onChangeText={setTitle} placeholder="Ej. Por la salud de mi mamá" maxLength={70} />
      </Reveal>
      <Reveal index={1} delay={100} from={10}>
        <Field label="¿Qué quieres compartir?" value={body} onChangeText={setBody} placeholder="Cuéntanos con tus palabras" multiline />
      </Reveal>

      {mine ? (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          backgroundColor: anon ? c.accentSoft : c.surface,
          borderRadius: R.card,
          padding: 16,
          borderWidth: 1,
          borderColor: c.line,
        }}
      >
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="eyeOff" size={22} color={anon ? c.accent : c.inkSoft} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="bodyS">Publicar como anónimo</Txt>
          <Txt v="small" color="inkSoft">
            {anon ? 'Los demás miembros no verán tu nombre.' : 'Se mostrará tu nombre.'}
          </Txt>
        </View>
        <Toggle value={anon} onChange={setAnon} label="Publicar como anónimo" />
      </View>

      ) : (
        <Txt v="small" color="inkSoft">
          {anon ? 'Se publica como anónima.' : 'Se publica con el nombre de quien la escribió.'} Solo su autor puede cambiarlo.
        </Txt>
      )}

      <DurationPicker
        label="Tiempo en la lista de oración"
        options={PRAYER_DURATIONS}
        value={days}
        onChange={(v) => setDays(v ?? DEFAULT_PRAYER_DAYS)}
        help={`Cuenta desde que se aprueba. Pasados ${days === 7 ? '7 días' : days + ' días'} se elimina sola; el máximo es 1 mes.`}
      />

      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="clock" size={18} color={c.inkSoft} />
        <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
          {editing ? (editing.status === 'pending' ? 'Sigue en revisión hasta que un líder la apruebe.' : 'Los cambios se ven de inmediato.') : 'Un líder la revisará antes de publicarla.'}
        </Txt>
      </View>
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Mañana a las 7:00 p. m. como punto de partida. */
const defaultStart = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(19, 0, 0, 0);
  return d.getTime();
};

function EventSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [body, setBody] = useState('');
  const [startsAt, setStartsAt] = useState(defaultStart);
  const [hasEnd, setHasEnd] = useState(false);
  const [endsAt, setEndsAt] = useState(() => defaultStart() + 2 * 3_600_000);
  const [images, setImages] = useState<ImageRef[]>([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = open && app.sheetId ? app.findEvent(app.sheetId) : undefined;

  useEffect(() => {
    if (!open) {
      const st = defaultStart();
      setTitle('');
      setPlace('');
      setBody('');
      setStartsAt(st);
      setHasEnd(false);
      setEndsAt(st + 2 * 3_600_000);
      setImages([]);
      setErr('');
    } else if (editing) {
      setTitle(editing.title);
      setPlace(editing.place);
      setBody(editing.body);
      setStartsAt(editing.startsAt);
      setHasEnd(editing.endsAt != null);
      setEndsAt(editing.endsAt ?? editing.startsAt + 2 * 3_600_000);
      setImages(editing.images);
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al cambiar el día, la hora de fin se queda en el mismo día que el inicio.
  const pickDay = (ts: number) => {
    const d = new Date(endsAt);
    const n = new Date(ts);
    d.setFullYear(n.getFullYear(), n.getMonth(), n.getDate());
    setStartsAt(ts);
    setEndsAt(d.getTime());
  };
  const pickEnd = (ts: number) => {
    const d = new Date(startsAt);
    const n = new Date(ts);
    d.setHours(n.getHours(), n.getMinutes(), 0, 0);
    setEndsAt(d.getTime());
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const input = { title, body, place, startsAt, endsAt: hasEnd ? endsAt : null, images, groupId: editing ? editing.groupId : app.sheetGroupId };
    const r = await (editing ? app.updateEvent(editing.id, input) : app.createEvent(input));
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title={editing ? 'Editar evento' : 'Nuevo evento'}
      footer={<Button label={saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Publicar evento'} icon={editing ? 'check' : 'send'} disabled={saving} onPress={submit} />}
    >
      <ForGroup groupId={editing ? editing.groupId : app.sheetGroupId} />
      <Reveal index={0} delay={100} from={10}>
        <Field label="Nombre del evento" value={title} onChangeText={setTitle} placeholder="Ej. Vigilia de oración" maxLength={120} />
      </Reveal>
      <Reveal index={1} delay={100} from={10}>
        <Field label="Lugar (opcional)" icon="mapPin" value={place} onChangeText={setPlace} placeholder="Ej. Templo principal" maxLength={150} />
      </Reveal>
      <Reveal index={2} delay={100} from={10}>
        <Field label="Detalles (opcional)" value={body} onChangeText={setBody} placeholder="Qué llevar, quién predica, a quién va dirigido…" multiline />
      </Reveal>

      <ImageField images={images} setImages={setImages} onError={setErr} label="Imágenes (opcional)" />

      <View style={{ gap: 8 }}>
        <Txt v="smallS" color="inkSoft">
          Fecha
        </Txt>
        <DatePicker value={startsAt} onChange={pickDay} minDate={editing ? undefined : Date.now()} />
      </View>

      <TimePicker label="Hora de inicio" value={startsAt} onChange={setStartsAt} />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          backgroundColor: c.surface,
          borderRadius: R.card,
          padding: 16,
          borderWidth: 1,
          borderColor: c.line,
        }}
      >
        <View style={{ flex: 1 }}>
          <Txt v="bodyS">Agregar hora de fin</Txt>
          <Txt v="small" color="inkSoft">
            {hasEnd ? 'Termina el mismo día.' : 'Sin hora de fin, el evento se muestra como en curso por 3 horas.'}
          </Txt>
        </View>
        <Toggle value={hasEnd} onChange={setHasEnd} label="Agregar hora de fin" />
      </View>
      {hasEnd && <TimePicker label="Hora de fin" value={endsAt} onChange={pickEnd} />}

      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="clock" size={18} color={c.inkSoft} />
        <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
          {`${eventDayLabel(startsAt)}, ${fmtTime(startsAt)}${hasEnd ? ` a ${fmtTime(endsAt)}` : ''}. ${editing ? 'Si cambias la fecha u hora, avisamos de nuevo.' : 'Avisaremos a la congregación por notificación.'}`}
        </Txt>
      </View>
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}


const minutesOf = (ts: number) => {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
};
const atMinutes = (m: number) => {
  const d = new Date();
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.getTime();
};

/** Horario fijo semanal: día de la semana + hora (cultos, reuniones de célula…). */
function WeeklySheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [body, setBody] = useState('');
  const [weekday, setWeekday] = useState(0);
  const [start, setStart] = useState(() => atMinutes(10 * 60));
  const [hasEnd, setHasEnd] = useState(false);
  const [end, setEnd] = useState(() => atMinutes(12 * 60));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = open && app.sheetId ? app.findWeekly(app.sheetId) : undefined;

  useEffect(() => {
    if (!open) {
      setTitle('');
      setPlace('');
      setBody('');
      setWeekday(0);
      setStart(atMinutes(10 * 60));
      setHasEnd(false);
      setEnd(atMinutes(12 * 60));
      setErr('');
    } else if (editing) {
      setTitle(editing.title);
      setPlace(editing.place);
      setBody(editing.body);
      setWeekday(editing.weekday);
      setStart(atMinutes(editing.startMin));
      setHasEnd(editing.endMin != null);
      setEnd(atMinutes(editing.endMin ?? Math.min(editing.startMin + 120, 1439)));
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (saving) return;
    const startMin = minutesOf(start);
    const endMin = hasEnd ? minutesOf(end) : null;
    if (endMin != null && endMin <= startMin) {
      smooth();
      setErr('La hora de fin debe ser después de la hora de inicio.');
      return;
    }
    setSaving(true);
    const input = { title, body, place, weekday, startMin, endMin, groupId: editing ? editing.groupId : app.sheetGroupId };
    const r = await (editing ? app.updateWeekly(editing.id, input) : app.createWeekly(input));
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title={editing ? 'Editar horario' : 'Nuevo horario fijo'}
      footer={<Button label={saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar horario'} icon="check" disabled={saving} onPress={submit} />}
    >
      <ForGroup groupId={editing ? editing.groupId : app.sheetGroupId} />
      <Reveal index={0} delay={100} from={10}>
        <Field label="Nombre" value={title} onChangeText={setTitle} placeholder="Ej. Culto dominical" maxLength={120} />
      </Reveal>
      <Reveal index={1} delay={100} from={10}>
        <Field label="Lugar (opcional)" icon="mapPin" value={place} onChangeText={setPlace} placeholder="Ej. Templo principal" maxLength={150} />
      </Reveal>
      <Reveal index={2} delay={100} from={10}>
        <Field label="Detalles (opcional)" value={body} onChangeText={setBody} placeholder="Qué se hace, a quién va dirigido…" multiline />
      </Reveal>

      <View style={{ gap: 8 }}>
        <Txt v="smallS" color="inkSoft">
          Se repite cada
        </Txt>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {WEEKDAYS_SHORT.map((d, i) => {
            const on = weekday === i;
            return (
              <Pressable
                key={i}
                onPress={() => setWeekday(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={WEEKDAYS[i]}
                style={{ flex: 1, height: 46, borderRadius: R.ctrl, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surfaceAlt }}
              >
                <Txt v="smallS" style={{ color: on ? c.accentInk : c.inkSoft }}>
                  {d}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      </View>

      <TimePicker label="Hora de inicio" value={start} onChange={setStart} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: R.card, padding: 16, borderWidth: 1, borderColor: c.line }}>
        <View style={{ flex: 1 }}>
          <Txt v="bodyS">Agregar hora de fin</Txt>
          <Txt v="small" color="inkSoft">
            {hasEnd ? 'Termina el mismo día.' : 'Sin hora de fin se muestra como en curso por 3 horas.'}
          </Txt>
        </View>
        <Toggle value={hasEnd} onChange={setHasEnd} label="Agregar hora de fin" />
      </View>
      {hasEnd && <TimePicker label="Hora de fin" value={end} onChange={setEnd} />}

      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="repeat" size={18} color={c.inkSoft} />
        <Txt v="small" color="inkSoft" style={{ flex: 1 }}>
          {`Cada ${WEEKDAYS[weekday].toLowerCase()}, ${fmtTime(start)}${hasEnd ? ` a ${fmtTime(end)}` : ''}. Los horarios fijos no envían notificaciones.`}
        </Txt>
      </View>
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Aviso de que lo que se publica es solo para un grupo. */
function ForGroup({ groupId }: { groupId?: string | null }) {
  const { c } = useTheme();
  const app = useApp();
  const g = groupId ? app.findGroup(groupId) : undefined;
  if (!g) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.accentSoft, borderRadius: R.ctrl, padding: 12 }}>
      <Icon name="users" size={18} color={c.accent} />
      <Txt v="small" style={{ flex: 1, color: c.accent }}>
        {`Solo para el grupo ${g.name}. Lo verán sus ${g.members.length === 1 ? 'integrante' : `${g.members.length} integrantes`} y el administrador.`}
      </Txt>
    </View>
  );
}

/** Crear o editar un grupo o ministerio (administrador). */
function GroupSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [color, setColor] = useState(0);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = open && app.sheetId ? app.findGroup(app.sheetId) : undefined;

  useEffect(() => {
    if (!open) {
      setName('');
      setDesc('');
      setColor(0);
      setErr('');
    } else if (editing) {
      setName(editing.name);
      setDesc(editing.description);
      setColor(editing.color);
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    const input = { name, description: desc, color };
    const r = await (editing ? app.updateGroup(editing.id, input) : app.createGroup(input));
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title={editing ? 'Editar grupo' : 'Nuevo grupo'}
      footer={<Button label={saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear grupo'} icon="check" disabled={saving} onPress={submit} />}
    >
      <Reveal index={0} delay={100} from={10}>
        <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej. Jóvenes, Alabanza, Célula Norte" maxLength={60} />
      </Reveal>
      <Reveal index={1} delay={100} from={10}>
        <Field label="Descripción (opcional)" value={desc} onChangeText={setDesc} placeholder="Para qué es el grupo y quién participa" multiline maxLength={300} />
      </Reveal>
      <View style={{ gap: 8 }}>
        <Txt v="smallS" color="inkSoft">
          Color
        </Txt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {c.tints.map((t, i) => (
            <Pressable
              key={i}
              onPress={() => setColor(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: color === i }}
              accessibilityLabel={`Color ${i + 1}`}
              style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color === i ? c.accent : 'transparent' }}
            >
              {color === i && <Icon name="check" size={18} color={c.accent} stroke={2.4} />}
            </Pressable>
          ))}
        </View>
      </View>
      {!editing && (
        <Txt v="small" color="inkSoft">
          Al crearlo podrás nombrar líderes (personas con nivel Líder) y agregar integrantes.
        </Txt>
      )}
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Elegir a quién agregar al grupo (se pueden marcar varias personas). */
function GroupMembersSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const g = open && app.sheetId ? app.findGroup(app.sheetId) : undefined;
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setQ('');
      setPicked([]);
      setErr('');
    }
  }, [open]);

  const inGroup = new Set((g?.members ?? []).map((m) => m.userId));
  const t = q.trim().toLowerCase();
  const list = app.members
    .filter((m) => m.status === 'active' && !inGroup.has(m.id) && (!t || m.name.toLowerCase().includes(t)))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const toggle = (id: string) => setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const submit = async () => {
    if (!g || saving || picked.length === 0) return;
    setSaving(true);
    const r = await app.addToGroup(g.id, picked);
    setSaving(false);
    if (r.ok) {
      app.showToast({ kind: 'success', message: picked.length === 1 ? 'Integrante agregado.' : `${picked.length} integrantes agregados.` });
      app.openSheet(null);
    } else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title="Agregar integrantes"
      footer={<Button label={saving ? 'Agregando…' : picked.length ? `Agregar (${picked.length})` : 'Elige a quién agregar'} icon="plus" disabled={saving || picked.length === 0} onPress={submit} />}
    >
      <Field label="Buscar" icon="search" value={q} onChangeText={setQ} placeholder="Nombre" />
      {list.length === 0 && (
        <Txt color="inkSoft">{t ? 'Nadie coincide con esa búsqueda.' : 'Todas las personas activas de la congregación ya están en este grupo.'}</Txt>
      )}
      {list.map((m) => {
        const on = picked.includes(m.id);
        return (
          <Pressable
            key={m.id}
            onPress={() => toggle(m.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={m.name}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}
          >
            <Avatar name={m.name} size={42} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyS" numberOfLines={1}>
                {m.name}
              </Txt>
              <Txt v="tiny" color="inkFaint">
                {ROLE_LABEL[m.role]}
              </Txt>
            </View>
            <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {on && <Icon name="check" size={15} color={c.accentInk} stroke={2.6} />}
            </View>
          </Pressable>
        );
      })}
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Campo + botón para crear un cargo nuevo en el grupo. */
function NewRole({ groupId }: { groupId: string }) {
  const app = useApp();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const add = async () => {
    if (saving || !name.trim()) return;
    setSaving(true);
    const r = await app.createGroupRole(groupId, name);
    setSaving(false);
    smooth();
    if (r.ok) {
      setName('');
      setErr('');
    } else setErr(r.error ?? '');
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label="Nuevo cargo" icon="badge" value={name} onChangeText={(t) => { setName(t); setErr(''); }} placeholder="Ej. Baterista, Pianista, Sonido" maxLength={40} />
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
      <Button label={saving ? 'Creando…' : 'Crear cargo'} icon="plus" variant="soft" disabled={saving || !name.trim()} onPress={add} />
    </View>
  );
}

/** Cargos del grupo: crear y eliminar. */
function GroupRolesSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const g = open && app.sheetId ? app.findGroup(app.sheetId) : undefined;
  return (
    <Sheet visible={open} onClose={() => app.openSheet(null)} title="Cargos del grupo">
      {g && (
        <>
          <Txt color="inkSoft">Crea los cargos de {g.name} y luego asígnalos a cada integrante desde la pestaña Integrantes.</Txt>
          <NewRole groupId={g.id} />
          {g.roles.length === 0 && <Txt color="inkFaint">Aún no hay cargos.</Txt>}
          {g.roles.map((r) => {
            const n = g.members.filter((m) => m.roleIds.includes(r.id)).length;
            return (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="badge" size={18} color={c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="bodyS" numberOfLines={1} style={{ fontFamily: F.bB }}>
                    {r.name}
                  </Txt>
                  <Txt v="tiny" color="inkFaint">
                    {n === 0 ? 'Sin asignar' : n === 1 ? '1 persona' : `${n} personas`}
                  </Txt>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Eliminar cargo ${r.name}`}
                  hitSlop={8}
                  onPress={() =>
                    app.askConfirm({
                      title: `¿Eliminar el cargo ${r.name}?`,
                      message: 'Se quita de todas las personas que lo tienen.',
                      confirmLabel: 'Eliminar',
                      danger: true,
                      onConfirm: () => app.deleteGroupRole(g.id, r.id),
                    })
                  }
                  style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="trash" size={17} color={c.danger} />
                </Pressable>
              </View>
            );
          })}
        </>
      )}
    </Sheet>
  );
}

/** Elegir los cargos de un integrante (se pueden marcar varios). */
function MemberRolesSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const g = open && app.sheetGroupId ? app.findGroup(app.sheetGroupId) : undefined;
  const userId = open ? app.sheetId : null;
  const m = g?.members.find((x) => x.userId === userId);
  const u = userId ? app.findUser(userId) : undefined;
  return (
    <Sheet visible={open} onClose={() => app.openSheet(null)} title={u ? `Cargos de ${u.name.split(' ')[0]}` : 'Cargos'}>
      {g && m && (
        <>
          {g.roles.length === 0 && <Txt color="inkSoft">Este grupo aún no tiene cargos. Crea el primero aquí abajo.</Txt>}
          {g.roles.map((r) => {
            const on = m.roleIds.includes(r.id);
            return (
              <Pressable
                key={r.id}
                onPress={() => app.setMemberRole(g.id, m.userId, r.id, !on)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={r.name}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
              >
                <Txt v="bodyS" style={{ flex: 1 }}>
                  {r.name}
                </Txt>
                <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <Icon name="check" size={15} color={c.accentInk} stroke={2.6} />}
                </View>
              </Pressable>
            );
          })}
          <NewRole groupId={g.id} />
        </>
      )}
    </Sheet>
  );
}

/** Cambio voluntario de contraseña desde Perfil: pide la actual y la nueva dos veces. */
function PasswordSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const [cur, setCur] = useState('');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setCur('');
      setA('');
      setB('');
      setErr('');
    }
  }, [open]);

  const submit = async () => {
    if (busy) return;
    const fail = (m: string) => {
      smooth();
      setErr(m);
    };
    if (!cur) return fail('Escribe tu contraseña actual.');
    if (a.length < 8) return fail('La nueva contraseña debe tener al menos 8 caracteres.');
    if (a !== b) return fail('Las contraseñas nuevas no coinciden.');
    setErr('');
    setBusy(true);
    const r = await app.changePassword(a, cur);
    setBusy(false);
    if (r.ok) app.openSheet(null);
    else fail(r.error ?? 'No pudimos cambiar la contraseña. Intenta de nuevo.');
  };

  return (
    <Sheet
      visible={open}
      onClose={() => app.openSheet(null)}
      title="Cambiar contraseña"
      footer={<Button label={busy ? 'Guardando…' : 'Guardar contraseña'} icon="check" disabled={busy} onPress={submit} />}
    >
      <Field label="Contraseña actual" icon="lock" value={cur} onChangeText={setCur} placeholder="La que usas ahora" secure />
      <Field label="Nueva contraseña" icon="lock" value={a} onChangeText={setA} placeholder="Mínimo 8 caracteres" secure />
      <Field label="Repite la nueva contraseña" icon="lock" value={b} onChangeText={setB} placeholder="Escríbela otra vez" secure />
      {!!err && (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name="x" size={16} color={c.danger} stroke={2.4} />
          <Txt v="small" color="danger" style={{ flex: 1 }}>
            {err}
          </Txt>
        </View>
      )}
    </Sheet>
  );
}
