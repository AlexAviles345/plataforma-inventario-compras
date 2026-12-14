import { expect, test, type Page } from '@playwright/test';
import { mockPreferences } from './support/preferences';

const PRODUCT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const ORDER_ID = '10000000-0000-4000-8000-000000000001';

function createAgentToken(): string {
  const now = Math.floor(Date.now() / 1_000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: '00000000-0000-4000-8000-000000000002',
    email: 'agent@techdistribution.test',
    role: 'PURCHASES_AGENT',
    system: 'PURCHASES',
    iat: now,
    exp: now + 900,
    iss: 'techdistribution-auth',
    aud: 'techdistribution-api',
  })}.test-signature`;
}

function envelope(
  data: unknown,
  statusCode = 200,
  message = 'Operación exitosa',
) {
  return { error: false, statusCode, message, data };
}

async function login(page: Page) {
  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('agent@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();
}

test('recorrido integral del agente: crea, consulta, envía y cierra sesión', async ({
  context,
  page,
}) => {
  await mockPreferences(page);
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
  let currentOrder:
    | (Record<string, unknown> & {
        status: string;
        version: number;
      })
    | undefined;
  const createKeys: string[] = [];

  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: envelope(
        {
          accessToken: createAgentToken(),
          tokenType: 'Bearer',
          expiresIn: 900,
        },
        200,
        'Sesión iniciada',
      ),
    }),
  );
  await page.route('**/api/auth/logout', (route) =>
    route.fulfill({
      status: 200,
      json: envelope(null, 200, 'Sesión cerrada exitosamente'),
    }),
  );
  await page.route('**/api/purchases/orders/stats', (route) =>
    route.fulfill({
      status: 200,
      json: envelope({
        totalOrders: currentOrder ? 1 : 0,
        draftOrders: currentOrder?.status === 'DRAFT' ? 1 : 0,
        submittedOrders: currentOrder?.status === 'SUBMITTED' ? 1 : 0,
        cancelledOrders: 0,
        submittedAmount:
          currentOrder?.status === 'SUBMITTED' ? '2401.00' : '0.00',
        draftAmount: currentOrder?.status === 'DRAFT' ? '2401.00' : '0.00',
        currency: 'MXN',
        topSuppliers: [],
      }),
    }),
  );
  await page.route('**/api/purchases/suppliers?**', (route) =>
    route.fulfill({
      status: 200,
      json: envelope([], 200, 'Proveedores obtenidos'),
    }),
  );
  await page.route('**/api/purchases/products?**', (route) =>
    route.fulfill({
      status: 200,
      json: {
        ...envelope([product]),
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      },
    }),
  );
  await page.route('**/api/purchases/orders', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    createKeys.push(route.request().headers()['idempotency-key'] ?? '');
    if (createKeys.length === 1) {
      return route.fulfill({
        status: 409,
        headers: { 'Retry-After': '0' },
        json: {
          error: true,
          statusCode: 409,
          code: 'PROJECTION_NOT_READY',
          message: 'El catálogo se está sincronizando',
          source: 'purchases',
        },
      });
    }
    currentOrder = {
      id: ORDER_ID,
      requesterId: '00000000-0000-4000-8000-000000000002',
      supplierName: 'Proveedor Central',
      currency: 'MXN',
      status: 'DRAFT',
      totalAmount: '2401.00',
      version: 1,
      lastModifiedBy: '00000000-0000-4000-8000-000000000002',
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
            stockOnHand: product.stockOnHand,
            entityVersion: product.entityVersion,
          },
        },
      ],
    };
    return route.fulfill({
      status: 201,
      json: envelope(currentOrder, 201, 'Orden creada'),
    });
  });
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
          actorUserId: '00000000-0000-4000-8000-000000000002',
          requestId: '50000000-0000-4000-8000-000000000005',
          changes: { supplierName: 'Proveedor Central', lineCount: 1 },
          createdAt: '2026-12-04T15:00:00.000Z',
        },
      ]),
    }),
  );
  await page.route(`**/api/purchases/orders/${ORDER_ID}/submit`, (route) => {
    currentOrder = {
      ...currentOrder!,
      status: 'SUBMITTED',
      version: 2,
      submittedAt: '2026-12-04T16:00:00.000Z',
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
        ...envelope(currentOrder ? [currentOrder] : []),
        meta: {
          page: 1,
          limit: 20,
          total: currentOrder ? 1 : 0,
          totalPages: currentOrder ? 1 : 0,
        },
      },
    });
  });

  await login(page);
  await page.getByRole('button', { name: 'Avisos, ninguno sin leer' }).click();
  await expect(page.getByText('No tienes avisos.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Órdenes' }).click();
  await page.getByRole('link', { name: 'Nueva orden' }).click();
  await expect(
    page.getByRole('heading', { name: 'Nueva orden de compra' }),
  ).toBeVisible();
  await page.getByLabel('Proveedor', { exact: true }).fill('Proveedor Central');
  await page.getByLabel(/Buscar producto/).click();
  await page.getByRole('option', { name: /Laptop profesional/ }).click();
  await page.getByLabel('Cantidad').fill('2');
  await page.getByLabel('Precio unitario').fill('1200.50');
  await page.getByRole('button', { name: 'Crear borrador' }).click();

  await expect(page.getByText(/se creó como borrador/)).toBeVisible();
  expect(createKeys).toHaveLength(2);
  expect(createKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
  expect(createKeys[1]).toBe(createKeys[0]);

  await page.getByRole('link', { name: 'Ver' }).click();
  const historyTrigger = page.getByRole('button', { name: 'Historial' });
  await historyTrigger.click();
  await expect(page.getByText('Orden creada')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(historyTrigger).toBeFocused();

  await page.getByRole('button', { name: 'Enviar orden' }).click();
  await expect(page.getByRole('button', { name: 'Volver' })).toBeFocused();
  await page.getByRole('button', { name: 'Confirmar envío' }).click();
  await expect(
    page.getByText('La orden se envió correctamente.'),
  ).toBeVisible();

  await context.setOffline(true);
  await expect(
    page.getByRole('status').filter({ hasText: 'Sin conexión' }),
  ).toBeVisible();
  await context.setOffline(false);
  await expect(
    page.getByRole('status').filter({ hasText: 'Conexión restablecida' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  const signOutDialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' });
  await expect(
    signOutDialog.getByRole('button', { name: 'Cancelar' }),
  ).toBeFocused();
  await signOutDialog.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(
    page.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
});
