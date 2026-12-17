import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import type { AdminUser } from '../types/users-admin.types';
import { UserDetailPage } from './page';

/** Muestra los filtros con que se abrió la bitácora, que no van en la URL. */
function LogbookProbe() {
  const location = useLocation();
  const state = location.state as { filters?: string } | null;
  return (
    <p data-testid="logbook-filters">{location.search || state?.filters}</p>
  );
}

const USER_ID = '00000000-0000-4000-8000-000000000010';
const user: AdminUser = {
  id: USER_ID,
  email: 'gestor@techdistribution.test',
  givenNames: 'Gestor',
  firstSurname: 'Pérez',
  secondSurname: null,
  fullName: 'Gestor Pérez',
  phone: null,
  jobTitle: 'Almacén',
  employeeNumber: 'EMP-7',
  active: true,
  consoleAccess: false,
  assignments: [{ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }],
  version: 3,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const logbookEntry = (overrides: Record<string, unknown>) => ({
  id: '1',
  source: 'SYSTEM',
  module: 'Usuarios y accesos',
  entity: 'Usuario',
  affectedTable: null,
  operation: null,
  recordId: USER_ID,
  action: 'LOGIN_SUCCEEDED',
  description: 'Inicio de sesión de gestor@techdistribution.test',
  transactionId: 'tx-1',
  requestId: 'req-1',
  previousData: null,
  newData: null,
  user: { id: USER_ID, fullName: 'Gestor Pérez', email: user.email },
  userRole: null,
  dbUser: 'auth_app',
  ip: '10.0.0.5',
  userAgent: null,
  isSuccessful: true,
  errorMessage: null,
  createdAt: '2026-12-02T15:00:00.000Z',
  ...overrides,
});

function renderDetailPage() {
  useAuthSessionStore.getState().setAccessToken(createAccessToken());
  const logbookRequests: URL[] = [];
  mockApiServer.use(
    http.get(new RegExp(`/api/auth/users/${USER_ID}$`), () =>
      HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Usuario obtenido exitosamente',
        data: user,
      }),
    ),
    http.get(/\/api\/auth\/logbook$/, ({ request }) => {
      logbookRequests.push(new URL(request.url));
      const data = [
        logbookEntry({}),
        logbookEntry({
          id: '2',
          action: 'LOGIN_FAILED',
          description: 'Intento de inicio de sesión con contraseña incorrecta',
          transactionId: 'tx-2',
          isSuccessful: false,
          errorMessage: 'Credenciales inválidas',
          createdAt: '2026-12-02T14:00:00.000Z',
        }),
      ];
      return HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Bitácora obtenida exitosamente',
        data,
        meta: { page: 1, limit: 25, total: data.length, totalPages: 1 },
      });
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/administration/users/${USER_ID}`]}>
        <Routes>
          <Route
            path="/administration/users/:userId"
            element={<UserDetailPage />}
          />
          <Route path="/administration/logbook" element={<LogbookProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { logbookRequests };
}

describe('UserDetailPage', () => {
  it('muestra los datos, los accesos y la actividad reciente del usuario', async () => {
    const { logbookRequests } = renderDetailPage();

    expect(
      await screen.findByRole('heading', { name: 'Gestor Pérez' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Cuenta activa')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Editar usuario/ }),
    ).toHaveAttribute('href', `/administration/users/${USER_ID}/edit`);
    expect(screen.getByText('EMP-7')).toBeInTheDocument();
    expect(screen.getAllByText('No registrado')).toHaveLength(2);
    expect(screen.getByText('Gestor de inventario')).toBeInTheDocument();
    expect(screen.getByText('Sin acceso')).toBeInTheDocument();

    const activity = (await screen.findByText('Inicio de sesión')).closest(
      'ol',
    ) as HTMLElement;
    expect(
      within(activity).getByText('Inicio de sesión fallido'),
    ).toBeInTheDocument();
    expect(within(activity).getByText('Rechazado')).toBeInTheDocument();
    expect(logbookRequests.at(-1)?.searchParams.get('recordId')).toBe(USER_ID);
    // Los filtros viajan en el estado de navegación, no en la URL.
    const history = screen.getByRole('link', {
      name: /Consultar el historial completo/,
    });
    expect(history).toHaveAttribute('href', '/administration/logbook');
    fireEvent.click(history);
    expect(screen.getByTestId('logbook-filters')).toHaveTextContent(
      `system=AUTH&period=all&recordId=${USER_ID}`,
    );
  });
});
