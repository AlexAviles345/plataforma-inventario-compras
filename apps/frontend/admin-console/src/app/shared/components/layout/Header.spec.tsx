import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router-dom';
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

function renderHeader() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MemoryRouter>
          <Header onOpenMenu={() => undefined} />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('Header: tema guardado en la cuenta', () => {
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

    const toLight = await screen.findByRole('button', {
      name: 'Usar tema claro',
    });
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await userEvent.click(toLight);

    expect(
      screen.getByRole('button', { name: 'Usar tema oscuro' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(saved).toEqual([{ theme: 'light' }]));
    expect(document.documentElement).toHaveClass('light');
  });

  it('conserva el tema del equipo si la cuenta no tiene uno guardado', async () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    let requested = false;
    mockApiServer.use(
      http.get('/api/auth/me/preferences', () => {
        requested = true;
        return envelope('system', null);
      }),
    );
    renderHeader();

    await waitFor(() => expect(requested).toBe(true));
    expect(
      screen.getByRole('button', { name: 'Usar tema claro' }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });
});
