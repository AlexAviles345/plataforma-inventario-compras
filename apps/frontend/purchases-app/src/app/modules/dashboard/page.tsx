import {
  Ban,
  CircleDollarSign,
  FileCheck2,
  FileClock,
  Files,
  Plus,
  ShoppingCart,
  TrendingUp,
  WalletCards,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { useOrdersList } from '@modules/orders/hooks/useOrdersList';
import { useOrdersStats } from '@modules/orders/hooks/useOrdersStats';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { StatusBadge } from '@shared/components/data-display/StatusBadge';
import { formatMxn } from '@shared/utils/decimal-money.util';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

const RECENT_FILTERS = { page: 1, limit: 5 } as const;

function LoadingCards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" role="status">
      <span className="sr-only">Cargando estadísticas</span>
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          className="h-28 animate-pulse rounded-xl border border-line bg-surface"
        />
      ))}
    </div>
  );
}

export function DashboardPage() {
  const statsQuery = useOrdersStats();
  const recentQuery = useOrdersList(RECENT_FILTERS);

  const cards = statsQuery.data
    ? [
        {
          label: 'Órdenes totales',
          value: String(statsQuery.data.totalOrders),
          icon: Files,
        },
        {
          label: 'Borradores',
          value: String(statsQuery.data.draftOrders),
          icon: FileClock,
        },
        {
          label: 'Enviadas',
          value: String(statsQuery.data.submittedOrders),
          icon: FileCheck2,
        },
        {
          label: 'Canceladas',
          value: String(statsQuery.data.cancelledOrders),
          icon: Ban,
        },
        {
          label: 'Importe enviado',
          value: formatMxn(statsQuery.data.submittedAmount),
          icon: CircleDollarSign,
        },
        {
          label: 'Importe en borradores',
          value: formatMxn(statsQuery.data.draftAmount),
          icon: WalletCards,
        },
      ]
    : [];

  return (
    <div className="space-y-8">
      <header className="purchase-page-header">
        <div>
          <p className="purchase-eyebrow">Centro de compras</p>
          <h1 className="mt-2 text-3xl tracking-tight">Resumen</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Indicadores de las órdenes que puedes consultar según tu rol.
          </p>
        </div>
        <Link to="/ordenes/nueva" className="purchase-primary">
          <Plus aria-hidden="true" className="size-4" />
          Nueva orden
        </Link>
      </header>

      {statsQuery.isLoading && <LoadingCards />}
      {statsQuery.error && (
        <ApiErrorPanel
          error={statsQuery.error}
          onRetry={() => void statsQuery.refetch()}
        />
      )}
      {statsQuery.data && (
        <section
          aria-label="Estadísticas de órdenes"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          {cards.map(({ label, value, icon: Icon }) => (
            <article
              key={label}
              className={`purchase-metric ${label.startsWith('Importe') ? 'purchase-metric-amount' : ''}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-muted">{label}</p>
                  <p className="mt-3 font-mono text-2xl tracking-tight tabular-nums">
                    {value}
                  </p>
                </div>
                <span className="grid size-11 place-items-center rounded-xl bg-brand/10 text-brand">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
              </div>
            </article>
          ))}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
        <section className="purchase-panel">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold">Órdenes recientes</h2>
              <p className="mt-1 text-sm text-muted">
                Últimos registros disponibles.
              </p>
            </div>
            <Link
              to="/ordenes"
              className="purchase-secondary purchase-button-sm"
            >
              Ver todas
            </Link>
          </div>
          {recentQuery.isLoading && (
            <p role="status" className="mt-6 text-sm text-muted">
              Cargando órdenes…
            </p>
          )}
          {recentQuery.error && (
            <div className="mt-5">
              <ApiErrorPanel
                error={recentQuery.error}
                onRetry={() => void recentQuery.refetch()}
              />
            </div>
          )}
          {recentQuery.data && recentQuery.data.orders.length === 0 && (
            <div className="mt-6 rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
              Aún no hay órdenes registradas.
            </div>
          )}
          {recentQuery.data && recentQuery.data.orders.length > 0 && (
            <div className="mt-5 divide-y divide-line">
              {recentQuery.data.orders.map((order) => (
                <Link
                  key={order.id}
                  to={`/ordenes/${order.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-4 transition hover:bg-surface-muted/60"
                >
                  <div>
                    <p className="font-medium">{order.supplierName}</p>
                    <p className="mt-1 text-xs text-muted">
                      {formatUtcDateTime(order.updatedAt)} ·{' '}
                      {order.lines.length} línea(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm">
                      {formatMxn(order.totalAmount)}
                    </span>
                    <StatusBadge status={order.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="purchase-panel">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-5 text-brand" />
            <h2 className="font-semibold">Principales proveedores</h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            Importe de órdenes no canceladas.
          </p>
          {statsQuery.data?.topSuppliers.length === 0 && (
            <div className="mt-6 rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">
              Sin datos de proveedores todavía.
            </div>
          )}
          {statsQuery.data && statsQuery.data.topSuppliers.length > 0 && (
            <div className="mt-5 space-y-3">
              {statsQuery.data.topSuppliers.map((supplier) => (
                <div
                  key={supplier.supplierName}
                  className="flex items-center justify-between gap-4 rounded-lg bg-canvas/60 p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {supplier.supplierName}
                    </p>
                    <p className="text-xs text-muted">
                      {supplier.orderCount} orden(es)
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm">
                    {formatMxn(supplier.totalAmount)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {!statsQuery.data && !statsQuery.isLoading && (
            <div className="mt-6 flex items-center gap-3 text-sm text-muted">
              <ShoppingCart className="size-5" /> Información no disponible.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
