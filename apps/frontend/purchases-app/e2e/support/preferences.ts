import type { BrowserContext, Page } from '@playwright/test';

/**
 * Responde las preferencias del usuario (tema) para que las pruebas no dependan
 * del Gateway real. Se registra en el contexto para cubrir todas sus ventanas.
 */
export async function mockPreferences(target: Page | BrowserContext) {
  const context = 'newPage' in target ? target : target.context();
  await context.route('**/api/purchases/me/preferences', (route) =>
    route.fulfill({
      json: {
        error: false,
        statusCode: 200,
        message: 'Preferencias obtenidas exitosamente',
        data: { theme: 'system', updatedAt: null },
      },
    }),
  );
}
