import type { IssuedTokenEntry } from '@shared/types/auth-session.types';
import { AUTH_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from './http-client';

const CSRF_COOKIE = 'td_csrf_console';
const REFRESH_LOCK = 'techdistribution-auth-refresh-console';
export const SESSION_CHANNEL_NAME = 'techdistribution-session-console';

interface SessionMessage {
  type: 'logout';
}

export interface RenewableAccessToken extends IssuedTokenEntry {
  tokens?: IssuedTokenEntry[];
}

let refreshInFlight: Promise<RenewableAccessToken> | null = null;

export function readCsrfToken(): string | undefined {
  const prefix = `${CSRF_COOKIE}=`;

  for (const part of document.cookie.split(';')) {
    const value = part.trim();
    if (!value.startsWith(prefix)) continue;

    try {
      return decodeURIComponent(value.slice(prefix.length));
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function hasRenewableSession(): boolean {
  return Boolean(readCsrfToken());
}

/**
 * Serializa la renovación entre pestañas del mismo origen. Cada refresh rota la
 * cookie td_refresh_console; si dos pestañas enviaran a la vez la misma cookie, Auth lo
 * trataría como reutilización y revocaría toda la familia de sesiones.
 */
function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks?.request) return task();
  // request() resuelve con lo que resuelva la promesa del callback.
  return locks.request(REFRESH_LOCK, task) as unknown as Promise<T>;
}

export function refreshSession(): Promise<RenewableAccessToken> {
  if (!readCsrfToken()) {
    return Promise.reject(new Error('No hay sesión renovable'));
  }

  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(async () => {
      // Se lee dentro del lock: otra pestaña pudo rotar la cookie mientras se esperaba.
      const csrfToken = readCsrfToken();
      if (!csrfToken) throw new Error('No hay sesión renovable');

      const result = await apiRequest<RenewableAccessToken>({
        method: 'POST',
        url: AUTH_ENDPOINTS.refresh,
        anonymous: true,
        headers: { 'X-CSRF-Token': csrfToken },
      });
      return result.data;
    }).finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

export async function logoutSession(): Promise<void> {
  const csrfToken = readCsrfToken();
  await apiRequest<null>({
    method: 'POST',
    url: AUTH_ENDPOINTS.logout,
    anonymous: true,
    ...(csrfToken ? { headers: { 'X-CSRF-Token': csrfToken } } : {}),
  });
  publishLogout();
}

export function publishLogout(): void {
  if (!('BroadcastChannel' in globalThis)) return;
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.postMessage({ type: 'logout' } satisfies SessionMessage);
  channel.close();
}

export function subscribeToSessionLogout(listener: () => void): () => void {
  if (!('BroadcastChannel' in globalThis)) return () => undefined;
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = event.data as Partial<SessionMessage> | null;
    if (message?.type === 'logout') listener();
  };
  return () => channel.close();
}
