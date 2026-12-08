import { expect, test } from '@playwright/test';

test('publica la base independiente de Compras y su manifest', async ({
  page,
  request,
}) => {
  await page.goto('./');

  await expect(
    page.getByRole('heading', { name: 'Inicia sesión' }),
  ).toBeVisible();
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/front-3/manifest.webmanifest',
  );

  const manifestResponse = await request.get('/front-3/manifest.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = (await manifestResponse.json()) as {
    id: string;
    scope: string;
    start_url: string;
  };
  expect(manifest).toMatchObject({
    id: '/front-3/',
    scope: '/front-3/',
    start_url: '/front-3/',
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
  expect(registrations).toEqual(['http://127.0.0.1:4175/front-3/']);

  await context.setOffline(true);
  await page.goto('/front-3/ordenes');
  await expect(
    page.getByRole('heading', { name: 'Estás sin conexión' }),
  ).toBeVisible();
});
