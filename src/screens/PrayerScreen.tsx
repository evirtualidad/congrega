import React, { useState } from 'react';
import { Animated, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Avatar } from '../ui/Cards';
import { PostCard, PostHeader, Stat } from '../ui/Post';
import { EmptyState, usePullRefresh } from '../ui/States';
import { Badge, IconButton, SectionLabel, Segmented } from '../ui/Controls';
import { ExpiryTag } from '../ui/Expiry';
import { usePrayerMenu } from './menus';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Reveal, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { Icon, PrayHands } from '../ui/Icon';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { timeAgo } from '../data/format';
import type { Prayer } from '../data/types';

export function PrayerScreen({ switcher }: { switcher?: React.ReactNode } = {}) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const [tab, setTab] = useState<'all' | 'mine' | 'answered'>('all');
  const answered = app.prayersApproved.filter((p) => p.answeredAt != null);
  const list = tab === 'all' ? app.prayersApproved : tab === 'answered' ? answered : app.myPrayers;
  const pull = usePullRefresh();
  const firstUnpinned = list.findIndex((p) => p.pinnedAt == null);
  const total = app.prayersApproved.reduce((s, p) => s + p.prayingCount, 0);

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        refreshControl={pull}
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 18 }}
        showsVerticalScrollIndicator={false}
      >
        {switcher}
        <Reveal index={0}>
          <Animated.View style={[{ gap: 12 }, fx.hero]}>
            <Hero a="Peticiones" b="de oración" />
            <Txt color="inkSoft">{total > 0 ? `${total} oraciones en curso en tu comunidad.` : 'Aquí llevamos juntos lo que pesa.'}</Txt>
          </Animated.View>
        </Reveal>

        <Reveal index={1}>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { key: 'all', label: 'Todas' },
              { key: 'answered', label: 'Respondidas', count: answered.length },
              { key: 'mine', label: 'Mías' },
            ]}
          />
        </Reveal>

        {list.length === 0 && (
          <Reveal key={`empty-${tab}`} index={0}>
            <EmptyState
              icon="heart"
              tint={2}
              title={tab === 'mine' ? 'Aún no has enviado peticiones' : 'No hay peticiones activas'}
              text="Comparte lo que necesitas y tu congregación orará contigo. Puedes hacerlo de forma anónima."
              actionLabel="Nueva petición"
              onAction={() => app.openSheet('prayer')}
            />
          </Reveal>
        )}

        {/* La clave incluye la pestaña: al cambiar, las tarjetas entran de nuevo en cascada. */}
        {list.map((p, i) => (
          <Reveal key={`${tab}-${p.id}`} index={i + 2} from={26}>
            <View style={{ gap: 18 }}>
              {tab === 'all' && i === 0 && p.pinnedAt != null && <SectionLabel icon="pin" label="Fijadas" />}
              {tab === 'all' && i === firstUnpinned && firstUnpinned > 0 && <SectionLabel label="Recientes" />}
              <PrayerCard p={p} mine={tab === 'mine'} />
            </View>
          </Reveal>
        ))}
      </Animated.ScrollView>
      <Fab label="Nueva petición" onPress={() => app.openSheet('prayer')} />
    </View>
  );
}

function PrayerCard({ p, mine }: { p: Prayer; mine: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const author = app.authorOf(p.authorId);
  const openMenu = usePrayerMenu(p);
  const badge = (() => {
    if (p.status === 'pending') return { label: 'En revisión', tone: 'warn' as const, icon: 'clock' as const };
    if (p.status === 'rejected') return { label: 'No publicada', tone: 'danger' as const, icon: 'x' as const };
    if (p.answeredAt != null) return { label: 'Respondida', tone: 'success' as const, icon: 'sparkle' as const };
    if (p.pinnedAt != null) return null;
    return mine ? { label: 'Publicada', tone: 'success' as const, icon: 'check' as const } : null;
  })();

  return (
    <PostCard onOpen={() => app.openDetail('prayer', p.id)} label={`Abrir petición ${p.title}`} pinned={p.status === 'approved' && p.pinnedAt != null}>
      <PostHeader
        avatar={<PrayerAvatar anonymous={p.anonymous} name={author?.name} />}
        name={p.anonymous ? 'Anónimo' : author?.name ?? ''}
        sub={timeAgo(p.approvedAt ?? p.createdAt)}
        badge={badge}
        pinned={p.status === 'approved' && p.pinnedAt != null}
        onMenu={openMenu}
        menuLabel="Opciones de la petición"
      />
      <View style={{ gap: 4 }}>
        <Txt v="title">{p.title}</Txt>
        <Txt color="inkSoft" numberOfLines={3}>
          {p.body}
        </Txt>
      </View>
      {p.status === 'approved' && (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <PrayStat p={p} />
        </View>
      )}
    </PostCard>
  );
}

export function PrayerAvatar({ anonymous, name, size = 40 }: { anonymous: boolean; name?: string; size?: number }) {
  const { c } = useTheme();
  if (!anonymous) return <Avatar name={name ?? '?'} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="eyeOff" size={size * 0.46} color={c.inkSoft} />
    </View>
  );
}

/** Manos orando + contador: de contorno si aún no oraste, rellenas si ya lo hiciste. */
export function PrayStat({ p, withText }: { p: Prayer; withText?: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  return (
    <Stat
      count={p.prayingCount}
      on={p.iPray}
      onColor={c.accent}
      label={p.iPray ? 'Dejar de orar' : 'Estoy orando'}
      text={withText ? (p.iPray ? `Estoy orando · ${p.prayingCount}` : `Orar · ${p.prayingCount}`) : undefined}
      render={(color) => <PrayHands size={24} color={color} on={p.iPray} bg={c.surface} />}
      onPress={() => {
        if (!p.iPray) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        app.togglePraying(p.id);
      }}
    />
  );
}
