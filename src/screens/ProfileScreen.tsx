import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, View } from 'react-native';
import Constants from 'expo-constants';
import { Avatar } from '../ui/Cards';
import { Badge } from '../ui/Controls';
import { Card, TAB_SPACE, useBarColor, useInsets } from '../ui/Chrome';
import { QuickTile, TileGrid } from '../ui/Tiles';
import { Txt } from '../ui/Txt';
import { Icon, IconName } from '../ui/Icon';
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

function Row({ icon, label, hint, onPress }: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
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

export function ProfileScreen({ goAdmin, goFinance }: { goAdmin?: () => void; goFinance?: () => void }) {
  const { c, dark, mode, setMode } = useTheme();
  const { top } = useInsets();
  const barColor = useBarColor();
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
      <Reveal index={0}>
        <View style={{ borderRadius: R.tile, backgroundColor: barColor, padding: 20, alignItems: 'center', gap: 8, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -40, top: -40, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.06)' }} />
          <View style={{ position: 'absolute', left: -30, bottom: -50, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,255,255,0.05)' }} />
          <Pop>
            <View style={{ padding: 4, borderRadius: 54, borderWidth: 2, borderColor: '#FFD23F' }}>
              <Avatar name={me.name} size={88} />
            </View>
          </Pop>
          <Txt v="title" style={{ fontSize: 24, color: '#FFFFFF' }}>
            {me.name}
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Badge label={ROLE_LABEL[me.role]} tone="accent" icon={me.role === 'member' ? 'user' : 'shield'} />
            <Txt v="small" style={{ color: 'rgba(255,255,255,0.7)' }}>
              {me.phone}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, backgroundColor: 'rgba(255,255,255,0.1)' }}>
            <Mark size={18} color="#FFD23F" light="#FFFFFF" />
            <Txt v="smallS" style={{ color: '#FFFFFF' }} numberOfLines={1}>
              {app.cong?.name}
              {app.cong?.city ? ` · ${app.cong.city}` : ''}
            </Txt>
          </View>
        </View>
      </Reveal>

      <Reveal index={1}>
        <TileGrid>
          {app.isMod && goAdmin && <QuickTile icon="shield" title="Administrar" hint={app.isAdmin ? 'Aprobaciones, miembros, plan' : 'Aprobaciones y código'} badge={pending} tint={0} onPress={goAdmin} />}
          {app.showFinance && goFinance && <QuickTile icon="wallet" title="Finanzas" hint={app.canFinance ? 'Ofrendas, gastos y proyectos' : 'Ofrendas de la congregación'} tint={1} onPress={goFinance} />}
          <QuickTile icon={dark ? 'moon' : 'sun'} title="Apariencia" hint={mode === 'auto' ? 'Según el sistema' : mode === 'dark' ? 'Oscuro' : 'Claro'} tint={2} onPress={openTheme} />
          <QuickTile icon="lock" title="Contraseña" hint="Cambiar mi contraseña" tint={4} onPress={() => app.openSheet('password')} />
          {app.blockedIds.length > 0 && <QuickTile icon="ban" title="Bloqueados" hint={`${app.blockedIds.length} ${app.blockedIds.length === 1 ? 'persona' : 'personas'}`} tint={3} onPress={openBlocked} />}
          <QuickTile icon="logout" title="Cerrar sesión" hint="Salir de este teléfono" tint={3} onPress={askLogout} />
        </TileGrid>
      </Reveal>

      <Reveal index={4}>
        <Card style={{ gap: 2 }}>
          <Txt v="h3" style={{ marginBottom: 6 }}>
            Ayuda y privacidad
          </Txt>
          <Row icon="mail" label="Ayuda y contacto" hint={SOPORTE_EMAIL} onPress={() => void Linking.openURL(`mailto:${SOPORTE_EMAIL}?subject=${encodeURIComponent('Ayuda con Congrega')}`)} />
          <Row icon="shield" label="Política de privacidad" onPress={() => setLegal('privacy')} />
          <Row icon="file" label="Términos de uso" onPress={() => setLegal('terms')} />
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
