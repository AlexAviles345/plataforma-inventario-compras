import { HttpResponse, delay, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import {
  hasRenewableSession,
  loginSession,
  logoutSession,
  readCsrfToken,
  refreshSession,
  REFRESH_LOCK_NAME,
  SESSION_CHANNEL_NAME,
  subscribeToLogout,
} from './auth-session.service';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

function setCsrfCookie(value: string) {
  document.cookie = `td_csrf_inventory=${encodeURIComponent(value)}; Path=/`;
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

describe('servicio de sesión', () => {
  it('envía siempre INVENTORY durante el login', async () => {
    mockApiServer.use(
      http.post('/api/auth/login', async ({ request }) => {
        await expect(request.json()).resolves.toEqual({
          email: 'agent@techdistribution.com',
          password: 'secret',
          system: 'INVENTORY',
        });
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión iniciada exitosamente',
          data: {
            accessToken: createAccessToken({ role: 'INVENTORY_MANAGER' }),
            tokenType: 'Bearer',
            expiresIn: 900,
          },
        });
      }),
    );

    await expect(
      loginSession('agent@techdistribution.com', 'secret'),
    ).resolves.toEqual(expect.objectContaining({ tokenType: 'Bearer' }));
  });

  it('deduplica refresh en la ventana y usa el lock contractual', async () => {
    setCsrfCookie('initial-proof');
    const lockNames: string[] = [];
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (name: string, callback: () => Promise<unknown>) => {
          lockNames.push(name);
          setCsrfCookie('rotated-proof');
          return callback();
        },
      },
    });
    let requests = 0;
    mockApiServer.use(
      http.post('/api/auth/refresh', async ({ request }) => {
        requests += 1;
        await expect(request.json()).resolves.toEqual({ system: 'INVENTORY' });
        expect(request.headers.get('x-csrf-token')).toBe('rotated-proof');
        await delay(5);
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
      const [first, second] = await Promise.all([
        refreshSession(),
        refreshSession(),
      ]);
      expect(first.accessToken).toBe(second.accessToken);
      expect(requests).toBe(1);
      expect(lockNames).toEqual([REFRESH_LOCK_NAME]);
      expect(readCsrfToken()).toBe('rotated-proof');
      expect(hasRenewableSession()).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('publica y recibe logout mediante el canal contractual', async () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    FakeBroadcastChannel.instances = [];
    setCsrfCookie('logout-proof');
    mockApiServer.use(
      http.post('/api/auth/logout', async ({ request }) => {
        expect(request.headers.get('x-csrf-token')).toBe('logout-proof');
        await expect(request.json()).resolves.toEqual({ system: 'INVENTORY' });
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión cerrada exitosamente',
          data: null,
        });
      }),
    );
    const listener = vi.fn();
    const unsubscribe = subscribeToLogout(listener);

    await logoutSession();

    expect(FakeBroadcastChannel.instances).toHaveLength(2);
    expect(FakeBroadcastChannel.instances[0]?.name).toBe(SESSION_CHANNEL_NAME);
    expect(FakeBroadcastChannel.instances[1]?.messages).toEqual([
      { type: 'logout' },
    ]);
    FakeBroadcastChannel.instances[0]?.onmessage?.(
      new MessageEvent('message', { data: { type: 'logout' } }),
    );
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    vi.unstubAllGlobals();
  });
});
