import { expect, test } from '@playwright/test';
import { mockPreferences } from './support/preferences';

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

const order = {
  id: '10000000-0000-4000-8000-000000000001',
  requesterId: '20000000-0000-4000-8000-000000000002',
  supplierName: 'Proveedor del Norte',
  currency: 'MXN',
  status: 'DRAFT',
  totalAmount: '12500.50',
  version: 1,
  lastModifiedBy: '00000000-0000-4000-8000-000000000001',
  submittedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-04T15:00:00.000Z',
  updatedAt: '2026-12-04T15:00:00.000Z',
  lines: [],
};

test('muestra estadísticas y permite al ADMIN filtrar órdenes', async ({
  page,
}) => {
  await mockPreferences(page);
  const requestedOrderUrls: string[] = [];
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Sesión iniciada exitosamente',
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
          totalOrders: 4,
          draftOrders: 1,
          submittedOrders: 2,
          cancelledOrders: 1,
          submittedAmount: '25000.00',
          draftAmount: '12500.50',
          currency: 'MXN',
          topSuppliers: [
            {
              supplierName: 'Proveedor del Norte',
              orderCount: 3,
              totalAmount: '37500.50',
            },
          ],
        },
      },
    }),
  );
  await page.route('**/api/purchases/orders?**', (route) => {
    expect(route.request().headers()['authorization']).toContain('Bearer ');
    const url = route.request().url();
    requestedOrderUrls.push(url);
    const query = new URL(url).searchParams;
    const limit = Number(query.get('limit'));
    return route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Órdenes obtenidas',
        data: [order],
        meta: { page: 1, limit, total: 1, totalPages: 1 },
      },
    });
  });

  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('admin@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(page.getByText('Órdenes totales')).toBeVisible();
  await expect(page.getByText('$25,000.00 MXN')).toBeVisible();

  await page.getByRole('link', { name: 'Órdenes' }).click();
  await expect(
    page.getByRole('heading', { name: 'Órdenes de compra' }),
  ).toBeVisible();
  await expect(page.getByLabel('UUID del solicitante')).toBeVisible();
  await expect(page.getByText('Proveedor del Norte')).toBeVisible();

  await page.getByLabel('Estado').selectOption('DRAFT');
  await expect.poll(() => requestedOrderUrls.at(-1)).toContain('status=DRAFT');

  const requesterId = '20000000-0000-4000-8000-000000000002';
  await page.getByLabel('UUID del solicitante').fill(requesterId);
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expect
    .poll(() => requestedOrderUrls.at(-1))
    .toContain(`requesterId=${requesterId}`);
});
