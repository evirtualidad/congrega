import React, { useState } from 'react';
import { Animated, Pressable, ScrollView, View } from 'react-native';
import { Gallery, Mark } from '../ui/Art';
import { Avatar } from '../ui/Cards';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { PostCard, PostHeader, Stat } from '../ui/Post';
import { Icon } from '../ui/Icon';
import { Badge, IconButton, SectionLabel } from '../ui/Controls';
import { ExpiryTag } from '../ui/Expiry';
import { useAnnMenu } from './menus';
import { PopOnChange, Press, Reveal, smooth, useCount, useScrollFx } from '../ui/Motion';
import { Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { timeAgo, firstName } from '../data/format';
import { ROLE_LABEL, Announcement } from '../data/types';

export function FeedScreen({ goPrayers, goProfile, goReview, goGroups }: { goPrayers: () => void; goProfile: () => void; goReview: () => void; goGroups: () => void }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const me = app.me!;
  const pending = app.isMod ? app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount : 0;
  const firstUnpinned = app.published.findIndex((a) => a.pinnedAt == null);
  const unread = app.published.filter((a) => !a.iRead).length;
  const praying = app.prayersApproved.reduce((s, p) => s + p.prayingCount, 0);
  const planNotice = (() => {
    const cg = app.cong;
    if (!cg) return null;
    const lim = cg.limits.members;
    const daysTo = (t: number) => Math.max(0, Math.ceil((t - Date.now()) / 86400000));
    if (cg.readOnly && app.isMod)
      return app.isAdmin
        ? { urgent: true, title: 'Tu congregación está en solo lectura', text: `El plan Premium venció y superas los ${lim} miembros del plan gratis. Renueva el plan o baja a ${lim} miembros activos para volver a publicar y aprobar.` }
        : { urgent: true, title: 'Solo lectura', text: 'El plan de la congregación venció. Habla con tu administrador para poder publicar de nuevo.' };
    if (!app.isAdmin) return null;
    if (cg.plan === 'free' && cg.graceUntil && cg.graceUntil > Date.now() && app.usage.members > lim) {
      const d = daysTo(cg.graceUntil);
      return { urgent: d <= 2, title: d <= 1 ? 'Tu gracia termina mañana' : `Te quedan ${d} días de gracia`, text: `Tu plan Premium venció. Renueva antes de que termine la gracia; después la congregación pasará a solo lectura (superas los ${lim} miembros del plan gratis).` };
    }
    if (cg.plan === 'premium' && cg.planExpiresAt && cg.planExpiresAt - Date.now() <= 5 * 86400000) {
      const d = daysTo(cg.planExpiresAt);
      return { urgent: d <= 2, title: d <= 1 ? 'Tu plan Premium vence mañana' : `Tu plan Premium vence en ${d} días`, text: 'Renuévalo para mantener los límites ampliados. Si vence tendrás 10 días de gracia antes de que apliquen los límites del plan gratis.' };
    }
    return null;
  })();

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: top + 8, paddingBottom: TAB_SPACE + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Barra superior: congregación + insignia */}
        <Reveal index={0} from={-14} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              backgroundColor: c.surface,
              borderRadius: R.pill,
              paddingVertical: 7,
              paddingLeft: 8,
              paddingRight: 16,
              borderWidth: 1,
              borderColor: c.line,
              flexShrink: 1,
            }}
          >
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Mark size={20} color={c.accent} light={c.tints[2]} />
            </View>
            <View style={{ flexShrink: 1 }}>
              <Txt v="smallS" numberOfLines={1}>
                {app.cong?.name}
              </Txt>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="badge" size={13} color={c.accent} stroke={2.1} />
                <Txt v="tiny" color="inkSoft">
                  {app.isAdmin ? (app.cong?.plan === 'premium' ? 'Plan premium' : 'Plan gratis') : 'Comunidad verificada'}
                </Txt>
              </View>
            </View>
          </View>
          <Press onPress={goProfile} accessibilityRole="button" accessibilityLabel="Abrir mi perfil" scaleTo={0.9}>
            <Avatar name={me.name} size={44} />
          </Press>
        </Reveal>

        {/* Avisos del plan al administrador (y al líder en solo lectura) */}
        {planNotice ? (
          <Reveal index={1} style={{ paddingHorizontal: 20, paddingTop: 18 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: R.card, backgroundColor: planNotice.urgent ? c.dangerSoft : c.accentSoft }}>
              <Icon name="clock" size={20} color={planNotice.urgent ? c.danger : c.accent} />
              <View style={{ flex: 1 }}>
                <Txt v="smallS">{planNotice.title}</Txt>
                <Txt v="tiny" color="inkSoft">
                  {planNotice.text}
                </Txt>
              </View>
            </View>
          </Reveal>
        ) : null}

        {/* Pendientes de revisar (líderes y administradores): reemplaza a la pestaña "Aprobar" del dock */}
        {pending > 0 ? (
          <Reveal index={1} style={{ paddingHorizontal: 20, paddingTop: 18 }}>
            <Press onPress={goReview} accessibilityRole="button" accessibilityLabel="Abrir el centro de aprobación" scaleTo={0.98}>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: R.card, backgroundColor: c.warnSoft }}>
                <Icon name="shield" size={20} color={c.warn} />
                <View style={{ flex: 1 }}>
                  <Txt v="smallS">{pending === 1 ? '1 cosa por revisar' : `${pending} cosas por revisar`}</Txt>
                  <Txt v="tiny" color="inkSoft">
                    Solicitudes de acceso, borradores, peticiones y reportes.
                  </Txt>
                </View>
                <Icon name="chevronRight" size={18} color={c.inkSoft} />
              </View>
            </Press>
          </Reveal>
        ) : null}

        {/* Titular editorial con parallax */}
        <Reveal index={1} style={{ paddingHorizontal: 20, paddingTop: 26 }}>
          <Animated.View style={fx.hero}>
            <Txt v="hero">Hola, {firstName(me.name)}</Txt>
            <Txt v="heroB">
              {unread === 0 ? 'estás al día.' : unread === 1 ? '1 comunicado nuevo.' : `${unread} comunicados nuevos.`}
            </Txt>
          </Animated.View>
        </Reveal>

        {/* Teselas pastel */}
        <Reveal index={2}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 12, paddingVertical: 22 }}>
            <Tile tint={0} n={app.published.length} label="Comunicados publicados" />
            <Tile tint={2} n={app.prayersApproved.length} label="Peticiones activas" onPress={goPrayers} />
            <Tile tint={1} n={praying} label="Oraciones en curso" onPress={goPrayers} />
            {(app.groups.length > 0 || app.isAdmin) && <Tile tint={4} n={app.groups.length} label="Grupos y ministerios" onPress={goGroups} />}
          </ScrollView>
        </Reveal>

        <View style={{ paddingHorizontal: 20, gap: 18 }}>
          {app.published.length === 0 && (
            <Card>
              <Txt v="h3">Aún no hay comunicados</Txt>
              <Txt color="inkSoft" style={{ marginTop: 6 }}>
                {app.isMod ? 'Toca "Nuevo comunicado" para publicar el primero.' : 'Cuando tu congregación publique algo, lo verás aquí.'}
              </Txt>
            </Card>
          )}
          {app.published.map((a, i) => (
            <Reveal key={a.id} index={i + 3}>
              <View style={{ gap: 18 }}>
                {i === 0 && a.pinnedAt != null && <SectionLabel icon="pin" label="Fijados" />}
                {i === firstUnpinned && firstUnpinned > 0 && <SectionLabel label="Recientes" />}
                <AnnouncementCard a={a} />
              </View>
            </Reveal>
          ))}
        </View>
      </Animated.ScrollView>
      {app.isMod && <Fab label="Nuevo comunicado" onPress={() => app.openSheet('announcement')} />}
    </View>
  );
}

function Tile({ tint, n, label, onPress }: { tint: number; n: number; label: string; onPress?: () => void }) {
  const { c } = useTheme();
  const shown = useCount(n);
  return (
    <Press
      onPress={onPress}
      disabled={!onPress}
      scaleTo={0.95}
      style={{
        width: 156,
        height: 142,
        borderRadius: R.tile,
        padding: 16,
        justifyContent: 'space-between',
        backgroundColor: c.tints[tint],
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt v="num">{shown}</Txt>
        {onPress && (
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrowUpRight" size={15} color={c.ink} stroke={2.2} />
          </View>
        )}
      </View>
      <Txt v="smallS" color="inkSoft">
        {label}
      </Txt>
    </Press>
  );
}

export function AnnouncementCard({ a }: { a: Announcement }) {
  const { c } = useTheme();
  const app = useApp();
  const me = app.me!;
  const author = app.authorOf(a.authorId);
  const liked = a.iLiked;
  const read = a.iRead;
  const openMenu = useAnnMenu(a);
  const group = a.groupId ? app.findGroup(a.groupId) : undefined;
  const open = () => app.openDetail('announcement', a.id);

  return (
    <PostCard onOpen={open} label={`Abrir comunicado ${a.title}`}>
      <PostHeader
        avatar={<Avatar name={author?.name ?? '?'} size={40} />}
        name={author?.name ?? ''}
        sub={`${author ? ROLE_LABEL[author.role] : ''}${group ? ` · ${group.name}` : ''} · ${timeAgo(a.publishedAt ?? a.createdAt)}`}
        pinned={a.pinnedAt != null}
        onMenu={openMenu}
        menuLabel="Opciones del comunicado"
      />
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          {!read && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.accent, marginTop: 9 }} />}
          <Txt v="title" style={{ flex: 1 }}>
            {a.title}
          </Txt>
        </View>
        <Txt color="inkSoft" numberOfLines={3}>
          {a.body}
        </Txt>
      </View>
      <Gallery images={a.images} onOpen={open} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Stat icon="heart" count={a.likeCount} on={liked} onColor={c.danger} label={liked ? 'Quitar me gusta' : 'Me gusta'} onPress={() => app.toggleLike(a.id)} />
        <Stat icon="eye" count={a.readCount} on={read} onColor={c.success} label="Personas que lo vieron" />
      </View>
    </PostCard>
  );
}
