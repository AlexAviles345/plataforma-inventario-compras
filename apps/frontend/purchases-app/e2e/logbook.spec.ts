import { expect, test, type BrowserContext } from '@playwright/test';

// Lo propio de este sistema; el resto de la prueba es igual en Compras.
const SYSTEM = 'PURCHASES';
const API = '/api/purchases';
const RECORD_ID = '33333333-3333-4333-8333-333333333333';
const AUTHOR = {
  id: '00000000-0000-4000-8000-000000000003',
  fullName: 'Agente López',
  email: 'agente@techdistribution.test',
};
const CREATED = {
  action: 'ORDER_CREATED',
  label: 'Alta de orden de compra',
  table: 'purchase_orders',
  entity: 'Orden de compra',
  description: 'Alta de la orden de Periféricos Centro',
  data: {
    id: RECORD_ID,
    supplier_name: 'Periféricos Centro',
    status: 'DRAFT',
    total_amount: '1300.00',
    requester_id: '00000000-0000-4000-8000-000000000003',
  },
};
const UPDATED = {
  action: 'ORDER_SUBMITTED',
  label: 'Envío de orden de compra',
  description: 'Envío de la orden de Periféricos Centro',
  before: { status: 'DRAFT', version: 0 },
  after: { status: 'SUBMITTED', version: 1 },
  shown: 'Enviada',
};

function token(role = 'ADMIN') {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: '00000000-0000-4000-8000-000000000001', email: 'admin@techdistribution.test', role, system: SYSTEM, iat: now, exp: now + 900, iss: 'techdistribution-auth', aud: 'techdistribution-api' })}.test-signature`;
}

function entry(overrides: Record<string, unknown>) {
  return {
    id: '1',
    source: 'SYSTEM',
    module: 'Módulo',
    entity: CREATED.entity,
    affectedTable: CREATED.table,
    operation: 'INSERT',
    recordId: RECORD_ID,
    action: CREATED.action,
    description: CREATED.description,
    transactionId: 'tx-1',
    requestId: '11111111-1111-4111-8111-111111111111',
    previousData: null,
    newData: { ...CREATED.data, created_by: AUTHOR.id, version: 0 },
    user: AUTHOR,
    userRole: `${SYSTEM}:ADMIN`,
    dbUser: 'app_user@172.18.0.5',
    ip: '203.0.113.7',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    isSuccessful: true,
    errorMessage: null,
    createdAt: '2026-12-15T16:00:00.000Z',
    ...overrides,
  };
}

const ENTRIES = [
  entry({
    id: '4',
    operation: null,
    affectedTable: null,
    recordId: null,
    action: `${CREATED.action.replace('_CREATED', '_CREATE')}_FAILED`,
    description: 'Operación rechazada por validación',
    transactionId: null,
    newData: { code: 'VALIDATION_ERROR' },
    isSuccessful: false,
    errorMessage: 'Los datos enviados no son válidos',
    createdAt: '2026-12-15T18:00:00.000Z',
  }),
  entry({
    id: '3',
    operation: 'UPDATE',
    action: UPDATED.action,
    description: UPDATED.description,
    transactionId: 'tx-2',
    previousData: UPDATED.before,
    newData: UPDATED.after,
    createdAt: '2026-12-15T17:00:00.000Z',
  }),
  entry({
    id: '2',
    source: 'DATABASE',
    operation: 'UPDATE',
    action: 'UPDATE',
    description: null,
    transactionId: 'tx-db',
    user: null,
    userRole: null,
    ip: null,
    userAgent: null,
    dbUser: 'root@localhost',
    previousData: { version: 0 },
    newData: { version: 0 },
    createdAt: '2026-12-15T16:30:00.000Z',
  }),
  entry({}),
];

async function mockApi(context: BrowserContext) {
  await context.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const ok = (data: unknown, meta?: object) =>
      route.fulfill({
        json: { error: false, statusCode: 200, message: 'OK', data, meta },
      });
    if (path === '/api/auth/login')
      return ok({ accessToken: token(), tokenType: 'Bearer', expiresIn: 900 });
    if (path === '/api/auth/me')
      return ok({
        id: '00000000-0000-4000-8000-000000000001',
        email: 'admin@techdistribution.test',
        givenNames: 'Administrador',
        firstSurname: 'General',
        secondSurname: null,
        fullName: 'Administrador General',
        phone: null,
        jobTitle: null,
        employeeNumber: null,
        consoleAccess: false,
        createdAt: '2026-12-01T10:00:00.000Z',
        assignments: [{ system: SYSTEM, role: 'ADMIN' }],
      });
    if (path === `${API}/me/notifications/stream`)
      return route.fulfill({ status: 503, body: '' });
    if (path === `${API}/me/notifications`)
      return ok({ items: [], nextCursor: null, unreadCount: 0 });
    if (path === `${API}/me/preferences`)
      return ok({ theme: 'light', updatedAt: '2026-12-14T10:00:00.000Z' });
    if (path === `${API}/logbook`) {
      const operationOf = url.searchParams.get('operationOf');
      const target = ENTRIES.find((item) => item.id === operationOf);
      const data = target
        ? ENTRIES.filter((item) => item.transactionId === target.transactionId)
        : url.searchParams.get('recordId')
          ? ENTRIES.filter((item) => item.recordId === RECORD_ID)
          : ENTRIES;
      return ok(data, {
        page: 1,
        limit: Number(url.searchParams.get('limit')),
        total: data.length,
        totalPages: 1,
      });
    }
    return route.fulfill({
      status: 404,
      json: {
        error: true,
        statusCode: 404,
        code: 'NOT_FOUND',
        message: `Sin simular: ${path}`,
        source: 'test',
      },
    });
  });
}

test('el administrador consulta la bitácora y el detalle de una operación', async ({
  context,
  page,
}) => {
  await mockApi(context);
  await page.goto('./login?returnTo=%2Fbitacora');
  await page
    .getByLabel('Correo electrónico')
    .fill('admin@techdistribution.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('heading', { name: 'Bitácora' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Bitácora', exact: true }).first(),
  ).toBeVisible();
  const table = page.getByRole('table', { name: /Bitácora de/ });
  await expect(table).toContainText(UPDATED.label);
  await expect(table).toContainText('Base de datos');
  await expect(table).toContainText('Rechazado');
  await page.screenshot({
    path: test.info().outputPath('bitacora.png'),
    fullPage: true,
  });

  await page
    .getByRole('button', { name: `Ver detalle: ${UPDATED.label}` })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('heading', { name: UPDATED.label }),
  ).toBeVisible();
  await expect(dialog).toContainText(UPDATED.shown);
  await dialog
    .getByRole('button', { name: /Estado completo del registro/ })
    .click();
  await expect(
    dialog.getByRole('table', { name: 'Estado completo del registro' }),
  ).toContainText(AUTHOR.fullName);
  await expect(
    dialog.getByRole('list', { name: 'Historial del registro' }),
  ).toContainText('Operación consultada');
  await page.screenshot({ path: test.info().outputPath('detalle.png') });

  await dialog
    .getByRole('link', { name: 'Abrir en pantalla completa' })
    .click();
  await expect(page).toHaveURL(/\/bitacora\/3$/);
  await expect(
    page.getByRole('heading', { level: 1, name: UPDATED.label }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Historial del registro' }),
  ).toContainText(CREATED.label);
  await page.screenshot({
    path: test.info().outputPath('operacion.png'),
    fullPage: true,
  });

  await page
    .getByRole('link', { name: 'Bitácora', exact: true })
    .first()
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(table).toContainText(UPDATED.label);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath('bitacora-telefono.png'),
    fullPage: true,
  });
});
