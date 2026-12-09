import React, { useRef, useState } from 'react';
import { Animated, Easing, FlatList, ScrollView, useWindowDimensions, View } from 'react-native';
import { chromeHide, isChromeHidden, setChromeHidden } from '../ui/dockFx';
import { Gallery, Thumb } from '../ui/Art';
import { Avatar } from '../ui/Cards';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { PostCard, PostHeader, Stat } from '../ui/Post';
import { Icon } from '../ui/Icon';
import { StartGuide } from '../ui/HomeCards';
import { EmptyState, FeedSkeleton, usePullRefresh } from '../ui/States';
import { Badge, IconButton, SectionLabel } from '../ui/Controls';
import { ExpiryTag } from '../ui/Expiry';
import { useAnnMenu } from './menus';
import { Press, Reveal } from '../ui/Motion';
import { Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { timeAgo, firstName, fmtTime, monthShort, WEEKDAYS_SHORT } from '../data/format';
import { ROLE_LABEL, Announcement, CalEvent } from '../data/types';

// Cabecera oscura (igual en ambos temas); la hoja de abajo sí sigue el tema.
const D_BG = '#242523';
const D_SURF = '#363733';
const D_INK = '#FFFEFA';
const D_SOFT = '#B9B8AE';
const D_RUST = '#BD4B32';
const OF = { l: 'Outfit_300Light', r: 'Outfit_400Regular', m: 'Outfit_500Medium' } as const;

export function FeedScreen({ goPrayers, goProfile, goReview, goGroups }: { goPrayers: () => void; goProfile: () => void; goReview: () => void; goGroups: () => void }) {
  const { c, dark } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const heroBg = D_BG;
  const sheetBg = dark ? c.surface : '#FFFEFA';
  // Al subir la hoja blanca, la cabecera oscura "reacciona": se queda atrás, se achica, se aleja y se desvanece.
  const y = useRef(new Animated.Value(0)).current;
  const listRef = useRef<FlatList<Announcement>>(null);
  const sheetTopRef = useRef(0);
  const { height: winH } = useWindowDimensions();
  // Escondido/visible de las barras con histéresis: se esconde tras bajar ~24 px leyendo; solo vuelve tras subir ~64 px (o al llegar arriba).
  const lastY = useRef(0);
  const dirRef = useRef(0);
  const anchor = useRef(0);
  const lockUntil = useRef(0);
  const toggleChrome = (hide: boolean) => {
    setChromeHidden(hide);
    lockUntil.current = Date.now() + 280; // el cambio de tamaño de la lista dispara eventos de scroll falsos
    anchor.current = lastY.current;
    dirRef.current = 0;
  };
  const apply = (hide: boolean) => {
    if (isChromeHidden() === hide) return;
    toggleChrome(hide);
  };
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
    useNativeDriver: true,
    listener: (e: any) => {
      const v = e.nativeEvent.contentOffset.y as number;
      if (Date.now() < lockUntil.current) {
        lastY.current = v;
        return;
      }
      const d = v - lastY.current;
      lastY.current = v;
      if (v <= 8) {
        apply(false);
        anchor.current = v;
        return;
      }
      const nd = d > 0 ? 1 : d < 0 ? -1 : 0;
      if (nd !== 0 && nd !== dirRef.current) {
        dirRef.current = nd;
        anchor.current = v - d;
      }
      const travel = v - anchor.current;
      if (travel > 24 && v > 40) apply(true);
      else if (travel < -64) apply(false);
    },
  });
  // Elástico: al soltar con la hoja a medias, sigue hacia donde iba el dedo (arriba o abajo).
  const dragStart = useRef(0);
  const snap = (e: any) => {
    const v = e.nativeEvent.contentOffset.y as number;
    const vel = e.nativeEvent.velocity?.y ?? 0;
    const top = sheetTopRef.current;
    if (top <= 0 || v <= 1 || v >= top) return;
    const moved = v - dragStart.current;
    const up = Math.abs(moved) >= 8 ? moved > 0 : Math.abs(vel) > 0.1 ? vel > 0 : v > top / 2;
    listRef.current?.scrollToOffset({ offset: up ? top : 0, animated: true });
  };
  const recede = (range: number, lag: number, minScale: number) => ({
    opacity: y.interpolate({ inputRange: [0, range], outputRange: [1, 0], easing: Easing.inOut(Easing.quad), extrapolate: 'clamp' }),
    transformOrigin: 'left top',
    transform: [
      { translateY: y.interpolate({ inputRange: [0, 400], outputRange: [0, 400 * lag], extrapolateLeft: 'clamp' }) },
      { scale: y.interpolate({ inputRange: [0, range], outputRange: [1, minScale], easing: Easing.inOut(Easing.quad), extrapolate: 'clamp' }) },
    ],
  });
  const greetFx = recede(200, 0.7, 0.92);
  const ticketFx = recede(190, 0.6, 0.92);
  const barH = top + 66;
  const [sheetTop, setSheetTop] = useState(0);
  // Tope en iOS: si el gesto empieza con la lista ya arriba se permite halar (actualizar); si viene de abajo, el impulso se detiene en el tope sin rebote elástico.
  const [canPull, setCanPull] = useState(true);
  const ev = app.eventsUpcoming[0];
  const me = app.me!;
  const pending = app.isMod ? app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount : 0;
  const firstUnpinned = app.published.findIndex((a) => a.pinnedAt == null);
  const unread = app.published.filter((a) => !a.iRead).length;
  const pull = usePullRefresh(D_INK);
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
      {/* Relleno de la hoja por si la lista es corta: acompaña al scroll (también en el rebote) */}
      {sheetTop > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: barH + sheetTop + 60,
            height: 3000,
            backgroundColor: sheetBg,
            transform: [{ translateY: Animated.multiply(y, -1) }],
          }}
        />
      )}

      {/* Barra fija: congregación + perfil. La hoja pasa por debajo. Se esconde al leer hacia abajo (queda una franja para la hora y la batería). */}
      <Animated.View
        pointerEvents="box-none"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, transform: [{ translateY: chromeHide.interpolate({ inputRange: [0, 1], outputRange: [0, -66] }) }] }}
      >
        <Animated.View
          style={{
            backgroundColor: heroBg,
            transform: [{ translateY: y.interpolate({ inputRange: [-300, 0], outputRange: [300, 0], extrapolateRight: 'clamp' }) }],
            paddingTop: top + 8,
            paddingBottom: 10,
            paddingHorizontal: 20,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexShrink: 1, minHeight: 44, justifyContent: 'center' }}>
            <Txt v="body" numberOfLines={1} style={{ color: D_INK, fontFamily: OF.m, fontSize: 17, lineHeight: 22 }}>
              {app.cong?.name}
            </Txt>
            {app.isAdmin && (
              <Txt v="tiny" numberOfLines={1} style={{ color: D_SOFT, fontFamily: OF.r }}>
                {planLabel}
              </Txt>
            )}
          </View>
          <Press onPress={goProfile} accessibilityRole="button" accessibilityLabel="Abrir mi perfil" scaleTo={0.9}>
            <Avatar name={me.name} size={44} />
          </Press>
        </Animated.View>
      </Animated.View>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top, zIndex: 6, backgroundColor: heroBg }} />

      <Animated.FlatList
        data={app.published}
        keyExtractor={(a) => a.id}
        refreshControl={pull}
        onScroll={onScroll}
        bounces={canPull}
        alwaysBounceVertical={canPull}
        onScrollBeginDrag={(e) => {
          dragStart.current = e.nativeEvent.contentOffset.y;
          setCanPull(e.nativeEvent.contentOffset.y <= 1);
        }}
        onScrollEndDrag={snap}
        ref={listRef as any}
        scrollEventThrottle={16}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        contentContainerStyle={{ paddingTop: barH, minHeight: winH + sheetTop }}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View style={{ height: TAB_SPACE + 40, backgroundColor: sheetBg }} />}
        ListHeaderComponent={
          <>
            {/* Cabecera oscura: saludo + ticket del próximo evento (rezagada: la hoja la va cubriendo) */}
            <View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 26 }}>
              <Animated.View style={greetFx}>
                <Txt v="small" style={{ color: D_SOFT, fontFamily: OF.r, fontSize: 14 }}>
                  Hola, {firstName(me.name)}
                </Txt>
                <Txt style={{ color: D_INK, fontFamily: OF.l, fontSize: 44, lineHeight: 48, letterSpacing: -0.9, marginTop: 4 }}>
                  {unread === 0 ? 'estás al día.' : unread === 1 ? '1 comunicado nuevo.' : `${unread} comunicados nuevos.`}
                </Txt>
                <Txt v="tiny" style={{ color: D_SOFT, fontFamily: OF.r, fontSize: 13, marginTop: 10 }}>
                  {app.published.length} {app.published.length === 1 ? 'comunicado' : 'comunicados'} · {app.prayersApproved.length}{' '}
                  {app.prayersApproved.length === 1 ? 'petición activa' : 'peticiones activas'}
                </Txt>
              </Animated.View>

              {ev ? (
                <Animated.View style={[ticketFx, { marginTop: 20 }]}>
                  <Txt v="tiny" style={{ color: D_SOFT, fontFamily: OF.r, fontSize: 13, marginBottom: 10 }}>
                    {ev.startsAt <= Date.now() ? 'Ocurriendo ahora' : 'Próximo evento'}
                  </Txt>
                  <HeroTicket e={ev} onOpen={() => app.openDetail('event', ev.id)} onGo={() => app.toggleGoing(ev.id)} />
                </Animated.View>
              ) : null}
            </View>

            {/* Hoja: sube por encima de la cabecera */}
            <View
              onLayout={(e) => {
                sheetTopRef.current = e.nativeEvent.layout.y;
                setSheetTop(e.nativeEvent.layout.y);
              }}
              style={{ backgroundColor: sheetBg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 22 }}
            >
              {/* Avisos del plan al administrador (y al líder en solo lectura) */}
              {planNotice ? (
                <Reveal index={1} style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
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
                <Reveal index={1} style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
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
                <Reveal index={2} style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
                  <StartGuide />
                </Reveal>
              ) : null}

              {/* Grupos tipo historias: anillo si hay comunicados sin leer */}
              {app.groups.length > 0 || app.isMod ? (
                <Reveal index={3} style={{ paddingBottom: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 20 }}>
                    <Txt v="smallS" style={{ fontFamily: OF.m, fontSize: 16 }}>
                      Tus grupos
                    </Txt>
                    <Press onPress={goGroups} accessibilityRole="button" accessibilityLabel="Ver todos los grupos" scaleTo={0.96}>
                      <Txt v="small" color="inkSoft" style={{ fontFamily: OF.r }}>
                        Ver todos
                      </Txt>
                    </Press>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6, gap: 14 }}>
                    {app.isMod && (
                      <Press
                        onPress={() => app.openSheet('group')}
                        accessibilityRole="button"
                        accessibilityLabel="Crear un grupo"
                        scaleTo={0.94}
                        style={{ width: 64, alignItems: 'center', gap: 6 }}
                      >
                        <View
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 32,
                            borderWidth: 1.5,
                            borderStyle: 'dashed',
                            borderColor: c.inkFaint,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon name="plus" size={22} color={c.ink} />
                        </View>
                        <Txt v="tiny" color="inkSoft" style={{ fontFamily: OF.r }}>
                          Nuevo
                        </Txt>
                      </Press>
                    )}
                    {app.groups.map((g) => {
                      const fresh = app.published.some((a) => a.groupId === g.id && !a.iRead);
                      return (
                        <Press
                          key={g.id}
                          onPress={goGroups}
                          accessibilityRole="button"
                          accessibilityLabel={`Grupo ${g.name}${fresh ? ', con novedades' : ''}`}
                          scaleTo={0.94}
                          style={{ width: 64, alignItems: 'center', gap: 6 }}
                        >
                          <View
                            style={{
                              width: 64,
                              height: 64,
                              borderRadius: 32,
                              padding: 3,
                              borderWidth: 2,
                              borderColor: fresh ? D_RUST : c.line,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <View
                              style={{
                                width: 54,
                                height: 54,
                                borderRadius: 27,
                                backgroundColor: c.tints[g.color % c.tints.length],
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Txt style={{ fontFamily: OF.m, fontSize: 20, color: c.ink }}>{g.name.trim().charAt(0).toUpperCase()}</Txt>
                            </View>
                          </View>
                          <Txt v="tiny" color="inkSoft" numberOfLines={1} style={{ fontFamily: OF.r, maxWidth: 64 }}>
                            {g.name}
                          </Txt>
                        </Press>
                      );
                    })}
                  </ScrollView>
                </Reveal>
              ) : null}

              <View style={{ paddingHorizontal: 20, gap: 18, paddingTop: 16, paddingBottom: 4 }}>
                {app.published.length > 0 && (
                  <Txt v="smallS" style={{ fontFamily: OF.m, fontSize: 16 }}>
                    Comunicados
                  </Txt>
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
          const row = (
            <View>
              {i === 0 && a.urgent && <SectionLabel icon="flame" label="Urgente" />}
              {i === 0 && !a.urgent && a.pinnedAt != null && <SectionLabel icon="pin" label="Fijados" />}
              {i === firstUnpinned && firstUnpinned > 0 && <SectionLabel label="Recientes" />}
              <AnnouncementRow a={a} last={i === app.published.length - 1} />
            </View>
          );
          return <View style={{ paddingHorizontal: 20, backgroundColor: sheetBg }}>{i < 6 ? <Reveal index={i + 3}>{row}</Reveal> : row}</View>;
        }}
      />
      {app.isMod && <Fab label="Nuevo comunicado" onPress={() => app.openSheet('announcement')} />}
    </View>
  );
}

/** Ticket del próximo evento sobre la cabecera oscura: fecha, línea de corte con muescas y "Asistiré". */
function HeroTicket({ e, onOpen, onGo }: { e: CalEvent; onOpen: () => void; onGo: () => void }) {
  const d = new Date(e.startsAt);
  const live = e.startsAt <= Date.now();
  const NOTCH = 18;
  return (
    <Press onPress={onOpen} scaleTo={0.99} accessibilityRole="button" accessibilityLabel={`Próximo evento: ${e.title}`}>
      <View style={{ flexDirection: 'row', backgroundColor: D_SURF, borderRadius: 26 }}>
        <View style={{ width: 82, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, gap: 2 }}>
          <Txt v="tiny" style={{ color: D_SOFT, fontFamily: OF.r, letterSpacing: 0.6 }}>
            {WEEKDAYS_SHORT[d.getDay()].toUpperCase()}
          </Txt>
          <Txt style={{ color: D_INK, fontFamily: OF.l, fontSize: 38, lineHeight: 42 }}>{d.getDate()}</Txt>
          <Txt v="tiny" style={{ color: D_SOFT, fontFamily: OF.r }}>
            {monthShort(e.startsAt)}
          </Txt>
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: 81, top: 12, bottom: 12, width: 2, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: -6, width: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#55564F', borderRadius: 1 }} />
        </View>
        <View style={{ position: 'absolute', left: 82 - NOTCH / 2 + 1, top: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: D_BG }} />
        <View style={{ position: 'absolute', left: 82 - NOTCH / 2 + 1, bottom: -NOTCH / 2, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: D_BG }} />
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 14, paddingLeft: 20, paddingRight: 16, gap: 2 }}>
          <Txt numberOfLines={2} style={{ color: D_INK, fontFamily: OF.r, fontSize: 20, lineHeight: 24 }}>
            {e.title}
          </Txt>
          <Txt v="tiny" numberOfLines={1} style={{ color: D_SOFT, fontFamily: OF.r }}>
            {fmtTime(e.startsAt)}
            {e.place ? ` · ${e.place}` : ''}
          </Txt>
          {!live && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <Press
                onPress={onGo}
                accessibilityRole="button"
                accessibilityState={{ selected: e.iGo }}
                accessibilityLabel="Asistiré"
                scaleTo={0.95}
                style={{
                  height: 36,
                  paddingHorizontal: 16,
                  borderRadius: 18,
                  backgroundColor: e.iGo ? 'transparent' : D_RUST,
                  borderWidth: 1.5,
                  borderColor: e.iGo ? D_SOFT : D_RUST,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {e.iGo && <Icon name="check" size={15} color={D_INK} stroke={2.4} />}
                <Txt style={{ color: '#FFFFFF', fontFamily: OF.m, fontSize: 14 }}>Asistiré</Txt>
              </Press>
              {e.going > 0 && (
                <Txt v="tiny" style={{ color: D_SOFT, fontFamily: OF.r }}>
                  {e.going} {e.going === 1 ? 'asistirá' : 'asistirán'}
                </Txt>
              )}
            </View>
          )}
        </View>
      </View>
    </Press>
  );
}

/** Fila compacta de comunicado: miniatura, título, cuándo y vistas, y una etiqueta (urgente o me gusta). Mantén pulsado para el menú. */
function AnnouncementRow({ a, last }: { a: Announcement; last: boolean }) {
  const { c } = useTheme();
  const app = useApp();
  const openMenu = useAnnMenu(a);
  const open = () => app.openDetail('announcement', a.id);
  const when = timeAgo(a.publishedAt ?? a.createdAt);
  const first = a.images[0];
  const tint = c.tints[(a.id.charCodeAt(0) + a.id.length) % c.tints.length];
  return (
    <Press
      onPress={open}
      onLongPress={openMenu ?? undefined}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`Abrir comunicado ${a.title}${a.iRead ? '' : ', sin leer'}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}
    >
      <View style={{ width: 56, height: 56, borderRadius: 16, overflow: 'hidden', backgroundColor: a.urgent ? D_RUST : tint, alignItems: 'center', justifyContent: 'center' }}>
        {first ? <Thumb img={first} /> : <Icon name={a.urgent ? 'flame' : 'book'} size={22} color={a.urgent ? '#FFFFFF' : c.ink} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={2} style={{ fontFamily: a.iRead ? OF.r : OF.m, fontSize: 19, lineHeight: 23, color: c.ink }}>
          {a.title}
        </Txt>
        <Txt v="tiny" color="inkSoft" style={{ fontFamily: OF.r, marginTop: 3 }}>
          {a.pinnedAt != null ? 'Fijado · ' : ''}
          {when} · {a.readCount} {a.readCount === 1 ? 'vista' : 'vistas'}
        </Txt>
      </View>
      {a.urgent ? (
        <View style={{ backgroundColor: c.dangerSoft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Txt v="tiny" style={{ color: c.danger, fontFamily: OF.m }}>
            Urgente
          </Txt>
        </View>
      ) : (
        <View
          style={{
            backgroundColor: c.surface === '#FFFFFF' ? '#EEEEE7' : c.surfaceAlt,
            borderRadius: 8,
            paddingHorizontal: 10,
            paddingVertical: 6,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <Txt v="tiny" style={{ color: c.ink, fontFamily: OF.m }}>
            {a.likeCount}
          </Txt>
          <Icon name="heart" size={12} color={a.iLiked ? c.danger : c.ink} stroke={2.2} />
        </View>
      )}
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
