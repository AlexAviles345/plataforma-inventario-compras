import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import type { RequesterSuggestion } from '../types/purchase-orders.types';
import { OrdersFilterBar } from './OrdersFilterBar';

const ANA: RequesterSuggestion = {
  userId: 'aaaaaaaa-0000-4000-8000-000000000001',
  fullName: 'Ana López',
  email: 'ana@td.test',
  orderCount: 3,
};
const ANDRES: RequesterSuggestion = {
  userId: 'bbbbbbbb-0000-4000-8000-000000000002',
  fullName: 'Andrés Ruiz',
  email: 'andres@td.test',
  orderCount: 1,
};

function renderBar(requesterId?: string) {
  useAuthSessionStore
    .getState()
    .setAccessToken(createAccessToken({ system: 'PURCHASES' }));
  mockApiServer.use(
    http.get('/api/purchases/requesters', ({ request }) => {
      const search = (
        new URL(request.url).searchParams.get('search') ?? ''
      ).toLowerCase();
      const data = [ANA, ANDRES].filter((item) =>
        search
          .split(/\s+/)
          .every((term) =>
            [item.fullName, item.email, item.userId].some((field) =>
              field.toLowerCase().includes(term),
            ),
          ),
      );
      return HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Solicitantes obtenidos exitosamente',
        data,
      });
    }),
  );
  const onChange = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <OrdersFilterBar
        requesterId={requesterId}
        showRequester
        onChange={onChange}
      />
    </QueryClientProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe('OrdersFilterBar', () => {
  it('searches a requester by name and filters by the chosen one', async () => {
    const { onChange, user } = renderBar();

    await user.type(
      screen.getByRole('combobox', { name: 'Solicitante' }),
      'an',
    );
    await user.click(
      await screen.findByRole('option', { name: /Andrés Ruiz/ }),
    );
    expect(screen.getByRole('combobox', { name: 'Solicitante' })).toHaveValue(
      'Andrés Ruiz',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(onChange).toHaveBeenCalledWith({
      status: undefined,
      requesterId: ANDRES.userId,
    });
  });

  it('accepts the complete identifier, as before', async () => {
    const { onChange, user } = renderBar();
    const typed = '99999999-0000-4000-8000-00000000000A';

    await user.type(
      screen.getByRole('combobox', { name: 'Solicitante' }),
      `${typed}{Enter}`,
    );

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        status: undefined,
        requesterId: typed.toLowerCase(),
      }),
    );
  });

  it('uses the only match and asks to choose when there are several', async () => {
    const { onChange, user } = renderBar();
    const field = screen.getByRole('combobox', { name: 'Solicitante' });

    await user.type(field, 'an');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Varios solicitantes coinciden con la búsqueda. Seleccione uno de la lista.',
    );
    expect(onChange).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, 'zzz');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se encontró un solicitante con órdenes que coincida con la búsqueda.',
    );

    await user.clear(field);
    await user.type(field, 'ruiz');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        status: undefined,
        requesterId: ANDRES.userId,
      }),
    );
  });

  it('chooses with the keyboard and shows the name of the applied filter', async () => {
    const { onChange, user } = renderBar(ANA.userId);
    const field = screen.getByRole('combobox', { name: 'Solicitante' });

    await waitFor(() => expect(field).toHaveValue('Ana López'));
    await user.clear(field);
    await user.type(field, 'andres');
    await screen.findByRole('option', { name: /Andrés Ruiz/ });
    await user.keyboard('{ArrowDown}{Enter}');
    expect(field).toHaveValue('Andrés Ruiz');
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        status: undefined,
        requesterId: ANDRES.userId,
      }),
    );
  });
});
