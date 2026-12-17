import { expect, test, type Page } from '@playwright/test';

type SystemCode = 'INVENTORY' | 'PURCHASES';
type UserRole = 'ADMIN' | 'INVENTORY_MANAGER' | 'PURCHASES_AGENT';

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function accessToken(system: SystemCode, role: UserRole): string {
  const now = Math.floor(Date.now() / 1_000);
  const claims = {
    sub: '00000000-0000-4000-8000-000000000001',
    email: 'admin@techdistribution.test',
    role,
    system,
    iat: now,
    exp: now + 900,
    iss: 'techdistribution-auth',
    aud: 'techdistribution-api',
  };
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.contract-test`;
}

async function mockLogin(page: Page, role: UserRole) {
  await page.route('**/api/auth/login', async (route) => {
    const tokens =
      role === 'ADMIN'
        ? [
            {
              accessToken: accessToken('INVENTORY', 'ADMIN'),
              tokenType: 'Bearer',
              expiresIn: 900,
            },
            {
              accessToken: accessToken('PURCHASES', 'ADMIN'),
              tokenType: 'Bearer',
              expiresIn: 900,
            },
          ]
        : [
            {
              accessToken: accessToken(
                role === 'INVENTORY_MANAGER' ? 'INVENTORY' : 'PURCHASES',
                role,
              ),
              tokenType: 'Bearer',
              expiresIn: 900,
            },
          ];

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        error: false,
        statusCode: 200,
        message: 'Acceso concedido',
        data: {
          accessToken: tokens[0].accessToken,
          tokenType: 'Bearer',
          expiresIn: 900,
          tokens,
        },
      }),
    });
  });
}

const DASHBOARD_STATS: Record<string, object> = {
  '/api/auth/users/stats': {
    totalUsers: 1,
    activeUsers: 1,
    inactiveUsers: 0,
    inventoryUsers: 1,
    purchasesUsers: 1,
    adminUsers: 1,
  },
  '/api/inventory/products/stats': {
    totalProducts: 0,
    activeProducts: 0,
    inactiveProducts: 0,
    outOfStockProducts: 0,
    totalUnitsOnHand: 0,
    lowStockProducts: [],
    topStockProducts: [],
  },
  '/api/purchases/orders/stats': {
    totalOrders: 0,
    draftOrders: 0,
    submittedOrders: 0,
    cancelledOrders: 0,
    submittedAmount: '0.00',
    draftAmount: '0.00',
    currency: 'MXN',
    topSuppliers: [],
  },
};
const DASHBOARD_LISTS = new Set([
  '/api/auth/users',
  '/api/inventory/products',
  '/api/purchases/orders',
  '/api/auth/logbook',
  '/api/inventory/logbook',
  '/api/purchases/logbook',
]);

/**
 * Responde las consultas del panel (estadísticas y listados vacíos) para que la
 * prueba no dependa de servicios reales. Devuelve las rutas /api no previstas.
 */
async function mockDashboardData(page: Page): Promise<string[]> {
  const unexpected: string[] = [];
  await page.route('**/api/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/api/auth/me') {
      await route.fulfill({
        json: {
          error: false,
          statusCode: 200,
          message: 'Perfil',
          data: {
            id: 'fixture',
            email: 'usuario@techdistribution.test',
            givenNames: 'Usuario',
            firstSurname: 'de prueba',
            secondSurname: null,
            fullName: 'Usuario de prueba',
            phone: null,
            jobTitle: null,
            employeeNumber: null,
            consoleAccess: true,
            createdAt: '2026-12-01T10:00:00.000Z',
            assignments: [],
          },
        },
      });
      return;
    }

    const url = new URL(route.request().url());
    const ok = (data: unknown, meta?: object) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          error: false,
          statusCode: 200,
          message: 'Consulta exitosa',
          data,
          ...(meta ? { meta } : {}),
        }),
      });

    if (
      route.request().method() === 'GET' &&
      url.pathname === '/api/auth/me/preferences'
    ) {
      await ok({ theme: 'system', updatedAt: null });
      return;
    }
    if (
      route.request().method() === 'GET' &&
      url.pathname === '/api/auth/me/notifications'
    ) {
      await ok({
        items: [
          {
            id: '00000000-0000-4000-8000-0000000000a1',
            type: 'ACCESS_CHANGED',
            title: 'Te dieron acceso a la consola',
            body: 'Ahora tienes: Inventario · Administrador.',
            link: null,
            createdAt: new Date().toISOString(),
            readAt: null,
          },
        ],
        nextCursor: null,
        unreadCount: 1,
      });
      return;
    }
    if (url.pathname === '/api/auth/me/notifications/stream') {
      // Sin flujo en vivo la campana consulta cada cierto tiempo.
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    if (route.request().method() === 'GET' && url.pathname in DASHBOARD_STATS) {
      await ok(DASHBOARD_STATS[url.pathname]);
      return;
    }
    if (
      route.request().method() === 'GET' &&
      DASHBOARD_LISTS.has(url.pathname)
    ) {
      const limit = Number(url.searchParams.get('limit') ?? 20);
      await ok([], { page: 1, limit, total: 0, totalPages: 0 });
      return;
    }
    unexpected.push(`${route.request().method()} ${url.pathname}`);
    await route.fallback();
  });
  return unexpected;
}

async function login(page: Page) {
  await page.goto('/login');
  await page
    .getByLabel('Correo electrónico')
    .fill('admin@techdistribution.test');
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill('contract-test-password');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
}

test('un administrador inicia sesión una vez y ve todas sus secciones autorizadas', async ({
  page,
}) => {
  const unexpected = await mockDashboardData(page);
  await mockLogin(page, 'ADMIN');

  await login(page);
  await expect(page.getByRole('link', { name: 'Productos' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Órdenes de compra' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Usuarios', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Bitácora' })).toBeVisible();
  const bell = page.getByRole('button', { name: 'Avisos, 1 sin leer' });
  await bell.click();
  await expect(page.getByText('Te dieron acceso a la consola')).toBeVisible();
  await page.keyboard.press('Escape');
  const accountTrigger = page.getByRole('button', { name: 'Mi cuenta' });
  await expect(accountTrigger).toContainText('Administrador');
  await accountTrigger.click();
  const accountDialog = page.getByRole('dialog');
  await expect(
    accountDialog.getByRole('heading', { name: 'Usuario de prueba' }),
  ).toBeVisible();
  await expect(accountDialog.getByText('Datos de la persona')).toBeVisible();
  await expect(accountDialog.getByLabel('Contraseña actual')).toHaveCount(0);
  await accountDialog.getByRole('tab', { name: 'Seguridad' }).click();
  await expect(accountDialog.getByLabel('Contraseña actual')).toBeVisible();
  // Con una contraseña a medio escribir, un clic fuera no descarta el cambio.
  await accountDialog.getByLabel('Contraseña actual').fill('secret');
  await page.mouse.click(5, 5);
  await expect(accountDialog.getByLabel('Contraseña actual')).toHaveValue(
    'secret',
  );
  await accountDialog.getByRole('tab', { name: 'Perfil' }).click();
  // En el perfil, un clic fuera cierra el panel.
  await page.mouse.click(5, 5);
  await expect(accountDialog).toHaveCount(0);
  await expect(page.locator('header a[href="/inventario/"]')).toHaveCount(0);
  await expect(page.locator('header a[href="/compras/"]')).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('un gestor de inventario no ve compras ni administración y recibe acceso denegado', async ({
  page,
}) => {
  const unexpected = await mockDashboardData(page);
  await mockLogin(page, 'INVENTORY_MANAGER');
  await login(page);
  expect(unexpected).toEqual([]);

  await expect(
    page.getByRole('link', { name: 'Órdenes de compra' }),
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
  await page.evaluate(() => {
    window.history.pushState({}, '', '/administration/users');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(
    page.getByRole('heading', { name: 'Acceso no autorizado' }),
  ).toBeVisible();

  await page.evaluate(() => {
    window.history.pushState({}, '', '/purchases/orders');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  await expect(
    page.getByRole('heading', { name: 'Acceso no autorizado' }),
  ).toBeVisible();
});
