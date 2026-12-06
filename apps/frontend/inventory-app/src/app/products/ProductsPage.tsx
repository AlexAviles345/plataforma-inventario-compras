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
        className="text-cyan-300 underline"
        to={`/productos/${row.original.id}`}
      >
        {row.original.name}
        <span className="block font-mono text-xs text-slate-400">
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
export function ProductsPage() {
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
    : '';
  const query = useProducts({ page, limit, search, active });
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
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Catálogo de productos</h1>
          <p className="mt-2 text-slate-400">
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
                          className="border-b border-slate-700 p-3"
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
                        <td
                          key={cell.id}
                          className="border-b border-slate-800 p-3"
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
              <p className="py-8 text-slate-400">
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
