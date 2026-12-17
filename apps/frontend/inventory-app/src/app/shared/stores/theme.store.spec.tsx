import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { useSessionStore } from './auth-session.store';
import { AccountMenu } from '@shared/components/layout/AccountMenu';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import {
  THEME_STORAGE_KEY,
  resetTheme,
  useLightTheme,
  useThemeStore,
} from './theme.store';

function LightScreen() {
  useLightTheme();
  return <h1>Inicia sesión</h1>;
}

function envelope(theme: string, updatedAt: string | null) {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Preferencias',
    data: { theme, updatedAt },
  });
}

function renderMenu() {
  useSessionStore
    .getState()
    .installBundle(createAccessToken({ role: 'INVENTORY_MANAGER' }));
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <AccountMenu />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Tema de Inventario por usuario', () => {
  afterEach(() => {
    useThemeStore.getState().setTheme('system');
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('aplica el tema guardado en la cuenta y guarda el que se elige en Mi cuenta', async () => {
    const saved: unknown[] = [];
    mockApiServer.use(
      http.get('/api/inventory/me/preferences', () =>
        envelope('dark', '2026-12-14T10:00:00.000000Z'),
      ),
      http.put('/api/inventory/me/preferences', async ({ request }) => {
        saved.push(await request.json());
        return envelope('light', '2026-12-14T10:05:00.000000Z');
      }),
    );
    renderMenu();

    await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    expect(screen.getByRole('radio', { name: 'Oscuro' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Claro' }));

    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked();
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    await waitFor(() => expect(saved).toEqual([{ theme: 'light' }]));
  });

  it('aplica el predeterminado de la cuenta y avisa si no se pudo guardar', async () => {
    useThemeStore.getState().setTheme('dark');
    mockApiServer.use(
      http.put('/api/inventory/me/preferences', () =>
        HttpResponse.json(
          {
            error: true,
            statusCode: 503,
            code: 'SERVICE_UNAVAILABLE',
            message: 'No disponible',
            source: 'gateway',
            timestamp: '2026-12-14T10:00:00.000Z',
          },
          { status: 503 },
        ),
      ),
    );
    renderMenu();

    await waitFor(() =>
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system'),
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    expect(
      screen.getByRole('radio', { name: 'Según el sistema' }),
    ).toBeChecked();

    await user.click(screen.getByRole('radio', { name: 'Oscuro' }));
    expect(
      await screen.findByText(
        'No se pudo guardar en tu cuenta; se aplicó solo en este equipo.',
      ),
    ).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('mantiene claras las pantallas de acceso y olvida el tema al cerrar sesión', () => {
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement).toHaveClass('dark');

    const access = render(<LightScreen />);
    expect(document.documentElement).not.toHaveClass('dark');
    useThemeStore.getState().setTheme('dark');
    expect(document.documentElement).not.toHaveClass('dark');
    access.unmount();
    expect(document.documentElement).toHaveClass('dark');

    resetTheme();
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(useThemeStore.getState().theme).toBe('system');
  });
});
