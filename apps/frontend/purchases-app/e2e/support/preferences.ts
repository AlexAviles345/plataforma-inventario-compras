import type { BrowserContext, Page } from '@playwright/test';

/**
 * Responde las preferencias del usuario (tema) y sus avisos (sin avisos y sin
 * flujo en vivo) para que las pruebas no dependan del Gateway real. Se registra
 * en el contexto para cubrir todas sus ventanas.
 */
export async function mockPreferences(
  target: Page | BrowserContext,
  theme: 'light' | 'dark' | 'system' = 'system',
) {
  const context = 'newPage' in target ? target : target.context();
  await context.route('**/api/purchases/me/preferences', (route) =>
    route.fulfill({
      json: {
        error: false,
        statusCode: 200,
        message: 'Preferencias obtenidas exitosamente',
        data:
          theme === 'system'
            ? { theme, updatedAt: null }
            : { theme, updatedAt: '2026-12-14T10:00:00.000000Z' },
      },
    }),
  );
  await context.route(
    (url) => url.pathname.startsWith('/api/purchases/me/notifications'),
    (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/stream'))
        return route.fulfill({ status: 503, body: '' });
      return route.fulfill({
        json: {
          error: false,
          statusCode: 200,
          message: 'Avisos obtenidos exitosamente',
          data:
            route.request().method() === 'GET'
              ? { items: [], nextCursor: null, unreadCount: 0 }
              : { unreadCount: 0 },
        },
      });
    },
  );
}
