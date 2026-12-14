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
        displayName: 'Usuario de prueba',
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
);
