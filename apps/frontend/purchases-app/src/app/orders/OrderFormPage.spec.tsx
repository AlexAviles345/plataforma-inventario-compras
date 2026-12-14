import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { OrderFormPage } from '@/app/orders/OrderFormPage';
import { mockApiServer } from '@/test/server';

const PRODUCT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const ORDER_ID = '10000000-0000-4000-8000-000000000001';

const product = {
  productId: PRODUCT_ID,
  sku: 'LAP-14-PRO',
  name: 'Laptop profesional',
  unit: 'UNIT',
  stockOnHand: 4,
  active: true,
  entityVersion: 3,
  projectedAt: '2026-12-04T15:00:00.000Z',
};

const order = {
  id: ORDER_ID,
  requesterId: '20000000-0000-4000-8000-000000000002',
  supplierName: 'Proveedor inicial',
  currency: 'MXN',
  status: 'DRAFT',
  totalAmount: '2401.00',
  version: 7,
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
      skuSnapshot: product.sku,
      nameSnapshot: product.name,
      unit: product.unit,
      quantity: 2,
      unitPrice: '1200.50',
      lineTotal: '2401.00',
      createdAt: '2026-12-04T15:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
      currentCatalog: {
        sku: product.sku,
        name: product.name,
        unit: product.unit,
        active: true,
        stockOnHand: 4,
        entityVersion: 3,
      },
    },
  ],
};

function success(data: unknown, statusCode = 200) {
  return { error: false, statusCode, message: 'Operación exitosa', data };
}

function renderForm(initialEntry: string, routePath: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path={routePath} element={<OrderFormPage />} />
          <Route path="/ordenes" element={<h1>Órdenes guardadas</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('captura y edición de órdenes', () => {
  it('busca en Purchases, normaliza el dinero y conserva la idempotencia al reintentar', async () => {
    const requests: Array<{ body: unknown; idempotencyKey: string | null }> =
      [];
    mockApiServer.use(
      http.get('/api/purchases/products', ({ request }) => {
        expect(new URL(request.url).searchParams.get('active')).toBe('true');
        return HttpResponse.json({
          ...success([product]),
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        });
      }),
      http.post('/api/purchases/orders', async ({ request }) => {
        requests.push({
          body: await request.json(),
          idempotencyKey: request.headers.get('Idempotency-Key'),
        });
        if (requests.length === 1) return HttpResponse.error();
        return HttpResponse.json(success(order, 201), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderForm('/ordenes/nueva', '/ordenes/nueva');

    await user.type(screen.getByLabelText('Proveedor'), 'Proveedor inicial');
    await user.click(screen.getByLabelText('Buscar producto de la línea 1'));
    await user.click(
      await screen.findByRole('option', { name: /Laptop profesional/ }),
    );
    await user.clear(screen.getByLabelText('Cantidad'));
    await user.type(screen.getByLabelText('Cantidad'), '2');
    await user.type(screen.getByLabelText('Precio unitario'), '1200.5');
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }));

    expect(await screen.findByRole('alert')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }));
    expect(
      await screen.findByRole('heading', { name: 'Órdenes guardadas' }),
    ).toBeVisible();

    expect(requests).toHaveLength(2);
    expect(requests[0]?.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27}$/i);
    expect(requests[1]?.idempotencyKey).toBe(requests[0]?.idempotencyKey);
    expect(requests[1]?.body).toEqual({
      supplierName: 'Proveedor inicial',
      lines: [{ productId: PRODUCT_ID, quantity: 2, unitPrice: '1200.50' }],
    });
  });

  it('carga un borrador y envía la versión leída al editar', async () => {
    let updateBody: unknown;
    mockApiServer.use(
      http.get(`/api/purchases/orders/${ORDER_ID}`, () =>
        HttpResponse.json(success(order)),
      ),
      http.put(`/api/purchases/orders/${ORDER_ID}`, async ({ request }) => {
        updateBody = await request.json();
        return HttpResponse.json(
          success({ ...order, supplierName: 'Proveedor actualizado' }),
        );
      }),
    );
    const user = userEvent.setup();
    renderForm(`/ordenes/${ORDER_ID}/editar`, '/ordenes/:orderId/editar');

    const supplier = await screen.findByLabelText('Proveedor');
    await user.clear(supplier);
    await user.type(supplier, 'Proveedor actualizado');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(updateBody).toEqual({
        expectedVersion: 7,
        supplierName: 'Proveedor actualizado',
        lines: [{ productId: PRODUCT_ID, quantity: 2, unitPrice: '1200.50' }],
      }),
    );
  });

  it('no sobrescribe un conflicto de versión y permite recargar la orden', async () => {
    let currentOrder = order;
    mockApiServer.use(
      http.get(`/api/purchases/orders/${ORDER_ID}`, () =>
        HttpResponse.json(success(currentOrder)),
      ),
      http.put(`/api/purchases/orders/${ORDER_ID}`, () => {
        currentOrder = {
          ...order,
          supplierName: 'Cambio de otro usuario',
          version: 8,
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
    renderForm(`/ordenes/${ORDER_ID}/editar`, '/ordenes/:orderId/editar');

    expect(await screen.findByDisplayValue('Proveedor inicial')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(
      await screen.findByRole('heading', {
        name: 'La orden cambió mientras la editabas',
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Recargar orden' }));

    expect(
      await screen.findByDisplayValue('Cambio de otro usuario'),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', {
        name: 'La orden cambió mientras la editabas',
      }),
    ).not.toBeInTheDocument();
  });

  it('reintenta una proyección pendiente con la misma clave de idempotencia', async () => {
    const keys: Array<string | null> = [];
    mockApiServer.use(
      http.get('/api/purchases/products', () =>
        HttpResponse.json({
          ...success([product]),
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
      ),
      http.post('/api/purchases/orders', ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        if (keys.length === 1) {
          return HttpResponse.json(
            {
              error: true,
              statusCode: 409,
              code: 'PROJECTION_NOT_READY',
              message: 'El catálogo todavía se está sincronizando',
              source: 'purchases',
            },
            { status: 409, headers: { 'Retry-After': '0' } },
          );
        }
        return HttpResponse.json(success(order, 201), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderForm('/ordenes/nueva', '/ordenes/nueva');

    await user.type(screen.getByLabelText('Proveedor'), 'Proveedor inicial');
    await user.click(screen.getByLabelText(/Buscar producto/));
    await user.click(
      await screen.findByRole('option', { name: /Laptop profesional/ }),
    );
    await user.type(screen.getByLabelText('Precio unitario'), '1200.50');
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }));

    expect(
      await screen.findByRole('heading', { name: 'Órdenes guardadas' }),
    ).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('cierra los resultados del producto al hacer clic fuera o salir con Tab', async () => {
    mockApiServer.use(
      http.get('/api/purchases/products', () =>
        HttpResponse.json({
          ...success([product]),
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
      ),
    );
    const user = userEvent.setup();
    renderForm('/ordenes/nueva', '/ordenes/nueva');
    const search = screen.getByLabelText('Buscar producto de la línea 1');

    await user.click(search);
    expect(await screen.findByRole('listbox')).toBeVisible();
    await user.click(
      screen.getByRole('heading', { name: 'Líneas de la orden' }),
    );
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(search).toHaveAttribute('aria-expanded', 'false');

    await user.click(search);
    expect(await screen.findByRole('listbox')).toBeVisible();
    await user.click(screen.getByLabelText('Cantidad'));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Elegir un resultado sigue funcionando: el clic dentro no la cierra antes.
    await user.click(search);
    await user.click(
      await screen.findByRole('option', { name: /Laptop profesional/ }),
    );
    expect(
      screen.getByRole('group', {
        name: 'Producto seleccionado de la línea 1',
      }),
    ).toBeVisible();
  });

  it('marca la línea exacta cuando el producto quedó inactivo', async () => {
    let requests = 0;
    mockApiServer.use(
      http.get('/api/purchases/products', () =>
        HttpResponse.json({
          ...success([product]),
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
      ),
      http.post('/api/purchases/orders', () => {
        requests += 1;
        return HttpResponse.json(
          {
            error: true,
            statusCode: 409,
            code: 'PRODUCT_INACTIVE',
            message: 'No se puede operar una orden con productos inactivos',
            source: 'purchases',
            details: [
              {
                field: 'lines[0].productId',
                code: 'PRODUCT_INACTIVE',
                message: 'El producto LAP-14-PRO se encuentra inactivo',
              },
            ],
          },
          { status: 409 },
        );
      }),
    );
    const user = userEvent.setup();
    renderForm('/ordenes/nueva', '/ordenes/nueva');

    await user.type(screen.getByLabelText('Proveedor'), 'Proveedor inicial');
    await user.click(screen.getByLabelText(/Buscar producto/));
    await user.click(
      await screen.findByRole('option', { name: /Laptop profesional/ }),
    );
    await user.type(screen.getByLabelText('Precio unitario'), '1200.50');
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }));

    expect(
      await screen.findByText('El producto LAP-14-PRO se encuentra inactivo'),
    ).toBeVisible();
    expect(requests).toBe(1);
  });
});
