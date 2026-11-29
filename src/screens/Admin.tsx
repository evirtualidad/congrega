import React from 'react';
import { Animated, View } from 'react-native';
import { Badge, Button, IconButton } from '../ui/Controls';
import { copyCode, inviteWhatsApp } from '../lib/invite';
import { Card, TAB_SPACE, useBarColor, useInsets } from '../ui/Chrome';
import { Icon, IconName } from '../ui/Icon';
import { Press, Reveal, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { QuickTile, TileGrid } from '../ui/Tiles';
import { PlanPicker } from '../ui/PlanPicker';

export function AdminScreen({ onBack, goReview, goMembers, goGroups }: { onBack: () => void; goReview: () => void; goMembers: () => void; goGroups: () => void }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const barColor = useBarColor();
  const app = useApp();
  const fx = useScrollFx();
  const activos = app.members.filter((m) => m.status === 'active').length;
  const sobrepasa = !!app.cong?.pack?.max && activos > app.cong.pack.max;
  const pending = app.pendingUsers.length + app.drafts.length + app.prayersPending.length + app.reportCount;
  const nGroups = app.groups.length;

  return (
    <Animated.ScrollView
      onScroll={fx.onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 16 }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Animated.View style={[{ gap: 12 }, fx.hero]}>
          <View style={{ flexDirection: 'row' }}>
            <IconButton icon="chevronLeft" label="Volver a Perfil" size={42} onPress={onBack} />
          </View>
          <Hero a="Administrar" b="tu congregación" />
          <Txt color="inkSoft">{app.isAdmin ? 'Aprobaciones, miembros, grupos y cargos en un solo lugar.' : 'Aprobaciones y código de invitación. Tus grupos están en Comunidad.'}</Txt>
        </Animated.View>
      </Reveal>

      {app.isAdmin && app.cong?.pack && (
        <Reveal index={1}>
          <View style={{ borderRadius: R.tile, backgroundColor: barColor, padding: 20, gap: 14, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -36, top: -36, width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.06)' }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Txt v="tiny" style={{ color: 'rgba(255,255,255,0.65)' }}>
                  Tu paquete
                </Txt>
                <Txt v="title" style={{ fontSize: 30, lineHeight: 36, color: '#FFFFFF' }}>
                  {app.cong.pack.name}
                </Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Txt v="h3" style={{ color: '#FFD23F' }}>
                  US$ {app.cong.pack.price}
                </Txt>
                <Txt v="tiny" style={{ color: 'rgba(255,255,255,0.65)' }}>
                  {app.cong.trial ? 'en prueba' : 'al mes'}
                </Txt>
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Txt v="smallS" style={{ color: '#FFFFFF' }}>
                  Miembros activos
                </Txt>
                <Txt v="smallS" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  {activos} de {app.cong.pack.max ?? '∞'}
                </Txt>
              </View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                <View style={{ width: `${app.cong.pack.max ? Math.min(100, Math.round((activos / app.cong.pack.max) * 100)) : 12}%`, height: '100%', borderRadius: 5, backgroundColor: sobrepasa ? c.danger : '#FFD23F' }} />
              </View>
            </View>
            {sobrepasa && (
              <Txt v="small" style={{ color: '#FFB4C0' }}>
                Superas el límite de {app.cong.pack.name}. Nada se bloquea; para el siguiente pago te conviene un paquete mayor.
              </Txt>
            )}
          </View>
        </Reveal>
      )}

      <Reveal index={2}>
        <TileGrid>
          <QuickTile icon="shield" title="Aprobación" hint="Accesos, borradores, peticiones" badge={pending} tint={0} onPress={goReview} />
          {app.isAdmin && <QuickTile icon="users" title="Miembros" hint={`${activos} activos`} tint={4} onPress={goMembers} />}
          {app.isAdmin && <QuickTile icon="badge" title="Grupos y cargos" hint={nGroups === 0 ? 'Crea el primero' : nGroups === 1 ? '1 grupo' : `${nGroups} grupos`} tint={1} onPress={goGroups} />}
        </TileGrid>
      </Reveal>

      <Reveal index={4}>
        <Card tint={0} style={{ borderRadius: R.tile, gap: 14 }}>
          <View>
            <Txt v="tiny" color="inkSoft">
              Código de invitación
            </Txt>
            <Txt v="title" style={{ letterSpacing: 4 }}>
              {app.cong?.code}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button label="Invitar por WhatsApp" icon="send" small onPress={() => app.cong && inviteWhatsApp(app.cong.name, app.cong.code)} />
            </View>
            <Button label="Copiar" icon="copy" variant="soft" small onPress={() => app.cong && void copyCode(app.cong.code).then(() => app.showToast({ kind: 'success', message: 'Código copiado.' }))} />
          </View>
        </Card>
      </Reveal>

      {app.isAdmin && (
        <Reveal index={6}>
          <PlanPicker />
        </Reveal>
      )}
    </Animated.ScrollView>
  );
}
