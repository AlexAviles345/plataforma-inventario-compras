import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { OrderDetailPage } from '@/app/orders/OrderDetailPage';
import { mockApiServer } from '@/test/server';

const ORDER_ID = '10000000-0000-4000-8000-000000000001';
const PRODUCT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

const draftOrder = {
  id: ORDER_ID,
  requesterId: '20000000-0000-4000-8000-000000000002',
  supplierName: 'Proveedor Central',
  currency: 'MXN',
  status: 'DRAFT',
  totalAmount: '2401.00',
  version: 1,
  lastModifiedBy: '20000000-0000-4000-8000-000000000002',
  submittedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-04T15:00:00.000Z',
  updatedAt: '2026-12-04T15:00:00.000Z',
  lines: [
    {
      id: '30000000-0000-4000-8000-000000000003',
      position: 1,
      productId: PRODUCT_ID,
      skuSnapshot: 'LAP-14-PRO',
      nameSnapshot: 'Laptop profesional',
      unit: 'UNIT',
      quantity: 2,
      unitPrice: '1200.50',
      lineTotal: '2401.00',
      createdAt: '2026-12-04T15:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
      currentCatalog: {
        sku: 'LAP-14-NEW',
        name: 'Laptop profesional actualizada',
        unit: 'UNIT',
        active: false,
        stockOnHand: 0,
        entityVersion: 4,
      },
    },
  ],
};

const history = [
  {
    id: '40000000-0000-4000-8000-000000000004',
    orderId: ORDER_ID,
    orderVersion: 1,
    action: 'CREATED',
    fromStatus: null,
    toStatus: 'DRAFT',
    actorUserId: draftOrder.requesterId,
    requestId: '50000000-0000-4000-8000-000000000005',
    changes: {
      supplierName: draftOrder.supplierName,
      lineCount: 1,
      totalAmount: draftOrder.totalAmount,
    },
    createdAt: draftOrder.createdAt,
  },
];

function envelope(data: unknown) {
  return {
    error: false,
    statusCode: 200,
    message: 'Operación exitosa',
    data,
  };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/ordenes/${ORDER_ID}`]}>
        <Routes>
          <Route path="/ordenes/:orderId" element={<OrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('detalle y ciclo de vida de la orden', () => {
  it('muestra snapshots e historial, y envía de forma idempotente', async () => {
    const submitRequests: Array<{ key: string | null; body: unknown }> = [];
    mockApiServer.use(
      http.get(`/api/purchases/orders/${ORDER_ID}`, () =>
        HttpResponse.json(envelope(draftOrder)),
      ),
      http.get(`/api/purchases/orders/${ORDER_ID}/history`, () =>
        HttpResponse.json(envelope(history)),
      ),
      http.post(
        `/api/purchases/orders/${ORDER_ID}/submit`,
        async ({ request }) => {
          submitRequests.push({
            key: request.headers.get('Idempotency-Key'),
            body: await request.json(),
          });
          if (submitRequests.length === 1) return HttpResponse.error();
          return HttpResponse.json(
            envelope({
              ...draftOrder,
              status: 'SUBMITTED',
              version: 2,
              submittedAt: '2026-12-04T16:00:00.000Z',
            }),
          );
        },
      ),
    );
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByRole('heading', { name: /Orden 10000000/ }),
    ).toBeVisible();
    expect(screen.getByText('Laptop profesional')).toBeVisible();
    expect(screen.getByText('Laptop profesional actualizada')).toBeVisible();
    expect(screen.getByText('Cambió')).toBeVisible();
    expect(screen.getByText('Producto inactivo')).toBeVisible();

    const historyButton = screen.getByRole('button', { name: 'Historial' });
    await user.click(historyButton);
    expect(
      await screen.findByRole('heading', { name: 'Historial de la orden' }),
    ).toBeVisible();
    expect(await screen.findByText('Orden creada')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Cerrar historial' }),
    ).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(historyButton).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Enviar orden' }));
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
    expect(
      screen.getByText(
        'La orden quedará confirmada y sus líneas ya no podrán modificarse.',
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Confirmar envío' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Confirmar envío' }));
    expect(
      await screen.findByText('La orden se envió correctamente.'),
    ).toBeVisible();

    expect(submitRequests).toHaveLength(2);
    expect(submitRequests[0]?.key).toMatch(/^[0-9a-f-]{36}$/i);
    expect(submitRequests[1]?.key).toBe(submitRequests[0]?.key);
    expect(submitRequests[1]?.body).toEqual({ expectedVersion: 1 });
    expect(
      screen.queryByRole('button', { name: 'Enviar orden' }),
    ).not.toBeInTheDocument();
  });

  it('cancela una orden enviada con motivo, versión e idempotencia', async () => {
    const submittedOrder = {
      ...draftOrder,
      status: 'SUBMITTED',
      version: 2,
      submittedAt: '2026-12-04T16:00:00.000Z',
    };
    let cancelRequest: { key: string | null; body: unknown } | undefined;
    mockApiServer.use(
      http.get(`/api/purchases/orders/${ORDER_ID}`, () =>
        HttpResponse.json(envelope(submittedOrder)),
      ),
      http.post(
        `/api/purchases/orders/${ORDER_ID}/cancel`,
        async ({ request }) => {
          cancelRequest = {
            key: request.headers.get('Idempotency-Key'),
            body: await request.json(),
          };
          return HttpResponse.json(
            envelope({
              ...submittedOrder,
              status: 'CANCELLED',
              version: 3,
              cancelledAt: '2026-12-04T17:00:00.000Z',
            }),
          );
        },
      ),
    );
    const user = userEvent.setup();
    renderPage();

    expect((await screen.findAllByText('Enviada'))[0]).toBeVisible();
    const cancelButton = screen.getByRole('button', {
      name: 'Cancelar orden',
    });
    await user.click(cancelButton);
    expect(cancelButton).toHaveAttribute('aria-expanded', 'true');
    const dialog = await screen.findByRole('dialog', {
      name: 'Cancelar orden de compra',
    });
    await user.type(
      within(dialog).getByLabelText('Motivo opcional'),
      'El proveedor no surtirá la orden',
    );
    await user.click(
      screen.getByRole('button', { name: 'Confirmar cancelación' }),
    );
    expect(
      await screen.findByText('La orden se canceló correctamente.'),
    ).toBeVisible();

    await waitFor(() =>
      expect(cancelRequest).toEqual({
        key: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        body: {
          expectedVersion: 2,
          reason: 'El proveedor no surtirá la orden',
        },
      }),
    );
    expect(
      screen.queryByRole('button', { name: 'Cancelar orden' }),
    ).not.toBeInTheDocument();
  });

  it('recarga el estado vigente ante un conflicto de versión', async () => {
    let currentOrder = draftOrder;
    mockApiServer.use(
      http.get(`/api/purchases/orders/${ORDER_ID}`, () =>
        HttpResponse.json(envelope(currentOrder)),
      ),
      http.post(`/api/purchases/orders/${ORDER_ID}/submit`, () => {
        currentOrder = {
          ...draftOrder,
          supplierName: 'Cambio concurrente',
          version: 2,
        };
        return HttpResponse.json(
          {
            error: true,
            statusCode: 409,
            code: 'VERSION_CONFLICT',
            message: 'La orden fue modificada por otra operación',
            source: 'purchases',
          },
          { status: 409 },
        );
      }),
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(/versión 1/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Enviar orden' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar envío' }));
    expect(
      await screen.findByRole('heading', { name: 'La orden cambió' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Recargar orden' }));

    expect(await screen.findByText(/versión 2/)).toBeVisible();
    expect(screen.getByText('Cambio concurrente')).toBeVisible();
  });
});
