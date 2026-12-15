import { expect, test, type BrowserContext } from '@playwright/test';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function token(system = 'INVENTORY', role = 'INVENTORY_MANAGER') {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: '00000000-0000-4000-8000-000000000001', email: 'gestor@techdistribution.test', role, system, iat: now, exp: now + 900, iss: 'techdistribution-auth', aud: 'techdistribution-api' })}.test-signature`;
}
function envelope(data: unknown) {
  return { error: false, statusCode: 200, message: 'OK', data };
}
async function mockApi(context: BrowserContext) {
  let product = {
    id,
    sku: 'LAP-1',
    name: 'Laptop',
    stockOnHand: 10,
    active: true,
    version: 1,
    unit: 'UNIT',
    createdBy: 'actor',
    createdByName: 'Gestor',
    updatedBy: 'actor',
    updatedByName: 'Gestor',
    createdAt: '2026-12-05T12:00:00Z',
    updatedAt: '2026-12-05T12:00:00Z',
  };
  const writes: Record<string, unknown>[] = [];
  await context.route('**/api/**', async (route) => {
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
            consoleAccess: false,
            createdAt: '2026-12-01T10:00:00.000Z',
            assignments: [],
          },
        },
      });
      return;
    }

    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === '/api/inventory/me/notifications/stream') {
      // Sin flujo en vivo la campana consulta cada cierto tiempo.
      await route.fulfill({ status: 503, body: '' });
      return;
    }
    let data: unknown;
    if (path === '/api/auth/login') {
      expect(request.postDataJSON().system).toBe('INVENTORY');
      data = { accessToken: token(), tokenType: 'Bearer', expiresIn: 900 };
    } else if (path === '/api/auth/logout') data = null;
    else if (path === '/api/inventory/me/notifications')
      data = {
        items: [
          {
            id: '00000000-0000-4000-8000-0000000000b1',
            type: 'LOW_STOCK',
            title: 'Existencias bajas',
            body: 'Mouse (MOU-1) bajó a 3 unidades.',
            link: '/productos',
            createdAt: new Date().toISOString(),
            readAt: null,
          },
        ],
        nextCursor: null,
        unreadCount: 1,
      };
    else if (path === '/api/inventory/me/preferences')
      data = { theme: 'dark', updatedAt: '2026-12-14T10:00:00.000000Z' };
    else if (path.endsWith('/stats'))
      data = {
        totalProducts: 1,
        activeProducts: 1,
        inactiveProducts: 0,
        outOfStockProducts: 0,
        totalUnitsOnHand: 10,
        lowStockProducts: [product],
        topStockProducts: [product],
      };
    else if (path.endsWith('/stock-adjustments')) {
      await route.fulfill({
        json: {
          ...envelope([
            {
              id: 'history',
              productVersion: product.version,
              adjustmentType: 'CORRECTION',
              previousStock: 10,
              newStock: product.stockOnHand,
              delta: product.stockOnHand - 10,
              reason: 'Merma',
              actorName: 'Gestor',
              requestId: 'trace-history',
              createdAt: product.updatedAt,
            },
          ]),
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        },
      });
      return;
    } else if (request.method() === 'PUT') {
      const input = request.postDataJSON();
      expect(input.expectedVersion).toBe(product.version);
      writes.push(input);
      product = { ...product, ...input, version: product.version + 1 };
      data = product;
    } else if (path === `/api/inventory/products/${id}`) data = product;
    else if (
      path === '/api/inventory/products' &&
      request.method() === 'POST'
    ) {
      const input = request.postDataJSON();
      product = { ...product, ...input };
      writes.push(input);
      data = product;
    } else if (path === '/api/inventory/products') {
      await route.fulfill({
        json: {
          ...envelope([product]),
          meta: {
            page: Number(url.searchParams.get('page') ?? 1),
            limit: 20,
            total: 1,
            totalPages: 1,
          },
        },
      });
      return;
    } else throw new Error(`Ruta inesperada: ${path}`);
    await route.fulfill({ json: envelope(data) });
  });
  return writes;
}

test('gestor registra, edita, ajusta, consulta historial y desactiva con versiones', async ({
  context,
  page,
}) => {
  const writes = await mockApi(context);
  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('gestor@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Resumen de Inventario' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Avisos, 1 sin leer' }).click();
  await expect(
    page.getByRole('region', { name: 'Avisos' }).getByText('Existencias bajas'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Avisos' })).toHaveCount(0);
  const accountTrigger = page.getByRole('button', { name: 'Mi cuenta' });
  await expect(accountTrigger).toContainText('Gestor de inventario');
  await accountTrigger.click();
  const accountDialog = page.getByRole('dialog');
  await expect(
    accountDialog.getByRole('heading', { name: 'Usuario de prueba' }),
  ).toBeVisible();
  await expect(
    accountDialog.getByRole('heading', { name: 'Datos de contacto' }),
  ).toBeVisible();
  await expect(accountDialog.getByText('Gestor de inventario')).toBeVisible();
  await expect(accountDialog.getByText(/Compras/)).toHaveCount(0);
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
  // Con una contraseña a medio escribir, un clic fuera no descarta el cambio.
  await accountDialog.getByLabel('Contraseña actual').fill('secret');
  await page.mouse.click(5, 5);
  await expect(accountDialog.getByLabel('Contraseña actual')).toHaveValue(
    'secret',
  );
  await accountDialog
    .getByRole('button', { name: 'Volver a mi perfil' })
    .click();
  // En el perfil, un clic fuera cierra el gafete.
  await page.mouse.click(5, 5);
  await expect(accountDialog).toHaveCount(0);
  await page.getByRole('link', { name: 'Alta de producto' }).click();
  await page.getByLabel('SKU', { exact: true }).fill('LAP-1');
  await page.getByLabel('Nombre', { exact: true }).fill('Laptop');
  await page.getByLabel('Existencias (piezas)').fill('10');
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(
    page.getByRole('heading', { name: 'Laptop', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Editar producto' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Laptop profesional');
  await page.getByRole('button', { name: 'Guardar producto' }).click();
  await expect(
    page.getByRole('heading', { name: 'Laptop profesional', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Ajustar existencias' }).click();
  await page.getByLabel('Tipo de ajuste').selectOption('out');
  await page.getByLabel('Cantidad de piezas').fill('3');
  await page.getByLabel('Motivo', { exact: true }).fill('Merma');
  await page.getByRole('button', { name: 'Guardar ajuste' }).click();
  await expect(
    page.getByRole('table', { name: 'Historial de existencias' }),
  ).toContainText('Merma');
  await expect(page.getByText('trace-history')).toBeVisible();
  expect(writes[2]).toMatchObject({
    stockOnHand: 7,
    reason: 'Merma',
    expectedVersion: 2,
  });
  await page.getByRole('link', { name: 'Volver al producto' }).click();
  await page.getByRole('button', { name: 'Desactivar producto' }).click();
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.getByText('Inactivo', { exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  // Al cerrar sesión se olvida el tema y el inicio de sesión queda en claro.
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(writes[3]).toMatchObject({ active: false, expectedVersion: 3 });
});

test('un token de Compras muestra sin acceso y no consulta Inventario', async ({
  context,
  page,
}) => {
  await context.addCookies([
    {
      name: 'td_csrf_inventory',
      value: 'proof',
      url: 'http://127.0.0.1:4174/',
    },
  ]);
  let inventoryCalls = 0;
  await context.route('**/api/inventory/**', (route) => {
    inventoryCalls++;
    return route.abort();
  });
  await context.route('**/api/auth/refresh', (route) =>
    route.fulfill({
      json: envelope({
        accessToken: token('PURCHASES', 'PURCHASES_AGENT'),
        expiresIn: 900,
        tokenType: 'Bearer',
      }),
    }),
  );
  await page.goto('./');
  await expect(
    page.getByRole('heading', { name: 'No tienes acceso a Inventario' }),
  ).toBeVisible();
  expect(inventoryCalls).toBe(0);
});

test('un cambio de rol lleva al login con el mensaje del servidor', async ({
  context,
  page,
}) => {
  await mockApi(context);
  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('gestor@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Resumen de Inventario' }),
  ).toBeVisible();
  await context.route('**/api/inventory/products?**', (route) =>
    route.fulfill({
      status: 403,
      json: {
        error: true,
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'Tu rol cambió. Vuelve a iniciar sesión',
        source: 'inventory',
      },
    }),
  );
  await page.getByRole('link', { name: 'Catálogo', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  await expect(
    page.getByText('Tu rol cambió. Vuelve a iniciar sesión'),
  ).toBeVisible();
});

test('catálogo funciona en teléfono y conserva filtros al navegar', async ({
  context,
  page,
}) => {
  await mockApi(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./login');
  await page
    .getByLabel('Correo electrónico')
    .fill('gestor@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('link', { name: 'Catálogo', exact: true }).click();
  await page.getByLabel('Buscar por nombre o SKU').fill('LAP');
  await page.getByLabel('Estado', { exact: true }).selectOption('true');
  await expect(
    page.getByRole('table', { name: 'Catálogo de productos' }),
  ).toContainText('Laptop');
  // Los filtros quedan en el estado del historial, no en la dirección.
  await expect(page).toHaveURL(/\/productos$/);
  const historyState = await page.evaluate(() =>
    JSON.stringify(window.history.state),
  );
  expect(historyState).toMatch(/search=LAP.*active=true/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath('catalog-mobile.png'),
    fullPage: true,
  });
});
