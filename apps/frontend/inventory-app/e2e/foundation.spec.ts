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
    '/front-2/manifest.webmanifest',
  );

  const manifestResponse = await request.get('/front-2/manifest.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = (await manifestResponse.json()) as {
    id: string;
    scope: string;
    start_url: string;
  };
  expect(manifest).toMatchObject({
    id: '/front-2/',
    scope: '/front-2/',
    start_url: '/front-2/',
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
  expect(registrations).toEqual(['http://127.0.0.1:4174/front-2/']);

  await context.setOffline(true);
  await page.goto('/front-2/productos');
  await expect(
    page.getByRole('heading', { name: 'Estás sin conexión' }),
  ).toBeVisible();
});
