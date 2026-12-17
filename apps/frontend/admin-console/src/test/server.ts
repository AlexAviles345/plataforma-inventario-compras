import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const mockApiServer = setupServer(
  http.get('/api/auth/me', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Perfil',
      data: {
        id: 'fixture',
        email: 'usuario@example.com',
        givenNames: 'Usuario',
        firstSurname: 'de prueba',
        secondSurname: null,
        fullName: 'Usuario de prueba',
        phone: null,
        jobTitle: null,
        employeeNumber: null,
        consoleAccess: true,
        createdAt: '2026-12-01T10:00:00.000Z',
        assignments: [],
      },
    }),
  ),
  http.get('/api/auth/me/preferences', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Preferencias',
      data: { theme: 'system', updatedAt: null },
    }),
  ),
  http.get('/api/auth/me/notifications', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Avisos',
      data: { items: [], nextCursor: null, unreadCount: 0 },
    }),
  ),
  // Sin flujo en vivo: la campana consulta el resumen cada cierto tiempo.
  http.get(
    '/api/auth/me/notifications/stream',
    () => new HttpResponse(null, { status: 503 }),
  ),
);
