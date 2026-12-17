import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Eye,
  Filter,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { OrderSearchFilters } from './components/OrderSearchFilters';
import { useOrdersList } from './hooks/useOrdersList';
import {
  isOrderStatus,
  type OrderStatus,
  type OrdersFilters,
  type PurchaseOrder,
} from './types/orders.types';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { StatusBadge } from '@shared/components/data-display/StatusBadge';
import { formatMxn } from '@shared/utils/decimal-money.util';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';

const REQUESTER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZES = [10, 20, 50] as const;
const columnHelper = createColumnHelper<PurchaseOrder>();

function positiveInteger(value: string | null, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveFilters(
  params: URLSearchParams,
  isAdmin: boolean,
): OrdersFilters {
  const requestedLimit = positiveInteger(params.get('limit'), 20);
  return {
    search: params.get('search') ?? undefined,
    createdFrom: params.get('createdFrom') ?? undefined,
    createdTo: params.get('createdTo') ?? undefined,
    page: positiveInteger(params.get('page'), 1),
    limit: PAGE_SIZES.includes(requestedLimit as (typeof PAGE_SIZES)[number])
      ? requestedLimit
      : 20,
    status: isOrderStatus(params.get('status'))
      ? (params.get('status') as OrderStatus)
      : undefined,
    requesterId: isAdmin ? (params.get('requesterId') ?? undefined) : undefined,
  };
}

function OrdersFiltersPanel({
  filters,
  isAdmin,
  onApply,
}: {
  filters: OrdersFilters;
  isAdmin: boolean;
  onApply: (next: {
    status?: OrderStatus;
    requesterId?: string;
    limit: number;
  }) => void;
}) {
  const [requesterId, setRequesterId] = useState(filters.requesterId ?? '');
  const [requesterError, setRequesterError] = useState<string>();

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const normalizedRequester = requesterId.trim();
    if (
      isAdmin &&
      normalizedRequester &&
      !REQUESTER_ID_PATTERN.test(normalizedRequester)
    ) {
      setRequesterError('Ingresa un UUID válido');
      return;
    }
    setRequesterError(undefined);
    onApply({
      status: filters.status,
      limit: filters.limit,
      requesterId:
        isAdmin && normalizedRequester ? normalizedRequester : undefined,
    });
  };

  return (
    <form
      onSubmit={apply}
      className="purchase-filter-panel grid gap-4 lg:grid-cols-[0.7fr_1fr_auto] lg:items-end"
    >
      <label className="grid gap-2 text-sm font-medium" htmlFor="status">
        Estado
        <select
          id="status"
          value={filters.status ?? ''}
          onChange={(event) => {
            const status = isOrderStatus(event.target.value)
              ? event.target.value
              : undefined;
            onApply({
              status,
              limit: filters.limit,
              requesterId: filters.requesterId,
            });
          }}
          className="purchase-field"
        >
          <option value="">Todos los estados</option>
          <option value="DRAFT">Borrador</option>
          <option value="SUBMITTED">Enviada</option>
          <option value="CANCELLED">Cancelada</option>
        </select>
      </label>

      {isAdmin ? (
        <label className="grid gap-2 text-sm font-medium" htmlFor="requesterId">
          UUID del solicitante
          <input
            id="requesterId"
            value={requesterId}
            onChange={(event) => setRequesterId(event.target.value)}
            placeholder="Filtrar órdenes de un usuario"
            aria-invalid={Boolean(requesterError)}
            className="purchase-field"
          />
          {requesterError && (
            <span className="text-xs text-danger">{requesterError}</span>
          )}
        </label>
      ) : (
        <p className="text-sm text-muted">
          Se muestran únicamente tus órdenes.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {isAdmin && (
          <button type="submit" className="purchase-secondary">
            <Filter className="size-4" /> Aplicar
          </button>
        )}
        <button
          type="button"
          aria-label="Limpiar filtros"
          onClick={() => {
            setRequesterId('');
            setRequesterError(undefined);
            onApply({ limit: filters.limit });
          }}
          className="purchase-secondary size-10 px-0"
        >
          <RotateCcw className="size-4" />
        </button>
      </div>
    </form>
  );
}

function OrdersTable({
  orders,
  showRequester,
}: {
  orders: PurchaseOrder[];
  showRequester: boolean;
}) {
  const columns = useMemo(
    () => [
      columnHelper.accessor('id', {
        header: 'Orden',
        cell: ({ getValue }) => (
          <span className="font-mono text-xs">{getValue().slice(0, 8)}…</span>
        ),
      }),
      columnHelper.accessor('supplierName', {
        header: 'Proveedor',
        cell: ({ getValue, row }) => (
          <div>
            <p className="max-w-64 truncate font-medium">{getValue()}</p>
            <p className="mt-1 text-xs text-muted">
              {row.original.lines.length} línea(s)
            </p>
          </div>
        ),
      }),
      ...(showRequester
        ? [
            columnHelper.accessor('requesterId', {
              header: 'Solicitante',
              cell: ({ getValue }) => (
                <span className="font-mono text-xs">
                  {getValue().slice(0, 8)}…
                </span>
              ),
            }),
          ]
        : []),
      columnHelper.accessor('status', {
        header: 'Estado',
        cell: ({ getValue }) => <StatusBadge status={getValue()} />,
      }),
      columnHelper.accessor('totalAmount', {
        header: 'Importe',
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap font-mono text-sm">
            {formatMxn(getValue())}
          </span>
        ),
      }),
      columnHelper.accessor('createdAt', {
        header: 'Creada',
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap text-sm text-muted">
            {formatUtcDateTime(getValue())}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'actions',
        header: 'Acciones',
        cell: ({ row }) => (
          <div className="flex gap-2">
            <Link
              to={`/ordenes/${row.original.id}`}
              className="purchase-secondary purchase-button-sm"
            >
              <Eye className="size-4" /> Ver
            </Link>
            {row.original.status === 'DRAFT' && (
              <Link
                to={`/ordenes/${row.original.id}/editar`}
                className="purchase-secondary purchase-button-sm"
              >
                <Pencil className="size-4" /> Editar
              </Link>
            )}
          </div>
        ),
      }),
    ],
    [showRequester],
  );
  // TanStack Table expone funciones mutables por diseño.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: orders,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="purchase-table-shell purchase-responsive-table">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[58rem] border-collapse text-left">
          <caption className="sr-only">Listado de órdenes de compra</caption>
          <thead className="bg-canvas/60 text-xs text-muted uppercase">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    scope="col"
                    className="h-10 px-4 font-medium"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-line">
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} className="hover:bg-surface-muted/40">
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    data-label={
                      {
                        id: 'Orden',
                        supplierName: 'Proveedor',
                        requesterId: 'Solicitante',
                        status: 'Estado',
                        totalAmount: 'Importe',
                        createdAt: 'Creada',
                        actions: 'Acciones',
                      }[cell.column.id]
                    }
                    data-primary={cell.column.id === 'supplierName'}
                    data-action={cell.column.id === 'actions'}
                    className="px-4 py-3"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OrdersPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useHistoryParams();
  const role = useSessionStore(
    (state) => state.sessions.PURCHASES?.claims.role,
  );
  const isAdmin = role === 'ADMIN';
  const filters = resolveFilters(searchParams, isAdmin);
  const ordersQuery = useOrdersList(filters);

  const updateFilters = (next: {
    status?: OrderStatus;
    requesterId?: string;
    limit: number;
  }) => {
    const params = new URLSearchParams(
      Object.keys(next).length === 1 ? undefined : searchParams,
    );
    params.delete('status');
    params.delete('requesterId');
    params.set('page', '1');
    params.set('limit', String(next.limit));
    if (next.status) params.set('status', next.status);
    if (isAdmin && next.requesterId) {
      params.set('requesterId', next.requesterId);
    }
    setSearchParams(params);
  };

  const setPage = (page: number) => {
    const params = new URLSearchParams(searchParams);
    params.set('page', String(page));
    params.set('limit', String(filters.limit));
    setSearchParams(params);
  };

  return (
    <div className="space-y-6">
      <header className="purchase-page-header">
        <div>
          <p className="purchase-eyebrow">Gestión documental</p>
          <h1 className="mt-2 text-3xl tracking-tight">Órdenes de compra</h1>
          <p className="mt-2 text-muted">
            Consulta y filtra las órdenes disponibles para tu rol.
          </p>
        </div>
        <Link to="/ordenes/nueva" className="purchase-primary">
          <Plus aria-hidden="true" className="size-4" />
          Nueva orden
        </Link>
      </header>

      {typeof location.state === 'object' &&
        location.state &&
        'notice' in location.state &&
        typeof location.state.notice === 'string' && (
          <p
            role="status"
            className="rounded-xl border border-success-line bg-success-soft p-4 text-sm text-success"
          >
            {location.state.notice}
          </p>
        )}

      <OrderSearchFilters key={searchParams.toString()} />
      <OrdersFiltersPanel
        key={`${filters.status ?? 'ALL'}-${filters.requesterId ?? ''}-${filters.limit}`}
        filters={filters}
        isAdmin={isAdmin}
        onApply={updateFilters}
      />

      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {ordersQuery.data
            ? `${ordersQuery.data.meta.total} resultado(s)`
            : 'Consultando resultados'}
        </p>
        <label className="flex items-center gap-2 text-sm text-muted">
          Por página
          <select
            aria-label="Resultados por página"
            value={filters.limit}
            onChange={(event) =>
              updateFilters({
                status: filters.status,
                requesterId: filters.requesterId,
                limit: Number(event.target.value),
              })
            }
            className="purchase-field h-8 w-auto px-2"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      {ordersQuery.isLoading && (
        <div
          role="status"
          className="h-72 animate-pulse rounded-xl border border-line bg-surface"
        >
          <span className="sr-only">Cargando órdenes</span>
        </div>
      )}
      {ordersQuery.error && (
        <ApiErrorPanel
          error={ordersQuery.error}
          onRetry={() => void ordersQuery.refetch()}
        />
      )}
      {ordersQuery.data && ordersQuery.data.orders.length === 0 && (
        <section className="purchase-empty">
          <ShoppingCart className="mx-auto size-10 text-muted" />
          <h2 className="mt-4 font-semibold">No hay órdenes</h2>
          <p className="mt-1 text-sm text-muted">
            Ajusta los filtros o espera a que se registre la primera orden.
          </p>
        </section>
      )}
      {ordersQuery.data && ordersQuery.data.orders.length > 0 && (
        <OrdersTable orders={ordersQuery.data.orders} showRequester={isAdmin} />
      )}

      {ordersQuery.data && (
        <nav
          aria-label="Paginación de órdenes"
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <p className="text-sm text-muted">
            Página {ordersQuery.data.meta.page} de{' '}
            {Math.max(ordersQuery.data.meta.totalPages, 1)}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={filters.page <= 1}
              onClick={() => setPage(filters.page - 1)}
              className="purchase-secondary purchase-button-sm"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={
                ordersQuery.data.meta.totalPages === 0 ||
                filters.page >= ordersQuery.data.meta.totalPages
              }
              onClick={() => setPage(filters.page + 1)}
              className="purchase-secondary purchase-button-sm"
            >
              Siguiente
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
