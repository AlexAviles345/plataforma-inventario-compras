import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { useSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import { ProfilePage } from './page';

const PROFILE = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'agente@techdistribution.test',
  givenNames: 'Carla',
  firstSurname: 'Ortega',
  secondSurname: null,
  fullName: 'Carla Ortega',
  phone: '777 100 2000',
  jobTitle: 'Compradora senior',
  employeeNumber: 'EMP-0042',
  consoleAccess: false,
  createdAt: '2026-03-10T10:00:00.000Z',
  assignments: [{ system: 'PURCHASES', role: 'PURCHASES_AGENT' }],
};

function renderPage() {
  useSessionStore
    .getState()
    .installBundle(createAccessToken({ role: 'PURCHASES_AGENT' }));
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={['/perfil']}>
        <Routes>
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/login" element={<h1>Iniciar sesión de nuevo</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Mi perfil en Compras', () => {
  afterEach(() => useSessionStore.getState().clear());

  it('muestra los datos de la persona y marca los que faltan', async () => {
    mockApiServer.use(
      http.get('/api/auth/me', () =>
        HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Perfil',
          data: PROFILE,
        }),
      ),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Carla Ortega' }),
    ).toBeVisible();
    expect(screen.getByText('CO')).toBeVisible();
    expect(screen.getAllByText('N.º EMP-0042')).toHaveLength(1);
    expect(screen.getByText('Desde marzo de 2026')).toBeVisible();
    const person = screen.getByRole('region', {
      name: 'Información personal',
    });
    expect(within(person).getByText('Sin registrar')).toBeVisible();
    const contact = screen.getByRole('region', { name: 'Contacto laboral' });
    expect(within(contact).getByText('777 100 2000')).toBeVisible();
  });

  it('cambia la contraseña desde la página y vuelve al login', async () => {
    let writes = 0;
    mockApiServer.use(
      http.put('/api/auth/me/password', () => {
        writes++;
        return HttpResponse.json({
          error: false,
          statusCode: 200,
          message: 'Contraseña actualizada',
          data: null,
        });
      }),
    );
    renderPage();
    const user = userEvent.setup();

    expect(screen.queryByLabelText('Contraseña actual')).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Cambiar contraseña' }),
    );
    await user.type(
      screen.getByLabelText('Contraseña actual'),
      'Anterior-2026',
    );
    await user.type(
      screen.getByLabelText('Nueva contraseña', { exact: true }),
      'Nueva-Segura-2026',
    );
    await user.type(
      screen.getByLabelText('Confirmar nueva contraseña'),
      'Otra-Segura-2026',
    );
    await user.click(
      screen.getByRole('button', { name: 'Guardar contraseña' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('no coinciden');
    expect(writes).toBe(0);

    await user.clear(screen.getByLabelText('Confirmar nueva contraseña'));
    await user.type(
      screen.getByLabelText('Confirmar nueva contraseña'),
      'Nueva-Segura-2026',
    );
    await user.click(
      screen.getByRole('button', { name: 'Guardar contraseña' }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Iniciar sesión de nuevo' }),
      ).toBeVisible(),
    );
    expect(writes).toBe(1);
    expect(useSessionStore.getState().sessions).toEqual({});
  });
});
