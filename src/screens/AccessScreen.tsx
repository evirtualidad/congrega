import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, View } from 'react-native';
import { Mark, Venn } from '../ui/Art';
import { Button, CodeInput, Field, Segmented } from '../ui/Controls';
import { Icon } from '../ui/Icon';
import { Press, Reveal, smooth, useShake } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { Card, useInsets, useKeyboardInset } from '../ui/Chrome';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { LegalModal } from './LegalModal';
import type { LegalKind } from '../lib/legal';

/** Entre el código y el login la pantalla se desliza: hacia delante entra por la derecha, al volver por la izquierda. */
function Stage({ dir, children }: { dir: number; children: React.ReactNode }) {
  const d = useRef(dir).current;
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [t]);
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: t,
        transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [d * 48, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function AccessScreen() {
  const app = useApp();
  const step = app.joining ? 1 : 0;
  const last = useRef(step);
  const dir = step >= last.current ? 1 : -1;
  useEffect(() => {
    last.current = step;
  }, [step]);
  return (
    <Stage key={step} dir={dir}>
      {step ? <AuthStep /> : <CodeStep />}
    </Stage>
  );
}

function Brand() {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Mark size={34} color={c.accent} light={c.tints[2]} />
      <Txt v="title" style={{ fontSize: 24 }}>
        Congrega
      </Txt>
    </View>
  );
}

function CodeStep() {
  const { c } = useTheme();
  const { top, bottom } = useInsets();
  const kb = useKeyboardInset();
  const sc = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (kb.inset > 0) setTimeout(() => sc.current?.scrollToEnd({ animated: true }), 120); // que el botón quede a la vista
  }, [kb.inset]);
  const app = useApp();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 90000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    const r = await app.checkCode(code);
    setBusy(false);
    if (!r.ok) {
      smooth();
      setErr(r.error ?? '');
    }
  };

  return (
    <View style={{ flex: 1, paddingBottom: kb.inset }} onLayout={kb.onLayout}>
      <ScrollView
        ref={sc}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingTop: top + 12, paddingBottom: bottom + 20, paddingHorizontal: 24 }}
      >
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 380, overflow: 'hidden', pointerEvents: 'none' }}>
          <Reveal index={0} delay={150} from={0} style={{ position: 'absolute', right: -70, top: top - 10 }}>
            <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
              <Venn size={300} colors={[c.tints[0], c.tints[2], c.tints[1]]} />
            </Animated.View>
          </Reveal>
        </View>
        <Reveal index={0} from={-12}>
          <Brand />
        </Reveal>
        <View style={{ height: 150 }} />
        <Reveal index={2}>
          <Hero a="Tu comunidad," b="en un solo lugar." />
        </Reveal>
        <Reveal index={3}>
          <Txt color="inkSoft" style={{ marginTop: 14, maxWidth: 330 }}>
            Escribe el código que te dio tu congregación para entrar a sus comunicados y peticiones.
          </Txt>
        </Reveal>

        <Reveal index={4} style={{ marginTop: 30, gap: 12 }}>
          <Txt v="smallS" color="inkSoft">
            Código de congregación
          </Txt>
          <CodeInput
            value={code}
            error={!!err}
            onChange={(v) => {
              if (err) smooth();
              setCode(v);
              setErr('');
            }}
          />
          {!!err && (
            <Txt v="small" color="danger">
              {err}
            </Txt>
          )}
        </Reveal>

        <View style={{ flex: 1, minHeight: 28 }} />
        <Reveal index={5}>
          <Button label="Continuar" icon="arrowRight" disabled={code.length < 6} onPress={go} />
        </Reveal>
      </ScrollView>
    </View>
  );
}

function AuthStep() {
  const { c } = useTheme();
  const { top, bottom } = useInsets();
  const kb = useKeyboardInset();
  const sc = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (kb.inset > 0) setTimeout(() => sc.current?.scrollToEnd({ animated: true }), 120); // que el botón quede a la vista
  }, [kb.inset]);
  const app = useApp();
  const cong = app.joining!;
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [legal, setLegal] = useState<LegalKind | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const { x, shake } = useShake();

  const fail = (m: string) => {
    smooth();
    setErr(m);
    shake();
  };
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    const r = mode === 'login' ? await app.login(phone, pass) : await app.register(name, phone, pass);
    setBusy(false);
    if (!r.ok) fail(r.error ?? '');
  };
  return (
    <View style={{ flex: 1, paddingBottom: kb.inset }} onLayout={kb.onLayout}>
      <ScrollView
        ref={sc}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 28, paddingHorizontal: 24, gap: 22 }}
      >
        <Reveal index={0} from={-12} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Brand />
          <Press onPress={app.leaveCode} accessibilityRole="button" accessibilityLabel="Cambiar código" style={{ padding: 8 }}>
            <Txt v="smallS" color="accent">
              Cambiar código
            </Txt>
          </Press>
        </Reveal>

        <Reveal index={1}>
          <Card tint={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: R.tile }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Mark size={30} color={c.accent} light={c.tints[2]} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="h3">{cong.name}</Txt>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
                <Icon name="badge" size={14} color={c.accent} />
                <Txt v="small" color="inkSoft">
                  {cong.city}
                </Txt>
              </View>
            </View>
          </Card>
        </Reveal>

        <Reveal key={mode} index={2} from={14}>
          {mode === 'login' ? <Hero a="Qué bueno" b="verte de nuevo." /> : <Hero a="Únete a" b="tu comunidad." />}
        </Reveal>

        <Reveal index={3}>
          <Segmented
            value={mode}
            onChange={(m) => {
              smooth();
              setMode(m);
              setErr('');
            }}
            options={[
              { key: 'login', label: 'Ingresar' },
              { key: 'signup', label: 'Registrarse' },
            ]}
          />
        </Reveal>

        <Reveal index={4}>
          <Animated.View style={{ gap: 16, transform: [{ translateX: x }] }}>
            {mode === 'signup' && (
              <Reveal index={0} from={10}>
                <Field label="Nombre completo" icon="user" value={name} onChangeText={setName} placeholder="Ej. María Fernanda López" />
              </Reveal>
            )}
            <Field label="Teléfono" icon="phone" value={phone} onChangeText={setPhone} placeholder="Tu número de celular" keyboardType="phone-pad" />
            <Field label="Contraseña" icon="lock" value={pass} onChangeText={setPass} placeholder={mode === 'signup' ? 'Mínimo 8 caracteres' : 'Tu contraseña'} secure />
            {!!err && (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <Icon name="x" size={16} color={c.danger} stroke={2.4} />
                <Txt v="small" color="danger" style={{ flex: 1 }}>
                  {err}
                </Txt>
              </View>
            )}
          </Animated.View>
        </Reveal>

        <Reveal index={5}>
          <Button label={busy ? 'Un momento…' : mode === 'login' ? 'Ingresar' : 'Enviar solicitud'} icon={mode === 'login' ? 'arrowRight' : 'send'} disabled={busy} onPress={submit} />
        </Reveal>

        {mode === 'signup' && (
          <Reveal index={0} from={10}>
            <Txt v="small" color="inkFaint" align="center">
              Un líder de tu congregación revisará tu solicitud antes de darte acceso.
            </Txt>
            <Txt v="small" color="inkFaint" align="center" style={{ marginTop: 10 }}>
              Al enviar tu solicitud aceptas:
            </Txt>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              <Press onPress={() => setLegal('terms')} accessibilityRole="link" accessibilityLabel="Leer los términos de uso" style={{ paddingVertical: 8, paddingHorizontal: 8 }}>
                <Txt v="smallS" color="accent">
                  Términos de uso
                </Txt>
              </Press>
              <Press onPress={() => setLegal('privacy')} accessibilityRole="link" accessibilityLabel="Leer la política de privacidad" style={{ paddingVertical: 8, paddingHorizontal: 8 }}>
                <Txt v="smallS" color="accent">
                  Política de privacidad
                </Txt>
              </Press>
            </View>
          </Reveal>
        )}
        <LegalModal kind={legal} onClose={() => setLegal(null)} />

      </ScrollView>
    </View>
  );
}
