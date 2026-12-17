import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { AppRouter } from './AppRouter';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

function renderRouter(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppRouter />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function mockDashboard() {
  mockApiServer.use(
    http.get('/api/purchases/orders/stats', () =>
      HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Estadísticas obtenidas',
        data: {
          totalOrders: 0,
          draftOrders: 0,
          submittedOrders: 0,
          cancelledOrders: 0,
          submittedAmount: '0.00',
          draftAmount: '0.00',
          currency: 'MXN',
          topSuppliers: [],
        },
      }),
    ),
    http.get('/api/purchases/orders', () =>
      HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Órdenes obtenidas',
        data: [],
        meta: { page: 1, limit: 5, total: 0, totalPages: 0 },
      }),
    ),
  );
}

describe('rutas de sesión', () => {
  it('envía al login cuando no existe una sesión', async () => {
    renderRouter('/');

    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión' }),
    ).toBeVisible();
  });

  it('muestra sin acceso cuando la sesión no incluye PURCHASES', async () => {
    useSessionStore
      .getState()
      .installBundle(
        createAccessToken({ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }),
      );
    renderRouter('/');

    expect(
      await screen.findByRole('heading', {
        name: 'No tienes acceso a Compras',
      }),
    ).toBeVisible();
  });

  it('inicia sesión y conserva el access token únicamente en el store', async () => {
    const token = createAccessToken({ role: 'PURCHASES_AGENT' });
    mockApiServer.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Sesión iniciada exitosamente',
          data: { accessToken: token, tokenType: 'Bearer', expiresIn: 900 },
        }),
      ),
    );
    mockDashboard();
    const user = userEvent.setup();
    renderRouter('/login');

    await user.type(
      await screen.findByLabelText('Correo electrónico'),
      'agent@techdistribution.com',
    );
    await user.type(screen.getByLabelText('Contraseña'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(
      await screen.findByRole('heading', { name: 'Resumen' }),
    ).toBeVisible();
    expect(useSessionStore.getState().sessions.PURCHASES?.accessToken).toBe(
      token,
    );
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });
});
