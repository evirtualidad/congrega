import React from 'react';
import { Animated, View } from 'react-native';
import { Badge, Button, IconButton } from '../ui/Controls';
import { copyCode, inviteWhatsApp } from '../lib/invite';
import { Card, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Icon, IconName } from '../ui/Icon';
import { Press, Reveal, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { Meter } from './ProfileScreen';

function Entry({ icon, tone, title, hint, badge, onPress }: { icon: IconName; tone: 'accent' | 'success'; title: string; hint: string; badge?: number; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={title} scaleTo={0.98}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tone === 'success' ? c.successSoft : c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={22} color={tone === 'success' ? c.success : c.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="h3">{title}</Txt>
          <Txt v="small" color="inkSoft">
            {hint}
          </Txt>
        </View>
        {!!badge && badge > 0 && <Badge label={String(badge)} tone="warn" />}
        <Icon name="chevronRight" size={18} color={c.inkFaint} />
      </Card>
    </Press>
  );
}

/** Todo lo de gestión en un solo lugar: solo lo ven líderes y administradores. */
export function AdminScreen({ onBack, goReview, goMembers, goGroups }: { onBack: () => void; goReview: () => void; goMembers: () => void; goGroups: () => void }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const u = app.usage;
  const pending = app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount;
  const nGroups = app.groups.length;

  return (
    <Animated.ScrollView
      onScroll={fx.onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 16 }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Animated.View style={[{ gap: 12 }, fx.hero]}>
          <View style={{ flexDirection: 'row' }}>
            <IconButton icon="chevronLeft" label="Volver a Perfil" size={42} onPress={onBack} />
          </View>
          <Hero a="Administrar" b="tu congregación" />
          <Txt color="inkSoft">{app.isAdmin ? 'Aprobaciones, miembros, grupos y cargos en un solo lugar.' : 'Aprobaciones y código de invitación. Tus grupos están en Comunidad.'}</Txt>
        </Animated.View>
      </Reveal>

      <Reveal index={1}>
        <Entry icon="shield" tone="accent" title="Centro de aprobación" hint="Accesos, borradores, peticiones y reportes" badge={pending} onPress={goReview} />
      </Reveal>

      {app.isAdmin && (
        <Reveal index={2}>
          <Entry icon="users" tone="accent" title="Miembros" hint={`${app.members.filter((m) => m.status === 'active').length} activos · niveles, datos y suspensiones`} onPress={goMembers} />
        </Reveal>
      )}

      {app.isAdmin && (
        <Reveal index={3}>
          <Entry icon="badge" tone="success" title="Grupos y cargos" hint={nGroups === 0 ? 'Crea el primero' : nGroups === 1 ? '1 grupo' : `${nGroups} grupos`} onPress={goGroups} />
        </Reveal>
      )}

      <Reveal index={4}>
        <Card tint={0} style={{ borderRadius: R.tile, gap: 14 }}>
          <View>
            <Txt v="tiny" color="inkSoft">
              Código de invitación
            </Txt>
            <Txt v="title" style={{ letterSpacing: 4 }}>
              {app.cong?.code}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button label="Invitar por WhatsApp" icon="send" small onPress={() => app.cong && inviteWhatsApp(app.cong.name, app.cong.code)} />
            </View>
            <Button label="Copiar" icon="copy" variant="soft" small onPress={() => app.cong && void copyCode(app.cong.code).then(() => app.showToast({ kind: 'success', message: 'Código copiado.' }))} />
          </View>
        </Card>
      </Reveal>

      {app.isAdmin && app.cong?.plan === 'free' && (
        <Reveal index={5}>
          <Card style={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Txt v="h3">Uso del plan gratis</Txt>
              <Badge label="Gratis" tone="neutral" />
            </View>
            <Meter label="Miembros activos" used={u.members} max={u.limits.members} tint={c.accent} />
            <Meter label="Comunicados este mes" used={u.announcements} max={u.limits.announcements} tint={c.success} />
            <Meter label="Peticiones este mes" used={u.prayers} max={u.limits.prayers} tint={c.flame} />
          </Card>
        </Reveal>
      )}
    </Animated.ScrollView>
  );
}
