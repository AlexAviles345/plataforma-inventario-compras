import { Link } from 'react-router-dom';
import { ArrowDownToLine, PackageCheck, Plus } from 'lucide-react';
import { useStats } from './queries';
import { PageState } from '@/app/shared/PageState';
import type { StockItem } from './types';

function StockList({ items }: { items: StockItem[] }) {
  return items.length ? (
    <ul className="mt-4 divide-y divide-line">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-center justify-between gap-4 py-4"
        >
          <Link className="text-brand underline" to={`/productos/${item.id}`}>
            {item.name}
            <span className="block text-xs text-muted">{item.sku}</span>
          </Link>
          <span
            className={`warehouse-stock ${item.stockOnHand === 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : ''}`}
          >
            {item.stockOnHand} piezas
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="mt-4 text-muted">No hay productos activos.</p>
  );
}
export function DashboardPage({
  replenishment = false,
}: {
  replenishment?: boolean;
}) {
  const query = useStats();
  if (!query.data)
    return (
      <PageState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    );
  const stats = query.data;
  if (replenishment)
    return (
      <div className="space-y-6">
        <h1>Por reabastecer</h1>
        <p className="text-muted">
          Los cinco productos activos con menos existencias. Revisa el catálogo
          para consultar el resto.
        </p>
        <section className="panel">
          <StockList items={stats.lowStockProducts} />
        </section>
        <Link className="secondary" to="/productos?active=true">
          Ver catálogo activo
        </Link>
      </div>
    );
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="warehouse-eyebrow">Control de almacén</p>
          <h1 className="mt-2">Resumen de Inventario</h1>
          <p className="mt-2 text-muted">
            Productos, existencias y prioridades de reabastecimiento.
          </p>
        </div>
        <Link className="primary" to="/productos/nuevo">
          <Plus aria-hidden="true" className="size-4" />
          Registrar producto
        </Link>
      </header>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          ['Productos', stats.totalProducts],
          ['Activos', stats.activeProducts],
          ['Inactivos', stats.inactiveProducts],
          ['Agotados', stats.outOfStockProducts],
          ['Piezas', stats.totalUnitsOnHand],
        ].map(([label, value]) => (
          <div
            key={label}
            className={`warehouse-metric ${label === 'Agotados' ? 'warehouse-metric-warning' : label === 'Piezas' ? 'warehouse-metric-total' : ''}`}
          >
            <p
              className={`text-xs font-semibold tracking-wide uppercase ${label === 'Piezas' ? 'text-on-brand/80' : 'text-muted'}`}
            >
              {label}
            </p>
            <p className="mt-3 font-mono text-4xl font-semibold tabular-nums">
              {value}
            </p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="panel">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-amber-50 p-2 text-amber-800">
              <ArrowDownToLine aria-hidden="true" className="size-5" />
            </span>
            <h2>Menor existencia</h2>
          </div>
          <StockList items={stats.lowStockProducts} />
        </section>
        <section className="panel">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-brand-soft p-2 text-brand">
              <PackageCheck aria-hidden="true" className="size-5" />
            </span>
            <h2>Mayor existencia</h2>
          </div>
          <StockList items={stats.topStockProducts} />
        </section>
      </div>
    </div>
  );
}
