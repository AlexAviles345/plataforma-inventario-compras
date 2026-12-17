import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiRequest } from './http-client';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

describe('cliente del API Gateway', () => {
  it('retira acceso y conserva el mensaje cuando cambia el rol', async () => {
    useSessionStore.getState().installBundle(createAccessToken());
    mockApiServer.use(
      http.get('/api/inventory/products', () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'Tu rol cambió. Vuelve a iniciar sesión',
            source: 'inventory',
          },
          { status: 403 },
        ),
      ),
    );
    await expect(
      apiRequest({ method: 'GET', url: '/api/inventory/products' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(useSessionStore.getState().sessions.INVENTORY).toBeUndefined();
    expect(useSessionStore.getState().accessError).toContain('Tu rol cambió');
  });

  it('conserva la sesión ante una proyección pendiente', async () => {
    useSessionStore.getState().installBundle(createAccessToken());
    mockApiServer.use(
      http.get('/api/inventory/products', () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 409,
            code: 'PROJECTION_NOT_READY',
            message: 'Sincronizando',
            source: 'inventory',
          },
          {
            status: 409,
            headers: { 'Retry-After': '2', 'X-Request-Id': 'trace-projection' },
          },
        ),
      ),
    );
    await expect(
      apiRequest({ method: 'GET', url: '/api/inventory/products' }),
    ).rejects.toMatchObject({
      code: 'PROJECTION_NOT_READY',
      retryAfterSeconds: 2,
      requestId: 'trace-projection',
    });
    expect(useSessionStore.getState().sessions.INVENTORY).toBeDefined();
  });
  it('adjunta el token INVENTORY solo desde memoria', async () => {
    const token = createAccessToken({ role: 'INVENTORY_MANAGER' });
    useSessionStore.getState().installBundle(token);
    mockApiServer.use(
      http.get('/api/inventory/products', ({ request }) => {
        expect(request.headers.get('authorization')).toBe(`Bearer ${token}`);
        expect(request.headers.get('x-request-id')).toBeTruthy();
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Productos obtenidos exitosamente',
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      }),
    );

    await expect(
      apiRequest<unknown[]>({
        method: 'GET',
        url: '/api/inventory/products',
      }),
    ).resolves.toEqual(expect.objectContaining({ data: [], statusCode: 200 }));
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it('retira el token cuando el servidor lo rechaza explícitamente', async () => {
    useSessionStore.getState().installBundle(createAccessToken());
    mockApiServer.use(
      http.get('/api/inventory/products', () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 401,
            code: 'INVALID_TOKEN',
            message: 'El token ya no es válido',
            source: 'gateway',
          },
          { status: 401 },
        ),
      ),
    );

    await expect(
      apiRequest({ method: 'GET', url: '/api/inventory/products' }),
    ).rejects.toEqual(expect.objectContaining({ code: 'INVALID_TOKEN' }));
    expect(useSessionStore.getState().sessions.INVENTORY).toBeUndefined();
  });
});
