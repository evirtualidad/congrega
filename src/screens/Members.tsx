import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Keyboard, Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Avatar } from '../ui/Cards';
import { Badge, Button, Field, IconButton, Segmented } from '../ui/Controls';
import { Card, Sheet, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Icon } from '../ui/Icon';
import { Press, Reveal, smooth, useCount, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { ROLE_LABEL, Role, User } from '../data/types';

type Filter = 'all' | 'lead' | 'suspended';

const roleTone = (r: Role) => (r === 'admin' ? 'accent' : r === 'leader' ? 'success' : 'neutral');

export function MembersScreen({ onBack }: { onBack?: () => void } = {}) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  // Al tocar el buscador se pliega el encabezado: la barra queda arriba y los resultados usan casi toda la pantalla
  const [searching, setSearching] = useState(false);
  const closeSearch = () => {
    Keyboard.dismiss();
    smooth();
    setQ('');
    setSearching(false);
  };
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const lead = app.members.filter((m) => m.role !== 'member' && m.status === 'active').length;
  const susp = app.members.filter((m) => m.status === 'suspended').length;
  const active = app.members.filter((m) => m.status === 'active').length;
  const nActive = useCount(active);
  const nLead = useCount(lead);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return app.members
      .filter((m) => (filter === 'all' ? true : filter === 'lead' ? m.role !== 'member' : m.status === 'suspended'))
      .filter((m) => !t || m.name.toLowerCase().includes(t) || m.phone.includes(t.replace(/\D/g, '') || '§'))
      .sort((a, b) => {
        const w = { admin: 0, leader: 1, member: 2 };
        return w[a.role] - w[b.role] || a.name.localeCompare(b.name, 'es');
      });
  }, [app.members, q, filter]);

  return (
    <Animated.FlatList
      data={list}
      keyExtractor={(m) => m.id}
      onScroll={fx.onScroll}
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={12}
      maxToRenderPerBatch={10}
      windowSize={7}
      contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={{ gap: 16, paddingBottom: 16 }}>
      {!searching && (
      <Reveal index={0}>
        <Animated.View style={[{ gap: 12 }, fx.hero]}>
          {onBack && (
            <View style={{ flexDirection: 'row' }}>
              <IconButton icon="chevronLeft" label="Volver a Administrar" size={42} onPress={onBack} />
            </View>
          )}
          <Hero a="Gestión de" b="miembros" />
          <Txt color="inkSoft">Cambia el nivel, edita datos, suspende o elimina a quien ya forma parte de tu congregación.</Txt>
        </Animated.View>
      </Reveal>
      )}

      {!searching && (
      <Reveal index={1}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, backgroundColor: c.tints[1], borderRadius: R.tile, padding: 18, gap: 2 }}>
            <Txt v="num">{nActive}</Txt>
            <Txt v="small" color="inkSoft">
              miembros activos
            </Txt>
          </View>
          <View style={{ flex: 1, backgroundColor: c.tints[0], borderRadius: R.tile, padding: 18, gap: 2 }}>
            <Txt v="num">{nLead}</Txt>
            <Txt v="small" color="inkSoft">
              con liderazgo
            </Txt>
          </View>
        </View>
        {app.cong?.plan !== 'premium' && (
          <Txt v="tiny" color="inkFaint" style={{ marginTop: 8 }}>
            Plan gratis: {app.usage.members} de {app.usage.limits.members} miembros activos.
          </Txt>
        )}
      </Reveal>
      )}

      <Reveal index={2}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Buscar" icon="search" value={q} onChangeText={setQ} placeholder="Nombre o teléfono" onFocus={() => { if (!searching) { smooth(); setSearching(true); } }} />
            </View>
            {searching && (
              <Press onPress={closeSearch} accessibilityRole="button" accessibilityLabel="Cerrar búsqueda" hitSlop={8} style={{ height: 52, justifyContent: 'center', paddingHorizontal: 4 }}>
                <Txt v="bodyS" color="accent">Cancelar</Txt>
              </Press>
            )}
          </View>
          <Segmented
            small
            value={filter}
            onChange={(f) => {
              smooth();
              setFilter(f);
            }}
            options={[
              { key: 'all', label: 'Todos', count: app.members.length },
              { key: 'lead', label: 'Liderazgo', count: app.members.filter((m) => m.role !== 'member').length },
              { key: 'suspended', label: 'Suspendidos', count: susp },
            ]}
          />
        </View>
      </Reveal>

      {list.length === 0 && (
        <View style={{ alignItems: 'center', paddingVertical: 36, gap: 8 }}>
          <Icon name="users" size={34} color={c.inkFaint} />
          <Txt v="h3">Sin resultados</Txt>
          <Txt color="inkSoft" align="center">
            {q ? 'Prueba con otro nombre o teléfono.' : 'No hay miembros en este grupo.'}
          </Txt>
        </View>
      )}
        </View>
      }
      ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
      renderItem={({ item: m, index: i }) => (i < 8 ? <Reveal index={i + 3} from={20}><MemberRow m={m} /></Reveal> : <MemberRow m={m} />)}
    />
  );
}

function MemberRow({ m }: { m: User }) {
  const { c } = useTheme();
  const app = useApp();
  const self = m.id === app.me?.id;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`Gestionar a ${m.name}`}
      onPress={() => app.openSheet('member', m.id)}
      scaleTo={0.98}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: R.card, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, opacity: m.status === 'suspended' ? 0.7 : 1 }}
    >
      <Avatar name={m.name} size={46} />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt v="bodyS" numberOfLines={1}>
          {m.name}
          {self ? ' (tú)' : ''}
        </Txt>
        <Txt v="small" color="inkSoft">
          {m.phone}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Badge label={ROLE_LABEL[m.role]} tone={roleTone(m.role)} />
          {m.status === 'suspended' && <Badge label="Suspendido" tone="danger" icon="ban" />}
        </View>
      </View>
      <Icon name="chevronRight" size={20} color={c.inkFaint} />
    </Press>
  );
}

export function MemberSheet({ open }: { open: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const m = open && app.sheetId ? app.findUser(app.sheetId) : undefined;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [err, setErr] = useState('');
  // Conserva el último miembro mientras la hoja baja.
  const [last, setLast] = useState<User | undefined>(undefined);

  useEffect(() => {
    if (open && m) {
      setName(m.name);
      setPhone(m.phone);
      setRole(m.role);
      setErr('');
      setLast(m);
    }
  }, [open, app.sheetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const u = m ?? last;
  const self = !!u && u.id === app.me?.id;
  const suspended = u?.status === 'suspended';

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!u || saving) return;
    setSaving(true);
    const r = await app.updateUser(u.id, { name, phone, role });
    setSaving(false);
    if (r.ok) app.openSheet(null);
    else {
      smooth();
      setErr(r.error ?? '');
    }
  };

  const confirmReset = () =>
    u &&
    app.askConfirm({
      title: '¿Restablecer contraseña?',
      message: `Se generará una contraseña temporal para ${u.name}. La actual dejará de funcionar.`,
      confirmLabel: 'Restablecer',
      onConfirm: async () => {
        const pw = await app.resetPassword(u.id);
        if (pw)
          setTimeout(
            () =>
              app.askConfirm({
                title: 'Contraseña temporal',
                code: pw,
                message: `Compártela con ${u.name} por un medio privado. Solo se muestra ahora. Al entrar, tendrá que crear una contraseña propia.`,
                confirmLabel: 'Listo',
                info: true,
                actions: [
                  {
                    label: 'Copiar contraseña',
                    icon: 'copy',
                    onPress: () => {
                      void Clipboard.setStringAsync(pw).then(() => app.showToast({ kind: 'success', message: 'Contraseña copiada.' }));
                    },
                  },
                  {
                    label: 'Enviar por WhatsApp',
                    icon: 'send',
                    variant: 'success',
                    onPress: () => {
                      const text = `Hola ${u.name.split(' ')[0]}, tu contraseña temporal de Congrega es: ${pw}\nAl entrar, la app te pedirá crear una contraseña propia.`;
                      const digits = u.phone.replace(/\D/g, '');
                      // Con el número completo (con código de país) abre el chat con la persona; si no, deja elegir el contacto.
                      const url = `https://wa.me/${digits.length >= 10 ? digits : ''}?text=${encodeURIComponent(text)}`;
                      void Linking.openURL(url).catch(() => app.showToast({ kind: 'error', message: 'No pudimos abrir WhatsApp.' }));
                    },
                  },
                ],
                onConfirm: () => {},
              }),
            260,
          );
      },
    });

  const toggleSuspend = () => {
    if (!u) return;
    const go = async () => {
      const r = await app.setSuspended(u.id, !suspended);
      if (!r.ok) app.showToast({ kind: 'error', message: r.error ?? '' });
    };
    if (suspended) return go();
    app.askConfirm({
      title: '¿Suspender el acceso?',
      message: `${u.name} no podrá entrar a la app hasta que lo reactives. Sus datos se conservan.`,
      confirmLabel: 'Suspender',
      danger: true,
      onConfirm: go,
    });
  };

  const confirmRemove = () =>
    u &&
    app.askConfirm({
      title: '¿Eliminar de la congregación?',
      message: `${u.name} perderá el acceso y desaparecerá de la lista. Podrá volver a registrarse con el código.`,
      confirmLabel: 'Eliminar',
      danger: true,
      onConfirm: async () => {
        const r = await app.removeUser(u.id);
        if (r.ok) {
          smooth();
          app.openSheet(null);
        } else app.showToast({ kind: 'error', message: r.error ?? '' });
      },
    });

  return (
    <Sheet visible={open} onClose={() => app.openSheet(null)} title="Gestionar miembro" footer={<Button label={saving ? 'Guardando…' : 'Guardar cambios'} icon="check" disabled={saving} onPress={save} />}>
      {u && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={u.name} size={56} />
            <View style={{ flex: 1, gap: 6 }}>
              <Txt v="h3" numberOfLines={1}>
                {u.name}
              </Txt>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Badge label={ROLE_LABEL[u.role]} tone={roleTone(u.role)} />
                {suspended && <Badge label="Suspendido" tone="danger" icon="ban" />}
              </View>
            </View>
          </View>

          <Field label="Nombre completo" value={name} onChangeText={setName} placeholder="Nombre y apellido" />
          <Field label="Teléfono" icon="phone" value={phone} onChangeText={setPhone} placeholder="Teléfono" keyboardType="phone-pad" />

          <View style={{ gap: 8 }}>
            <Txt v="smallS" color="inkSoft">
              Nivel
            </Txt>
            {self ? (
              <Txt v="small" color="inkSoft">
                Eres administrador. No puedes cambiar tu propio nivel ni quitarte el acceso.
              </Txt>
            ) : (
              <Segmented
                small
                value={role}
                onChange={setRole}
                options={[
                  { key: 'member', label: 'Miembro' },
                  { key: 'leader', label: 'Líder' },
                  { key: 'admin', label: 'Admin' },
                ]}
              />
            )}
            {!self && (
              <Txt v="tiny" color="inkFaint">
                Líder publica comunicados y aprueba. Admin además gestiona miembros y todo el contenido.
              </Txt>
            )}
          </View>

          {!self && (
            <View style={{ gap: 10 }}>
              <Button label="Restablecer contraseña" variant="ghost" icon="key" small onPress={confirmReset} />
              <Button label={suspended ? 'Reactivar acceso' : 'Suspender acceso'} variant="ghost" icon="ban" small onPress={toggleSuspend} />
              <Button label="Eliminar de la congregación" variant="danger" icon="trash" small onPress={confirmRemove} />
            </View>
          )}
          {!!err && (
            <Txt v="small" color="danger">
              {err}
            </Txt>
          )}
        </>
      )}
    </Sheet>
  );
}
