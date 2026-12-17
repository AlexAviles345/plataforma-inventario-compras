import { AUTH_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from './http-client';
import type { RenewableAccessToken } from '@shared/types/auth-session.types';

const CSRF_COOKIE = 'td_csrf_purchases';
export const REFRESH_LOCK_NAME = 'techdistribution-auth-refresh-purchases';
export const SESSION_CHANNEL_NAME = 'techdistribution-session-purchases';

interface LoginRequest {
  email: string;
  password: string;
  system: 'PURCHASES';
}

interface SessionRequest {
  system: 'PURCHASES';
}

interface SessionMessage {
  type: 'logout';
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

function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks?.request) return task();
  return locks.request(REFRESH_LOCK_NAME, task) as unknown as Promise<T>;
}

export function refreshSession(): Promise<RenewableAccessToken> {
  if (!readCsrfToken()) {
    return Promise.reject(new Error('No hay sesión renovable'));
  }
  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(async () => {
      const csrfToken = readCsrfToken();
      if (!csrfToken) throw new Error('No hay sesión renovable');
      const result = await apiRequest<RenewableAccessToken, SessionRequest>({
        method: 'POST',
        url: AUTH_ENDPOINTS.refresh,
        anonymous: true,
        data: { system: 'PURCHASES' },
        headers: { 'X-CSRF-Token': csrfToken },
      });
      return result.data;
    }).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function loginSession(
  email: string,
  password: string,
): Promise<RenewableAccessToken> {
  const result = await apiRequest<RenewableAccessToken, LoginRequest>({
    method: 'POST',
    url: AUTH_ENDPOINTS.login,
    anonymous: true,
    data: { email, password, system: 'PURCHASES' },
  });
  return result.data;
}

export function publishLogout(): void {
  if (!('BroadcastChannel' in globalThis)) return;
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.postMessage({ type: 'logout' } satisfies SessionMessage);
  channel.close();
}

export function subscribeToLogout(listener: () => void): () => void {
  if (!('BroadcastChannel' in globalThis)) return () => undefined;
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = event.data as Partial<SessionMessage> | null;
    if (message?.type === 'logout') listener();
  };
  return () => channel.close();
}

export async function logoutSession(): Promise<void> {
  const csrfToken = readCsrfToken();
  await apiRequest<null, SessionRequest>({
    method: 'POST',
    url: AUTH_ENDPOINTS.logout,
    anonymous: true,
    data: { system: 'PURCHASES' },
    ...(csrfToken ? { headers: { 'X-CSRF-Token': csrfToken } } : {}),
  });
  publishLogout();
}
