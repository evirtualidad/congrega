import { useApp } from '../data/store';
import type { Announcement, CalEvent, Prayer, WeeklyEvent } from '../data/types';
import { REPORT_REASONS } from '../data/types';
import { smooth } from '../ui/Motion';

type App = ReturnType<typeof useApp>;

/** Opciones para quien ve contenido ajeno: reportarlo y, si se sabe quién lo escribió, bloquear a su autor. */
function otherItems(app: App, kind: 'announcement' | 'prayer', id: string, authorId: string) {
  const author = authorId ? app.authorOf(authorId) : undefined;
  const items = [
    {
      label: 'Reportar',
      icon: 'flag',
      onPress: () =>
        app.openMenu({
          title: '¿Por qué lo reportas?',
          items: REPORT_REASONS.map((r) => ({
            label: r.label,
            icon: 'flag',
            onPress: () => {
              void app.reportContent(kind, id, r.key).then((x) => {
                if (!x.ok) app.showToast({ kind: 'error', message: x.error ?? '' });
              });
            },
          })),
        }),
    },
  ];
  if (author && author.id !== app.me?.id) {
    const first = author.name.split(' ')[0];
    items.push({
      label: `Bloquear a ${first}`,
      icon: 'ban',
      onPress: () =>
        app.askConfirm({
          title: `¿Bloquear a ${author.name}?`,
          message: 'Dejarás de ver sus comunicados y peticiones. Puedes desbloquearlo después desde Perfil.',
          confirmLabel: 'Bloquear',
          danger: true,
          onConfirm: () => {
            smooth();
            void app.blockUser(author.id);
          },
        }),
    });
  }
  return items.map((it, i) => ({ ...it, danger: i > 0 || undefined }));
}

/** Devuelve la función que abre el menú ⋯ de un comunicado (o null si no hay nada permitido). */
export function useAnnMenu(a: Announcement) {
  const app = useApp();
  const pin =
    app.isAdmin && a.status === 'published'
      ? [{ label: a.pinnedAt != null ? 'Quitar fijado' : 'Fijar arriba', icon: 'pin', onPress: () => app.togglePin('announcement', a.id) }]
      : [];
  const manage = app.canManageAnn(a)
    ? [
        ...pin,
        { label: 'Editar', icon: 'edit', onPress: () => app.openSheet('announcement', a.id) },
        {
          label: 'Eliminar',
          icon: 'trash',
          danger: true,
          onPress: () =>
            app.askConfirm({
              title: '¿Eliminar este comunicado?',
              message: 'Se quitará para todos los miembros. No se puede deshacer.',
              confirmLabel: 'Eliminar',
              danger: true,
              onConfirm: () => {
                smooth();
                app.deleteAnnouncement(a.id);
              },
            }),
        },
      ]
    : [];
  const mine = a.authorId === app.me?.id;
  const items = [...manage, ...(mine ? [] : otherItems(app, 'announcement', a.id, a.authorId))];
  if (!items.length) return null;
  return () => app.openMenu({ title: 'Comunicado', items });
}

export function usePrayerMenu(p: Prayer) {
  const app = useApp();
  const canEdit = app.canEditPrayer(p);
  const canDel = app.canDeletePrayer(p);
  const manage = [
    ...(app.isAdmin && p.status === 'approved'
      ? [{ label: p.pinnedAt != null ? 'Quitar fijado' : 'Fijar arriba', icon: 'pin', onPress: () => app.togglePin('prayer', p.id) }]
      : []),
    ...(canEdit ? [{ label: 'Editar', icon: 'edit', onPress: () => app.openSheet('prayer', p.id) }] : []),
    ...(canDel
      ? [
          {
            label: 'Eliminar',
            icon: 'trash',
            danger: true,
            onPress: () =>
              app.askConfirm({
                title: '¿Eliminar esta petición?',
                message: 'Dejará de mostrarse en la lista de oración. No se puede deshacer.',
                confirmLabel: 'Eliminar',
                danger: true,
                onConfirm: () => {
                  smooth();
                  app.deletePrayer(p.id);
                },
              }),
          },
        ]
      : []),
  ];
  const mine = p.authorId === app.me?.id;
  const items = [...manage, ...(mine || p.status !== 'approved' ? [] : otherItems(app, 'prayer', p.id, p.anonymous ? '' : p.authorId))];
  if (!items.length) return null;
  return () => app.openMenu({ title: 'Petición', items });
}

/** Menú ⋯ de un evento: editar, eliminar y ver quién asistirá (solo líderes y administradores). */
export function useEventMenu(e: CalEvent) {
  const app = useApp();
  if (!app.isMod) return null;
  const manage = app.canManageEvent(e);
  const items = [
    {
      label: 'Quién asistirá',
      icon: 'users',
      onPress: () => {
        void app.attendeesOf(e.id).then((names) =>
          app.openMenu({
            title: names.length ? `Asistirán (${names.length})` : 'Aún nadie confirmó',
            items: names.map((n) => ({ label: n, icon: 'user', onPress: () => {} })),
          }),
        );
      },
    },
    ...(manage
      ? [
          { label: 'Editar', icon: 'edit', onPress: () => app.openSheet('event', e.id) },
          {
            label: 'Eliminar',
            icon: 'trash',
            danger: true,
            onPress: () =>
              app.askConfirm({
                title: '¿Eliminar este evento?',
                message: 'Se quitará de los eventos de todos los miembros. No se puede deshacer.',
                confirmLabel: 'Eliminar',
                danger: true,
                onConfirm: () => {
                  smooth();
                  app.deleteEvent(e.id);
                },
              }),
          },
        ]
      : []),
  ];
  return () => app.openMenu({ title: 'Evento', items });
}

/** Menú ⋯ de un horario fijo: editar y eliminar (admin, o el líder que lo creó). */
export function useWeeklyMenu(w: WeeklyEvent) {
  const app = useApp();
  if (!app.canManageWeekly(w)) return null;
  const items = [
    { label: 'Editar', icon: 'edit', onPress: () => app.openSheet('weekly', w.id) },
    {
      label: 'Eliminar',
      icon: 'trash',
      danger: true,
      onPress: () =>
        app.askConfirm({
          title: '¿Eliminar este horario?',
          message: 'Dejará de aparecer en los eventos semanales de todos los miembros.',
          confirmLabel: 'Eliminar',
          danger: true,
          onConfirm: () => {
            smooth();
            app.deleteWeekly(w.id);
          },
        }),
    },
  ];
  return () => app.openMenu({ title: 'Horario fijo', items });
}
