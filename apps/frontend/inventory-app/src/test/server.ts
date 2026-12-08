import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const mockApiServer = setupServer(
  http.get('/api-1/me', () =>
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
  http.get('/api-3/suppliers', () =>
    HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Proveedores',
      data: [],
    }),
  ),
);
