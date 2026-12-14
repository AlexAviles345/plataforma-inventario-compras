import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import type { AdminUser } from '../types/users-admin.types';
import { UserEditPage } from './page';

const USER_ID = '00000000-0000-4000-8000-000000000010';
const user: AdminUser = {
  id: USER_ID,
  email: 'gestor@techdistribution.test',
  displayName: 'Gestor',
  active: true,
  consoleAccess: false,
  assignments: [{ system: 'INVENTORY', role: 'INVENTORY_MANAGER' }],
  version: 3,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

function envelope(data: unknown, message = 'Usuario obtenido exitosamente') {
  return HttpResponse.json({ error: false, statusCode: 200, message, data });
}

function renderEditPage() {
  useAuthSessionStore.getState().setAccessToken(createAccessToken());
  const updates: unknown[] = [];
  mockApiServer.use(
    http.get(new RegExp(`/api/auth/users/${USER_ID}$`), () => envelope(user)),
    http.put(new RegExp(`/api/auth/users/${USER_ID}$`), async ({ request }) => {
      const body = await request.json();
      updates.push(body);
      return envelope(
        { ...user, displayName: 'Gestora', version: 4 },
        'Usuario actualizado exitosamente',
      );
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/administration/users/${USER_ID}/edit`]}>
        <Routes>
          <Route
            path="/administration/users/:userId/edit"
            element={<UserEditPage />}
          />
          <Route
            path="/administration/users"
            element={<p>Listado de usuarios</p>}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  return { updates };
}

describe('UserEditPage', () => {
  it('pide confirmación con el resumen de cambios antes de guardar', async () => {
    const actor = userEvent.setup();
    const { updates } = renderEditPage();

    const name = await screen.findByLabelText('Nombre visible');
    const save = screen.getByRole('button', { name: 'Guardar cambios' });
    expect(save).toBeDisabled();

    await actor.clear(name);
    await actor.type(name, 'Gestora');
    await actor.click(save);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: '¿Guardar los cambios?' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Nombre visible')).toBeInTheDocument();
    expect(within(dialog).getByText('Gestora')).toBeInTheDocument();
    expect(updates).toHaveLength(0);

    await actor.click(
      within(dialog).getByRole('button', { name: 'Confirmar y guardar' }),
    );

    expect(await screen.findByText('Listado de usuarios')).toBeInTheDocument();
    expect(updates).toEqual([
      expect.objectContaining({
        displayName: 'Gestora',
        expectedVersion: 3,
      }),
    ]);
  });

  it('no guarda si se vuelve a editar desde la confirmación', async () => {
    const actor = userEvent.setup();
    const { updates } = renderEditPage();

    const name = await screen.findByLabelText('Nombre visible');
    await actor.type(name, ' Sur');
    await actor.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await actor.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Volver a editar',
      }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(name).toHaveValue('Gestor Sur');
    expect(updates).toHaveLength(0);
  });
});
