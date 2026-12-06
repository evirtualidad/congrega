import React, { useRef, useState } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { Gallery, Mark } from '../ui/Art';
import { Avatar } from '../ui/Cards';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { PostCard, PostHeader, Stat } from '../ui/Post';
import { Icon } from '../ui/Icon';
import { NextEvent, StartGuide } from '../ui/HomeCards';
import { EmptyState, FeedSkeleton, usePullRefresh } from '../ui/States';
import { Badge, IconButton, SectionLabel } from '../ui/Controls';
import { ExpiryTag } from '../ui/Expiry';
import { useAnnMenu } from './menus';
import { Press, Reveal, useCount } from '../ui/Motion';
import { Txt } from '../ui/Txt';
import { F, R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { timeAgo, firstName } from '../data/format';
import { ROLE_LABEL, Announcement } from '../data/types';

// Colores propios de la cabecera oscura (igual en ambos temas; la hoja de abajo sí sigue el tema).
const HERO_ACCENT = '#F08A5D';
const HERO_INK = '#F3EDE6';
const HERO_SOFT = '#B9B0A7';
const HERO_LINE = 'rgba(243,237,230,0.22)';

export function FeedScreen({ goPrayers, goProfile, goReview, goGroups }: { goPrayers: () => void; goProfile: () => void; goReview: () => void; goGroups: () => void }) {
  const { c, dark } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const heroBg = dark ? '#14151B' : '#1E1C1B';
  // Al subir la hoja blanca, la cabecera oscura "reacciona": se queda atrás, se achica, se aleja y se desvanece.
  const y = useRef(new Animated.Value(0)).current;
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true });
  const recede = (range: number, lag: number, minScale: number) => ({
    opacity: y.interpolate({ inputRange: [0, range], outputRange: [1, 0], easing: Easing.inOut(Easing.quad), extrapolate: 'clamp' }),
    transformOrigin: 'left top',
    transform: [
      { translateY: y.interpolate({ inputRange: [0, 400], outputRange: [0, 400 * lag], extrapolateLeft: 'clamp' }) },
      { scale: y.interpolate({ inputRange: [0, range], outputRange: [1, minScale], easing: Easing.inOut(Easing.quad), extrapolate: 'clamp' }) },
    ],
  });
  const greetFx = recede(200, 0.7, 0.92);
  const numFx = recede(240, 0.8, 0.84);
  const btnFx = recede(170, 0.55, 0.9);
  const barH = top + 66;
  const [sheetTop, setSheetTop] = useState(0);
  const [listH, setListH] = useState(0);
  const shownPublished = useCount(app.published.length);
  const weekAgo = Date.now() - 7 * 86400000;
  const newThisWeek = app.published.filter((a) => (a.publishedAt ?? a.createdAt) >= weekAgo).length;
  const me = app.me!;
  const pending = app.isMod ? app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount : 0;
  const firstUnpinned = app.published.findIndex((a) => a.pinnedAt == null);
  const unread = app.published.filter((a) => !a.iRead).length;
  const pull = usePullRefresh(HERO_INK);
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
    return {
      urgent: false,
      title: `Superas el paquete ${pk.name}`,
      text: `Tienes ${activos} miembros activos y el paquete incluye hasta ${pk.max}. La app sigue funcionando; en tu próximo pago elige un paquete mayor.`,
    };
  })();
  const planNotice0 = (() => {
    const cg = app.cong;
    if (!cg || !app.isAdmin || cg.plan !== 'premium' || !cg.planExpiresAt) return null;
    const left = cg.planExpiresAt - Date.now();
    const d = Math.max(0, Math.ceil(left / 86400000));
    const when = d <= 1 ? 'mañana' : `en ${d} días`;
    if (cg.trial && left <= 3 * 86400000)
      return {
        urgent: d <= 1,
        title: d <= 1 ? 'Tu prueba termina mañana' : `Tu prueba termina en ${d} días`,
        text: 'Suscríbete al plan mensual para seguir usando Congrega. Si la prueba termina, la app se bloquea para toda la congregación hasta que se active la suscripción.',
      };
    if (!cg.trial && left <= 5 * 86400000)
      return {
        urgent: d <= 2,
        title: d <= 1 ? 'Tu suscripción vence mañana' : `Tu suscripción vence ${when}`,
        text: 'Renuévala para no perder el acceso: si vence, la app se bloquea para toda la congregación.',
      };
    return null;
  })();
  const planNotice = planNotice0 ?? packNotice;

  return (
    <View style={{ flex: 1, backgroundColor: heroBg }}>
      {/* Relleno de la hoja por si la lista es corta: acompaña al scroll (también en el rebote) para no dejar huecos */}
      {sheetTop > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, right: 0, top: barH + sheetTop + 60, height: 3000, backgroundColor: c.bg, transform: [{ translateY: Animated.multiply(y, -1) }] }}
        />
      )}

      {/* Barra fija: congregación + perfil. La hoja pasa por debajo. */}
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 5,
          backgroundColor: heroBg,
          // sigue al dedo al halar hacia abajo, para que se vea el indicador de actualizar (iOS)
          transform: [{ translateY: y.interpolate({ inputRange: [-300, 0], outputRange: [300, 0], extrapolateRight: 'clamp' }) }],
          paddingTop: top + 8,
          paddingBottom: 10,
          paddingHorizontal: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            backgroundColor: 'rgba(243,237,230,0.08)',
            borderRadius: R.pill,
            paddingVertical: 7,
            paddingLeft: 8,
            paddingRight: 16,
            borderWidth: 1,
            borderColor: HERO_LINE,
            flexShrink: 1,
          }}
        >
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: HERO_INK, alignItems: 'center', justifyContent: 'center' }}>
            <Mark size={20} color="#1E1C1B" light={HERO_ACCENT} />
          </View>
          <View style={{ flexShrink: 1 }}>
            <Txt v="smallS" numberOfLines={1} style={{ color: HERO_INK }}>
              {app.cong?.name}
            </Txt>
            {app.isAdmin && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Icon name="badge" size={13} color={HERO_ACCENT} stroke={2.1} />
                <Txt v="tiny" style={{ color: HERO_SOFT }}>
                  {planLabel}
                </Txt>
              </View>
            )}
          </View>
        </View>
        <Press onPress={goProfile} accessibilityRole="button" accessibilityLabel="Abrir mi perfil" scaleTo={0.9}>
          <Avatar name={me.name} size={44} />
        </Press>
      </Animated.View>

      <Animated.FlatList
        data={app.published}
        keyExtractor={(a) => a.id}
        refreshControl={pull}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        onLayout={(e) => setListH(e.nativeEvent.layout.height)}
        contentContainerStyle={{ paddingTop: barH, minHeight: listH + sheetTop }}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View style={{ height: TAB_SPACE + 40, backgroundColor: c.bg }} />}
        ListHeaderComponent={
          <>
            {/* Cabecera oscura (parte del scroll, pero rezagada: la hoja la va cubriendo) */}
            <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 26 }}>
              <Animated.View style={greetFx}>
                <Txt v="hero" style={{ color: HERO_INK, fontSize: 30, lineHeight: 35 }}>
                  Hola, {firstName(me.name)}
                </Txt>
                <Txt v="heroB" style={{ color: HERO_ACCENT, fontSize: 30, lineHeight: 35 }}>
                  {unread === 0 ? 'estás al día.' : unread === 1 ? '1 comunicado nuevo.' : `${unread} comunicados nuevos.`}
                </Txt>
              </Animated.View>

              <Animated.View style={[numFx, { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 20 }]}>
                <View>
                  <Txt v="small" style={{ color: HERO_SOFT }}>
                    Comunicados publicados
                  </Txt>
                  <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: F.d800, fontSize: 108, lineHeight: 112, letterSpacing: -5, color: HERO_INK }}>
                    {shownPublished}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 8, paddingBottom: 14 }}>
                  {newThisWeek > 0 && (
                    <View style={{ backgroundColor: HERO_ACCENT, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 }}>
                      <Txt v="tiny" style={{ color: '#1E1C1B', fontFamily: F.d700 }}>
                        +{newThisWeek} esta semana
                      </Txt>
                    </View>
                  )}
                  <Txt v="tiny" style={{ color: HERO_SOFT }}>
                    {app.prayersApproved.length} {app.prayersApproved.length === 1 ? 'petición activa' : 'peticiones activas'}
                  </Txt>
                </View>
              </Animated.View>

              <Animated.View style={[btnFx, { flexDirection: 'row', gap: 8, marginTop: 14 }]}>
                <Press
                  onPress={goPrayers}
                  accessibilityRole="button"
                  accessibilityLabel="Abrir peticiones de oración"
                  scaleTo={0.96}
                  style={{ height: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: HERO_ACCENT, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Txt v="btn" style={{ color: '#1E1C1B' }}>
                    Peticiones
                  </Txt>
                </Press>
                {(app.groups.length > 0 || app.isAdmin) && (
                  <Press
                    onPress={goGroups}
                    accessibilityRole="button"
                    accessibilityLabel="Abrir grupos"
                    scaleTo={0.96}
                    style={{ height: 48, paddingHorizontal: 20, borderRadius: 24, borderWidth: 1, borderColor: HERO_LINE, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Txt v="btn" style={{ color: HERO_INK }}>
                      Grupos
                    </Txt>
                  </Press>
                )}
              </Animated.View>
            </View>

            {/* Hoja: sube por encima de la cabecera */}
            <View onLayout={(e) => setSheetTop(e.nativeEvent.layout.y)} style={{ backgroundColor: c.bg, borderTopLeftRadius: 36, borderTopRightRadius: 36, paddingTop: 10 }}>
              <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.line, alignSelf: 'center', marginBottom: 6 }} />

              {/* Avisos del plan al administrador (y al líder en solo lectura) */}
              {planNotice ? (
                <Reveal index={1} style={{ paddingHorizontal: 20, paddingTop: 14 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: 12,
                      alignItems: 'center',
                      padding: 14,
                      borderRadius: R.card,
                      backgroundColor: planNotice.urgent ? c.dangerSoft : c.accentSoft,
                    }}
                  >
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

              {/* Pendientes de revisar (líderes y administradores) */}
              {pending > 0 ? (
                <Reveal index={1} style={{ paddingHorizontal: 20, paddingTop: 14 }}>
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

              {/* Guía de inicio (solo administrador, hasta completarla) */}
              {app.isAdmin ? (
                <Reveal index={2} style={{ paddingHorizontal: 20, paddingTop: 14 }}>
                  <StartGuide />
                </Reveal>
              ) : null}

              {app.eventsUpcoming.length > 0 ? (
                <Reveal index={3} style={{ paddingHorizontal: 20, paddingTop: 14 }}>
                  <NextEvent />
                </Reveal>
              ) : null}

              <View style={{ paddingHorizontal: 20, gap: 18, paddingTop: 20, paddingBottom: 18 }}>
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
          return <View style={{ paddingHorizontal: 20, paddingBottom: 18, backgroundColor: c.bg }}>{i < 6 ? <Reveal index={i + 3}>{card}</Reveal> : card}</View>;
        }}
      />
      {app.isMod && <Fab label="Nuevo comunicado" onPress={() => app.openSheet('announcement')} />}
    </View>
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
