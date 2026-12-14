import { expect, test } from '@playwright/test';
import { mockPreferences } from './support/preferences';

const PRODUCT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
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
  requesterId: '00000000-0000-4000-8000-000000000001',
  supplierName: 'Proveedor inicial',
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

test('crea y edita un borrador con catálogo, idempotencia y versión', async ({
  page,
}) => {
  await mockPreferences(page);
  let listedOrder = order;
  let createRequest: { body: unknown; key: string | undefined } | undefined;
  let updateBody: unknown;

  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Sesión iniciada',
        data: {
          accessToken: createAdminToken(),
          tokenType: 'Bearer',
          expiresIn: 900,
        },
      },
    }),
  );
  await page.route('**/api/purchases/orders/stats', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Estadísticas obtenidas',
        data: {
          totalOrders: 1,
          draftOrders: 1,
          submittedOrders: 0,
          cancelledOrders: 0,
          submittedAmount: '0.00',
          draftAmount: '2401.00',
          currency: 'MXN',
          topSuppliers: [],
        },
      },
    }),
  );
  await page.route('**/api/purchases/suppliers?**', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Proveedores obtenidos',
        data: [],
      },
    }),
  );
  await page.route('**/api/purchases/products?**', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Productos obtenidos',
        data: [product],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      },
    }),
  );
  await page.route(`**/api/purchases/orders/${ORDER_ID}`, async (route) => {
    if (route.request().method() === 'PUT') {
      updateBody = route.request().postDataJSON();
      listedOrder = {
        ...listedOrder,
        supplierName: 'Proveedor actualizado',
        version: 2,
      };
      return route.fulfill({
        status: 200,
        json: {
          error: false,
          statusCode: 200,
          message: 'Orden actualizada',
          data: listedOrder,
        },
      });
    }
    return route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Orden obtenida',
        data: listedOrder,
      },
    });
  });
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
        error: false,
        statusCode: 200,
        message: 'Órdenes obtenidas',
        data: [listedOrder],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
  });
  await page.route('**/api/purchases/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    createRequest = {
      body: route.request().postDataJSON(),
      key: route.request().headers()['idempotency-key'],
    };
    return route.fulfill({
      status: 201,
      json: {
        error: false,
        statusCode: 201,
        message: 'Orden creada',
        data: listedOrder,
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
  await page.getByRole('link', { name: 'Nueva orden' }).click();
  await expect(
    page.getByRole('heading', { name: 'Nueva orden de compra' }),
  ).toBeVisible();

  await page.getByLabel('Proveedor', { exact: true }).fill('Proveedor inicial');
  await page.getByLabel('Buscar producto de la línea 1').click();
  await page.getByRole('option', { name: /Laptop profesional/ }).click();
  await page.getByLabel('Cantidad').fill('2');
  await page.getByLabel('Precio unitario').fill('1200.5');
  await expect(
    page.getByText('Total estimado').locator('..').getByText('$2,401.00 MXN'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Crear borrador' }).click();

  await expect(page.getByText(/se creó como borrador/)).toBeVisible();
  expect(createRequest?.key).toMatch(/^[0-9a-f-]{36}$/i);
  expect(createRequest?.body).toEqual({
    supplierName: 'Proveedor inicial',
    lines: [{ productId: PRODUCT_ID, quantity: 2, unitPrice: '1200.50' }],
  });

  await page.getByRole('link', { name: 'Editar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Editar orden' }),
  ).toBeVisible();
  await page
    .getByLabel('Proveedor', { exact: true })
    .fill('Proveedor actualizado');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText(/se actualizó correctamente/)).toBeVisible();
  expect(updateBody).toEqual({
    expectedVersion: 1,
    supplierName: 'Proveedor actualizado',
    lines: [{ productId: PRODUCT_ID, quantity: 2, unitPrice: '1200.50' }],
  });
});
