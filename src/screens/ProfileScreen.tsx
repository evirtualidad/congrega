import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Avatar } from '../ui/Cards';
import { Badge, IconButton } from '../ui/Controls';
import { Card, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Txt } from '../ui/Txt';
import { Icon } from '../ui/Icon';
import { Press, Pop, Reveal, smooth } from '../ui/Motion';
import { LegalModal } from './LegalModal';
import { SOPORTE_EMAIL } from '../lib/legal';
import type { LegalKind } from '../lib/legal';
import { Mark } from '../ui/Art';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { ROLE_LABEL } from '../data/types';

export function Meter({ label, used, max, tint }: { label: string; used: number; max: number; tint: string }) {
  const { c } = useTheme();
  const pct = Math.min(1, used / max);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(grow, { toValue: pct, duration: 500, delay: 100, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [pct, grow]);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Txt v="smallS">{label}</Txt>
        <Txt v="smallS" color="inkSoft">
          {used} de {max}
        </Txt>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
        <Animated.View style={{ width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: 5, backgroundColor: pct >= 0.9 ? c.danger : tint }} />
      </View>
    </View>
  );
}

function Row({ icon, label, hint, onPress }: { icon: 'mail' | 'shield' | 'file' | 'ban' | 'lock'; label: string; hint?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.98} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={19} color={c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt v="bodyS">{label}</Txt>
        {hint ? (
          <Txt v="tiny" color="inkSoft">
            {hint}
          </Txt>
        ) : null}
      </View>
      <Icon name="chevronRight" size={18} color={c.inkFaint} />
    </Press>
  );
}

export function ProfileScreen({ goAdmin }: { goAdmin?: () => void }) {
  const { c, dark, mode, setMode } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const me = app.me!;
  const pending = app.isMod ? app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount : 0;
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openBlocked = () =>
    app.openMenu({
      title: 'Usuarios bloqueados',
      items: app.blockedIds.map((id) => ({
        label: `Desbloquear a ${app.findUser(id)?.name ?? 'miembro'}`,
        icon: 'ban',
        onPress: () => app.unblockUser(id),
      })),
    });

  const openTheme = () =>
    app.openMenu({
      title: 'Apariencia',
      items: [
        { label: 'Claro', icon: mode === 'light' ? 'check' : 'sun', onPress: () => setMode('light') },
        { label: 'Oscuro', icon: mode === 'dark' ? 'check' : 'moon', onPress: () => setMode('dark') },
        { label: 'Sistema', icon: mode === 'auto' ? 'check' : 'phone', onPress: () => setMode('auto') },
      ],
    });

  const askLogout = () =>
    app.askConfirm({
      title: '¿Cerrar sesión?',
      message: 'Tendrás que volver a entrar con tu teléfono.',
      confirmLabel: 'Cerrar sesión',
      danger: true,
      onConfirm: app.logout,
    });

  const askDelete = () =>
    app.askConfirm({
      title: '¿Eliminar tu cuenta?',
      message: 'Se borrarán tu nombre y tu teléfono y perderás el acceso a tu congregación. Lo que publicaste puede seguir visible, sin tu nombre, hasta que caduque. No se puede deshacer.',
      confirmLabel: 'Eliminar mi cuenta',
      danger: true,
      onConfirm: () => {
        setDeleting(true);
        void app.deleteAccount().then((r) => {
          setDeleting(false);
          if (!r.ok) app.showToast({ kind: 'error', message: r.error ?? '' });
        });
      },
    });

  return (
    <Animated.ScrollView contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 18 }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
        <IconButton icon="logout" label="Cerrar sesión" size={42} danger onPress={askLogout} />
        <IconButton icon={dark ? 'moon' : 'sun'} label="Cambiar apariencia" size={42} onPress={openTheme} />
      </View>
      <Reveal index={0} style={{ alignItems: 'center', gap: 10, paddingTop: 0 }}>
        <Pop>
          <Avatar name={me.name} size={92} />
        </Pop>
        <Txt v="title" style={{ fontSize: 26 }}>
          {me.name}
        </Txt>
        <View style={{ alignSelf: 'center' }}>
          <Badge label={ROLE_LABEL[me.role]} tone="accent" icon={me.role === 'member' ? 'user' : 'shield'} />
        </View>
        <Txt v="small" color="inkSoft">
          {me.phone}
        </Txt>
      </Reveal>

      <Reveal index={1}>
      <Card tint={0} style={{ borderRadius: R.tile, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Mark size={28} color={c.accent} light={c.tints[2]} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="h3">{app.cong?.name}</Txt>
            <Txt v="small" color="inkSoft">
              {app.cong?.city}
            </Txt>
          </View>
        </View>
      </Card>
      </Reveal>

      {app.isMod && goAdmin && (
        <Reveal index={2}>
          <Press onPress={goAdmin} accessibilityRole="button" accessibilityLabel="Abrir Administrar" scaleTo={0.98}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="shield" size={22} color={c.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="h3">Administrar</Txt>
                <Txt v="small" color="inkSoft">
                  {app.isAdmin ? 'Aprobaciones, miembros, grupos y plan' : 'Aprobaciones y código de invitación'}
                </Txt>
              </View>
              {pending > 0 && <Badge label={String(pending)} tone="warn" />}
              <Icon name="chevronRight" size={18} color={c.inkFaint} />
            </Card>
          </Press>
        </Reveal>
      )}

      <Reveal index={3}>
        <Card style={{ gap: 2 }}>
          <Txt v="h3" style={{ marginBottom: 6 }}>
            Seguridad
          </Txt>
          <Row icon="lock" label="Cambiar mi contraseña" onPress={() => app.openSheet('password')} />
        </Card>
      </Reveal>

      <Reveal index={4}>
        <Card style={{ gap: 2 }}>
          <Txt v="h3" style={{ marginBottom: 6 }}>
            Ayuda y privacidad
          </Txt>
          <Row icon="mail" label="Ayuda y contacto" hint={SOPORTE_EMAIL} onPress={() => void Linking.openURL(`mailto:${SOPORTE_EMAIL}?subject=${encodeURIComponent('Ayuda con Congrega')}`)} />
          <Row icon="shield" label="Política de privacidad" onPress={() => setLegal('privacy')} />
          <Row icon="file" label="Términos de uso" onPress={() => setLegal('terms')} />
          {app.blockedIds.length > 0 && <Row icon="ban" label="Usuarios bloqueados" hint={`${app.blockedIds.length} ${app.blockedIds.length === 1 ? 'persona' : 'personas'}`} onPress={openBlocked} />}
        </Card>
      </Reveal>

      {/* Discreto y apartado de todo lo demás: solo texto. */}
      <Reveal index={5} style={{ alignItems: 'center', marginTop: 36 }}>
        <Press onPress={askDelete} disabled={deleting} accessibilityRole="button" accessibilityLabel="Eliminar mi cuenta" scaleTo={0.97} hitSlop={10} style={{ paddingVertical: 10, paddingHorizontal: 16 }}>
          <Txt v="small" color="inkFaint">
            {deleting ? 'Eliminando…' : 'Eliminar mi cuenta'}
          </Txt>
        </Press>
      </Reveal>

      <Txt v="tiny" color="inkFaint" align="center" style={{ marginTop: 70 }}>
        Congrega {Constants.expoConfig?.version ?? ''}
      </Txt>
      <LegalModal kind={legal} onClose={() => setLegal(null)} />
    </Animated.ScrollView>
  );
}
