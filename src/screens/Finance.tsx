import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Image, Linking, Pressable, View } from 'react-native';
import { Badge, Button, Field, IconButton, Segmented, Toggle } from '../ui/Controls';
import { Card, Sheet, TAB_SPACE, useBarColor, useInsets } from '../ui/Chrome';
import { DatePicker } from '../ui/DateTime';
import { Icon } from '../ui/Icon';
import { Reveal, useScrollFx } from '../ui/Motion';
import { EmptyState, usePullRefresh } from '../ui/States';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { supabase } from '../lib/supabase';
import { ProjectsPanel } from './FinanceProjects';
import { movementsCsv, shareCsv } from '../lib/finExport';
import { pickCompressed } from '../lib/pickImage';

/* ───────── utilidades ───────── */
import { CURRENCIES, pad, ymd, fromYmd, monthKey, monthLabel, shiftMonth, dayLabel, money, parseAmount, errText } from '../lib/finFormat';

interface Cat {
  id: string;
  tipo: 'ingreso' | 'gasto';
  nombre: string;
}
interface Mov {
  id: string;
  tipo: 'ingreso' | 'gasto' | 'saldo_inicial';
  categoria_id: string | null;
  monto: number;
  fecha: string;
  descripcion: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
  comprobante: string | null;
}
interface Visible {
  id: string;
  fecha: string;
  categoria: string | null;
  monto: number;
  descripcion: string | null;
}

/* ───────── pantalla ───────── */
export function FinanceScreen({ onBack }: { onBack: () => void }) {
  const app = useApp();
  const { top } = useInsets();
  const fx = useScrollFx();
  const pull = usePullRefresh();
  const cfg = app.finCfg;

  return (
    <Animated.ScrollView
      refreshControl={pull}
      onScroll={fx.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: top + 14,
        paddingBottom: TAB_SPACE + 40,
        paddingHorizontal: 20,
        gap: 16,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Animated.View style={[{ gap: 12 }, fx.hero]}>
          <View style={{ flexDirection: 'row' }}>
            <IconButton icon="chevronLeft" label="Volver a Perfil" size={42} onPress={onBack} />
          </View>
          <Hero a="Finanzas" b="de la congregación" />
          <Txt color="inkSoft">Un cuaderno de control de ofrendas y gastos. Congrega no mueve dinero: solo lleva las cuentas.</Txt>
        </Animated.View>
      </Reveal>

      {!app.canFinance ? <MemberView /> : !cfg ? app.isAdmin ? <Setup /> : <Pending /> : <Manage />}
    </Animated.ScrollView>
  );
}

function Pending() {
  return (
    <EmptyState
      icon="wallet"
      tint={1}
      title="Aún no se activan las finanzas"
      text="El administrador debe configurarlas primero: elegir la moneda y el saldo con el que empiezan."
    />
  );
}

/* ───────── primera vez: moneda y saldo inicial ───────── */
function Setup() {
  const app = useApp();
  const { c } = useTheme();
  const [cur, setCur] = useState('HNL');
  const [other, setOther] = useState('');
  const [balance, setBalance] = useState('');
  const [date, setDate] = useState(Date.now());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const code = (other.trim() || cur).toUpperCase();

  const save = async () => {
    const saldo = balance.trim() ? parseAmount(balance) : 0;
    if (!/^[A-Z]{3}$/.test(code)) return setErr('Escribe la moneda con 3 letras, por ejemplo HNL o USD.');
    if (!Number.isFinite(saldo) || saldo < 0) return setErr('El saldo inicial no es válido.');
    setBusy(true);
    const { error } = await supabase.rpc('fin_configurar', {
      p_moneda: code,
      p_saldo: saldo,
      p_fecha: ymd(date),
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    app.showToast({ kind: 'success', message: 'Finanzas activadas.' });
    void app.refresh();
  };

  return (
    <Reveal index={1}>
      <Card style={{ gap: 16, borderRadius: R.tile }}>
        <Txt v="h3">Configura tus finanzas</Txt>
        <View style={{ gap: 8 }}>
          <Txt v="smallS">Moneda</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CURRENCIES.map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: !other.trim() && cur === k }}
                onPress={() => {
                  setCur(k);
                  setOther('');
                }}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 9,
                  borderRadius: R.pill,
                  backgroundColor: !other.trim() && cur === k ? c.accent : c.surfaceAlt,
                }}
              >
                <Txt
                  v="smallS"
                  style={{
                    color: !other.trim() && cur === k ? c.accentInk : c.ink,
                  }}
                >
                  {k}
                </Txt>
              </Pressable>
            ))}
          </View>
          <Field value={other} onChangeText={(t) => setOther(t.replace(/[^a-zA-Z]/g, '').slice(0, 3))} placeholder="Otra moneda (3 letras)" />
          <Txt v="tiny" color="inkSoft">
            Después de registrar el primer movimiento la moneda ya no se puede cambiar.
          </Txt>
        </View>
        <View style={{ gap: 8 }}>
          <Field label="Saldo inicial (opcional)" value={balance} onChangeText={setBalance} keyboardType="decimal-pad" placeholder="Total de la ofrenda hasta ahora" />
          <Txt v="tiny" color="inkSoft">
            Lo que ya tiene la congregación al empezar a usar la app. Queda como el primer movimiento y se puede anular si hubo un error.
          </Txt>
          {!!balance.trim() && (
            <View style={{ gap: 6 }}>
              <Txt v="smallS">Saldo al día</Txt>
              <DatePicker value={date} onChange={setDate} />
            </View>
          )}
        </View>
        {!!err && (
          <Txt v="small" color="danger">
            {err}
          </Txt>
        )}
        <Button label={busy ? 'Guardando…' : 'Activar finanzas'} icon="check" disabled={busy} onPress={save} />
      </Card>
    </Reveal>
  );
}

/* ───────── miembro: ofrendas visibles ───────── */
function MemberView() {
  const app = useApp();
  const cur = app.finCfg?.currency ?? '';
  const [rows, setRows] = useState<Visible[] | null>(null);
  const [month, setMonth] = useState(monthKey(ymd(Date.now())));

  useEffect(() => {
    let live = true;
    void supabase
      .rpc('fin_ofrendas_visibles', {
        p_desde: ymd(Date.now() - 400 * 86_400_000),
      })
      .then(({ data }) => live && setRows((data as Visible[]) ?? []));
    return () => {
      live = false;
    };
  }, []);

  const projects = app.finProjects.length > 0 ? <ProjectsPanel canCreate={false} currency={cur} /> : null;
  if (!app.finCfg?.membersSee) return <>{projects}</>;
  if (!rows) return <Txt color="inkSoft">Cargando…</Txt>;
  const list = rows.filter((r) => monthKey(r.fecha) === month);
  const total = list.reduce((s, r) => s + Number(r.monto), 0);
  return (
    <>
      {projects}
      <MonthBar month={month} setMonth={setMonth} />
      <Card style={{ gap: 4, borderRadius: R.tile }}>
        <Txt v="tiny" color="inkSoft">
          Recaudado en el mes
        </Txt>
        <Txt v="title" style={{ fontSize: 32, lineHeight: 38 }}>
          {money(total, cur)}
        </Txt>
        <Txt v="small" color="inkSoft">
          Son totales de la congregación; no se muestra quién dio.
        </Txt>
      </Card>
      {list.length === 0 ? (
        <EmptyState icon="wallet" tint={1} title="Sin registros este mes" text="Cuando el tesorero registre las ofrendas, las verás aquí." />
      ) : (
        <View style={{ gap: 10 }}>
          {list.map((r) => (
            <Card key={r.id} style={{ gap: 4 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <Txt v="smallS" style={{ flex: 1 }}>
                  {r.descripcion || r.categoria || 'Ofrenda'}
                </Txt>
                <Txt v="smallS" color="success">
                  {money(Number(r.monto), cur)}
                </Txt>
              </View>
              <Txt v="tiny" color="inkSoft">
                {dayLabel(r.fecha)}
                {r.categoria ? ` · ${r.categoria}` : ''}
              </Txt>
            </Card>
          ))}
        </View>
      )}
    </>
  );
}

function MonthBar({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const now = monthKey(ymd(Date.now()));
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <IconButton icon="chevronLeft" label="Mes anterior" size={40} onPress={() => setMonth(shiftMonth(month, -1))} />
      <Txt v="h3">{monthLabel(month)}</Txt>
      <IconButton icon="chevronRight" label="Mes siguiente" size={40} onPress={() => month < now && setMonth(shiftMonth(month, 1))} />
    </View>
  );
}

/* ───────── administrador y tesorero ───────── */
function Manage() {
  const app = useApp();
  const { c } = useTheme();
  const barColor = useBarColor();
  const cfg = app.finCfg!;
  const cur = cfg.currency;
  const [cats, setCats] = useState<Cat[]>([]);
  const [movs, setMovs] = useState<Mov[] | null>(null);
  const [month, setMonth] = useState(monthKey(ymd(Date.now())));
  const [form, setForm] = useState<null | 'ingreso' | 'gasto'>(null);
  const [voiding, setVoiding] = useState<Mov | null>(null);
  const [closing, setClosing] = useState(false);
  const [tab, setTab] = useState<'summary' | 'projects' | 'settings'>('summary');

  const load = useCallback(async () => {
    const [k, m] = await Promise.all([
      supabase.from('fin_categorias').select('id, tipo, nombre').eq('activa', true).order('nombre'),
      supabase
        .from('fin_movimientos')
        .select('id, tipo, categoria_id, monto, fecha, descripcion, anulado_en, anulado_motivo, comprobante')
        .order('fecha', { ascending: false })
        .order('creado_en', { ascending: false })
        .limit(1000),
    ]);
    if (k.data) setCats(k.data as Cat[]);
    if (m.data) setMovs(m.data.map((r: any) => ({ ...r, monto: Number(r.monto) })) as Mov[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const reload = async () => {
    await Promise.all([load(), app.refresh()]);
  };

  const catName = useMemo(() => Object.fromEntries(cats.map((k) => [k.id, k.nombre])), [cats]);
  const live = (movs ?? []).filter((m) => !m.anulado_en);
  const balance = live.reduce((s, m) => s + (m.tipo === 'gasto' ? -m.monto : m.monto), 0);
  const inMonth = (movs ?? []).filter((m) => monthKey(m.fecha) === month);
  const ing = inMonth.filter((m) => !m.anulado_en && m.tipo === 'ingreso').reduce((s, m) => s + m.monto, 0);
  const gas = inMonth.filter((m) => !m.anulado_en && m.tipo === 'gasto').reduce((s, m) => s + m.monto, 0);
  const closed = (d: string) => !!cfg.closedUntil && d <= cfg.closedUntil;
  const exportCsv = async (rows: Mov[], name: string) => {
    try {
      const ok = await shareCsv(name, movementsCsv([...rows].reverse().map((m) => ({ ...m, categoria: m.tipo === 'saldo_inicial' ? '' : (catName[m.categoria_id ?? ''] ?? '') }))));
      if (!ok) app.showToast({ kind: 'error', message: 'Este dispositivo no puede compartir archivos.' });
    } catch {
      app.showToast({ kind: 'error', message: 'No pudimos crear el archivo. Intenta de nuevo.' });
    }
  };

  return (
    <>
      <Reveal index={1}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { key: 'summary', label: 'Resumen' },
            { key: 'projects', label: 'Proyectos' },
            { key: 'settings', label: 'Ajustes' },
          ]}
        />
      </Reveal>

      {tab === 'summary' && (
        <>
          <Reveal index={1}>
            <View
              style={{
                borderRadius: R.tile,
                backgroundColor: barColor,
                padding: 20,
                gap: 14,
                overflow: 'hidden',
              }}
            >
              <View>
                <Txt v="tiny" style={{ color: 'rgba(255,255,255,0.65)' }}>
                  Saldo de la congregación
                </Txt>
                <Txt
                  v="title"
                  style={{
                    fontSize: 34,
                    lineHeight: 40,
                    color: balance < 0 ? '#FFB4C0' : '#FFFFFF',
                  }}
                >
                  {movs ? money(balance, cur) : '—'}
                </Txt>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Txt v="tiny" style={{ color: 'rgba(255,255,255,0.65)' }}>
                    Ingresos de {monthLabel(month).split(' ')[0].toLowerCase()}
                  </Txt>
                  <Txt v="smallS" style={{ color: '#9AE6B4' }}>
                    {money(ing, cur)}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="tiny" style={{ color: 'rgba(255,255,255,0.65)' }}>
                    Gastos de {monthLabel(month).split(' ')[0].toLowerCase()}
                  </Txt>
                  <Txt v="smallS" style={{ color: '#FFB4C0' }}>
                    {money(gas, cur)}
                  </Txt>
                </View>
              </View>
            </View>
          </Reveal>

          <Reveal index={2}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Ingreso" icon="plus" variant="success" style={{ flex: 1 }} onPress={() => setForm('ingreso')} />
              <Button label="Gasto" icon="plus" variant="soft" style={{ flex: 1 }} onPress={() => setForm('gasto')} />
            </View>
          </Reveal>

          <MonthBar month={month} setMonth={setMonth} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label="Exportar mes"
              icon="file"
              variant="soft"
              small
              style={{ flex: 1 }}
              disabled={!inMonth.length}
              onPress={() => void exportCsv(inMonth, `Finanzas ${month}`)}
            />
            <Button
              label="Exportar todo"
              icon="file"
              variant="soft"
              small
              style={{ flex: 1 }}
              disabled={!movs?.length}
              onPress={() => void exportCsv(movs ?? [], 'Finanzas completo')}
            />
          </View>

          {movs && inMonth.length === 0 && <EmptyState icon="wallet" tint={1} title="Sin movimientos este mes" text="Registra la ofrenda de la reunión con el botón Ingreso." />}
          <View style={{ gap: 10 }}>
            {inMonth.map((m) => {
              const out = m.tipo === 'gasto';
              const name = m.tipo === 'saldo_inicial' ? 'Saldo inicial' : (catName[m.categoria_id ?? ''] ?? (out ? 'Gasto' : 'Ingreso'));
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${money(m.monto, cur)}`}
                  disabled={!m.comprobante && (!!m.anulado_en || closed(m.fecha))}
                  onPress={() => setVoiding(m)}
                >
                  <Card style={{ gap: 4, opacity: m.anulado_en ? 0.6 : 1 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <Txt v="smallS" style={{ flex: 1 }}>
                        {name}
                        {m.descripcion && m.tipo !== 'saldo_inicial' ? ` · ${m.descripcion}` : ''}
                      </Txt>
                      <Txt v="smallS" color={out ? 'danger' : 'success'} style={m.anulado_en ? { textDecorationLine: 'line-through' } : undefined}>
                        {out ? '−' : '+'}
                        {money(m.monto, cur)}
                      </Txt>
                    </View>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <Txt v="tiny" color="inkSoft">
                        {dayLabel(m.fecha)}
                      </Txt>
                      {m.anulado_en && <Badge label="Anulado" tone="danger" />}
                      {closed(m.fecha) && !m.anulado_en && <Badge label="Cerrado" tone="neutral" icon="lock" />}
                      {!!m.comprobante && <Badge label="Comprobante" tone="neutral" icon="paperclip" />}
                    </View>
                    {!!m.anulado_motivo && (
                      <Txt v="tiny" color="inkSoft">
                        Motivo: {m.anulado_motivo}
                      </Txt>
                    )}
                  </Card>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      {tab === 'projects' && <ProjectsPanel canCreate currency={cur} />}

      {tab === 'settings' && (
        <>
          <Reveal index={1}>
            <Card style={{ gap: 12, borderRadius: R.tile }}>
              <Txt v="h3">Cierre de periodo</Txt>
              <Txt color="inkSoft">
                {cfg.closedUntil
                  ? `Cerrado hasta el ${dayLabel(cfg.closedUntil)}. Lo anterior ya no se puede cambiar.`
                  : 'Al cerrar un periodo, lo registrado hasta esa fecha ya no se puede cambiar ni anular.'}
              </Txt>
              <Button label="Cerrar periodo" icon="lock" variant="soft" small onPress={() => setClosing(true)} />
            </Card>
          </Reveal>

          <AdminSettings cats={cats} reload={reload} />
        </>
      )}

      <MovementSheet kind={form} cats={cats} cur={cur} closedUntil={cfg.closedUntil} onClose={() => setForm(null)} onDone={reload} />
      <VoidSheet mov={voiding} cur={cur} locked={!!voiding && (!!voiding.anulado_en || closed(voiding.fecha))} onClose={() => setVoiding(null)} onDone={reload} />
      <CloseSheet open={closing} closedUntil={cfg.closedUntil} onClose={() => setClosing(false)} onDone={reload} />
    </>
  );
}

/* ───────── registrar ingreso o gasto ───────── */
function MovementSheet({
  kind,
  cats,
  cur,
  closedUntil,
  onClose,
  onDone,
}: {
  kind: null | 'ingreso' | 'gasto';
  cats: Cat[];
  cur: string;
  closedUntil: string | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { c } = useTheme();
  const options = cats.filter((k) => k.tipo === kind);
  const [cat, setCat] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(Date.now());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const app = useApp();

  useEffect(() => {
    if (kind) {
      setPhoto(null);
      setCat(options[0]?.id ?? '');
      setAmount('');
      setNote('');
      setDate(Date.now());
      setErr('');
    }
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const n = parseAmount(amount);
    if (!cat) return setErr('Elige una categoría.');
    if (!Number.isFinite(n) || n <= 0) return setErr('Escribe un monto mayor que cero.');
    if (closedUntil && ymd(date) <= closedUntil) return setErr('Ese periodo ya está cerrado. Elige una fecha posterior.');
    setBusy(true);
    const { data: newId, error } = await supabase.rpc('fin_registrar', {
      p_tipo: kind,
      p_categoria: cat,
      p_monto: n,
      p_fecha: ymd(date),
      p_descripcion: note.trim() || null,
    });
    if (error) {
      setBusy(false);
      return setErr(errText(error));
    }
    if (photo && newId && app.cong) {
      const r = await attachReceipt(app.cong.id, String(newId), photo);
      if (r) app.showToast({ kind: 'error', message: `Se guardó el movimiento, pero la foto no: ${r}` });
    }
    setBusy(false);
    onClose();
    await onDone();
  };

  return (
    <Sheet
      visible={!!kind}
      onClose={onClose}
      title={kind === 'gasto' ? 'Registrar gasto' : 'Registrar ingreso'}
      footer={<Button label={busy ? 'Guardando…' : 'Guardar'} icon="check" disabled={busy} onPress={save} />}
    >
      <Field label={`Monto (${cur})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      <View style={{ gap: 8 }}>
        <Txt v="smallS">Categoría</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {options.map((k) => (
            <Pressable
              key={k.id}
              accessibilityRole="button"
              accessibilityState={{ selected: cat === k.id }}
              onPress={() => setCat(k.id)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 9,
                borderRadius: R.pill,
                backgroundColor: cat === k.id ? c.accent : c.surfaceAlt,
              }}
            >
              <Txt v="smallS" style={{ color: cat === k.id ? c.accentInk : c.ink }}>
                {k.nombre}
              </Txt>
            </Pressable>
          ))}
        </View>
      </View>
      <Field
        label="Detalle (opcional)"
        value={note}
        onChangeText={setNote}
        placeholder={kind === 'gasto' ? 'Ej. Recibo de luz' : 'Ej. Reunión del domingo en la mañana'}
        maxLength={200}
      />
      <View style={{ gap: 6 }}>
        <Txt v="smallS">Fecha</Txt>
        <DatePicker value={date} onChange={setDate} />
      </View>
      <View style={{ gap: 8 }}>
        <Txt v="smallS">Comprobante (opcional)</Txt>
        {photo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Image source={{ uri: photo }} style={{ width: 64, height: 64, borderRadius: R.ctrl }} accessibilityLabel="Foto del comprobante" />
            <Button label="Quitar" icon="x" variant="soft" small onPress={() => setPhoto(null)} />
          </View>
        ) : (
          <Button
            label="Adjuntar foto"
            icon="image"
            variant="soft"
            small
            onPress={async () => {
              const [p] = await pickCompressed(1);
              if (p?.kind === 'uri') setPhoto(p.uri);
            }}
          />
        )}
      </View>
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/** Sube la foto al almacén privado y la liga al movimiento. Devuelve el error, o null si salió bien. */
async function attachReceipt(congId: string, movId: string, uri: string): Promise<string | null> {
  try {
    const buf = await (await fetch(uri)).arrayBuffer();
    const path = `${congId}/${movId}-${Date.now()}.jpg`;
    const up = await supabase.storage.from('comprobantes').upload(path, buf, { contentType: 'image/jpeg' });
    if (up.error) return errText(up.error);
    const { error } = await supabase.rpc('fin_adjuntar_comprobante', { p_id: movId, p_ruta: path });
    if (error) {
      await supabase.storage.from('comprobantes').remove([path]);
      return errText(error);
    }
    return null;
  } catch (e) {
    return errText(e);
  }
}

/* ───────── anular ───────── */
function VoidSheet({ mov, cur, locked, onClose, onDone }: { mov: Mov | null; cur: string; locked: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const app = useApp();
  const [working, setWorking] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason('');
    setErr('');
  }, [mov?.id]);
  const go = async () => {
    if (!mov) return;
    if (!reason.trim()) return setErr('Escribe el motivo.');
    setBusy(true);
    const { error } = await supabase.rpc('fin_anular', {
      p_id: mov.id,
      p_motivo: reason,
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    onClose();
    await onDone();
  };
  return (
    <Sheet
      visible={!!mov}
      onClose={onClose}
      title={locked ? 'Movimiento' : 'Anular movimiento'}
      footer={locked ? undefined : <Button label={busy ? 'Anulando…' : 'Anular'} variant="danger" disabled={busy} onPress={go} />}
    >
      {mov && (
        <Txt color="inkSoft">
          {`${mov.tipo === 'gasto' ? 'Gasto' : mov.tipo === 'saldo_inicial' ? 'Saldo inicial' : 'Ingreso'} de ${money(mov.monto, cur)} del ${dayLabel(mov.fecha)}.${locked ? '' : ' No se borra: queda tachado con su motivo y deja de contar en el saldo.'}`}
        </Txt>
      )}
      {mov && (mov.comprobante || !locked) && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {mov.comprobante && (
            <Button
              label="Ver comprobante"
              icon="image"
              variant="soft"
              small
              style={{ flex: 1 }}
              disabled={working}
              onPress={async () => {
                setWorking(true);
                const { data, error } = await supabase.storage.from('comprobantes').createSignedUrl(mov.comprobante!, 120);
                setWorking(false);
                if (error || !data?.signedUrl) return app.showToast({ kind: 'error', message: 'No pudimos abrir el comprobante.' });
                void Linking.openURL(data.signedUrl);
              }}
            />
          )}
          {!locked && (
            <Button
              label={mov.comprobante ? 'Cambiar foto' : 'Adjuntar foto'}
              icon="paperclip"
              variant="soft"
              small
              style={{ flex: 1 }}
              disabled={working}
              onPress={async () => {
                const [p] = await pickCompressed(1);
                if (p?.kind !== 'uri' || !app.cong) return;
                setWorking(true);
                const r = await attachReceipt(app.cong.id, mov.id, p.uri);
                setWorking(false);
                if (r) return app.showToast({ kind: 'error', message: r });
                onClose();
                await onDone();
              }}
            />
          )}
        </View>
      )}
      {!locked && <Field label="Motivo" value={reason} onChangeText={setReason} placeholder="Ej. Error de digitación" maxLength={200} />}
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/* ───────── cerrar periodo ───────── */
function CloseSheet({ open, closedUntil, onClose, onDone }: { open: boolean; closedUntil: string | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [date, setDate] = useState(Date.now());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setDate(Date.now());
      setErr('');
    }
  }, [open]);
  const go = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('fin_cerrar_periodo', {
      p_hasta: ymd(date),
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    onClose();
    await onDone();
  };
  return (
    <Sheet visible={open} onClose={onClose} title="Cerrar periodo" footer={<Button label={busy ? 'Cerrando…' : 'Cerrar periodo'} icon="lock" disabled={busy} onPress={go} />}>
      <Txt color="inkSoft">Elige hasta qué día se cierra. Lo registrado hasta esa fecha ya no se podrá agregar, cambiar ni anular. Esto no se puede deshacer.</Txt>
      <DatePicker value={date} onChange={setDate} minDate={closedUntil ? fromYmd(closedUntil) + 86_400_000 : undefined} />
      {!!err && (
        <Txt v="small" color="danger">
          {err}
        </Txt>
      )}
    </Sheet>
  );
}

/* ───────── ajustes (solo administrador) ───────── */
function AdminSettings({ cats, reload }: { cats: Cat[]; reload: () => Promise<void> }) {
  const app = useApp();
  const cfg = app.finCfg!;
  const [name, setName] = useState('');
  const [type, setType] = useState<'ingreso' | 'gasto'>('ingreso');
  const [err, setErr] = useState('');
  const people = app.members.filter((m) => m.status === 'active');

  const run = async (op: PromiseLike<{ error: any }>) => {
    const { error } = await op;
    if (error) {
      app.showToast({ kind: 'error', message: errText(error) });
      return false;
    }
    await reload();
    return true;
  };
  const addCat = async () => {
    if (!name.trim()) return setErr('Escribe el nombre de la categoría.');
    setErr('');
    if (await run(supabase.rpc('fin_categoria', { p_tipo: type, p_nombre: name }))) setName('');
  };

  return (
    <>
      {app.isAdmin && (
        <Reveal index={2}>
          <Card style={{ gap: 12, borderRadius: R.tile }}>
            <Txt v="h3">Quién ve las ofrendas</Txt>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Txt v="smallS">Los miembros ven las ofrendas</Txt>
                  <Txt v="tiny" color="inkSoft">
                    Solo los totales por reunión; nunca quién dio ni los gastos.
                  </Txt>
                </View>
                <Toggle value={cfg.membersSee} label="Los miembros ven las ofrendas" onChange={(v) => void run(supabase.rpc('fin_ajustes', { p_miembros_ven: v }))} />
              </View>
            </View>
          </Card>
        </Reveal>
      )}

      {app.isAdmin && (
        <Reveal index={3}>
          <Card style={{ gap: 12, borderRadius: R.tile }}>
            <Txt v="h3">Tesoreros</Txt>
            <View style={{ gap: 8 }}>
              <Txt v="tiny" color="inkSoft">
                Pueden registrar y anular ingresos y gastos. El administrador siempre puede.
              </Txt>
              {people
                .filter((p) => p.id !== app.me?.id)
                .map((p) => (
                  <View
                    key={p.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <Txt style={{ flex: 1 }}>{p.name}</Txt>
                    <Toggle
                      value={app.treasurerIds.includes(p.id)}
                      label={`${p.name} es tesorero`}
                      onChange={(v) =>
                        void run(
                          supabase.rpc('fin_asignar_tesorero', {
                            p_usuario: p.id,
                            p_valor: v,
                          }),
                        )
                      }
                    />
                  </View>
                ))}
            </View>
          </Card>
        </Reveal>
      )}

      <Reveal index={4}>
        <Card style={{ gap: 12, borderRadius: R.tile }}>
          <Txt v="h3">Categorías</Txt>
          <View style={{ gap: 8 }}>
            <Txt v="tiny" color="inkSoft">
              {cats.map((k) => k.nombre).join(' · ')}
            </Txt>
            <Segmented
              value={type}
              onChange={setType}
              options={[
                { key: 'ingreso', label: 'De ingreso' },
                { key: 'gasto', label: 'De gasto' },
              ]}
            />
            <Field value={name} onChangeText={setName} placeholder="Nueva categoría" maxLength={40} />
            {!!err && (
              <Txt v="small" color="danger">
                {err}
              </Txt>
            )}
            <Button label="Agregar categoría" icon="plus" variant="soft" small onPress={addCat} />
          </View>
        </Card>
      </Reveal>
    </>
  );
}
