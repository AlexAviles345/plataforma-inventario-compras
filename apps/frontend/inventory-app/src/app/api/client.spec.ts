import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';

import { apiRequest } from '@/app/api/client';
import { useSessionStore } from '@/app/session/store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

describe('cliente del API Gateway', () => {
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
