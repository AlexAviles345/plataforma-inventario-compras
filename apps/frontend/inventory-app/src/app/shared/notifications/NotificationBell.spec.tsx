import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { NotificationBell } from './NotificationBell';
import { formatNotificationTime } from './notification-time';
import type { AppNotification } from './notifications.service';

const URL = '/api/inventory/me/notifications';

const notifications: AppNotification[] = Array.from(
  { length: 25 },
  (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    type: 'LOW_STOCK',
    title: `Aviso ${index + 1}`,
    body: `Detalle ${index + 1}`,
    link: index === 0 ? '/productos/p-1' : null,
    createdAt: new Date(Date.now() - (index + 1) * 60_000).toISOString(),
    readAt: null,
  }),
);

function ok(data: unknown) {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Avisos',
    data,
  });
}

let observers: IntersectionObserverCallback[] = [];

function useNotificationsApi() {
  let unread = notifications.length;
  const requests: string[] = [];
  mockApiServer.use(
    http.get(URL, ({ request }) => {
      const params = new globalThis.URL(request.url).searchParams;
      const limit = Number(params.get('limit') ?? 20);
      const cursor = params.get('cursor');
      requests.push(cursor ? `cursor=${cursor.slice(-2)}` : `limit=${limit}`);
      const start = cursor
        ? notifications.findIndex((item) => item.id === cursor) + 1
        : 0;
      const items = notifications.slice(start, start + limit);
      return ok({
        items,
        nextCursor:
          start + limit < notifications.length
            ? items[items.length - 1].id
            : null,
        unreadCount: unread,
      });
    }),
    http.post(`${URL}/:id/read`, ({ params }) => {
      requests.push(`read=${String(params.id).slice(-2)}`);
      unread -= 1;
      return ok({ unreadCount: unread });
    }),
    http.post(`${URL}/read-all`, () => {
      requests.push('read-all');
      unread = 0;
      return ok({ unreadCount: 0 });
    }),
  );
  return requests;
}

function renderBell() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/productos/:id"
            element={<h1>Detalle del producto</h1>}
          />
          <Route path="*" element={<NotificationBell />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Avisos de Inventario', () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    useSessionStore
      .getState()
      .installBundle(createAccessToken({ role: 'INVENTORY_MANAGER' }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('cierra el panel con Escape y devuelve el foco a la campana', async () => {
    useNotificationsApi();
    renderBell();
    const user = userEvent.setup();
    const bell = await screen.findByRole('button', {
      name: 'Avisos, 25 sin leer',
    });

    await user.click(bell);
    expect(bell).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText('Aviso 1')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(
      screen.queryByRole('region', { name: 'Avisos' }),
    ).not.toBeInTheDocument();
    expect(bell).toHaveAttribute('aria-expanded', 'false');
    expect(bell).toHaveFocus();
  });

  it('muestra los no leídos y carga más avisos al llegar al final de la lista', async () => {
    const requests = useNotificationsApi();
    renderBell();

    const bell = await screen.findByRole('button', {
      name: 'Avisos, 25 sin leer',
    });
    expect(bell).toHaveTextContent('25');

    await userEvent.setup().click(bell);
    expect(await screen.findByText('Aviso 1')).toBeInTheDocument();
    expect(screen.getByText('Aviso 20')).toBeInTheDocument();
    expect(screen.queryByText('Aviso 21')).not.toBeInTheDocument();

    act(() =>
      observers.at(-1)?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      ),
    );
    expect(await screen.findByText('Aviso 25')).toBeInTheDocument();
    expect(screen.getByText('No hay más avisos.')).toBeInTheDocument();
    expect(requests).toEqual(['limit=1', 'limit=20', 'cursor=20']);
  });

  it('marca como leído al abrir un aviso y lleva a su enlace', async () => {
    const requests = useNotificationsApi();
    renderBell();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Avisos, 25 sin leer' }),
    );
    await user.click(
      await screen.findByRole('button', { name: /^Aviso 1 ?\(sin leer\)/ }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Detalle del producto' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(requests).toContain('read=01'));
  });

  it('marca todos los avisos como leídos', async () => {
    const requests = useNotificationsApi();
    renderBell();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Avisos, 25 sin leer' }),
    );
    await screen.findByText('Aviso 1');
    await user.click(
      screen.getByRole('button', { name: 'Marcar todo como leído' }),
    );

    expect(
      await screen.findByRole('button', { name: 'Avisos, ninguno sin leer' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('(sin leer)')).not.toBeInTheDocument();
    expect(requests).toContain('read-all');
  });

  it('muestra un estado vacío', async () => {
    renderBell();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Avisos, ninguno sin leer' }),
    );
    expect(await screen.findByText('No tienes avisos.')).toBeInTheDocument();
  });
});

describe('formatNotificationTime', () => {
  const now = Date.parse('2026-12-14T18:00:00.000Z');

  it('usa tiempo relativo durante la primera semana', () => {
    expect(formatNotificationTime('2026-12-14T17:59:30.000Z', now)).toBe(
      'Hace un momento',
    );
    expect(formatNotificationTime('2026-12-14T17:55:00.000Z', now)).toBe(
      'hace 5 minutos',
    );
    expect(formatNotificationTime('2026-12-13T18:00:00.000000Z', now)).toBe(
      'ayer',
    );
  });
});
