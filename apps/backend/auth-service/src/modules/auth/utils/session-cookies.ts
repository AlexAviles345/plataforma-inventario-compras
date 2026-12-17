import type { Request, Response } from 'express';
import { SYSTEM_CODES, type SystemCode } from '../../../common/access-matrix';
import type { RefreshCredentials } from '../services/refresh-session.service';

export type SessionCookieScope = SystemCode | 'CONSOLE';

export function sessionCookieScope(system?: SystemCode): SessionCookieScope {
  return system ?? 'CONSOLE';
}

export function refreshCookieName(scope: SessionCookieScope): string {
  return `td_refresh_${scope.toLowerCase()}`;
}

export function csrfCookieName(scope: SessionCookieScope): string {
  return `td_csrf_${scope.toLowerCase()}`;
}

export function readCookie(request: Request, name: string): string | undefined {
  for (const item of request.headers.cookie?.split(';') ?? []) {
    const separator = item.indexOf('=');
    if (separator < 0 || item.slice(0, separator).trim() !== name) continue;
    const value = item.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function setSessionCookies(
  response: Response,
  credentials: RefreshCredentials,
  secure: boolean,
  scope: SessionCookieScope,
): void {
  const common = {
    secure,
    sameSite: 'strict' as const,
    maxAge: credentials.maxAgeSeconds * 1_000,
  };
  response.cookie(refreshCookieName(scope), credentials.refreshToken, {
    ...common,
    httpOnly: true,
    path: '/api/auth',
  });
  response.cookie(csrfCookieName(scope), credentials.csrfToken, {
    ...common,
    httpOnly: false,
    path: '/',
  });
}

export function clearSessionCookies(
  response: Response,
  secure: boolean,
  scope: SessionCookieScope,
): void {
  const common = { secure, sameSite: 'strict' as const };
  response.clearCookie(refreshCookieName(scope), {
    ...common,
    httpOnly: true,
    path: '/api/auth',
  });
  response.clearCookie(csrfCookieName(scope), {
    ...common,
    httpOnly: false,
    path: '/',
  });
}

export function clearAllSessionCookies(
  response: Response,
  secure: boolean,
): void {
  for (const scope of ['CONSOLE', ...SYSTEM_CODES] as const) {
    clearSessionCookies(response, secure, scope);
  }
}
