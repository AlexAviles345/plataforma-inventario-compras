import { expect, test } from '@playwright/test';

function token(system: string) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: '00000000-0000-4000-8000-000000000001', email: 'admin@techdistribution.test', role: 'ADMIN', system, iat: now, exp: now + 900, iss: 'techdistribution-auth', aud: 'techdistribution-api' })}.test-signature`;
}
const envelope = (data: unknown) => ({
  error: false,
  statusCode: 200,
  message: 'OK',
  data,
});

test('las tres PWA conservan workers y cachés independientes', async ({
  context,
}) => {
  const admin = await context.newPage();
  const inventory = await context.newPage();
  const purchases = await context.newPage();
  await admin.goto('/front-1/login');
  await inventory.goto('/front-2/login');
  await purchases.goto('/front-3/login');
  for (const page of [admin, inventory, purchases]) {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller)
        await new Promise<void>((resolve) =>
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => resolve(),
            { once: true },
          ),
        );
    });
  }
  const scopes = await inventory.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations())
      .map((worker) => new URL(worker.scope).pathname)
      .sort(),
  );
  expect(scopes).toEqual(['/front-1/', '/front-2/', '/front-3/']);
  const caches = await inventory.evaluate(async () => window.caches.keys());
  for (const prefix of ['td-frontend', 'td-purchases', 'td-inventory'])
    expect(caches.some((name) => name.startsWith(prefix))).toBe(true);
  await context.setOffline(true);
  await inventory.goto('/front-2/productos');
  await expect(
    inventory.getByRole('heading', { name: 'Estás sin conexión' }),
  ).toBeVisible();
  await expect(inventory.getByText(/ajustar las existencias/)).toBeVisible();
  await purchases.goto('/front-3/ordenes');
  await expect(
    purchases.getByRole('heading', { name: 'Estás sin conexión' }),
  ).toBeVisible();
});

test('las tres aplicaciones conservan sesiones y logout independientes', async ({
  context,
}) => {
  const rotations = { console: 0, inventory: 0, purchases: 0 };
  await context.addCookies([
    {
      name: 'td_csrf_console',
      value: 'proof-console-0',
      url: 'http://127.0.0.1:4176/',
    },
    {
      name: 'td_csrf_inventory',
      value: 'proof-inventory-0',
      url: 'http://127.0.0.1:4176/',
    },
    {
      name: 'td_csrf_purchases',
      value: 'proof-purchases-0',
      url: 'http://127.0.0.1:4176/',
    },
  ]);
  await context.route('**/api-*/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/api-1/me') {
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
            assignments: [],
          },
        },
      });
      return;
    }

    const path = new URL(route.request().url()).pathname;
    if (path === '/api-1/refresh') {
      const body = route.request().postDataJSON() as { system?: string } | null;
      const scope =
        body?.system === 'INVENTORY'
          ? 'inventory'
          : body?.system === 'PURCHASES'
            ? 'purchases'
            : 'console';
      expect(route.request().headers()['x-csrf-token']).toBe(
        `proof-${scope}-${rotations[scope]}`,
      );
      rotations[scope]++;
      const inventory = {
        accessToken: token('INVENTORY'),
        expiresIn: 900,
        tokenType: 'Bearer',
      };
      const purchases = { ...inventory, accessToken: token('PURCHASES') };
      await route.fulfill({
        headers: {
          'Set-Cookie': `td_csrf_${scope}=proof-${scope}-${rotations[scope]}; Path=/; SameSite=Strict`,
        },
        json: envelope(
          scope === 'purchases'
            ? { ...purchases, tokens: [purchases] }
            : scope === 'inventory'
              ? { ...inventory, tokens: [inventory] }
              : { ...inventory, tokens: [inventory, purchases] },
        ),
      });
      return;
    }
    if (path === '/api-1/logout') {
      const body = route.request().postDataJSON() as { system?: string } | null;
      const scope =
        body?.system === 'INVENTORY'
          ? 'inventory'
          : body?.system === 'PURCHASES'
            ? 'purchases'
            : 'console';
      await route.fulfill({
        headers: {
          'Set-Cookie': `td_csrf_${scope}=; Path=/; Max-Age=0`,
        },
        json: envelope(null),
      });
      return;
    }
    if (path === '/api-2/products/stats') {
      await route.fulfill({
        json: envelope({
          totalProducts: 0,
          activeProducts: 0,
          inactiveProducts: 0,
          outOfStockProducts: 0,
          totalUnitsOnHand: 0,
          lowStockProducts: [],
          topStockProducts: [],
        }),
      });
      return;
    }
    if (path === '/api-1/users/stats') {
      await route.fulfill({
        json: envelope({
          totalUsers: 0,
          activeUsers: 0,
          inactiveUsers: 0,
          inventoryUsers: 0,
          purchasesUsers: 0,
          adminUsers: 0,
        }),
      });
      return;
    }
    if (path === '/api-3/orders/stats') {
      await route.fulfill({
        json: envelope({
          totalOrders: 0,
          draftOrders: 0,
          submittedOrders: 0,
          cancelledOrders: 0,
          submittedAmount: '0.00',
          draftAmount: '0.00',
          currency: 'MXN',
          topSuppliers: [],
        }),
      });
      return;
    }
    await route.fulfill({
      json: {
        ...envelope([]),
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      },
    });
  });
  const inventory = await context.newPage();
  const purchases = await context.newPage();
  const admin = await context.newPage();
  await Promise.all([
    inventory.goto('/front-2/'),
    purchases.goto('/front-3/'),
    admin.goto('/front-1/'),
  ]);
  await expect(
    inventory.getByRole('heading', { name: 'Resumen de Inventario' }),
  ).toBeVisible();
  await expect(
    purchases.getByRole('heading', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await expect(admin).toHaveURL(/dashboard/);
  expect(rotations).toEqual({ console: 1, inventory: 1, purchases: 1 });
  await Promise.all([inventory.reload(), purchases.reload(), admin.reload()]);
  await expect(
    inventory.getByRole('heading', { name: 'Resumen de Inventario' }),
  ).toBeVisible();
  await expect(
    purchases.getByRole('heading', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await expect(admin).toHaveURL(/dashboard/);
  expect(rotations).toEqual({ console: 2, inventory: 2, purchases: 2 });
  await inventory
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await inventory
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await expect(inventory).toHaveURL(/front-2\/login/);
  await expect(
    purchases.getByRole('heading', { name: 'Resumen', exact: true }),
  ).toBeVisible();
  await expect(admin).toHaveURL(/dashboard/);
});
