import { expect, test } from '@playwright/test';

test('publica la base independiente de Inventario y su manifest', async ({
  page,
  request,
}) => {
  await page.goto('./');

  await expect(
    page.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/inventario/manifest.webmanifest',
  );

  const manifestResponse = await request.get(
    '/inventario/manifest.webmanifest',
  );
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = (await manifestResponse.json()) as {
    id: string;
    scope: string;
    start_url: string;
  };
  expect(manifest).toMatchObject({
    id: '/inventario/',
    scope: '/inventario/',
    start_url: '/inventario/',
  });
});

test('el service worker limita su alcance y ofrece recuperación offline', async ({
  context,
  page,
}) => {
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => resolve(),
          { once: true },
        );
      });
    }
  });

  const registrations = await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map(
      (registration) => registration.scope,
    ),
  );
  expect(registrations).toEqual(['http://127.0.0.1:4174/inventario/']);

  await context.setOffline(true);
  await page.goto('/inventario/productos');
  await expect(
    page.getByRole('heading', { name: 'Estás sin conexión' }),
  ).toBeVisible();
});
