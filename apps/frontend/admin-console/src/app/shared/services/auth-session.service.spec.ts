import { HttpResponse, delay, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { createAccessToken } from '@/test/token-fixture';
import { mockApiServer } from '@/test/server';
import {
  hasRenewableSession,
  logoutSession,
  readCsrfToken,
  refreshSession,
  SESSION_CHANNEL_NAME,
  subscribeToSessionLogout,
} from './auth-session.service';

function setCsrfCookie(value: string) {
  document.cookie = `td_csrf_console=${encodeURIComponent(value)}; Path=/`;
}

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  readonly name: string;
  readonly messages: unknown[] = [];
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(message: unknown) {
    this.messages.push(message);
  }

  close() {}
}

describe('auth-session service', () => {
  it('copies the readable CSRF cookie and shares concurrent refreshes', async () => {
    setCsrfCookie('csrf-proof');
    let requests = 0;

    mockApiServer.use(
      http.post(/\/api\/auth\/refresh$/, async ({ request }) => {
        requests += 1;
        expect(request.headers.get('x-csrf-token')).toBe('csrf-proof');
        await delay(10);
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión renovada exitosamente',
          data: {
            accessToken: createAccessToken(),
            tokenType: 'Bearer',
            expiresIn: 900,
          },
        });
      }),
    );

    const [first, second] = await Promise.all([
      refreshSession(),
      refreshSession(),
    ]);

    expect(first.accessToken).toBe(second.accessToken);
    expect(requests).toBe(1);
    expect(readCsrfToken()).toBe('csrf-proof');
    expect(hasRenewableSession()).toBe(true);
  });

  it('serializes refreshes across tabs and reads the CSRF cookie inside the lock', async () => {
    setCsrfCookie('stale-proof');
    const lockNames: string[] = [];
    const locks = {
      request: async (name: string, callback: () => Promise<unknown>) => {
        lockNames.push(name);
        // Mientras se esperaba el lock, otra pestaña renovó y rotó la cookie.
        setCsrfCookie('rotated-proof');
        return callback();
      },
    };
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: locks,
    });

    mockApiServer.use(
      http.post(/\/api\/auth\/refresh$/, ({ request }) => {
        expect(request.headers.get('x-csrf-token')).toBe('rotated-proof');
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión renovada exitosamente',
          data: {
            accessToken: createAccessToken(),
            tokenType: 'Bearer',
            expiresIn: 900,
          },
        });
      }),
    );

    try {
      await expect(refreshSession()).resolves.toEqual(
        expect.objectContaining({ tokenType: 'Bearer' }),
      );
      expect(lockNames).toEqual(['techdistribution-auth-refresh-console']);
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('sends CSRF when closing the renewable session', async () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    FakeBroadcastChannel.instances = [];
    setCsrfCookie('logout-proof');
    mockApiServer.use(
      http.post(/\/api\/auth\/logout$/, ({ request }) => {
        expect(request.headers.get('x-csrf-token')).toBe('logout-proof');
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión cerrada exitosamente',
          data: null,
        });
      }),
    );

    const listener = vi.fn();
    const unsubscribe = subscribeToSessionLogout(listener);
    try {
      await expect(logoutSession()).resolves.toBeUndefined();
      expect(FakeBroadcastChannel.instances).toHaveLength(2);
      expect(FakeBroadcastChannel.instances[0]?.name).toBe(
        SESSION_CHANNEL_NAME,
      );
      expect(FakeBroadcastChannel.instances[1]?.messages).toEqual([
        { type: 'logout' },
      ]);
      FakeBroadcastChannel.instances[0]?.onmessage?.(
        new MessageEvent('message', { data: { type: 'logout' } }),
      );
      expect(listener).toHaveBeenCalledOnce();
    } finally {
      unsubscribe();
      vi.unstubAllGlobals();
    }
  });
});
