import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { AdjustmentPage } from './adjustment/page';
import { ProductFormPage } from './form/page';
import { HistoryPage } from './history/page';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const product = {
  id,
  sku: 'LAP-1',
  name: 'Laptop',
  stockOnHand: 10,
  active: true,
  version: 4,
  unit: 'UNIT',
  createdByName: null,
  updatedByName: null,
};
const envelope = (data: unknown) => ({
  error: false,
  statusCode: 200,
  message: 'OK',
  data,
});
function mount(path: string, element: React.ReactNode, route: string) {
  useSessionStore
    .getState()
    .installBundle(createAccessToken({ role: 'INVENTORY_MANAGER' }));
  mockApiServer.use(
    http.get(`/api/inventory/products/${id}`, () =>
      HttpResponse.json(envelope(product)),
    ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="*" element={<p>Guardado</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('flujo de Inventario', () => {
  it('envía existencia absoluta, motivo y la versión leída al ajustar', async () => {
    let payload: unknown;
    mockApiServer.use(
      http.put(`/api/inventory/products/${id}`, async ({ request }) => {
        payload = await request.json();
        return HttpResponse.json(
          envelope({ ...product, version: 5, stockOnHand: 7 }),
        );
      }),
    );
    mount(
      `/productos/${id}/ajuste`,
      <AdjustmentPage />,
      '/productos/:productId/ajuste',
    );
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByLabelText('Tipo de ajuste'),
      'out',
    );
    const quantity = screen.getByLabelText('Cantidad de piezas');
    await user.clear(quantity);
    await user.type(quantity, '3');
    await user.type(screen.getByLabelText('Motivo'), 'Merma');
    await user.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
    await screen.findByText('Guardado');
    expect(payload).toMatchObject({
      stockOnHand: 7,
      expectedVersion: 4,
      reason: 'Merma',
      sku: 'LAP-1',
      active: true,
    });
  });
  it('no envía una salida que dejaría stock negativo', async () => {
    let writes = 0;
    mockApiServer.use(
      http.put(`/api/inventory/products/${id}`, () => {
        writes++;
        return HttpResponse.json(envelope(product));
      }),
    );
    mount(
      `/productos/${id}/ajuste`,
      <AdjustmentPage />,
      '/productos/:productId/ajuste',
    );
    const user = userEvent.setup();
    await user.selectOptions(
      await screen.findByLabelText('Tipo de ajuste'),
      'out',
    );
    const quantity = screen.getByLabelText('Cantidad de piezas');
    await user.clear(quantity);
    await user.type(quantity, '11');
    await user.type(screen.getByLabelText('Motivo'), 'Merma');
    await user.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
    await screen.findAllByText(/El ajuste debe dejar/);
    expect(writes).toBe(0);
  });
  it('muestra conflicto y obliga a recargar antes de reenviar', async () => {
    mockApiServer.use(
      http.put(`/api/inventory/products/${id}`, () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 409,
            code: 'VERSION_CONFLICT',
            message: 'Cambió',
            source: 'inventory',
          },
          { status: 409 },
        ),
      ),
    );
    mount(
      `/productos/${id}/ajuste`,
      <AdjustmentPage />,
      '/productos/:productId/ajuste',
    );
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Motivo'), 'Conteo físico');
    await user.click(screen.getByRole('button', { name: 'Guardar ajuste' }));
    await screen.findByText('El producto cambió');
    expect(
      screen.getByRole('button', { name: 'Guardar ajuste' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Recargar valores actuales' }),
    ).toBeEnabled();
  });
  it('mapea SKU duplicado al campo de alta', async () => {
    mockApiServer.use(
      http.post('/api/inventory/products', () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 409,
            code: 'SKU_ALREADY_EXISTS',
            message: 'SKU repetido',
            source: 'inventory',
          },
          { status: 409 },
        ),
      ),
    );
    mount('/productos/nuevo', <ProductFormPage />, '/productos/nuevo');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('SKU'), 'LAP-1');
    await user.type(screen.getByLabelText('Nombre'), 'Laptop');
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() =>
      expect(screen.getByLabelText('SKU')).toHaveAttribute(
        'aria-invalid',
        'true',
      ),
    );
  });
  it('conserva historia y nombres nulos sin depender de Auth', async () => {
    mockApiServer.use(
      http.get(`/api/inventory/products/${id}/stock-adjustments`, () =>
        HttpResponse.json({
          ...envelope([
            {
              id: 'history-1',
              productVersion: 4,
              adjustmentType: 'CORRECTION',
              previousStock: 10,
              newStock: 7,
              delta: -3,
              reason: 'Merma',
              actorName: null,
              requestId: 'request-123',
              createdAt: '2026-12-05T12:00:00Z',
            },
          ]),
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      ),
    );
    mount(
      `/productos/${id}/historial`,
      <HistoryPage />,
      '/productos/:productId/historial',
    );
    expect(await screen.findByText('usuario sin sincronizar')).toBeVisible();
    expect(screen.getByText('request-123')).toBeVisible();
    expect(
      screen.getByRole('table', { name: 'Historial de existencias' }),
    ).toBeVisible();
  });
});
