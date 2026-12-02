import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, Field } from '../ui/Controls';
import { Icon } from '../ui/Icon';
import { Reveal } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { useInsets, useKeyboardInset } from '../ui/Chrome';
import { useTheme } from '../theme';
import { useApp } from '../data/store';

/** Se muestra tras entrar con una contraseña temporal: hay que crear una propia para continuar. */
export function ChangePasswordScreen() {
  const { c } = useTheme();
  const { top, bottom } = useInsets();
  const kb = useKeyboardInset();
  const sc = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (kb.inset > 0) setTimeout(() => sc.current?.scrollToEnd({ animated: true }), 120);
  }, [kb.inset]);
  const app = useApp();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (a.length < 8) return setErr('La contraseña debe tener al menos 8 caracteres.');
    if (a !== b) return setErr('Las contraseñas no coinciden.');
    setErr('');
    setBusy(true);
    const r = await app.changePassword(a);
    setBusy(false);
    if (!r.ok) setErr(r.error ?? 'No pudimos cambiar la contraseña. Intenta de nuevo.');
  };

  return (
    <View style={{ flex: 1, paddingBottom: kb.inset }} onLayout={kb.onLayout}>
    <ScrollView
      ref={sc}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: top + 40, paddingBottom: bottom + 24, paddingHorizontal: 24, gap: 22 }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Hero a="Crea tu" b="nueva contraseña." />
      </Reveal>
      <Reveal index={1}>
        <Txt color="inkSoft">Entraste con una contraseña temporal que te dio tu administrador. Elige una propia para seguir.</Txt>
      </Reveal>
      <Reveal index={2}>
        <View style={{ gap: 16 }}>
          <Field label="Nueva contraseña" icon="lock" value={a} onChangeText={setA} placeholder="Mínimo 8 caracteres" secure />
          <Field label="Repite la contraseña" icon="lock" value={b} onChangeText={setB} placeholder="Escríbela otra vez" secure />
          {!!err && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Icon name="x" size={16} color={c.danger} stroke={2.4} />
              <Txt v="small" color="danger" style={{ flex: 1 }}>
                {err}
              </Txt>
            </View>
          )}
        </View>
      </Reveal>
      <Reveal index={3}>
        <Button label={busy ? 'Un momento…' : 'Guardar y continuar'} icon="arrowRight" disabled={busy} onPress={submit} />
      </Reveal>
      <Reveal index={4}>
        <Button label="Cerrar sesión" variant="ghost" onPress={app.logout} />
      </Reveal>
    </ScrollView>
    </View>
  );
}
