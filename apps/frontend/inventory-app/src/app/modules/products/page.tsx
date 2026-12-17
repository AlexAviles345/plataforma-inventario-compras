import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  CircleCheck,
  CircleOff,
  PackagePlus,
  PackageSearch,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useProducts } from './hooks/useProducts';
import type { Product } from './types/products.types';
import { PageState } from '@shared/components/data-display/PageState';
import { Pagination } from '@shared/components/data-display/Pagination';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';

const helper = createColumnHelper<Product>();
const columns = [
  helper.accessor('name', {
    header: 'Producto',
    cell: ({ row }) => (
      <Link
        className="font-semibold text-brand hover:underline"
        to={`/productos/${row.original.id}`}
      >
        {row.original.name}
        <span className="block font-mono text-xs text-muted">
          {row.original.sku}
        </span>
      </Link>
    ),
  }),
  helper.accessor('stockOnHand', {
    header: 'Existencias',
    cell: (info) => (
      <span className="warehouse-stock">{info.getValue()} piezas</span>
    ),
  }),
  helper.accessor('active', {
    header: 'Estado',
    cell: (info) => (
      <span
        className={`warehouse-status ${info.getValue() ? 'warehouse-status-active' : 'warehouse-status-inactive'}`}
      >
        {info.getValue() ? (
          <CircleCheck className="size-3.5" aria-hidden="true" />
        ) : (
          <CircleOff className="size-3.5" aria-hidden="true" />
        )}
        {info.getValue() ? 'Activo' : 'Inactivo'}
      </span>
    ),
  }),
  helper.accessor('updatedByName', {
    header: 'Última edición',
    cell: (info) => info.getValue() ?? 'usuario sin sincronizar',
  }),
];
export function ProductsPage({
  replenishment = false,
}: {
  replenishment?: boolean;
}) {
  const [params, setParams] = useHistoryParams();
  const rawPage = Number(params.get('page'));
  const page =
    Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 1000000
      ? rawPage
      : 1;
  const limit = [10, 20, 50, 100].includes(Number(params.get('limit')))
    ? Number(params.get('limit'))
    : 20;
  const search = params.get('search') ?? '';
  const active = ['true', 'false'].includes(params.get('active') ?? '')
    ? params.get('active')!
    : replenishment && !params.has('active')
      ? 'true'
      : '';
  const stockAtMost = params.get('stockAtMost') ?? (replenishment ? '10' : '');
  const sku = params.get('sku') ?? '';
  const sort = params.get('sort') ?? (replenishment ? 'stockOnHand' : 'name');
  const query = useProducts({
    page,
    limit,
    search,
    active,
    stockAtMost,
    sku,
    sort,
  });
  // TanStack Table exposes mutable functions; React Compiler must skip this call.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
  });
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value || (replenishment && ['active', 'stockAtMost'].includes(key)))
      next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }
  const hasFilters = Boolean(search || stockAtMost || sku || active);
  const clearFilters = () => {
    const next = new URLSearchParams();
    next.set('limit', String(limit));
    next.set('sort', replenishment ? 'stockOnHand' : 'name');
    if (replenishment) {
      next.set('active', 'true');
      next.set('stockAtMost', '10');
    }
    setParams(next, { replace: true });
  };
  return (
    <div className="space-y-6">
      <header className="warehouse-page-header">
        <div>
          <p className="warehouse-eyebrow">
            {replenishment ? 'Prioridad de almacén' : 'Operación de catálogo'}
          </p>
          <h1 className="mt-2">
            {replenishment ? 'Por reabastecer' : 'Catálogo de productos'}
          </h1>
          <p className="mt-2 text-muted">
            Consulta y corrige las existencias del almacén.
          </p>
        </div>
        <Link className="primary" to="/productos/nuevo">
          <PackagePlus aria-hidden="true" className="size-5" />
          Registrar producto
        </Link>
      </header>
      <section className="panel">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
            </span>
            <div>
              <h2 className="text-base">Filtros del catálogo</h2>
              <p className="text-xs text-muted">
                Los resultados se actualizan automáticamente.
              </p>
            </div>
          </div>
          {hasFilters && (
            <button
              type="button"
              className="secondary button-sm"
              onClick={clearFilters}
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              Restablecer
            </button>
          )}
        </div>
        <div className="warehouse-filter-panel mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(16rem,1.4fr)_repeat(5,minmax(8rem,0.7fr))]">
          <label className="grid gap-2 text-sm font-medium md:col-span-2 xl:col-span-1">
            Buscar por nombre o SKU
            <input
              autoFocus
              className="field"
              type="search"
              maxLength={200}
              value={search}
              onChange={(e) => change('search', e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Existencias máximas
            <input
              aria-label="Existencias máximas"
              type="number"
              min={0}
              max={9007199254740991}
              step={1}
              className="field"
              value={stockAtMost}
              onChange={(e) => change('stockAtMost', e.target.value)}
              placeholder="Sin límite"
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            SKU exacto
            <input
              type="search"
              className="field"
              maxLength={64}
              value={sku}
              onChange={(e) => change('sku', e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Ordenar por
            <select
              className="field"
              value={sort}
              onChange={(e) => change('sort', e.target.value)}
            >
              <option value="name">Nombre</option>
              <option value="stockOnHand">Menor existencia</option>
              <option value="-stockOnHand">Mayor existencia</option>
              <option value="updatedAt">Edición más antigua</option>
              <option value="-updatedAt">Edición más reciente</option>
            </select>
          </label>
          <div className="grid gap-2 text-sm font-medium">
            <label htmlFor="active-filter">Estado</label>
            <select
              id="active-filter"
              className="field"
              value={active}
              onChange={(e) => change('active', e.target.value)}
            >
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>
          </div>
          <div className="grid gap-2 text-sm font-medium">
            <label htmlFor="page-size">Por página</label>
            <select
              id="page-size"
              className="field"
              value={limit}
              onChange={(e) => change('limit', e.target.value)}
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
        {query.error ? (
          <PageState
            pending={false}
            error={query.error}
            retry={() => void query.refetch()}
          />
        ) : query.isPending ? (
          <div role="status" className="grid gap-3 py-4">
            <div className="h-14 animate-pulse rounded-xl bg-surface-muted" />
            <div className="h-14 animate-pulse rounded-xl bg-surface-muted" />
            <span className="sr-only">Cargando catálogo…</span>
          </div>
        ) : (
          <>
            <div className="warehouse-table-shell warehouse-responsive-table overflow-x-auto">
              <table
                aria-label="Catálogo de productos"
                className="w-full min-w-[48rem] text-left text-sm"
              >
                <thead>
                  {table.getHeaderGroups().map((group) => (
                    <tr key={group.id}>
                      {group.headers.map((header) => (
                        <th
                          key={header.id}
                          className="border-b border-line px-4 py-3"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id} className="transition-colors">
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          data-label={
                            {
                              name: 'Producto',
                              stockOnHand: 'Existencias',
                              active: 'Estado',
                              updatedByName: 'Última edición',
                            }[cell.column.id]
                          }
                          data-primary={cell.column.id === 'name'}
                          className="border-b border-line px-4 py-3.5"
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {query.data?.items.length === 0 && (
              <div className="warehouse-empty">
                <PackageSearch aria-hidden="true" className="mb-3 size-8" />
                <p className="font-semibold text-ink">Sin coincidencias</p>
                <p className="mt-1 text-sm">
                  Prueba con otros filtros o restablece la búsqueda.
                </p>
              </div>
            )}
            {query.data && (
              <Pagination
                meta={query.data.meta}
                change={(n) => change('page', String(n))}
                disabled={query.isFetching}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
