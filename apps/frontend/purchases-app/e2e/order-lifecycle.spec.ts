import { expect, test } from '@playwright/test';
import { mockPreferences } from './support/preferences';

const ORDER_ID = '10000000-0000-4000-8000-000000000001';

function createAdminToken(): string {
  const now = Math.floor(Date.now() / 1_000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: '00000000-0000-4000-8000-000000000001',
    email: 'admin@techdistribution.test',
    role: 'ADMIN',
    system: 'PURCHASES',
    iat: now,
    exp: now + 900,
    iss: 'techdistribution-auth',
    aud: 'techdistribution-api',
  })}.test-signature`;
}

const draftOrder = {
  id: ORDER_ID,
  requesterId: '00000000-0000-4000-8000-000000000001',
  supplierName: 'Proveedor Central',
  currency: 'MXN',
  status: 'DRAFT',
  totalAmount: '2401.00',
  version: 1,
  lastModifiedBy: '00000000-0000-4000-8000-000000000001',
  submittedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-04T15:00:00.000Z',
  updatedAt: '2026-12-04T15:00:00.000Z',
  lines: [
    {
      id: '30000000-0000-4000-8000-000000000003',
      position: 1,
      productId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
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

function envelope(data: unknown, message = 'Operación exitosa') {
  return { error: false, statusCode: 200, message, data };
}

test('consulta historial, envía y cancela una orden con control de versión', async ({
  page,
}) => {
  await mockPreferences(page);
  let currentOrder = draftOrder;
  let submitRequest: { body: unknown; key?: string } | undefined;
  let cancelRequest: { body: unknown; key?: string } | undefined;

  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: envelope(
        {
          accessToken: createAdminToken(),
          tokenType: 'Bearer',
          expiresIn: 900,
        },
        'Sesión iniciada',
      ),
    }),
  );
  await page.route('**/api/purchases/orders/stats', (route) =>
    route.fulfill({
      status: 200,
      json: envelope({
        totalOrders: 1,
        draftOrders: currentOrder.status === 'DRAFT' ? 1 : 0,
        submittedOrders: currentOrder.status === 'SUBMITTED' ? 1 : 0,
        cancelledOrders: currentOrder.status === 'CANCELLED' ? 1 : 0,
        submittedAmount:
          currentOrder.status === 'SUBMITTED'
            ? currentOrder.totalAmount
            : '0.00',
        draftAmount:
          currentOrder.status === 'DRAFT' ? currentOrder.totalAmount : '0.00',
        currency: 'MXN',
        topSuppliers: [],
      }),
    }),
  );
  await page.route(`**/api/purchases/orders/${ORDER_ID}/history`, (route) =>
    route.fulfill({
      status: 200,
      json: envelope([
        {
          id: '40000000-0000-4000-8000-000000000004',
          orderId: ORDER_ID,
          orderVersion: 1,
          action: 'CREATED',
          fromStatus: null,
          toStatus: 'DRAFT',
          actorUserId: draftOrder.requesterId,
          requestId: '50000000-0000-4000-8000-000000000005',
          changes: { supplierName: draftOrder.supplierName, lineCount: 1 },
          createdAt: draftOrder.createdAt,
        },
      ]),
    }),
  );
  await page.route(`**/api/purchases/orders/${ORDER_ID}/submit`, (route) => {
    submitRequest = {
      body: route.request().postDataJSON(),
      key: route.request().headers()['idempotency-key'],
    };
    currentOrder = {
      ...currentOrder,
      status: 'SUBMITTED',
      version: 2,
      submittedAt: '2026-12-04T16:00:00.000Z',
    };
    return route.fulfill({ status: 200, json: envelope(currentOrder) });
  });
  await page.route(`**/api/purchases/orders/${ORDER_ID}/cancel`, (route) => {
    cancelRequest = {
      body: route.request().postDataJSON(),
      key: route.request().headers()['idempotency-key'],
    };
    currentOrder = {
      ...currentOrder,
      status: 'CANCELLED',
      version: 3,
      cancelledAt: '2026-12-04T17:00:00.000Z',
    };
    return route.fulfill({ status: 200, json: envelope(currentOrder) });
  });
  await page.route(`**/api/purchases/orders/${ORDER_ID}`, (route) =>
    route.fulfill({ status: 200, json: envelope(currentOrder) }),
  );
  await page.route('**/api/purchases/orders?**', (route) => {
    const request = route.request();
    if (
      request.method() !== 'GET' ||
      new URL(request.url()).pathname !== '/api/purchases/orders'
    ) {
      return route.fallback();
    }
    return route.fulfill({
      status: 200,
      json: {
        ...envelope([currentOrder]),
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
  });

  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('admin@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('link', { name: 'Órdenes' }).click();
  await expect(
    page.getByRole('heading', { name: 'Órdenes de compra' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ver' }).click();
  await expect(
    page.getByRole('heading', { name: 'Orden 10000000' }),
  ).toBeVisible();

  await expect(
    page.getByText('Laptop profesional', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Laptop profesional actualizada')).toBeVisible();
  await page.getByRole('button', { name: 'Historial' }).click();
  await expect(page.getByText('Orden creada')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar historial' }).click();

  await page.getByRole('button', { name: 'Enviar orden' }).click();
  await page.getByRole('button', { name: 'Confirmar envío' }).click();
  await expect(
    page.getByText('La orden se envió correctamente.'),
  ).toBeVisible();
  expect(submitRequest?.body).toEqual({ expectedVersion: 1 });
  expect(submitRequest?.key).toMatch(/^[0-9a-f-]{36}$/i);

  await page.getByRole('button', { name: 'Cancelar orden' }).click();
  await page.getByLabel('Motivo opcional').fill('Proveedor sin disponibilidad');
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(
    page.getByText('La orden se canceló correctamente.'),
  ).toBeVisible();
  expect(cancelRequest?.body).toEqual({
    expectedVersion: 2,
    reason: 'Proveedor sin disponibilidad',
  });
  expect(cancelRequest?.key).toMatch(/^[0-9a-f-]{36}$/i);
  await expect(page.getByText('Cancelada').first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Cancelar orden' }),
  ).toHaveCount(0);
});
