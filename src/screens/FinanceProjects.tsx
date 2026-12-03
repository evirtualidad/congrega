import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Button, Field, IconButton } from '../ui/Controls';
import { Card, Sheet } from '../ui/Chrome';
import { DatePicker } from '../ui/DateTime';
import { Reveal } from '../ui/Motion';
import { EmptyState } from '../ui/States';
import { Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { FinProject, useApp } from '../data/store';
import { supabase } from '../lib/supabase';
import { dayLabel, errText, fromYmd, money, parseAmount, ymd } from '../lib/finFormat';
import { aportesCsv, shareCsv, shareReceipt } from '../lib/finExport';

interface Aporte {
  id: string;
  miembro_id: string | null;
  aportante_nombre: string | null;
  monto: number;
  fecha: string;
  nota: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
}

/** Barra de avance de un proyecto. */
function Progress({ raised, goal }: { raised: number; goal: number }) {
  const { c } = useTheme();
  const pct = Math.min(100, Math.round((raised / goal) * 100));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 10, borderRadius: 5, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height: '100%', borderRadius: 5, backgroundColor: raised >= goal ? c.success : c.accent }} />
    </View>
  );
}

/** Elegir a una persona de la congregación (con buscador) o escribir un nombre libre. */
function PersonPicker({
  memberId,
  setMemberId,
  name,
  setName,
  allowOther,
}: {
  memberId: string | null;
  setMemberId: (id: string | null) => void;
  name: string;
  setName: (n: string) => void;
  allowOther: boolean;
}) {
  const app = useApp();
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const [other, setOther] = useState(false);
  const people = useMemo(() => {
    const t = q.trim().toLowerCase();
    return app.members.filter((m) => m.status === 'active' && (!t || m.name.toLowerCase().includes(t))).slice(0, 8);
  }, [app.members, q]);
  const sel = app.members.find((m) => m.id === memberId);
  return (
    <View style={{ gap: 8 }}>
      <Txt v="smallS">¿Quién aportó?</Txt>
      {sel && !other && (
        <Txt v="small" color="inkSoft">
          Elegido: {sel.name}
        </Txt>
      )}
      {!other && (
        <>
          <Field value={q} onChangeText={setQ} placeholder="Buscar por nombre" icon="search" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {people.map((m) => (
              <Pressable
                key={m.id}
                accessibilityRole="button"
                accessibilityState={{ selected: memberId === m.id }}
                onPress={() => setMemberId(m.id)}
                style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: R.pill, backgroundColor: memberId === m.id ? c.accent : c.surfaceAlt }}
              >
                <Txt v="smallS" style={{ color: memberId === m.id ? c.accentInk : c.ink }}>
                  {m.name}
                </Txt>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {allowOther && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setOther(!other);
            setMemberId(null);
            setName('');
          }}
        >
          <Txt v="smallS" color="accent">
            {other ? 'Elegir de la lista' : 'Es otra persona (visita o no tiene la app)'}
          </Txt>
        </Pressable>
      )}
      {other && <Field value={name} onChangeText={setName} placeholder="Nombre de quien aportó" maxLength={80} />}
    </View>
  );
}

/** Pide un motivo antes de anular. */
function ReasonSheet({
  open,
  title,
  text,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  text: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason('');
      setErr('');
    }
  }, [open]);
  const go = async () => {
    if (!reason.trim()) return setErr('Escribe el motivo.');
    setBusy(true);
    const e = await onSubmit(reason);
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <Sheet visible={open} onClose={onClose} title={title} footer={<Button label={busy ? 'Anulando…' : 'Anular'} variant="danger" disabled={busy} onPress={go} />}>
      <Txt color="inkSoft">{text}</Txt>
      <Field label="Motivo" value={reason} onChangeText={setReason} placeholder="Ej. Error de digitación" maxLength={200} />
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Proyectos con meta: lista y detalle. Quien administra puede crear; el encargado registra aportes. */
export function ProjectsPanel({ canCreate, currency }: { canCreate: boolean; currency: string }) {
  const app = useApp();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<FinProject | 'new' | null>(null);
  const open = app.finProjects.find((p) => p.id === openId) ?? null;

  if (open) {
    return (
      <>
        <ProjectDetail project={open} currency={currency} canAdmin={canCreate} onBack={() => setOpenId(null)} onEdit={() => setEditing(open)} />
        <ProjectSheet target={editing} currency={currency} onClose={() => setEditing(null)} />
      </>
    );
  }

  return (
    <>
      {canCreate && <Button label="Nuevo proyecto" icon="plus" onPress={() => setEditing('new')} />}
      {app.finProjects.length === 0 ? (
        <EmptyState
          icon="wallet"
          tint={1}
          title="Aún no hay proyectos"
          text={canCreate ? 'Crea uno con su meta y un encargado que registre los aportes de los hermanos.' : 'Cuando haya un proyecto con meta, verás aquí su avance.'}
        />
      ) : (
        <View style={{ gap: 12 }}>
          {app.finProjects.map((p, i) => (
            <Reveal key={p.id} index={i + 1}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Abrir proyecto ${p.name}`} onPress={() => setOpenId(p.id)}>
                <Card style={{ gap: 10, borderRadius: R.tile, opacity: p.closed ? 0.7 : 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Txt v="h3" style={{ flexShrink: 1 }}>
                      {p.name}
                    </Txt>
                    {p.closed && <Badge label="Cerrado" tone="neutral" icon="lock" />}
                    {!p.closed && p.raised >= p.goal && <Badge label="Meta cumplida" tone="success" icon="check" />}
                  </View>
                  <Progress raised={p.raised} goal={p.goal} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Txt v="smallS">{money(p.raised, currency)}</Txt>
                    <Txt v="small" color="inkSoft">
                      de {money(p.goal, currency)}
                    </Txt>
                  </View>
                  {p.mine > 0 && (
                    <Txt v="small" color="inkSoft">
                      Tu aporte: {money(p.mine, currency)}
                    </Txt>
                  )}
                </Card>
              </Pressable>
            </Reveal>
          ))}
        </View>
      )}
      <ProjectSheet target={editing} currency={currency} onClose={() => setEditing(null)} />
    </>
  );
}

function ProjectDetail({ project: p, currency, canAdmin, onBack, onEdit }: { project: FinProject; currency: string; canAdmin: boolean; onBack: () => void; onEdit: () => void }) {
  const app = useApp();
  const manager = canAdmin || p.managerId === app.me?.id;
  const [rows, setRows] = useState<Aporte[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<Aporte | null>(null);
  const [acting, setActing] = useState<Aporte | null>(null);
  const names = useMemo(() => Object.fromEntries(app.members.map((m) => [m.id, m.name])), [app.members]);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('fin_aportes')
      .select('id, miembro_id, aportante_nombre, monto, fecha, nota, anulado_en, anulado_motivo')
      .eq('proyecto_id', p.id)
      .order('fecha', { ascending: false })
      .order('creado_en', { ascending: false });
    setRows(((data as any[]) ?? []).map((r) => ({ ...r, monto: Number(r.monto) })));
  }, [p.id]);
  useEffect(() => {
    void load();
  }, [load]);
  const reload = async () => {
    await Promise.all([load(), app.refresh()]);
  };

  const left = Math.max(0, p.goal - p.raised);
  const who = (a: Aporte) => a.aportante_nombre ?? names[a.miembro_id ?? ''] ?? 'Miembro';
  const sameDonor = (a: Aporte, b: Aporte) => (a.miembro_id ? a.miembro_id === b.miembro_id : !b.miembro_id && a.aportante_nombre === b.aportante_nombre);
  const exportCsv = async () => {
    try {
      const ok = await shareCsv(`Aportes ${p.name}`, aportesCsv([...(rows ?? [])].reverse().map((a) => ({ ...a, nombre: who(a) }))));
      if (!ok) app.showToast({ kind: 'error', message: 'Este dispositivo no puede compartir archivos.' });
    } catch {
      app.showToast({ kind: 'error', message: 'No pudimos crear el archivo. Intenta de nuevo.' });
    }
  };
  const sendReceipt = async (a: Aporte) => {
    const total = (rows ?? []).filter((r) => !r.anulado_en && sameDonor(r, a)).reduce((t, r) => t + r.monto, 0);
    setActing(null);
    try {
      await shareReceipt({ congregation: app.cong?.name ?? '', project: p.name, person: who(a), amount: a.monto, date: a.fecha, total, raised: p.raised, goal: p.goal, currency });
    } catch {
      app.showToast({ kind: 'error', message: 'No pudimos abrir el menú de compartir.' });
    }
  };
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon="chevronLeft" label="Volver a proyectos" size={42} onPress={onBack} />
      </View>
      <Card style={{ gap: 12, borderRadius: R.tile }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Txt v="title" style={{ flexShrink: 1 }}>
            {p.name}
          </Txt>
          {p.closed && <Badge label="Cerrado" tone="neutral" icon="lock" />}
        </View>
        {!!p.description && <Txt color="inkSoft">{p.description}</Txt>}
        <Progress raised={p.raised} goal={p.goal} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <View>
            <Txt v="tiny" color="inkSoft">
              Recaudado
            </Txt>
            <Txt v="h3">{money(p.raised, currency)}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Txt v="tiny" color="inkSoft">
              {left > 0 ? 'Faltan' : 'Meta'}
            </Txt>
            <Txt v="h3" color={left > 0 ? 'ink' : 'success'}>
              {left > 0 ? money(left, currency) : '¡Cumplida!'}
            </Txt>
          </View>
        </View>
        <Txt v="small" color="inkSoft">
          Meta {money(p.goal, currency)}
          {p.deadline ? ` · hasta el ${dayLabel(p.deadline)}` : ''}
          {p.managerName ? ` · Encargado: ${p.managerName}` : ''}
        </Txt>
        {p.mine > 0 && (
          <Txt v="smallS" color="accent">
            Tu aporte: {money(p.mine, currency)}
          </Txt>
        )}
        {manager && !p.closed && <Button label="Registrar aporte" icon="plus" onPress={() => setAdding(true)} />}
        {canAdmin && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Editar" icon="edit" variant="soft" small style={{ flex: 1 }} onPress={onEdit} />
            <Button
              label={p.closed ? 'Reabrir' : 'Cerrar proyecto'}
              icon={p.closed ? 'repeat' : 'lock'}
              variant="soft"
              small
              style={{ flex: 1 }}
              onPress={async () => {
                const { error } = await supabase.rpc('fin_proyecto_cerrar', { p_id: p.id, p_cerrar: !p.closed });
                if (error) return app.showToast({ kind: 'error', message: errText(error) });
                await reload();
              }}
            />
          </View>
        )}
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Txt v="h3">{manager ? 'Aportes' : 'Tus aportes'}</Txt>
        {manager && !!rows?.length && <Button label="Exportar" icon="file" variant="soft" small onPress={() => void exportCsv()} />}
      </View>
      {rows && rows.length === 0 && (
        <EmptyState
          icon="wallet"
          tint={1}
          title="Sin aportes todavía"
          text={manager ? 'Registra cada aporte cuando lo recibas, aunque sea pequeño.' : 'Tus aportes aparecerán aquí cuando el encargado los registre.'}
        />
      )}
      <View style={{ gap: 10 }}>
        {(rows ?? []).map((a) => (
          <Pressable key={a.id} accessibilityRole="button" disabled={!manager || !!a.anulado_en} onPress={() => setActing(a)}>
            <Card style={{ gap: 4, opacity: a.anulado_en ? 0.6 : 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Txt v="smallS" style={{ flex: 1 }}>
                  {who(a)}
                </Txt>
                <Txt v="smallS" color="success" style={a.anulado_en ? { textDecorationLine: 'line-through' } : undefined}>
                  +{money(a.monto, currency)}
                </Txt>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Txt v="tiny" color="inkSoft">
                  {dayLabel(a.fecha)}
                  {a.nota ? ` · ${a.nota}` : ''}
                </Txt>
                {a.anulado_en && <Badge label="Anulado" tone="danger" />}
              </View>
              {!!a.anulado_motivo && (
                <Txt v="tiny" color="inkSoft">
                  Motivo: {a.anulado_motivo}
                </Txt>
              )}
            </Card>
          </Pressable>
        ))}
      </View>

      <AporteSheet open={adding} project={p} currency={currency} onClose={() => setAdding(false)} onDone={reload} />
      <Sheet visible={!!acting} onClose={() => setActing(null)} title="Aporte">
        {acting && (
          <>
            <Txt color="inkSoft">{`${who(acting)} · ${money(acting.monto, currency)} · ${dayLabel(acting.fecha)}`}</Txt>
            <Button label="Enviar recibo" icon="send" onPress={() => void sendReceipt(acting)} />
            {!p.closed && (
              <Button
                label="Anular aporte"
                icon="ban"
                variant="danger"
                onPress={() => {
                  setVoiding(acting);
                  setActing(null);
                }}
              />
            )}
          </>
        )}
      </Sheet>
      <ReasonSheet
        open={!!voiding}
        title="Anular aporte"
        text={voiding ? `Aporte de ${money(voiding.monto, currency)} del ${dayLabel(voiding.fecha)}. No se borra: queda tachado con su motivo y deja de sumar a la meta.` : ''}
        onClose={() => setVoiding(null)}
        onSubmit={async (reason) => {
          const { error } = await supabase.rpc('fin_aporte_anular', { p_id: voiding!.id, p_motivo: reason });
          if (error) return errText(error);
          setVoiding(null);
          await reload();
          return null;
        }}
      />
    </>
  );
}

/** Registrar un aporte (de cualquier monto) a un proyecto. */
function AporteSheet({ open, project, currency, onClose, onDone }: { open: boolean; project: FinProject; currency: string; onClose: () => void; onDone: () => Promise<void> }) {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(Date.now());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setMemberId(null);
      setName('');
      setAmount('');
      setNote('');
      setDate(Date.now());
      setErr('');
    }
  }, [open]);
  const save = async () => {
    const n = parseAmount(amount);
    if (!memberId && !name.trim()) return setErr('Indica quién aportó.');
    if (!Number.isFinite(n) || n <= 0) return setErr('Escribe un monto mayor que cero.');
    setBusy(true);
    const { error } = await supabase.rpc('fin_aporte_registrar', {
      p_proyecto: project.id,
      p_miembro: memberId,
      p_nombre: memberId ? null : name.trim(),
      p_monto: n,
      p_fecha: ymd(date),
      p_nota: note.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    onClose();
    await onDone();
  };
  return (
    <Sheet visible={open} onClose={onClose} title="Registrar aporte" footer={<Button label={busy ? 'Guardando…' : 'Guardar aporte'} icon="check" disabled={busy} onPress={save} />}>
      <Txt color="inkSoft">
        {project.name} · faltan {money(Math.max(0, project.goal - project.raised), currency)}
      </Txt>
      <PersonPicker memberId={memberId} setMemberId={setMemberId} name={name} setName={setName} allowOther />
      <Field label={`Monto (${currency})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} placeholder="Ej. Primer abono" maxLength={200} />
      <View style={{ gap: 6 }}>
        <Txt v="smallS">Fecha</Txt>
        <DatePicker value={date} onChange={setDate} />
      </View>
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Crear o editar un proyecto. */
function ProjectSheet({ target, currency, onClose }: { target: FinProject | 'new' | null; currency: string; onClose: () => void }) {
  const app = useApp();
  const edit = target && target !== 'new' ? target : null;
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [goal, setGoal] = useState('');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [deadline, setDeadline] = useState(Date.now());
  const [manager, setManager] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!target) return;
    setName(edit?.name ?? '');
    setDesc(edit?.description ?? '');
    setGoal(edit ? String(edit.goal) : '');
    setHasDeadline(!!edit?.deadline);
    setDeadline(edit?.deadline ? fromYmd(edit.deadline) : Date.now());
    setManager(edit?.managerId ?? null);
    setErr('');
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const g = parseAmount(goal);
    if (!name.trim()) return setErr('Escribe el nombre del proyecto.');
    if (!Number.isFinite(g) || g <= 0) return setErr('La meta debe ser mayor que cero.');
    setBusy(true);
    const { error } = await supabase.rpc('fin_proyecto_guardar', {
      p_id: edit?.id ?? null,
      p_nombre: name,
      p_descripcion: desc.trim() || null,
      p_meta: g,
      p_fecha_limite: hasDeadline ? ymd(deadline) : null,
      p_encargado: manager,
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    onClose();
    await app.refresh();
  };
  return (
    <Sheet
      visible={!!target}
      onClose={onClose}
      title={edit ? 'Editar proyecto' : 'Nuevo proyecto'}
      footer={<Button label={busy ? 'Guardando…' : 'Guardar'} icon="check" disabled={busy} onPress={save} />}
    >
      <Field label="Nombre" value={name} onChangeText={setName} placeholder="Ej. Techo del templo" maxLength={80} />
      <Field label="Descripción (opcional)" value={desc} onChangeText={setDesc} placeholder="¿Para qué se recauda?" multiline maxLength={400} />
      <Field label={`Meta (${currency})`} value={goal} onChangeText={setGoal} keyboardType="decimal-pad" placeholder="0.00" />
      <View style={{ gap: 6 }}>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: hasDeadline }} onPress={() => setHasDeadline(!hasDeadline)}>
          <Txt v="smallS" color="accent">
            {hasDeadline ? 'Quitar fecha límite' : 'Agregar fecha límite (opcional)'}
          </Txt>
        </Pressable>
        {hasDeadline && <DatePicker value={deadline} onChange={setDeadline} />}
      </View>
      <ManagerPicker value={manager} onChange={setManager} />
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Encargado del proyecto: quien registrará los aportes. */
function ManagerPicker({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const app = useApp();
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const people = app.members.filter((m) => m.status === 'active' && (!t || m.name.toLowerCase().includes(t))).slice(0, 8);
  const sel = app.members.find((m) => m.id === value);
  const { c } = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <Txt v="smallS">Encargado de registrar los aportes</Txt>
      <Txt v="tiny" color="inkSoft">
        {sel ? `Encargado: ${sel.name}` : 'Sin encargado: solo el administrador y el tesorero registran.'}
      </Txt>
      <Field value={q} onChangeText={setQ} placeholder="Buscar por nombre" icon="search" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {people.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityState={{ selected: value === m.id }}
            onPress={() => onChange(value === m.id ? null : m.id)}
            style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: R.pill, backgroundColor: value === m.id ? c.accent : c.surfaceAlt }}
          >
            <Txt v="smallS" style={{ color: value === m.id ? c.accentInk : c.ink }}>
              {m.name}
            </Txt>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
