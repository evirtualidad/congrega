import React, { useState } from 'react';
import { Animated, Pressable, ScrollView, View } from 'react-native';
import { Gallery, Mark } from '../ui/Art';
import { Avatar } from '../ui/Cards';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { PostCard, PostHeader, Stat } from '../ui/Post';
import { Icon, IconName } from '../ui/Icon';
import { NextEvent, StartGuide } from '../ui/HomeCards';
import { EmptyState, FeedSkeleton, usePullRefresh } from '../ui/States';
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
  const pull = usePullRefresh();
  const planLabel = (() => {
    const cg = app.cong;
    if (cg?.plan !== 'premium') return 'Sin suscripción';
    if (cg.trial && cg.planExpiresAt) {
      const d = Math.max(0, Math.ceil((cg.planExpiresAt - Date.now()) / 86400000));
      return d <= 1 ? 'Prueba · termina mañana' : `Prueba · quedan ${d} días`;
    }
    return 'Suscripción activa';
  })();
  const activos = app.members.filter((m) => m.status === 'active').length;
  const packNotice = (() => {
    const pk = app.cong?.pack;
    if (!app.isAdmin || !pk?.max || activos <= pk.max) return null;
    return { urgent: false, title: `Superas el paquete ${pk.name}`, text: `Tienes ${activos} miembros activos y el paquete incluye hasta ${pk.max}. La app sigue funcionando; en tu próximo pago elige un paquete mayor.` };
  })();
  const planNotice0 = (() => {
    const cg = app.cong;
    if (!cg || !app.isAdmin || cg.plan !== 'premium' || !cg.planExpiresAt) return null;
    const left = cg.planExpiresAt - Date.now();
    const d = Math.max(0, Math.ceil(left / 86400000));
    const when = d <= 1 ? 'mañana' : `en ${d} días`;
    if (cg.trial && left <= 3 * 86400000)
      return { urgent: d <= 1, title: d <= 1 ? 'Tu prueba termina mañana' : `Tu prueba termina en ${d} días`, text: 'Suscríbete al plan mensual para seguir usando Congrega. Si la prueba termina, la app se bloquea para toda la congregación hasta que se active la suscripción.' };
    if (!cg.trial && left <= 5 * 86400000)
      return { urgent: d <= 2, title: d <= 1 ? 'Tu suscripción vence mañana' : `Tu suscripción vence ${when}`, text: 'Renuévala para no perder el acceso: si vence, la app se bloquea para toda la congregación.' };
    return null;
  })();
  const planNotice = planNotice0 ?? packNotice;

  return (
    <View style={{ flex: 1 }}>
      <Animated.FlatList
        data={app.published}
        keyExtractor={(a) => a.id}
        refreshControl={pull}
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        contentContainerStyle={{ paddingTop: top + 8, paddingBottom: TAB_SPACE + 40 }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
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
              {app.isAdmin && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="badge" size={13} color={c.accent} stroke={2.1} />
                  <Txt v="tiny" color="inkSoft">
                    {planLabel}
                  </Txt>
                </View>
              )}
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

        {/* Guía de inicio (solo administrador, hasta completarla) */}
        {app.isAdmin ? (
          <Reveal index={2} style={{ paddingHorizontal: 20, paddingTop: 20 }}>
            <StartGuide />
          </Reveal>
        ) : null}

        {/* Resumen: una fila compacta, sin desplazamiento */}
        <Reveal index={2} style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 22 }}>
          <Tile tint={0} icon="book" n={app.published.length} label="Comunicados" />
          <Tile tint={2} icon="heart" n={app.prayersApproved.length} label="Peticiones activas" onPress={goPrayers} />
          {(app.groups.length > 0 || app.isAdmin) && <Tile tint={4} icon="users" n={app.groups.length} label="Grupos" onPress={goGroups} />}
        </Reveal>

        {app.eventsUpcoming.length > 0 ? (
          <Reveal index={3} style={{ paddingHorizontal: 20, paddingBottom: 22 }}>
            <NextEvent />
          </Reveal>
        ) : null}

        <View style={{ paddingHorizontal: 20, gap: 18, paddingBottom: 18 }}>
          {app.published.length > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="book" size={18} color={c.accent} stroke={2.1} />
              <Txt v="h3">Comunicados</Txt>
            </View>
          )}
          {!app.loaded && app.published.length === 0 && <FeedSkeleton />}
          {app.loaded && app.published.length === 0 && (
            <EmptyState
              icon="book"
              tint={0}
              title="Aún no hay comunicados"
              text={app.isMod ? 'Publica el primero: un aviso, el boletín de la semana o una invitación.' : 'Cuando tu congregación publique algo, lo verás aquí.'}
              actionLabel={app.isMod ? 'Nuevo comunicado' : undefined}
              onAction={app.isMod ? () => app.openSheet('announcement') : undefined}
            />
          )}
        </View>
          </>
        }
        renderItem={({ item: a, index: i }) => {
          const card = (
            <View style={{ gap: 18 }}>
              {i === 0 && a.urgent && <SectionLabel icon="flame" label="Urgente" />}
              {i === 0 && !a.urgent && a.pinnedAt != null && <SectionLabel icon="pin" label="Fijados" />}
              {i === firstUnpinned && firstUnpinned > 0 && <SectionLabel label="Recientes" />}
              <AnnouncementCard a={a} />
            </View>
          );
          return <View style={{ paddingHorizontal: 20, paddingBottom: 18 }}>{i < 6 ? <Reveal index={i + 3}>{card}</Reveal> : card}</View>;
        }}
      />
      {app.isMod && <Fab label="Nuevo comunicado" onPress={() => app.openSheet('announcement')} />}
    </View>
  );
}

function Tile({ tint, icon, n, label, onPress }: { tint: number; icon: IconName; n: number; label: string; onPress?: () => void }) {
  const { c } = useTheme();
  const shown = useCount(n);
  return (
    <Press
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${n}`}
      scaleTo={0.96}
      style={{ flex: 1, minHeight: 84, borderRadius: R.card, paddingVertical: 12, paddingHorizontal: 14, justifyContent: 'space-between', backgroundColor: c.tints[tint] }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="num" style={{ fontSize: 28, lineHeight: 32 }}>{shown}</Txt>
        <Icon name={icon} size={18} color={c.inkSoft} stroke={2} />
      </View>
      <Txt v="tiny" color="inkSoft" numberOfLines={2}>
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
    <PostCard onOpen={open} label={`Abrir comunicado ${a.title}`} pinned={a.pinnedAt != null} urgent={a.urgent}>
      <PostHeader
        avatar={<Avatar name={author?.name ?? '?'} size={40} />}
        name={author?.name ?? ''}
        sub={`${author ? ROLE_LABEL[author.role] : ''}${group ? ` · ${group.name}` : ''} · ${timeAgo(a.publishedAt ?? a.createdAt)}`}
        pinned={a.pinnedAt != null}
        onMenu={openMenu}
        menuLabel="Opciones del comunicado"
      />
      <Gallery images={a.images} onOpen={open} />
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Stat icon="heart" count={a.likeCount} on={liked} onColor={c.danger} label={liked ? 'Quitar me gusta' : 'Me gusta'} onPress={() => app.toggleLike(a.id)} />
        <Stat icon="eye" count={a.readCount} on={read} onColor={c.success} label="Personas que lo vieron" />
      </View>
    </PostCard>
  );
}
