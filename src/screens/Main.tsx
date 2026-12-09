import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { chromeHide, setChromeHidden } from '../ui/dockFx';
import { RevealContext } from '../ui/Motion';
import { EASE, T, dur } from '../ui/motion-tokens';
import { TabBar, TabDef, useBarColor, useInsets, useKeyboardInset } from '../ui/Chrome';
import { Txt } from '../ui/Txt';
import { Icon } from '../ui/Icon';
import { timeAgo } from '../data/format';
import { useTheme } from '../theme';
import { useApp } from '../data/store';
import { FeedScreen } from './FeedScreen';
import { MembersScreen } from './Members';
import { AdminScreen } from './Admin';
import { CommunityScreen, CommunityTab } from './Community';
import { ReviewScreen } from './ReviewScreen';
import { EventsScreen } from './EventsScreen';
import { ProfileScreen } from './ProfileScreen';
import { FinanceScreen } from './Finance';

type Tab = 'home' | 'community' | 'calendar' | 'profile' | 'admin' | 'review' | 'members' | 'finance';
/** Pantallas que cuelgan de Perfil: el dock sigue marcando Perfil. */
const SUB: Tab[] = ['admin', 'review', 'members', 'finance'];

/**
 * Cambio de sección con dirección: la pantalla nueva entra desde el lado hacia el que se mueve el dock
 * y la anterior sale hacia el lado contrario, con desvanecido y un leve cambio de escala.
 */
export function Main() {
  const app = useApp();
  const { c, dark } = useTheme();
  const ins = useInsets();
  const barColor = useBarColor();
  const kb = useKeyboardInset();
  const [cur, setCur] = useState<Tab>('home');
  const [dockH, setDockH] = useState(0);
  const [prev, setPrev] = useState<Tab | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [ctab, setCtab] = useState<CommunityTab>('prayers');
  const back = useRef<Tab>('profile'); // a dónde vuelve la flecha de la pantalla secundaria abierta
  const dir = useRef(1);
  const t = useRef(new Animated.Value(1)).current;
  // Las tarjetas de una sección entran en cascada solo la primera vez; al volver aparecen ya puestas.
  const seen = useRef(new Set<Tab>()).current;
  const fresh = useRef<Partial<Record<Tab, boolean>>>({}).current;

  const pending = app.isMod ? app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount : 0;

  const tabs: TabDef[] = [
    { key: 'home', label: 'Inicio', icon: 'home' },
    { key: 'community', label: 'Comunidad', icon: 'users' },
    { key: 'calendar', label: 'Eventos', icon: 'calendar' },
    // Gestión (aprobaciones, miembros, grupos) vive en Perfil → Administrar; el número avisa desde aquí.
    { key: 'profile', label: 'Perfil', icon: 'user', badge: pending },
  ];

  const go = (k: Tab) => {
    if (k === cur) return;
    setChromeHidden(false);
    if (k === 'admin') back.current = 'profile';
    else if (k === 'review') back.current = cur === 'home' ? 'home' : 'admin';
    else if (k === 'members') back.current = 'admin';
    else if (k === 'finance') back.current = 'profile';
    const order: string[] = [...tabs.map((x) => x.key), ...SUB];
    dir.current = Math.sign(order.indexOf(k) - order.indexOf(cur)) || 1;
    setPrev(cur);
    setCur(k);
    t.setValue(0);
    Animated.timing(t, { toValue: 1, duration: dur(T.base), easing: EASE.out, useNativeDriver: true }).start(
      ({ finished }) => finished && setPrev(null),
    );
  };

  const goCommunity = (tab: CommunityTab) => {
    setCtab(tab);
    setGroupId(null);
    go('community');
  };

  // Al tocar una notificación de grupo se abre ese grupo.
  useEffect(() => {
    const tap = app.pushTap;
    if (!tap) return;
    app.clearPushTap();
    if (tap.tipo === 'grupo') {
      setCtab('groups');
      setGroupId(tap.id);
      go('community');
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // Si cambia el rol y la sección ya no existe, volver al inicio.
  useEffect(() => {
    if (cur === 'finance') { if (!app.showFinance) setCur('profile'); return; }
    if (SUB.includes(cur) && !app.isMod) setCur('home');
    else if (cur === 'members' && !app.isAdmin) setCur('home');
  }, [app.isMod, app.isAdmin, cur]);

  const render = (k: Tab) => {
    if (k === 'home') return <FeedScreen goPrayers={() => goCommunity('prayers')} goProfile={() => go('profile')} goReview={() => go('review')} goGroups={() => goCommunity('groups')} />;
    if (k === 'community') return <CommunityScreen tab={ctab} setTab={(x) => { setGroupId(null); setCtab(x); }} groupId={groupId} setGroupId={setGroupId} />;
    if (k === 'calendar') return <EventsScreen />;
    if (k === 'admin') return app.isMod ? <AdminScreen onBack={() => go('profile')} goReview={() => go('review')} goMembers={() => go('members')} goGroups={() => goCommunity('groups')} /> : null;
    if (k === 'review') return app.isMod ? <ReviewScreen onBack={() => go(back.current)} /> : null;
    if (k === 'members') return app.isAdmin ? <MembersScreen onBack={() => go('admin')} /> : null;
    if (k === 'finance') return app.showFinance ? <FinanceScreen onBack={() => go('profile')} /> : null;
    return <ProfileScreen goAdmin={() => go('admin')} goFinance={() => go('finance')} />;
  };

  // Botón "atrás" de Android: sale de la pantalla secundaria o del grupo abierto.
  useEffect(() => {
    const inGroup = cur === 'community' && !!groupId;
    if (!SUB.includes(cur) && !inGroup) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (inGroup) setGroupId(null);
      else go(cur === 'admin' || cur === 'finance' ? 'profile' : cur === 'members' ? 'admin' : back.current);
      return true;
    });
    return () => sub.remove();
  }); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    seen.add(cur);
  }, [cur, seen]);

  const d = dir.current;
  const layer = (k: Tab, entering: boolean) => {
    if (fresh[k] === undefined) fresh[k] = !seen.has(k);
    return (
    <RevealContext.Provider key={k} value={fresh[k] as boolean}>
    <Animated.View
      pointerEvents={entering ? 'auto' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        {
          // La que sale se apaga rápido y la que entra aparece un poco después: así no se ven dos títulos encimados.
          opacity: entering
            ? t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0, 1] })
            : t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 0, 0] }),
          transform: [
            { translateX: t.interpolate({ inputRange: [0, 1], outputRange: entering ? [d * 24, 0] : [0, -d * 24] }) },
            { scale: t.interpolate({ inputRange: [0, 1], outputRange: entering ? [0.99, 1] : [1, 0.99] }) },
          ],
        },
      ]}
    >
      {render(k)}
    </Animated.View>
    </RevealContext.Provider>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: kb.open ? c.bg : barColor, paddingBottom: kb.inset }} onLayout={kb.onLayout}>
      {/* El Inicio tiene cabecera oscura: iconos claros allí, aunque el tema sea claro */}
      <StatusBar style={dark || cur === 'home' ? 'light' : 'dark'} />
      {/* El contenido cubre la barra con las esquinas inferiores redondeadas (redondeo inverso) */}
      <Animated.View style={{ flex: 1, backgroundColor: c.bg, borderBottomLeftRadius: kb.open ? 0 : 30, borderBottomRightRadius: kb.open ? 0 : 30, overflow: 'hidden', marginBottom: chromeHide.interpolate({ inputRange: [0, 1], outputRange: [0, -dockH] }) }}>
        {prev && layer(prev, false)}
        {layer(cur, true)}
        {app.offlineSince != null && (
          <View pointerEvents="none" style={{ position: 'absolute', top: ins.top + 6, left: 0, right: 0, alignItems: 'center', zIndex: 50 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: c.warnSoft }}>
              <Icon name="clock" size={14} color={c.warn} />
              <Txt v="tiny" color="warn">{`Sin conexión · actualizado ${timeAgo(app.offlineSince)}`}</Txt>
            </View>
          </View>
        )}
      </Animated.View>
      {!kb.open && (
        <Animated.View onLayout={(e) => setDockH(e.nativeEvent.layout.height)} style={{ transform: [{ translateY: chromeHide.interpolate({ inputRange: [0, 1], outputRange: [0, dockH] }) }] }}>
          <TabBar tabs={tabs} value={cur === 'review' && back.current === 'home' ? 'home' : SUB.includes(cur) ? 'profile' : cur} onChange={(k) => go(k as Tab)} onReselect={(k) => { if (k === 'community') setGroupId(null); if (SUB.includes(cur)) go(k as Tab); }} />
        </Animated.View>
      )}
    </View>
  );
}
