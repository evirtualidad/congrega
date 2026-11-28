import React, { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Button } from '../ui/Controls';
import { Reveal } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { useInsets } from '../ui/Chrome';
import { useApp } from '../data/store';

/** WhatsApp de Congrega, donde se activa la suscripción. */
const SOPORTE = '50433952666';

/**
 * Se muestra cuando la congregación no tiene suscripción vigente (la prueba de 14 días o el mes pagado terminó).
 * Nadie entra a la app hasta que se renueve; al renovar, se desbloquea sola en cuanto la app vuelve a comprobar.
 */
export function BlockedScreen() {
  const { top, bottom } = useInsets();
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const cg = app.cong;
  const trial = !!cg?.trial;

  const recheck = async () => {
    if (busy) return;
    setBusy(true);
    await app.refresh();
    setBusy(false);
  };

  const subscribe = () => {
    const text = `Hola, soy administrador de ${cg?.name ?? 'mi congregación'} en Congrega. ${trial ? 'Nuestra prueba terminó' : 'Nuestra suscripción venció'} y quiero activar la suscripción mensual.`;
    void Linking.openURL(`https://wa.me/${SOPORTE}?text=${encodeURIComponent(text)}`);
  };

  return (
    <ScrollView contentContainerStyle={{ paddingTop: top + 48, paddingBottom: bottom + 24, paddingHorizontal: 24, gap: 22 }} showsVerticalScrollIndicator={false}>
      <Reveal index={0}>
        <Hero a={trial ? 'Tu prueba' : 'Tu suscripción'} b={trial ? 'terminó.' : 'venció.'} />
      </Reveal>
      <Reveal index={1}>
        <Txt color="inkSoft">
          {app.isAdmin
            ? `${cg?.name ?? 'Tu congregación'} está bloqueada: nadie puede entrar hasta activar la suscripción mensual. Todo su contenido se conserva y vuelve a estar disponible al activarla.`
            : 'Tu congregación no tiene una suscripción activa. Avisa a tu administrador para que la active; todo el contenido se conserva.'}
        </Txt>
      </Reveal>
      <Reveal index={2}>
        <View style={{ gap: 12 }}>
          {app.isAdmin && <Button label="Activar suscripción por WhatsApp" icon="send" onPress={subscribe} />}
          <Button label={busy ? 'Comprobando…' : 'Ya la activé, volver a comprobar'} variant={app.isAdmin ? 'soft' : 'primary'} icon="refresh" disabled={busy} onPress={recheck} />
          <Button label="Cerrar sesión" variant="ghost" onPress={app.logout} />
        </View>
      </Reveal>
    </ScrollView>
  );
}
