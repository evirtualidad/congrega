import React from 'react';
import { View } from 'react-native';
import { Badge, Button } from './Controls';
import { Card } from './Chrome';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { supabase } from '../lib/supabase';
import { Pack, packLimit, packPrice, requestPack } from '../lib/plans';

/** Paquetes disponibles; el administrador pide el cambio por WhatsApp. */
export function PlanPicker() {
  const { c } = useTheme();
  const app = useApp();
  const [packs, setPacks] = React.useState<Pack[]>([]);
  React.useEffect(() => {
    void supabase
      .from('paquetes')
      .select('clave, nombre, miembros_max, precio_usd')
      .order('orden')
      .then(({ data }) => setPacks(((data as any[]) ?? []).map((p) => ({ ...p, precio_usd: Number(p.precio_usd) }))));
  }, []);
  const cg = app.cong;
  if (!cg?.pack || packs.length === 0) return null;
  const activos = app.members.filter((m) => m.status === 'active').length;
  const fit = packs.find((p) => !p.miembros_max || p.miembros_max >= activos)?.clave;

  return (
    <View style={{ gap: 10 }}>
      <Txt v="h3">Cambiar de paquete</Txt>
      <Txt v="small" color="inkSoft">
        Todos incluyen todas las funciones; cambia solo el tamaño de la congregación. Pagando 6 meses obtienes 1 gratis, y con 12 meses, 2 gratis.
      </Txt>
      {packs.map((p) => {
        const current = p.clave === cg.pack!.key;
        const suggested = !current && p.clave === fit && activos > (cg.pack!.max ?? Infinity);
        return (
          <Card key={p.clave} style={{ gap: 12, padding: 16, borderColor: current ? c.accent : c.line, borderWidth: current ? 1.5 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 42, height: 42, borderRadius: R.ctrl, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={current ? 'check' : 'flame'} size={20} color={c.accent} stroke={2} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt v="h3">{p.nombre}</Txt>
                  {current && <Badge label="Tu paquete" tone="accent" />}
                  {suggested && <Badge label="Recomendado" tone="success" />}
                </View>
                <Txt v="small" color="inkSoft">{packLimit(p)}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt v="h3">{packPrice(p)}</Txt>
                <Txt v="tiny" color="inkSoft">al mes</Txt>
              </View>
            </View>
            {!current && (
              <Button
                label={`Solicitar ${p.nombre} por WhatsApp`}
                icon="send"
                small
                variant={suggested ? 'primary' : 'soft'}
                onPress={() => requestPack(cg.name, cg.code, app.me?.name ?? 'administrador', cg.pack!.name, p)}
              />
            )}
          </Card>
        );
      })}
    </View>
  );
}
