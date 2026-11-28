import React, { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { Avatar } from '../ui/Cards';
import { Badge, Button, IconButton, SectionLabel, Segmented } from '../ui/Controls';
import { Card, Fab, TAB_SPACE, useInsets } from '../ui/Chrome';
import { EmptyState, usePullRefresh } from '../ui/States';
import { Icon } from '../ui/Icon';
import { Press, Reveal, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { ROLE_LABEL } from '../data/types';
import type { Group } from '../data/types';
import { AnnouncementCard } from './FeedScreen';
import { EventCard, WeeklyCard } from './EventsScreen';

const membersText = (n: number) => (n === 1 ? '1 integrante' : `${n} integrantes`);

/** Cuadro de color con las iniciales del grupo. */
export function GroupTile({ g, size = 52 }: { g: Group; size?: number }) {
  const { c } = useTheme();
  const initials = g.name
    .split(' ')
    .filter((w) => w.length > 2 || g.name.split(' ').length === 1)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: c.tints[g.color % c.tints.length], alignItems: 'center', justifyContent: 'center' }}>
      <Txt v="h3" style={{ fontSize: size * 0.36, lineHeight: size * 0.44 }}>
        {initials || '·'}
      </Txt>
    </View>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <Card style={{ gap: 6 }}>
      <Txt v="h3">{title}</Txt>
      <Txt color="inkSoft">{text}</Txt>
    </Card>
  );
}

/** Lista de grupos y ministerios: cada quien ve los suyos; el administrador ve todos y los crea. */
export function GroupsScreen({ onBack, onOpen, switcher }: { onBack?: () => void; onOpen: (id: string) => void; switcher?: React.ReactNode }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const pull = usePullRefresh();

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        refreshControl={pull}
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 90, paddingHorizontal: 20, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {switcher}
        <Reveal index={0}>
          <Animated.View style={[{ gap: 12 }, fx.hero]}>
            {onBack && (
              <View style={{ flexDirection: 'row' }}>
                <IconButton icon="chevronLeft" label="Volver" size={42} onPress={onBack} />
              </View>
            )}
            <Hero a="Grupos y" b="ministerios" />
            <Txt color="inkSoft">
              {app.isAdmin
                ? 'Crea grupos, nombra a sus líderes y asigna integrantes. Lo que se publica en un grupo solo lo ven sus integrantes.'
                : 'Los grupos a los que perteneces. Sus comunicados y eventos solo los ven sus integrantes.'}
            </Txt>
          </Animated.View>
        </Reveal>

        {app.groups.length === 0 && (
          <Reveal index={1}>
            <EmptyState
              icon="users"
              tint={4}
              title={app.isAdmin ? 'Aún no hay grupos' : 'Todavía no estás en ningún grupo'}
              text={app.isAdmin ? 'Crea el primero: jóvenes, alabanza, células… Lo que se publica en un grupo solo lo ven sus integrantes.' : 'El administrador o el líder de un grupo te agrega cuando corresponda.'}
              actionLabel={app.isAdmin ? 'Nuevo grupo' : undefined}
              onAction={app.isAdmin ? () => app.openSheet('group') : undefined}
            />
          </Reveal>
        )}

        {app.groups.map((g, i) => {
          const leaders = g.members.filter((m) => m.leader).map((m) => app.findUser(m.userId)?.name.split(' ')[0]).filter(Boolean);
          return (
            <Reveal key={g.id} index={i + 1} from={26}>
              <Press onPress={() => onOpen(g.id)} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={`Abrir grupo ${g.name}`}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <GroupTile g={g} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt v="h3" numberOfLines={1}>
                      {g.name}
                    </Txt>
                    {!!g.description && (
                      <Txt v="small" color="inkSoft" numberOfLines={2}>
                        {g.description}
                      </Txt>
                    )}
                    <Txt v="tiny" color="inkFaint">
                      {membersText(g.members.length)}
                      {leaders.length ? ` · Líder: ${leaders.join(', ')}` : ''}
                    </Txt>
                  </View>
                  <Icon name="chevronRight" size={18} color={c.inkFaint} />
                </Card>
              </Press>
            </Reveal>
          );
        })}
      </Animated.ScrollView>
      {app.isAdmin && <Fab label="Nuevo grupo" onPress={() => app.openSheet('group')} />}
    </View>
  );
}

type GTab = 'ann' | 'events' | 'people';

/** Un grupo: sus comunicados, sus eventos y quiénes lo integran. */
export function GroupScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { c } = useTheme();
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const [tab, setTab] = useState<GTab>('ann');
  const g = app.findGroup(id);

  // Si el grupo ya no existe (lo eliminaron o te sacaron), vuelve a la lista.
  useEffect(() => {
    if (!g) onBack();
  }, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;

  const lead = app.canLeadGroup(g);
  const anns = app.published.filter((a) => a.groupId === id);
  const weekly = app.eventsWeekly.filter((w) => w.groupId === id);
  const events = app.eventsUpcoming.filter((e) => e.groupId === id);
  const people = [...g.members].sort((a, b) => Number(b.leader) - Number(a.leader) || (app.findUser(a.userId)?.name ?? '').localeCompare(app.findUser(b.userId)?.name ?? '', 'es'));

  const adminMenu = () =>
    app.openMenu({
      title: g.name,
      items: [
        { label: 'Editar grupo', icon: 'edit', onPress: () => app.openSheet('group', g.id) },
        {
          label: 'Eliminar grupo',
          icon: 'trash',
          danger: true,
          onPress: () =>
            app.askConfirm({
              title: '¿Eliminar este grupo?',
              message: 'Se eliminan también sus comunicados, eventos y horarios. Los integrantes dejan de verlos. No se puede deshacer.',
              confirmLabel: 'Eliminar grupo',
              danger: true,
              onConfirm: () => {
                app.deleteGroup(g.id);
                onBack();
              },
            }),
        },
      ],
    });

  const newEventMenu = () =>
    app.openMenu({
      title: 'Nuevo en este grupo',
      items: [
        { label: 'Evento con fecha', icon: 'calendar', onPress: () => app.openSheet('event', undefined, g.id) },
        { label: 'Horario fijo semanal', icon: 'repeat', onPress: () => app.openSheet('weekly', undefined, g.id) },
      ],
    });

  const personMenu = (userId: string, leader: boolean) => {
    const u = app.findUser(userId);
    const items = [
      ...(lead ? [{ label: 'Asignar cargos', icon: 'badge', onPress: () => app.openSheet('memberRoles', userId, g.id) }] : []),
      ...(app.isAdmin && (u?.role === 'leader' || u?.role === 'admin')
        ? [{ label: leader ? 'Quitar como líder del grupo' : 'Nombrar líder del grupo', icon: 'badge', onPress: () => app.setGroupLeader(g.id, userId, !leader) }]
        : []),
      ...(!leader || app.isAdmin
        ? [
            {
              label: 'Quitar del grupo',
              icon: 'trash',
              danger: true,
              onPress: () =>
                app.askConfirm({
                  title: `¿Quitar a ${u?.name ?? 'esta persona'}?`,
                  message: 'Dejará de ver el contenido del grupo.',
                  confirmLabel: 'Quitar',
                  danger: true,
                  onConfirm: () => app.removeFromGroup(g.id, userId),
                }),
            },
          ]
        : []),
    ];
    if (items.length) app.openMenu({ title: u?.name, items });
  };

  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        onScroll={fx.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 90, paddingHorizontal: 20, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <Reveal index={0}>
          <Animated.View style={[{ gap: 12 }, fx.hero]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <IconButton icon="chevronLeft" label="Volver a los grupos" size={42} onPress={onBack} />
              {app.isAdmin && <IconButton icon="more" label="Opciones del grupo" size={42} onPress={adminMenu} />}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <GroupTile g={g} size={60} />
              <View style={{ flex: 1 }}>
                <Txt v="hero" numberOfLines={2} style={{ fontSize: 30, lineHeight: 36 }}>
                  {g.name}
                </Txt>
                <Txt v="small" color="inkSoft">
                  {membersText(g.members.length)}
                </Txt>
              </View>
            </View>
            {!!g.description && <Txt color="inkSoft">{g.description}</Txt>}
          </Animated.View>
        </Reveal>

        <Reveal index={1}>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { key: 'ann', label: 'Avisos', count: anns.length },
              { key: 'events', label: 'Eventos', count: events.length + weekly.length },
              { key: 'people', label: 'Integrantes', count: g.members.length },
            ]}
          />
        </Reveal>

        {tab === 'ann' && (
          <>
            {anns.length === 0 && <Empty title="Sin comunicados" text={lead ? 'Toca "Nuevo comunicado": solo lo verán los integrantes del grupo.' : 'Cuando el líder publique algo para el grupo, lo verás aquí.'} />}
            {anns.map((a) => (
              <AnnouncementCard key={a.id} a={a} />
            ))}
          </>
        )}

        {tab === 'events' && (
          <>
            {events.length + weekly.length === 0 && <Empty title="Sin eventos" text={lead ? 'Toca "Nuevo evento" para agendar una reunión o un horario fijo del grupo.' : 'Aquí verás las reuniones y horarios del grupo.'} />}
            {weekly.length > 0 && <SectionLabel icon="repeat" label="Horarios fijos" />}
            {weekly.map((w, i) => (
              <WeeklyCard key={w.id} w={w} tint={i % c.tints.length} />
            ))}
            {events.length > 0 && <SectionLabel icon="calendar" label="Próximos" />}
            {events.map((e, i) => (
              <EventCard key={e.id} e={e} tint={i % c.tints.length} past={false} />
            ))}
          </>
        )}

        {tab === 'people' && (
          <>
            {lead && <Button label="Agregar integrantes" icon="plus" onPress={() => app.openSheet('groupMembers', g.id)} />}
            {lead && <Button label={g.roles.length ? `Cargos del grupo (${g.roles.length})` : 'Crear cargos (baterista, sonido…)'} icon="badge" variant="soft" onPress={() => app.openSheet('groupRoles', g.id)} />}
            {people.length === 0 && <Empty title="Sin integrantes" text={lead ? 'Agrega a las personas de tu congregación que forman parte de este grupo.' : 'Todavía no hay integrantes.'} />}
            {people.map((m) => {
              const u = app.findUser(m.userId);
              if (!u) return null;
              const canAct = lead;
              return (
                <Card key={m.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                  <Avatar name={u.name} size={42} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyS" numberOfLines={1} style={{ fontFamily: 'Figtree_700Bold' }}>
                      {u.name}
                    </Txt>
                    <Txt v="tiny" color="inkFaint">
                      {ROLE_LABEL[u.role]}
                    </Txt>
                    {m.roleIds.length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {m.roleIds.map((rid) => g.roles.find((r) => r.id === rid)).filter((r): r is NonNullable<typeof r> => !!r).map((r) => (
                          <View key={r.id} style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: c.accentSoft }}>
                            <Txt v="tiny" style={{ color: c.accent, fontFamily: 'Figtree_700Bold' }}>
                              {r.name}
                            </Txt>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                  {m.leader && <Badge label="Líder" tone="accent" icon="badge" />}
                  {canAct && <IconButton icon="more" label={`Opciones de ${u.name}`} size={34} onPress={() => personMenu(m.userId, m.leader)} />}
                </Card>
              );
            })}
          </>
        )}
      </Animated.ScrollView>

      {lead && tab === 'ann' && <Fab label="Nuevo comunicado" onPress={() => app.openSheet('announcement', undefined, g.id)} />}
      {lead && tab === 'events' && <Fab label="Nuevo evento" onPress={newEventMenu} />}
    </View>
  );
}
