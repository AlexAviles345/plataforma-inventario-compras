import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  THEME_STORAGE_KEY,
  ThemeProvider,
} from '@shared/contexts/ThemeProvider';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { Header } from './Header';

function envelope(theme: string, updatedAt: string | null) {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Preferencias',
    data: { theme, updatedAt },
  });
}

function renderHeader(path = '/dashboard') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ThemeProvider>
          <Routes>
            <Route path="/login" element={<h1>Inicia sesión</h1>} />
            <Route path="*" element={<Header onOpenMenu={() => undefined} />} />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Mi cuenta: tema guardado en la cuenta', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }),
    );
    useAuthSessionStore.getState().setAccessToken(createAccessToken());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('aplica el tema de la cuenta y guarda los cambios en el servidor', async () => {
    const saved: unknown[] = [];
    mockApiServer.use(
      http.get('/api/auth/me/preferences', () =>
        envelope('dark', '2026-12-14T10:00:00.000Z'),
      ),
      http.put('/api/auth/me/preferences', async ({ request }) => {
        saved.push(await request.json());
        return envelope('light', '2026-12-14T10:05:00.000Z');
      }),
    );
    renderHeader();

    await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(
      screen.queryByRole('button', { name: /Usar tema/ }),
    ).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mi cuenta' }));
    await user.click(await screen.findByRole('tab', { name: 'Preferencias' }));
    expect(await screen.findByRole('radio', { name: 'Oscuro' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Claro' }));

    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked();
    await waitFor(() => expect(saved).toEqual([{ theme: 'light' }]));
    expect(document.documentElement).toHaveClass('light');
  });

  it('usa el predeterminado de la cuenta si no tiene un tema guardado', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderHeader();

    await waitFor(() =>
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system'),
    );
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('muestra el inicio de sesión en claro y olvida el tema al cerrar sesión', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    renderHeader('/login');

    expect(
      await screen.findByRole('heading', { name: 'Inicia sesión' }),
    ).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');

    act(() => useAuthSessionStore.getState().clearSession());
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});
