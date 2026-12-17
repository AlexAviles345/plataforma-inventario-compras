import { ACCOUNT_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from '@shared/services/http-client';

export const NOTIFICATIONS_URL = ACCOUNT_ENDPOINTS.notifications;
export const NOTIFICATIONS_PAGE_SIZE = 20;

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPage {
  items: AppNotification[];
  nextCursor: string | null;
  unreadCount: number;
}

export interface NotificationSummary {
  unreadCount: number;
  latest: AppNotification | null;
}

export async function listNotifications(
  cursor?: string,
  limit = NOTIFICATIONS_PAGE_SIZE,
): Promise<NotificationPage> {
  const params: Record<string, string | number> = { limit };
  if (cursor) params.cursor = cursor;
  return (
    await apiRequest<NotificationPage>({
      method: 'GET',
      url: NOTIFICATIONS_URL,
      params,
    })
  ).data;
}

/** Lo mismo que envía el flujo SSE, para cuando hay que consultar sin él. */
export async function fetchNotificationSummary(): Promise<NotificationSummary> {
  const page = await listNotifications(undefined, 1);
  return { unreadCount: page.unreadCount, latest: page.items[0] ?? null };
}

export async function markNotificationRead(
  id: string,
): Promise<{ unreadCount: number }> {
  return (
    await apiRequest<{ unreadCount: number }>({
      method: 'POST',
      url: `${NOTIFICATIONS_URL}/${id}/read`,
    })
  ).data;
}

export async function markAllNotificationsRead(): Promise<{
  unreadCount: number;
}> {
  return (
    await apiRequest<{ unreadCount: number }>({
      method: 'POST',
      url: `${NOTIFICATIONS_URL}/read-all`,
    })
  ).data;
}
