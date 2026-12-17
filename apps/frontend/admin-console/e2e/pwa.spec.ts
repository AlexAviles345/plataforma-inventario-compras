import { expect, test } from '@playwright/test';

test('espera confirmación para activar un worker nuevo con un formulario abierto', async ({
  page,
}) => {
  await page.goto('./login');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const email = page.getByLabel('Correo electrónico');
  await email.fill('prueba@example.com');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/front-1/sw.js?version=e2e');
  });
  const update = page.getByRole('button', { name: 'Actualizar', exact: true });
  await expect(update).toBeVisible();
  await expect(email).toHaveValue('prueba@example.com');
  await Promise.all([page.waitForEvent('load'), update.click()]);
  await expect(email).toHaveValue('');
});

test('abre una ruta sin red, conserva solo recursos públicos y permite reintentar', async ({
  page,
  context,
}) => {
  await page.goto('./login');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const resources = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys())
        urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(resources).toContain('/front-1/offline.html');
  expect(resources.some((path) => path.endsWith('.js'))).toBe(true);
  expect(
    resources.every((path) =>
      /^\/front-1\/(assets\/.*\.(js|css)|icons\/.*\.(png|svg)|offline\.html)$/.test(
        path,
      ),
    ),
  ).toBe(true);
  await context.setOffline(true);
  await expect(
    page.getByRole('status').filter({ hasText: 'Sin conexión' }),
  ).toBeVisible();
  for (const method of ['GET', 'POST']) {
    const failed = await page.evaluate(async (method) => {
      try {
        await fetch('/api-3/orders', { method });
        return false;
      } catch {
        return true;
      }
    }, method);
    expect(failed).toBe(true);
  }
  await page.goto('./inventory/products');
  await expect(
    page.getByRole('heading', { name: 'Sin conexión' }),
  ).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Reintentar' }).click();
  await expect(page).toHaveURL(/\/login/);
});
