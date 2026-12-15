import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import type { LogbookEntry } from './types/logbook.types';
import { LogbookPage } from './page';

const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';

function entry(overrides: Partial<LogbookEntry>): LogbookEntry {
  return {
    id: '1',
    source: 'SYSTEM',
    module: 'Catálogo de productos',
    entity: 'Producto',
    affectedTable: 'products',
    operation: 'INSERT',
    recordId: PRODUCT_ID,
    action: 'PRODUCT_CREATED',
    description: 'Alta del producto LAP-001 (Laptop) con 10 en existencia',
    transactionId: 'tx-1',
    requestId: '11111111-1111-4111-8111-111111111111',
    previousData: null,
    newData: {
      id: PRODUCT_ID,
      sku: 'LAP-001',
      name: 'Laptop',
      stock_on_hand: 10,
      version: 1,
    },
    user: {
      id: '00000000-0000-4000-8000-000000000002',
      fullName: 'Gestor Pérez',
      email: 'gestor@techdistribution.test',
    },
    userRole: 'INVENTORY:INVENTORY_MANAGER',
    dbUser: 'inventory_user@172.18.0.5',
    ip: '203.0.113.7',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
    isSuccessful: true,
    errorMessage: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

const ENTRIES: LogbookEntry[] = [
  entry({
    id: '4',
    operation: 'UPDATE',
    action: 'PRODUCT_UPDATED',
    description: 'Edición del producto LAP-001',
    transactionId: 'tx-2',
    previousData: { name: 'Laptop', version: 1 },
    newData: { name: 'Laptop Pro', version: 2 },
    createdAt: '2026-12-15T11:00:00.000Z',
  }),
  entry({
    id: '3',
    action: 'PRODUCT_UPDATE_FAILED',
    description: 'Edición rechazada del producto LAP-001',
    affectedTable: null,
    operation: null,
    transactionId: null,
    isSuccessful: false,
    errorMessage: 'El recurso fue modificado por otra operación',
    newData: { code: 'VERSION_CONFLICT' },
  }),
  entry({
    id: '2',
    entity: 'Ajuste de existencias',
    affectedTable: 'stock_adjustments',
    recordId: `${PRODUCT_ID}:adjustment-1`,
    newData: { adjustment_type: 'INITIAL', new_stock: 10 },
  }),
  entry({ id: '1' }),
];

function renderPage(path: string) {
  useAuthSessionStore.getState().setAccessToken(createAccessToken());
  const requests: URL[] = [];
  const reply = (request: Request) => {
    requests.push(new URL(request.url));
    return HttpResponse.json({
      error: false,
      statusCode: 200,
      message: 'Bitácora obtenida exitosamente',
      data: ENTRIES,
      meta: { page: 1, limit: 25, total: ENTRIES.length, totalPages: 1 },
    });
  };
  mockApiServer.use(
    http.get(/\/api\/inventory\/logbook$/, ({ request }) => reply(request)),
    http.get(/\/api\/auth\/logbook$/, ({ request }) => reply(request)),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <LogbookPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { requests };
}

describe('LogbookPage', () => {
  it('groups a transaction, shows its changes and drills down to the record', async () => {
    const user = userEvent.setup();
    const { requests } = renderPage('/administration/logbook?system=INVENTORY');

    const created = await screen.findByRole('row', {
      name: 'Alta de producto: consultar detalle',
    });
    expect(within(created).getByText('+1 cambio')).toBeInTheDocument();
    expect(within(created).getByText('Gestor Pérez')).toBeInTheDocument();
    const rejected = screen.getByRole('row', {
      name: 'Modificación de producto rechazada: consultar detalle',
    });
    expect(within(rejected).getAllByText('Rechazado')).not.toHaveLength(0);
    expect(requests[0].pathname).toBe('/api/inventory/logbook');
    expect(requests[0].searchParams.get('from')).not.toBeNull();

    await user.click(created);
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('Usuario y origen')).toBeInTheDocument();
    expect(within(sheet).getByText('Chrome en Windows')).toBeInTheDocument();
    expect(
      within(sheet).getByText('Inventario · Gestor de inventario'),
    ).toBeInTheDocument();
    expect(within(sheet).getByText('Inserción · Producto')).toBeInTheDocument();
    expect(
      within(sheet).getByText('Inserción · Ajuste de existencias'),
    ).toBeInTheDocument();
    expect(within(sheet).getByText('Existencias')).toBeInTheDocument();

    await user.click(
      within(sheet).getByRole('button', {
        name: /Consultar el historial completo/,
      }),
    );
    await waitFor(() =>
      expect(requests.at(-1)?.searchParams.get('recordId')).toBe(PRODUCT_ID),
    );
    // El historial de un registro no se limita al periodo.
    expect(requests.at(-1)?.searchParams.get('from')).toBeNull();
    expect(screen.getByText(`Registro: ${PRODUCT_ID}`)).toBeInTheDocument();
  });

  it('shows the rejection reason and switches between systems', async () => {
    const user = userEvent.setup();
    const { requests } = renderPage('/administration/logbook?system=INVENTORY');

    await user.click(
      await screen.findByRole('row', {
        name: 'Modificación de producto rechazada: consultar detalle',
      }),
    );
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('alert')).toHaveTextContent(
      'El recurso fue modificado por otra operación',
    );
    expect(within(sheet).getByRole('alert')).toHaveTextContent(
      'VERSION_CONFLICT',
    );
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('tab', { name: 'Usuarios y accesos' }));
    await waitFor(() =>
      expect(requests.at(-1)?.pathname).toBe('/api/auth/logbook'),
    );
    expect(
      screen.getByRole('tab', { name: 'Usuarios y accesos' }),
    ).toHaveAttribute('aria-selected', 'true');
  });

  it('rebuilds the full record as it was after a change', async () => {
    const user = userEvent.setup();
    const { requests } = renderPage('/administration/logbook?system=INVENTORY');

    await user.click(
      await screen.findByRole('row', {
        name: 'Modificación de producto: consultar detalle',
      }),
    );
    const sheet = await screen.findByRole('dialog');
    await user.click(
      within(sheet).getByRole('button', {
        name: /Estado completo del registro en esta fecha/,
      }),
    );

    const snapshot = await within(sheet).findByRole('table', {
      name: 'Estado completo del registro',
    });
    expect(
      within(snapshot).getAllByText('Modificado en esta operación'),
    ).toHaveLength(2);
    expect(within(snapshot).getByText('LAP-001')).toBeInTheDocument();
    expect(within(snapshot).getByText('Laptop Pro')).toBeInTheDocument();
    expect(within(snapshot).getByText('10')).toBeInTheDocument();
    const history = requests.at(-1);
    expect(history?.searchParams.get('recordId')).toBe(PRODUCT_ID);
    expect(history?.searchParams.get('limit')).toBe('100');
  });
});
