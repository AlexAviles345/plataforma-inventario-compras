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
        displayName: 'Usuario de prueba',
        assignments: [],
      },
    }),
  ),
  http.get('/api/purchases/me/preferences', () =>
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
);
