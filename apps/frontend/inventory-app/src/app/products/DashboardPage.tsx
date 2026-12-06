import { Link } from 'react-router-dom';
import { useStats } from './queries';
import { PageState } from '@/app/shared/PageState';
import type { StockItem } from './types';

function StockList({ items }: { items: StockItem[] }) {
  return items.length ? (
    <ul className="mt-4 divide-y divide-slate-800">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-center justify-between gap-4 py-4"
        >
          <Link
            className="text-cyan-300 underline"
            to={`/productos/${item.id}`}
          >
            {item.name}
            <span className="block text-xs text-slate-400">{item.sku}</span>
          </Link>
          <span>{item.stockOnHand} piezas</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="mt-4 text-slate-400">No hay productos activos.</p>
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
        <p className="text-slate-300">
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
      <h1>Resumen de Inventario</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          ['Productos', stats.totalProducts],
          ['Activos', stats.activeProducts],
          ['Inactivos', stats.inactiveProducts],
          ['Agotados', stats.outOfStockProducts],
          ['Piezas', stats.totalUnitsOnHand],
        ].map(([label, value]) => (
          <div key={label} className="panel">
            <p className="text-sm text-slate-400">{label}</p>
            <p className="mt-2 text-3xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="panel">
          <h2>Menor existencia</h2>
          <StockList items={stats.lowStockProducts} />
        </section>
        <section className="panel">
          <h2>Mayor existencia</h2>
          <StockList items={stats.topStockProducts} />
        </section>
      </div>
    </div>
  );
}
