import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Link, useSearchParams } from 'react-router-dom';
import { useProducts } from './queries';
import type { Product } from './types';
import { PageState } from '@/app/shared/PageState';
import { Pagination } from '@/app/shared/Pagination';

const helper = createColumnHelper<Product>();
const columns = [
  helper.accessor('name', {
    header: 'Producto',
    cell: ({ row }) => (
      <Link
        className="text-brand underline"
        to={`/productos/${row.original.id}`}
      >
        {row.original.name}
        <span className="block font-mono text-xs text-muted">
          {row.original.sku}
        </span>
      </Link>
    ),
  }),
  helper.accessor('stockOnHand', { header: 'Existencias (piezas)' }),
  helper.accessor('active', {
    header: 'Estado',
    cell: (info) => (info.getValue() ? 'Activo' : 'Inactivo'),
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
  const [params, setParams] = useSearchParams();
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
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>{replenishment ? 'Por reabastecer' : 'Catálogo de productos'}</h1>
          <p className="mt-2 text-muted">
            Consulta y corrige las existencias del almacén.
          </p>
        </div>
        <Link className="primary" to="/productos/nuevo">
          Registrar producto
        </Link>
      </div>
      <section className="panel">
        <div className="mb-6 grid gap-4 sm:grid-cols-[1fr_12rem_9rem]">
          <label>
            Buscar por nombre o SKU
            <input
              autoFocus
              className="field mt-2"
              type="search"
              maxLength={200}
              value={search}
              onChange={(e) => change('search', e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm">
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
          <label className="grid gap-2 text-sm">
            SKU exacto
            <input
              type="search"
              className="field"
              maxLength={64}
              value={sku}
              onChange={(e) => change('sku', e.target.value)}
            />
          </label>
          <label className="grid gap-2 text-sm">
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
          <div>
            <label htmlFor="active-filter">Estado</label>
            <select
              id="active-filter"
              className="field mt-2"
              value={active}
              onChange={(e) => change('active', e.target.value)}
            >
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>
          </div>
          <div>
            <label htmlFor="page-size">Por página</label>
            <select
              id="page-size"
              className="field mt-2"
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
          <p role="status">Cargando catálogo…</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table
                aria-label="Catálogo de productos"
                className="w-full text-left text-sm"
              >
                <thead>
                  {table.getHeaderGroups().map((group) => (
                    <tr key={group.id}>
                      {group.headers.map((header) => (
                        <th
                          key={header.id}
                          className="border-b border-line p-3"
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
                    <tr key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="border-b border-line p-3">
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
              <p className="py-8 text-muted">
                No hay productos para estos filtros.
              </p>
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
