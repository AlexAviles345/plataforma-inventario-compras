import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { createAccessToken } from '@/test/token-fixture';
import { mockApiServer } from '@/test/server';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { AccountMenu } from './AccountMenu';

describe('Cuenta central desde la aplicación operativa', () => {
  it('separa perfil y seguridad, valida confirmación y cierra la sesión local', async () => {
    const broadcast = vi.fn();
    const originalChannel = globalThis.BroadcastChannel;
    class Channel {
      constructor(public name: string) {}
      postMessage(value: unknown) {
        broadcast(this.name, value);
      }
      close() {}
    }
    globalThis.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;
    try {
      useSessionStore
        .getState()
        .installBundle(createAccessToken({ role: 'INVENTORY_MANAGER' }));
      let writes = 0;
      mockApiServer.use(
        http.put('/api/auth/me/password', async ({ request }) => {
          expect(await request.json()).toEqual({
            currentPassword: 'Anterior-2026',
            newPassword: 'Nueva-Segura-2026',
          });
          writes++;
          return HttpResponse.json({
            error: false,
            statusCode: 200,
            message: 'Contraseña actualizada',
            data: null,
          });
        }),
      );
      render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <MemoryRouter>
            <Routes>
              <Route path="/" element={<AccountMenu />} />
              <Route path="/login" element={<h1>Iniciar sesión de nuevo</h1>} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      const user = userEvent.setup();
      const accountTrigger = screen.getByRole('button', { name: 'Mi cuenta' });
      expect(accountTrigger).toHaveTextContent('Gestor de inventario');
      await user.click(accountTrigger);
      expect(
        await screen.findByRole('heading', { name: 'Usuario de prueba' }),
      ).toBeVisible();
      expect(
        screen.getByRole('heading', { name: 'Datos de contacto' }),
      ).toBeVisible();
      expect(screen.getAllByText('Sin registrar').length).toBeGreaterThan(0);
      expect(screen.queryByText(/Compras/)).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText('Contraseña actual'),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Seguridad/ }));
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
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'no coinciden',
      );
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
      expect(broadcast).toHaveBeenCalledWith(
        'techdistribution-session-inventory',
        {
          type: 'logout',
        },
      );
    } finally {
      globalThis.BroadcastChannel = originalChannel;
      useSessionStore.getState().clear();
    }
  });
});
