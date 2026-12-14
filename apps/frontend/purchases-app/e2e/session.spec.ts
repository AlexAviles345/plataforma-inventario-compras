import { expect, test, type Page } from '@playwright/test';
import { mockPreferences } from './support/preferences';

function createAccessToken(
  role: 'ADMIN' | 'PURCHASES_AGENT' = 'PURCHASES_AGENT',
): string {
  const now = Math.floor(Date.now() / 1_000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: '00000000-0000-4000-8000-000000000001',
    email: 'agent@techdistribution.test',
    role,
    system: 'PURCHASES',
    iat: now,
    exp: now + 900,
    iss: 'techdistribution-auth',
    aud: 'techdistribution-api',
  })}.test-signature`;
}

function sessionEnvelope(
  role: 'ADMIN' | 'PURCHASES_AGENT' = 'PURCHASES_AGENT',
) {
  return {
    error: false,
    statusCode: 200,
    message: 'Sesión iniciada exitosamente',
    data: {
      accessToken: createAccessToken(role),
      tokenType: 'Bearer',
      expiresIn: 900,
    },
  };
}

async function mockRefresh(page: Page) {
  await page.route('**/api/auth/refresh', async (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('e2e-proof');
    await route.fulfill({ status: 200, json: sessionEnvelope() });
  });
}

async function mockPurchasesReads(page: Page) {
  await page.route('**/api/purchases/orders/stats', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Estadísticas obtenidas',
        data: {
          totalOrders: 0,
          draftOrders: 0,
          submittedOrders: 0,
          cancelledOrders: 0,
          submittedAmount: '0.00',
          draftAmount: '0.00',
          currency: 'MXN',
          topSuppliers: [],
        },
      },
    }),
  );
  await page.route('**/api/purchases/orders?**', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Órdenes obtenidas',
        data: [],
        meta: { page: 1, limit: 5, total: 0, totalPages: 0 },
      },
    }),
  );
}

test('inicia sesión solicitando explícitamente el sistema PURCHASES', async ({
  page,
}) => {
  await mockPreferences(page);
  await mockPurchasesReads(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Perfil',
        data: {
          id: 'fixture',
          email: 'agent@techdistribution.test',
          givenNames: 'Agente',
          firstSurname: 'de compras',
          secondSurname: null,
          fullName: 'Agente de compras',
          assignments: [{ system: 'PURCHASES', role: 'PURCHASES_AGENT' }],
        },
      },
    }),
  );
  await page.route('**/api/auth/login', async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      email: 'agent@techdistribution.test',
      password: 'secret',
      system: 'PURCHASES',
    });
    await route.fulfill({ status: 200, json: sessionEnvelope() });
  });
  await page.goto('./login');

  await page
    .getByLabel('Correo electrónico')
    .fill('agent@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  const accountTrigger = page.getByRole('button', { name: 'Mi cuenta' });
  await expect(accountTrigger).toContainText('Agente de compras');
  await accountTrigger.click();
  const accountDialog = page.getByRole('dialog');
  await expect(
    accountDialog.getByRole('heading', { name: 'Mi cuenta' }),
  ).toBeVisible();
  await expect(
    accountDialog.getByRole('heading', { name: 'Tu acceso en Compras' }),
  ).toBeVisible();
  const purchasesAccess = accountDialog
    .getByRole('heading', { name: 'Tu acceso en Compras' })
    .locator('xpath=../..');
  await expect(
    purchasesAccess.getByText('Agente de compras', { exact: true }),
  ).toBeVisible();
  await expect(accountDialog.getByText(/Inventario/)).toHaveCount(0);
  await expect(accountDialog.getByLabel('Contraseña actual')).toHaveCount(0);
  expect(
    await accountDialog.evaluate(
      (dialog) => dialog.parentElement?.parentElement === document.body,
    ),
  ).toBe(true);
  expect(
    await accountDialog.evaluate(
      (dialog) => getComputedStyle(dialog.parentElement!).zIndex,
    ),
  ).toBe('100');
  await accountDialog.getByRole('button', { name: /Seguridad/ }).click();
  await expect(accountDialog.getByLabel('Contraseña actual')).toBeVisible();
  await accountDialog
    .getByRole('button', { name: 'Volver a mi perfil' })
    .click();
  await accountDialog.getByRole('button', { name: 'Cerrar mi cuenta' }).click();
  // Durante la sesión solo se recuerda el tema; nunca tokens.
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([
    'techdistribution.purchases.theme',
  ]);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('restaura la sesión y propaga logout a otra ventana', async ({
  context,
}) => {
  await mockPreferences(context, 'dark');
  await context.addCookies([
    {
      name: 'td_csrf_purchases',
      value: 'e2e-proof',
      url: 'http://127.0.0.1:4175/',
      sameSite: 'Strict',
    },
  ]);
  const first = await context.newPage();
  const second = await context.newPage();
  await mockRefresh(first);
  await mockRefresh(second);
  await mockPurchasesReads(first);
  await mockPurchasesReads(second);
  await first.route('**/api/auth/logout', async (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('e2e-proof');
    await route.fulfill({
      status: 200,
      json: {
        error: false,
        statusCode: 200,
        message: 'Sesión cerrada exitosamente',
        data: null,
      },
    });
  });

  await Promise.all([first.goto('./'), second.goto('./')]);
  await expect(first.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(first.locator('html')).toHaveClass(/dark/);

  await first.getByRole('button', { name: 'Cerrar sesión' }).click();
  await first
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar sesión' })
    .click();

  await expect(
    first.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  await expect(
    second.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  // Al cerrar sesión se olvida el tema y el inicio de sesión queda en claro.
  for (const window of [first, second]) {
    await expect(window.locator('html')).not.toHaveClass(/dark/);
    expect(await window.evaluate(() => localStorage.length)).toBe(0);
  }
});
