import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const mockApiServer = setupServer(
  http.get('/api-1/me', () =>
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
);
