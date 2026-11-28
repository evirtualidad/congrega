import React from 'react';
import { View } from 'react-native';
import { Badge, Button } from './Controls';
import { Card } from './Chrome';
import { Icon } from './Icon';
import { Txt } from './Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { supabase } from '../lib/supabase';
import { PERIODS, Pack, Period, packLimit, packPrice, periodTotal, requestPack } from '../lib/plans';
import { Press } from './Motion';

/** Paquetes disponibles; el administrador pide el cambio por WhatsApp. */
export function PlanPicker() {
  const { c } = useTheme();
  const app = useApp();
  const [packs, setPacks] = React.useState<Pack[]>([]);
  const [per, setPer] = React.useState<Period>(1);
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
        Todos incluyen todas las funciones; cambia solo el tamaño de la congregación. Pagando por adelantado ahorras: 6 meses = 1 gratis, 12 meses = 2 gratis.
      </Txt>
      <View style={{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: R.pill, padding: 4 }}>
        {PERIODS.map((x) => {
          const on = x.m === per;
          return (
            <Press key={x.m} onPress={() => setPer(x.m)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={x.label} scaleTo={0.97}
              style={{ flex: 1, paddingVertical: 8, borderRadius: R.pill, alignItems: 'center', backgroundColor: on ? c.surface : 'transparent' }}>
              <Txt v="smallS" color={on ? 'ink' : 'inkSoft'}>{x.label}</Txt>
              {!!x.note && <Txt v="tiny" color="success">{x.note}</Txt>}
            </Press>
          );
        })}
      </View>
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
                <Txt v="h3">{per === 1 ? packPrice(p) : `${p.miembros_max ? '' : 'Desde '}US$ ${periodTotal(p, per)}`}</Txt>
                <Txt v="tiny" color="inkSoft">{per === 1 ? 'al mes' : `por ${per} meses`}</Txt>
              </View>
            </View>
            {!current && (
              <Button
                label={`Solicitar ${p.nombre} por WhatsApp`}
                icon="send"
                small
                variant={suggested ? 'primary' : 'soft'}
                onPress={() => requestPack(cg.name, cg.code, app.me?.name ?? 'administrador', cg.pack!.name, p, per)}
              />
            )}
          </Card>
        );
      })}
    </View>
  );
}
