import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';

import type { LogbookEntry } from '../types/logbook.types';
import { LogbookOperationPage } from './page';

/** Muestra los filtros con que se abrió la bitácora, que no van en la URL. */
function LogbookProbe() {
  const location = useLocation();
  const state = location.state as { filters?: string } | null;
  return (
    <p data-testid="logbook-filters">{location.search || state?.filters}</p>
  );
}

const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const MANAGER_ID = '00000000-0000-4000-8000-000000000002';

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
      version: 0,
      created_by: MANAGER_ID,
      name: 'Laptop',
      sku: 'LAP-001',
      id: PRODUCT_ID,
    },
    user: { id: MANAGER_ID, fullName: 'Gestor Pérez', email: 'g@td.test' },
    userRole: 'INVENTORY:INVENTORY_MANAGER',
    dbUser: 'inventory_user@172.18.0.5',
    ip: '203.0.113.7',
    userAgent: null,
    isSuccessful: true,
    errorMessage: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

const CREATED = entry({});
const ADJUSTMENT = entry({
  id: '2',
  entity: 'Ajuste de existencias',
  affectedTable: 'stock_adjustments',
  recordId: `${PRODUCT_ID}:adjustment-1`,
  newData: { id: 'adjustment-1', new_stock: 10 },
});
const RENAMED = entry({
  id: '3',
  operation: 'UPDATE',
  action: 'PRODUCT_UPDATED',
  description: 'Edición del producto LAP-001',
  transactionId: 'tx-2',
  previousData: { name: 'Laptop', version: 0 },
  newData: { name: 'Laptop Pro', version: 1 },
  createdAt: '2026-12-15T11:00:00.000Z',
});

function page(data: LogbookEntry[]) {
  return HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Bitácora obtenida exitosamente',
    data,
    meta: { page: 1, limit: 100, total: data.length, totalPages: 1 },
  });
}

function renderOperation(path: string) {
  useAuthSessionStore.getState().setAccessToken(createAccessToken());
  mockApiServer.use(
    http.get(/\/api\/inventory\/logbook$/, ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.get('operationOf') === '1') return page([ADJUSTMENT, CREATED]);
      return page([RENAMED, ADJUSTMENT, CREATED]);
    }),
    http.get(new RegExp(`/api/auth/users/${MANAGER_ID}$`), () =>
      HttpResponse.json({
        error: false,
        statusCode: 200,
        message: 'Usuario obtenido exitosamente',
        data: { id: MANAGER_ID, fullName: 'Gestor Pérez', email: 'g@td.test' },
      }),
    ),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/administration/logbook/:system/:entryId"
            element={<LogbookOperationPage />}
          />
          <Route path="/administration/logbook" element={<LogbookProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LogbookOperationPage', () => {
  it('shows the whole operation with the history of its record', async () => {
    renderOperation('/administration/logbook/inventario/1');

    expect(
      await screen.findByRole('heading', { name: 'Alta de producto' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Inserción · Producto')).toBeInTheDocument();
    expect(
      screen.getByText('Inserción · Ajuste de existencias'),
    ).toBeInTheDocument();

    // Campos en orden de lectura y el autor por su nombre.
    const product = screen
      .getByText('Inserción · Producto')
      .closest('article') as HTMLElement;
    const labels = within(product)
      .getAllByRole('rowheader')
      .map((cell) => cell.textContent);
    expect(labels).toEqual([
      'Identificador',
      'SKU',
      'Nombre',
      'Creado por',
      'Versión',
    ]);
    expect(
      await within(product).findByText('Gestor Pérez'),
    ).toBeInTheDocument();

    const timeline = await screen.findByRole('list');
    expect(
      within(timeline).getByText('Operación consultada'),
    ).toBeInTheDocument();
    expect(
      within(timeline).getByRole('link', { name: 'Modificación de producto' }),
    ).toHaveAttribute('href', '/administration/logbook/inventario/3');

    // Los filtros viajan en el estado de navegación, no en la URL.
    const history = screen.getByRole('link', {
      name: /Consultar el historial completo/,
    });
    expect(history).toHaveAttribute('href', '/administration/logbook');
    fireEvent.click(history);
    expect(screen.getByTestId('logbook-filters')).toHaveTextContent(
      `system=INVENTORY&period=all&recordId=${PRODUCT_ID}`,
    );
  });

  it('rejects an unknown system in the address', () => {
    renderOperation('/administration/logbook/otro/1');
    expect(
      screen.getByText('La dirección no corresponde a ninguna bitácora.'),
    ).toBeInTheDocument();
  });
});
