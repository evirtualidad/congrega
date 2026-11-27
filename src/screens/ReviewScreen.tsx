import React, { useState } from 'react';
import { Animated, View } from 'react-native';
import { Gallery } from '../ui/Art';
import { Avatar } from '../ui/Cards';
import { Badge, Button, IconButton, Segmented } from '../ui/Controls';
import { Card, TAB_SPACE, useInsets } from '../ui/Chrome';
import { Icon } from '../ui/Icon';
import { Pop, Reveal, smooth, useScrollFx } from '../ui/Motion';
import { Hero, Txt } from '../ui/Txt';
import { R, useTheme } from '../theme';
import { useApp } from '../data/store';
import { timeAgo } from '../data/format';
import { REPORT_REASONS } from '../data/types';
import type { Role, User } from '../data/types';

export function ReviewScreen({ onBack }: { onBack?: () => void }) {
  const { top } = useInsets();
  const app = useApp();
  const fx = useScrollFx();
  const [tab, setTab] = useState<'members' | 'content' | 'reports'>('members');
  const contentCount = app.drafts.length + app.prayersPending.length;

  return (
    <Animated.ScrollView
      onScroll={fx.onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: top + 14, paddingBottom: TAB_SPACE + 40, paddingHorizontal: 20, gap: 18 }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Animated.View style={[{ gap: 12 }, fx.hero]}>
          {onBack && (
            <View style={{ flexDirection: 'row' }}>
              <IconButton icon="chevronLeft" label="Volver a Perfil" size={42} onPress={onBack} />
            </View>
          )}
          <Hero a="Centro de" b="aprobación" />
          <Txt color="inkSoft">Cada aceptación o aprobación envía una notificación a quien corresponde.</Txt>
        </Animated.View>
      </Reveal>

      <Reveal index={1}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { key: 'members', label: 'Accesos', count: app.pendingUsers.length },
            { key: 'content', label: 'Contenido', count: contentCount },
            { key: 'reports', label: 'Reportes', count: app.reportCount },
          ]}
        />
      </Reveal>

      {tab === 'members' && (
        <>
          {app.pendingUsers.length === 0 && <Empty key="e-m" text="No hay solicitudes de acceso por revisar." />}
          {app.pendingUsers.map((u, i) => (
            <Reveal key={`m-${u.id}`} index={i + 2} from={26}>
              <PendingUser u={u} />
            </Reveal>
          ))}
        </>
      )}

      {tab === 'reports' && <Reports />}

      {tab === 'content' && (
        <>
          {contentCount === 0 && <Empty key="e-c" text="No hay comunicados ni peticiones esperando revisión." />}

          {app.drafts.length > 0 && <Txt v="h3">Borradores de comunicados</Txt>}
          {app.drafts.map((d, i) => {
            const author = app.authorOf(d.authorId);
            return (
              <Reveal key={`d-${d.id}`} index={i + 2} from={26}>
                <Card style={{ gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Avatar name={author?.name ?? '?'} size={34} />
                    <Txt v="smallS" style={{ flex: 1 }}>
                      {author?.name}
                    </Txt>
                    <Badge label="Borrador" tone="accent" icon="edit" />
                  </View>
                  <View style={{ gap: 4 }}>
                    <Txt v="h3">{d.title}</Txt>
                    <Txt color="inkSoft" numberOfLines={3}>
                      {d.body}
                    </Txt>
                  </View>
                  {d.images.length > 0 && <Gallery images={d.images} height={120} onOpen={(i) => app.openViewer(d.images, i)} />}
                  <View style={{ flexDirection: 'row' }}>
                    <Badge label={d.durationDays == null ? 'Permanente' : `Dura ${d.durationDays} ${d.durationDays === 1 ? 'día' : 'días'} al publicarse`} tone="neutral" icon={d.durationDays == null ? 'infinity' : 'clock'} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button label="Editar" variant="ghost" small icon="edit" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => app.openSheet('announcement', d.id)} />
                    <Button
                      label="Descartar"
                      variant="ghost"
                      small
                      style={{ flex: 1, paddingHorizontal: 10 }}
                      onPress={() => {
                        smooth();
                        app.discardDraft(d.id);
                      }}
                    />
                    <Button
                      label="Publicar"
                      variant="success"
                      small
                      icon="check"
                      style={{ flex: 1, paddingHorizontal: 10 }}
                      onPress={async () => {
                        const r = await app.publishDraft(d.id);
                        if (!r.ok) app.showToast({ kind: 'error', message: r.error ?? '' });
                      }}
                    />
                  </View>
                </Card>
              </Reveal>
            );
          })}

          {app.prayersPending.length > 0 && <Txt v="h3">Peticiones de oración</Txt>}
          {app.prayersPending.map((p, i) => {
            const author = app.authorOf(p.authorId);
            return (
              <Reveal key={`p-${p.id}`} index={i + 3} from={26}>
                <Card tint={2} style={{ gap: 12, borderRadius: R.tile }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Badge label={p.anonymous ? 'Se publicará como anónima' : 'Se publicará con su nombre'} tone="neutral" icon={p.anonymous ? 'eyeOff' : 'user'} />
                    <Badge label={`${p.durationDays} días`} tone="neutral" icon="clock" />
                  </View>
                  <View style={{ gap: 4 }}>
                    <Txt v="h3">{p.title}</Txt>
                    <Txt color="inkSoft">{p.body}</Txt>
                  </View>
                  <Txt v="tiny" color="inkSoft">
                    Enviada por {author?.name} {timeAgo(p.createdAt)}
                  </Txt>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {app.canEditPrayer(p) && <Button label="Editar" variant="ghost" small icon="edit" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => app.openSheet('prayer', p.id)} />}
                    <Button
                      label="Rechazar"
                      variant="danger"
                      small
                      style={{ flex: 1, paddingHorizontal: 10 }}
                      onPress={() => {
                        smooth();
                        app.moderatePrayer(p.id, false);
                      }}
                    />
                    <Button
                      label="Aprobar"
                      variant="success"
                      small
                      icon="check"
                      style={{ flex: 1, paddingHorizontal: 10 }}
                      onPress={() => {
                        smooth();
                        app.moderatePrayer(p.id, true);
                      }}
                    />
                  </View>
                </Card>
              </Reveal>
            );
          })}
        </>
      )}
    </Animated.ScrollView>
  );
}

function Reports() {
  const app = useApp();
  const { c } = useTheme();
  // Un contenido puede tener varios reportes: se agrupan y atender uno atiende todos.
  const groups = new Map<string, { id: string; kind: 'announcement' | 'prayer'; contentId: string; reasons: string[] }>();
  for (const r of app.reports) {
    const k = `${r.kind}:${r.contentId}`;
    const g = groups.get(k) ?? { id: r.id, kind: r.kind, contentId: r.contentId, reasons: [] };
    g.reasons.push(REPORT_REASONS.find((x) => x.key === r.reason)?.label ?? 'Otro motivo');
    groups.set(k, g);
  }
  const items = [...groups.values()]
    .map((g) => ({ g, ann: g.kind === 'announcement' ? app.findAnnouncement(g.contentId) : undefined, pr: g.kind === 'prayer' ? app.findPrayer(g.contentId) : undefined }))
    .filter((x) => (x.ann && !x.ann.deleted) || (x.pr && !x.pr.deleted));

  if (!items.length) return <Empty text="No hay contenido reportado por los miembros." />;
  return (
    <>
      {items.map(({ g, ann, pr }, i) => {
        const title = ann?.title ?? pr?.title ?? '';
        const body = ann?.body ?? pr?.body ?? '';
        const authorId = ann?.authorId ?? pr?.authorId ?? '';
        const author = authorId ? app.authorOf(authorId) : undefined;
        const uniq = [...new Set(g.reasons)];
        return (
          <Reveal key={g.id} index={i + 2} from={26}>
            <Card style={{ gap: 12, borderColor: c.danger }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Badge label={`${g.reasons.length} ${g.reasons.length === 1 ? 'reporte' : 'reportes'}`} tone="neutral" icon="flag" />
                <Badge label={g.kind === 'announcement' ? 'Comunicado' : 'Petición'} tone="neutral" />
              </View>
              <View style={{ gap: 4 }}>
                <Txt v="h3">{title}</Txt>
                <Txt color="inkSoft" numberOfLines={4}>
                  {body}
                </Txt>
              </View>
              <Txt v="tiny" color="inkSoft">
                Motivo: {uniq.join(', ')}
                {author ? ` · Publicado por ${author.name}` : pr?.anonymous ? ' · Petición anónima' : ''}
              </Txt>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  label="Descartar"
                  variant="ghost"
                  small
                  style={{ flex: 1, paddingHorizontal: 10 }}
                  onPress={() => {
                    smooth();
                    app.resolveReport(g.id, false);
                  }}
                />
                <Button
                  label="Quitar contenido"
                  variant="danger"
                  small
                  icon="trash"
                  style={{ flex: 1, paddingHorizontal: 10 }}
                  onPress={() =>
                    app.askConfirm({
                      title: '¿Quitar este contenido?',
                      message: 'Dejará de mostrarse para toda la congregación. No se puede deshacer.',
                      confirmLabel: 'Quitar',
                      danger: true,
                      onConfirm: () => {
                        smooth();
                        app.resolveReport(g.id, true);
                      },
                    })
                  }
                />
              </View>
            </Card>
          </Reveal>
        );
      })}
    </>
  );
}

function PendingUser({ u }: { u: User }) {
  const app = useApp();
  const [role, setRole] = useState<Role>('member');
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={u.name} size={48} />
        <View style={{ flex: 1 }}>
          <Txt v="h3">{u.name}</Txt>
          <Txt v="small" color="inkSoft">
            {u.phone}
          </Txt>
        </View>
        <Txt v="tiny" color="inkFaint">
          {timeAgo(u.createdAt)}
        </Txt>
      </View>

      {app.isAdmin && (
        <View style={{ gap: 8 }}>
          <Txt v="smallS" color="inkSoft">
            Aceptar como
          </Txt>
          <Segmented
            small
            value={role}
            onChange={setRole}
            options={[
              { key: 'member', label: 'Miembro' },
              { key: 'leader', label: 'Líder' },
            ]}
          />
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label="Rechazar"
          variant="danger"
          small
          style={{ flex: 1 }}
          onPress={() => {
            smooth();
            app.rejectUser(u.id);
          }}
        />
        <Button
          label="Aceptar"
          variant="success"
          small
          icon="check"
          style={{ flex: 1 }}
          onPress={async () => {
            const r = await app.approveUser(u.id, role);
            if (!r.ok) app.showToast({ kind: 'error', message: r.error ?? '' });
          }}
        />
      </View>
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 14, paddingVertical: 48 }}>
      <Pop>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={38} color={c.success} stroke={2.2} />
        </View>
      </Pop>
      <Reveal index={1}>
        <Txt v="h3" align="center">
          Todo al día
        </Txt>
      </Reveal>
      <Reveal index={2}>
        <Txt color="inkSoft" align="center" style={{ maxWidth: 260 }}>
          {text}
        </Txt>
      </Reveal>
    </View>
  );
}
