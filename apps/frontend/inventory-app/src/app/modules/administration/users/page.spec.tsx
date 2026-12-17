import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSessionStore } from '@shared/stores/auth-session.store';
import type { SystemCode } from '@shared/types/auth-session.types';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { DEFAULT_ROLE, MANAGED_SYSTEM, SYSTEM_NAME } from './users.config';
import type { ManagedUser } from './types/users.types';
import { UsersPage } from './page';

const OTHER_SYSTEM: SystemCode =
  MANAGED_SYSTEM === 'INVENTORY' ? 'PURCHASES' : 'INVENTORY';
const OTHER_ROLE =
  OTHER_SYSTEM === 'INVENTORY' ? 'INVENTORY_MANAGER' : 'PURCHASES_AGENT';

const account = (overrides: Partial<ManagedUser>): ManagedUser => ({
  id: '00000000-0000-4000-8000-000000000010',
  email: 'persona@techdistribution.test',
  givenNames: 'Persona',
  firstSurname: 'Prueba',
  secondSurname: null,
  fullName: 'Persona Prueba',
  phone: null,
  jobTitle: null,
  employeeNumber: null,
  active: true,
  consoleAccess: false,
  version: 3,
  assignments: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});

const ok = (data: unknown, status = 200, meta?: object) =>
  HttpResponse.json(
    { error: false, statusCode: status, message: 'OK', data, meta },
    { status },
  );

function renderPage() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={['/usuarios']}>
        <Routes>
          <Route path="/usuarios" element={<UsersPage />} />
          <Route path="/" element={<h1>Resumen</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe(`Usuarios de ${SYSTEM_NAME}`, () => {
  const member = account({
    id: '00000000-0000-4000-8000-000000000011',
    email: 'miembro@techdistribution.test',
    givenNames: 'Miembro',
    firstSurname: 'Compartido',
    fullName: 'Miembro Compartido',
    assignments: [
      { system: MANAGED_SYSTEM, role: DEFAULT_ROLE },
      { system: OTHER_SYSTEM, role: OTHER_ROLE },
    ],
  });
  let listedSystem: string | null;

  beforeEach(() => {
    useSessionStore
      .getState()
      .installBundle(createAccessToken({ system: MANAGED_SYSTEM }));
    listedSystem = null;
    mockApiServer.use(
      http.get('/api/auth/users', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.has('email')) return ok([]);
        listedSystem = url.searchParams.get('system');
        return ok([member], 200, {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        });
      }),
    );
  });

  it('lista solo este sistema y da acceso a una cuenta existente sin tocar sus otros accesos', async () => {
    const existing = account({
      assignments: [{ system: OTHER_SYSTEM, role: OTHER_ROLE }],
    });
    let sent: unknown;
    mockApiServer.use(
      http.get('/api/auth/users', ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('email') === existing.email)
          return ok([existing]);
        listedSystem = url.searchParams.get('system');
        return ok([member], 200, {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        });
      }),
      http.put(`/api/auth/users/${existing.id}`, async ({ request }) => {
        sent = await request.json();
        return ok(existing);
      }),
    );
    renderPage();
    const user = userEvent.setup();
    expect(await screen.findByText('Miembro Compartido')).toBeVisible();
    expect(listedSystem).toBe(MANAGED_SYSTEM);

    await user.click(screen.getByRole('button', { name: 'Dar acceso' }));
    const dialog = screen.getByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Correo electrónico'),
      ' PERSONA@techdistribution.test ',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(await within(dialog).findByText('Persona Prueba')).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: 'Dar acceso' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual({
      expectedVersion: 3,
      assignments: [
        { system: OTHER_SYSTEM, role: OTHER_ROLE },
        { system: MANAGED_SYSTEM, role: DEFAULT_ROLE },
      ],
    });
  });

  it('crea una cuenta nueva con acceso solo a este sistema', async () => {
    let sent: unknown;
    mockApiServer.use(
      http.post('/api/auth/users', async ({ request }) => {
        sent = await request.json();
        return ok(account({}), 201);
      }),
    );
    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Dar acceso' }));
    const dialog = screen.getByRole('dialog');
    await user.type(
      within(dialog).getByLabelText('Correo electrónico'),
      'nueva@techdistribution.test',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await user.type(
      await within(dialog).findByLabelText('Nombre(s)'),
      ' Cuenta ',
    );
    await user.type(within(dialog).getByLabelText('Primer apellido'), 'Nueva');
    expect(within(dialog).getByText('Cuenta Nueva')).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(/Número de empleado/),
      'emp-9',
    );
    const password = within(dialog).getByLabelText('Contraseña inicial');
    await user.type(password, 'corta');
    await user.click(
      within(dialog).getByRole('button', { name: 'Crear cuenta' }),
    );
    expect(
      within(dialog).getByText(
        'La contraseña inicial debe tener al menos 12 caracteres',
      ),
    ).toBeVisible();
    expect(sent).toBeUndefined();

    await user.clear(password);
    await user.type(password, 'Cuenta-Segura-2026');
    await user.click(
      within(dialog).getByRole('button', { name: 'Crear cuenta' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toEqual({
      email: 'nueva@techdistribution.test',
      givenNames: 'Cuenta',
      firstSurname: 'Nueva',
      secondSurname: null,
      phone: null,
      jobTitle: null,
      employeeNumber: 'EMP-9',
      password: 'Cuenta-Segura-2026',
      assignments: [{ system: MANAGED_SYSTEM, role: DEFAULT_ROLE }],
    });
  });

  it('protege los datos de cuentas compartidas y conserva la sesión ante un 403', async () => {
    mockApiServer.use(
      http.put(`/api/auth/users/${member.id}`, () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 403,
            code: 'FORBIDDEN',
            source: 'auth',
            message: 'La operación incluye sistemas que no administras',
            details: [
              {
                field: 'assignments',
                code: 'SYSTEM_NOT_ADMINISTERED',
                message: `No administras el sistema ${OTHER_SYSTEM}`,
              },
            ],
          },
          { status: 403 },
        ),
      ),
    );
    renderPage();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: 'Editar acceso de Miembro Compartido',
      }),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText('Nombre(s)')).toBeNull();
    expect(
      within(dialog).getByText(/solo puedes modificar su acceso/),
    ).toBeVisible();

    await user.selectOptions(within(dialog).getByLabelText('Rol'), 'ADMIN');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(
      await within(dialog).findByText(
        'La operación incluye sistemas que no administras',
      ),
    ).toBeVisible();
    expect(useSessionStore.getState().sessions[MANAGED_SYSTEM]).toBeDefined();
  });

  it('envía al resumen a quien no es ADMIN de este sistema', async () => {
    useSessionStore.getState().clear();
    useSessionStore.getState().installBundle(
      createAccessToken({
        system: MANAGED_SYSTEM,
        role: DEFAULT_ROLE,
      }),
    );
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Resumen' }),
    ).toBeVisible();
  });
});
