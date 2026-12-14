import { useEffect, useState } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  getActiveSystemSession,
  useAuthSessionStore,
} from '@shared/stores/auth-session.store';
import { runNotificationStream } from './notification-stream';
import {
  fetchNotificationSummary,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_URL,
  type AppNotification,
  type NotificationPage,
  type NotificationSummary,
} from './notifications.service';

/** Sin flujo en vivo se consulta el resumen cada 30 s. */
export const NOTIFICATIONS_POLL_MS = 30_000;

export const notificationKeys = {
  all: (userId: string | undefined) => ['notifications', userId] as const,
  summary: (userId: string | undefined) =>
    ['notifications', userId, 'summary'] as const,
  list: (userId: string | undefined) =>
    ['notifications', userId, 'list'] as const,
};

function useNotificationsUser() {
  return useAuthSessionStore(
    (state) => Object.values(state.sessions)[0]?.claims.sub,
  );
}

function markLocally(
  cache: QueryClient,
  userId: string | undefined,
  read: (item: AppNotification) => boolean,
  unreadCount: number,
) {
  const readAt = new Date().toISOString();
  const update = (item: AppNotification) =>
    item.readAt === null && read(item) ? { ...item, readAt } : item;
  cache.setQueryData<NotificationSummary>(
    notificationKeys.summary(userId),
    (summary) =>
      summary && {
        unreadCount,
        latest: summary.latest && update(summary.latest),
      },
  );
  cache.setQueryData<InfiniteData<NotificationPage>>(
    notificationKeys.list(userId),
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          unreadCount,
          items: page.items.map(update),
        })),
      },
  );
}

/**
 * Conteo de no leídos en vivo: flujo SSE mientras funcione y, si se cae o el
 * servidor no tiene lugar, consulta periódica. Cuando llega un aviso nuevo lo
 * muestra en un toast y marca la lista como desactualizada.
 */
export function useNotificationSummary() {
  const userId = useNotificationsUser();
  const cache = useQueryClient();
  const [live, setLive] = useState(false);

  const summary = useQuery({
    queryKey: notificationKeys.summary(userId),
    queryFn: fetchNotificationSummary,
    enabled: Boolean(userId),
    retry: false,
    refetchInterval: live ? false : NOTIFICATIONS_POLL_MS,
    refetchOnWindowFocus: !live,
  });

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const summaryKey = notificationKeys.summary(userId);
    void runNotificationStream({
      url: `${NOTIFICATIONS_URL}/stream`,
      getToken: () => getActiveSystemSession()?.accessToken,
      signal: controller.signal,
      onLiveChange: setLive,
      onSummary: (next) => {
        const previous = cache.getQueryData<NotificationSummary>(summaryKey);
        cache.setQueryData(summaryKey, next);
        if (!previous) return;
        const latest = next.latest;
        if (
          previous.unreadCount !== next.unreadCount ||
          previous.latest?.id !== latest?.id ||
          previous.latest?.readAt !== latest?.readAt
        ) {
          void cache.invalidateQueries({
            queryKey: notificationKeys.list(userId),
          });
        }
        if (latest && latest.id !== previous.latest?.id && !latest.readAt) {
          toast(latest.title, { description: latest.body });
        }
      },
    });
    return () => {
      controller.abort();
      setLive(false);
    };
  }, [cache, userId]);

  return { unreadCount: summary.data?.unreadCount ?? 0, live };
}

/** Lista con carga progresiva; solo consulta mientras el panel está abierto. */
export function useNotificationList(enabled: boolean) {
  const userId = useNotificationsUser();
  return useInfiniteQuery({
    queryKey: notificationKeys.list(userId),
    queryFn: ({ pageParam }) => listNotifications(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: enabled && Boolean(userId),
    retry: false,
  });
}

export function useMarkNotificationRead() {
  const userId = useNotificationsUser();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: markNotificationRead,
    onSuccess: ({ unreadCount }, id) =>
      markLocally(cache, userId, (item) => item.id === id, unreadCount),
  });
}

export function useMarkAllNotificationsRead() {
  const userId = useNotificationsUser();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => markLocally(cache, userId, () => true, 0),
    onError: () => toast.error('No se pudieron marcar los avisos como leídos'),
  });
}
