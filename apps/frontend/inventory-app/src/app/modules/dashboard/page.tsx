import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  Boxes,
  CircleOff,
  PackageCheck,
  PackageOpen,
  Plus,
  Warehouse,
} from 'lucide-react';
import { useStats } from '@modules/products/hooks/useStats';
import { PageState } from '@shared/components/data-display/PageState';
import type { StockItem } from '@modules/products/types/products.types';

function StockList({ items }: { items: StockItem[] }) {
  return items.length ? (
    <ul className="mt-4 divide-y divide-line">
      {items.map((item) => (
        <li
          key={item.id}
          className="group flex items-center justify-between gap-4 rounded-lg px-2 py-4 transition hover:bg-surface-muted/60"
        >
          <Link
            className="font-semibold text-brand group-hover:underline"
            to={`/productos/${item.id}`}
          >
            {item.name}
            <span className="block text-xs text-muted">{item.sku}</span>
          </Link>
          <span
            className={`warehouse-stock ${item.stockOnHand === 0 ? 'border-warning-line bg-warning-soft text-warning' : ''}`}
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
export function DashboardPage() {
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
  const metrics = [
    { label: 'Productos', value: stats.totalProducts, icon: Boxes },
    { label: 'Activos', value: stats.activeProducts, icon: PackageCheck },
    { label: 'Inactivos', value: stats.inactiveProducts, icon: CircleOff },
    { label: 'Agotados', value: stats.outOfStockProducts, icon: PackageOpen },
    { label: 'Piezas', value: stats.totalUnitsOnHand, icon: Warehouse },
  ];
  return (
    <div className="space-y-6">
      <header className="warehouse-page-header">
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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className={`warehouse-metric ${label === 'Agotados' ? 'warehouse-metric-warning' : label === 'Piezas' ? 'warehouse-metric-total col-span-2 sm:col-span-1' : ''}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p
                  className={`text-xs font-semibold tracking-wide uppercase ${label === 'Piezas' ? 'text-on-brand/80' : 'text-muted'}`}
                >
                  {label}
                </p>
                <p className="mt-3 font-mono text-3xl font-semibold tabular-nums sm:text-4xl">
                  {value}
                </p>
              </div>
              <span
                className={`grid size-9 place-items-center rounded-xl ${label === 'Piezas' ? 'bg-white/15' : 'bg-brand-soft text-brand'}`}
              >
                <Icon aria-hidden="true" className="size-4" />
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="panel">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-warning-soft p-2 text-warning">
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
