import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const mockApiServer = setupServer(
  http.get('/api/auth/me', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Perfil obtenido',
      data: {
        id: 'test',
        email: 'usuario@example.com',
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
    }),
  ),
  http.get('/api/inventory/me/preferences', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Preferencias',
      data: { theme: 'system', updatedAt: null },
    }),
  ),
  http.get('/api/purchases/suppliers', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Proveedores',
      data: [],
    }),
  ),
  http.get('/api/inventory/me/notifications', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Avisos',
      data: { items: [], nextCursor: null, unreadCount: 0 },
    }),
  ),
  // Sin flujo en vivo: la campana consulta el resumen cada cierto tiempo.
  http.get(
    '/api/inventory/me/notifications/stream',
    () => new HttpResponse(null, { status: 503 }),
  ),
);
