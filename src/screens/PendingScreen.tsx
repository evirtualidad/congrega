import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Button } from '../ui/Controls';
import { Icon } from '../ui/Icon';
import { Hero, Txt } from '../ui/Txt';
import { useInsets } from '../ui/Chrome';
import { Pop, Reveal } from '../ui/Motion';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';

/** Pantalla de bloqueo mientras un líder revisa la solicitud. */
export function PendingScreen() {
  const { c } = useTheme();
  const { top, bottom } = useInsets();
  const app = useApp();
  const spin = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 16000, easing: Easing.linear, useNativeDriver: true }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [spin, breathe]);

  const S = 280;
  return (
    <View style={{ flex: 1, paddingTop: top + 20, paddingBottom: bottom + 20, paddingHorizontal: 24 }}>
      <Pop style={{ alignItems: 'center', justifyContent: 'center', height: 320 }}>
        <Animated.View style={{ position: 'absolute', transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
          <Svg width={S} height={S} viewBox="0 0 280 280">
            <Circle cx={140} cy={140} r={132} stroke={c.line} strokeWidth={1.5} fill="none" strokeDasharray="3 9" strokeLinecap="round" />
            <Circle cx={140} cy={8} r={9} fill={c.tints[2]} />
            <Circle cx={272} cy={140} r={6} fill={c.accent} />
            <Circle cx={60} cy={254} r={7} fill={c.tints[1]} />
          </Svg>
        </Animated.View>
        <Animated.View
          style={{
            position: 'absolute',
            width: 200,
            height: 200,
            borderRadius: 100,
            backgroundColor: c.tints[0],
            transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] }) }],
          }}
        />
        <View
          style={{
            width: 112,
            height: 112,
            borderRadius: 56,
            backgroundColor: c.surface,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: c.line,
          }}
        >
          <Icon name="lock" size={44} color={c.accent} stroke={1.8} />
        </View>
      </Pop>

      <Reveal index={2}>
        <Hero a="Tu solicitud" b="está en revisión." />
      </Reveal>

      <Reveal index={3}>
      <View style={{ marginTop: 22, flexDirection: 'row', alignItems: 'flex-start' }}>
        {[
          { label: 'Enviada', state: 'done' as const },
          { label: 'En revisión', state: 'now' as const },
          { label: 'Aprobada', state: 'next' as const },
        ].map((st, i) => (
          <React.Fragment key={st.label}>
            {i > 0 && <View style={{ flex: 1, height: 2, marginTop: 15, backgroundColor: st.state === 'next' ? c.line : c.accent, opacity: st.state === 'next' ? 1 : 0.6 }} />}
            <View style={{ alignItems: 'center', gap: 6, width: 76 }}>
              <Animated.View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: st.state === 'done' ? c.accent : st.state === 'now' ? c.accentSoft : c.surfaceAlt,
                  borderWidth: st.state === 'now' ? 2 : 0,
                  borderColor: c.accent,
                  transform: st.state === 'now' ? [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.08] }) }] : [],
                }}
              >
                {st.state === 'done' && <Icon name="check" size={18} color={c.accentInk} stroke={2.6} />}
                {st.state === 'now' && <Icon name="clock" size={16} color={c.accent} stroke={2.2} />}
              </Animated.View>
              <Txt v="tiny" color={st.state === 'next' ? 'inkFaint' : 'ink'} align="center">
                {st.label}
              </Txt>
            </View>
          </React.Fragment>
        ))}
      </View>
      </Reveal>

      <Reveal index={4}>
      <View
        style={{
          marginTop: 22,
          flexDirection: 'row',
          gap: 14,
          padding: 18,
          borderRadius: R.card,
          backgroundColor: c.warnSoft,
          alignItems: 'flex-start',
        }}
      >
        <Icon name="clock" size={22} color={c.warn} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt v="bodyS">Tu acceso está en revisión por un líder.</Txt>
          <Txt v="small" color="inkSoft">
            Cuando te aprueben, te llegará una notificación y podrás entrar a {app.cong?.name}.
          </Txt>
        </View>
      </View>
      </Reveal>

      <View style={{ flex: 1 }} />
      <Reveal index={5} style={{ gap: 12 }}>
        <Button
          label="Actualizar estado"
          icon="refresh"
          variant="soft"
          onPress={async () => {
            await app.refresh();
            app.showToast({ kind: 'success', message: 'Tu solicitud sigue en revisión. La app se actualiza sola cuando te aprueben.' });
          }}
        />
        <Button label="Salir" variant="ghost" onPress={app.logout} />
      </Reveal>
    </View>
  );
}
