import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { OrdersPage } from '@/app/orders/OrdersPage';
import { useSessionStore } from '@/app/session/store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

const order = {
  id: '10000000-0000-4000-8000-000000000001',
  requesterId: '20000000-0000-4000-8000-000000000002',
  supplierName: 'Proveedor de Prueba',
  currency: 'MXN',
  status: 'DRAFT',
  totalAmount: '1250.50',
  version: 1,
  lastModifiedBy: '00000000-0000-4000-8000-000000000001',
  submittedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-04T15:00:00.000Z',
  updatedAt: '2026-12-04T15:00:00.000Z',
  lines: [],
};

function renderPage(initialEntry = '/ordenes') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <OrdersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function ordersResponse() {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Órdenes obtenidas',
    data: [order],
    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
  });
}

describe('listado de órdenes', () => {
  it('el agente consulta solo con los filtros permitidos', async () => {
    useSessionStore
      .getState()
      .installBundle(createAccessToken({ role: 'PURCHASES_AGENT' }));
    mockApiServer.use(
      http.get('/api/purchases/orders', ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('requesterId')).toBeNull();
        expect(params.get('page')).toBe('1');
        expect(params.get('limit')).toBe('20');
        return ordersResponse();
      }),
    );

    renderPage('/ordenes?requesterId=otro-usuario');

    expect(await screen.findByText('Proveedor de Prueba')).toBeVisible();
    expect(
      screen.queryByLabelText('UUID del solicitante'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('Se muestran únicamente tus órdenes.'),
    ).toBeVisible();
  });

  it('el administrador puede aplicar estado y UUID de solicitante', async () => {
    useSessionStore
      .getState()
      .installBundle(createAccessToken({ role: 'ADMIN' }));
    const requests: URL[] = [];
    mockApiServer.use(
      http.get('/api/purchases/orders', ({ request }) => {
        requests.push(new URL(request.url));
        return ordersResponse();
      }),
    );
    const user = userEvent.setup();
    renderPage('/ordenes?status=DRAFT');

    expect(await screen.findByText('Proveedor de Prueba')).toBeVisible();
    expect(requests[0]?.searchParams.get('status')).toBe('DRAFT');

    const requesterId = '20000000-0000-4000-8000-000000000002';
    await user.type(screen.getByLabelText('UUID del solicitante'), requesterId);
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));

    await waitFor(() =>
      expect(requests.at(-1)?.searchParams.get('requesterId')).toBe(
        requesterId,
      ),
    );
  });
});
