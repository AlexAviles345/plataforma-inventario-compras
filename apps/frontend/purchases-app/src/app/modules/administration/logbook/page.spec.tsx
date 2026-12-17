import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { filtersState } from '@shared/hooks/useHistoryParams';
import { mockApiServer } from '@/test/server';
import { createAccessToken } from '@/test/token-fixture';
import { LOGBOOK_API_PATH, MANAGED_SYSTEM } from './logbook.config';
import { LogbookOperationPage } from './operation/page';
import { LogbookPage } from './page';
import type { LogbookEntry } from './types/logbook.types';

// Datos propios de Compras: una orden, su alta con una línea y una
// modificación posterior del proveedor.
const RECORD_ID = '33333333-3333-4333-8333-333333333333';
const AUTHOR = {
  id: '00000000-0000-4000-8000-000000000003',
  fullName: 'Agente López',
  email: 'agente@td.test',
};
const CREATED_ACTION = 'Alta de orden de compra';
const UPDATED_ACTION = 'Modificación de orden de compra';
const UNCHANGED_FIELD = ['Estado', 'Borrador'] as const;

function entry(overrides: Partial<LogbookEntry>): LogbookEntry {
  return {
    id: '1',
    source: 'SYSTEM',
    module: 'Órdenes de compra',
    entity: 'Orden de compra',
    affectedTable: 'purchase_orders',
    operation: 'INSERT',
    recordId: RECORD_ID,
    action: 'ORDER_CREATED',
    description: 'Alta de la orden de Acme',
    transactionId: 'tx-1',
    requestId: '11111111-1111-4111-8111-111111111111',
    previousData: null,
    newData: {
      id: RECORD_ID,
      supplier_name: 'Acme',
      status: 'DRAFT',
      requester_id: AUTHOR.id,
      version: 0,
    },
    user: AUTHOR,
    userRole: `${MANAGED_SYSTEM}:ADMIN`,
    dbUser: 'app_user@172.18.0.5',
    ip: '203.0.113.7',
    userAgent: null,
    isSuccessful: true,
    errorMessage: null,
    createdAt: '2026-12-15T10:00:00.000Z',
    ...overrides,
  };
}

const CREATED = entry({});
const CHILD = entry({
  id: '2',
  entity: 'Línea de orden',
  affectedTable: 'purchase_order_lines',
  recordId: `${RECORD_ID}:line-1`,
  newData: { id: 'line-1', quantity: 10 },
});
const UPDATED = entry({
  id: '3',
  operation: 'UPDATE',
  action: 'ORDER_UPDATED',
  description: 'Edición de la orden de Acme',
  transactionId: 'tx-2',
  previousData: { supplier_name: 'Acme', version: 0 },
  newData: { supplier_name: 'Acme Pro', version: 1 },
  createdAt: '2026-12-15T11:00:00.000Z',
});
const REJECTED = entry({
  id: '4',
  operation: null,
  affectedTable: null,
  recordId: null,
  action: 'ORDER_CREATE_FAILED',
  description: 'Alta de orden rechazada',
  transactionId: null,
  newData: { code: 'PRODUCT_INACTIVE' },
  isSuccessful: false,
  errorMessage: 'El producto está inactivo',
  createdAt: '2026-12-15T12:00:00.000Z',
});

const page = (data: LogbookEntry[]) =>
  HttpResponse.json({
    error: false,
    statusCode: 200,
    message: 'Bitácora obtenida exitosamente',
    data,
    meta: { page: 1, limit: 25, total: data.length, totalPages: 1 },
  });

let requests: URLSearchParams[];

function renderPage(
  entry: string | { pathname: string; state: unknown } = '/bitacora',
) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/bitacora" element={<LogbookPage />} />
          <Route path="/bitacora/:entryId" element={<LogbookOperationPage />} />
          <Route path="/" element={<h1>Resumen</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('Bitácora', () => {
  beforeEach(() => {
    useSessionStore
      .getState()
      .installBundle(createAccessToken({ system: MANAGED_SYSTEM }));
    requests = [];
    mockApiServer.use(
      http.get(LOGBOOK_API_PATH, ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        const operationOf = params.get('operationOf');
        if (operationOf) {
          const all = [REJECTED, UPDATED, CHILD, CREATED];
          const target = all.find((item) => item.id === operationOf);
          return page(
            all.filter(
              (item) =>
                item === target ||
                (target?.transactionId &&
                  item.transactionId === target.transactionId),
            ),
          );
        }
        if (params.get('recordId')) return page([UPDATED, CHILD, CREATED]);
        if (params.get('success') === 'false') return page([REJECTED]);
        return page([REJECTED, UPDATED, CHILD, CREATED]);
      }),
    );
  });

  it('solo la consulta un administrador', async () => {
    useSessionStore.getState().installBundle(
      createAccessToken({
        system: MANAGED_SYSTEM,
        role:
          MANAGED_SYSTEM === 'INVENTORY'
            ? 'INVENTORY_MANAGER'
            : 'PURCHASES_AGENT',
      }),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Resumen' }),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('agrupa cada operación y filtra sin poner los filtros en la dirección', async () => {
    const user = renderPage();

    const table = await screen.findByRole('table', { name: /Bitácora de/ });
    const rows = within(table).getAllByRole('row').slice(1);
    // El alta y su registro hijo son una sola operación.
    expect(rows).toHaveLength(3);
    expect(within(rows[2]).getByText('+1 cambio')).toBeInTheDocument();
    expect(requests[0].get('from')).not.toBeNull();
    expect(requests[0].get('limit')).toBe('25');

    await user.selectOptions(screen.getByLabelText('Resultado'), 'false');
    await waitFor(() => expect(requests.at(-1)?.get('success')).toBe('false'));
    expect(
      await screen.findByRole('button', {
        name: /Ver detalle: .*rechazad/i,
      }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Buscar'), 'admin@td.test');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() =>
      expect(requests.at(-1)?.get('search')).toBe('admin@td.test'),
    );

    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await waitFor(() => expect(requests.at(-1)?.get('search')).toBeNull());
    expect(requests.at(-1)?.get('success')).toBeNull();
  });

  it('muestra el detalle con los cambios, el estado completo y el historial', async () => {
    const user = renderPage();

    await user.click(
      await screen.findByRole('button', {
        name: `Ver detalle: ${UPDATED_ACTION}`,
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: UPDATED_ACTION }),
    ).toBeInTheDocument();
    const changes = within(dialog).getByRole('table', { name: /^Cambios/ });
    expect(within(changes).getByText('Antes')).toBeInTheDocument();
    expect(within(changes).getByText('Acme Pro')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', {
        name: /Estado completo del registro en esta fecha/,
      }),
    );
    const snapshot = await within(dialog).findByRole('table', {
      name: 'Estado completo del registro',
    });
    // Del alta: el campo que no cambió y el autor, con su nombre.
    expect(within(snapshot).getByText(UNCHANGED_FIELD[1])).toBeInTheDocument();
    expect(within(snapshot).getByText(AUTHOR.fullName)).toBeInTheDocument();
    // Proveedor y versión cambiaron en esta operación.
    expect(
      within(snapshot).getAllByText('Modificado en esta operación'),
    ).toHaveLength(2);

    const history = within(dialog).getByRole('list', {
      name: 'Historial del registro',
    });
    expect(within(history).getByText('Operación consultada')).toBeVisible();
    await user.click(
      within(history).getByRole('button', { name: CREATED_ACTION }),
    );
    expect(
      await within(dialog).findByRole('heading', { name: CREATED_ACTION }),
    ).toBeInTheDocument();
  });

  it('abre una operación en pantalla completa con su historial', async () => {
    const user = renderPage();

    await user.click(
      await screen.findByRole('button', {
        name: `Ver detalle: ${UPDATED_ACTION}`,
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('link', {
        name: 'Abrir en pantalla completa',
      }),
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: UPDATED_ACTION }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.some((params) => params.get('operationOf') === '3')).toBe(
      true,
    );
    const history = await screen.findByRole('list', {
      name: 'Historial del registro',
    });
    // Fuera del panel, cada operación del historial abre su propia pantalla.
    await user.click(
      within(history).getByRole('link', { name: CREATED_ACTION }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: CREATED_ACTION }),
    ).toBeInTheDocument();
    expect(screen.getByText(/incluye 2 cambios/)).toBeInTheDocument();
  });

  it('avisa cuando la operación no existe', async () => {
    renderPage('/bitacora/abc');

    expect(
      await screen.findByText('Operación no encontrada'),
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('abre ya filtrada por un registro y permite quitar ese filtro', async () => {
    const user = renderPage({
      pathname: '/bitacora',
      state: filtersState({ period: 'all', recordId: RECORD_ID }),
    });

    expect(
      await screen.findByText(/Se muestran únicamente las operaciones/),
    ).toBeInTheDocument();
    expect(requests[0].get('recordId')).toBe(RECORD_ID);
    expect(requests[0].get('from')).toBeNull();

    await user.click(
      screen.getByRole('button', { name: 'Mostrar todas las operaciones' }),
    );
    await waitFor(() => expect(requests.at(-1)?.get('recordId')).toBeNull());
  });
});
