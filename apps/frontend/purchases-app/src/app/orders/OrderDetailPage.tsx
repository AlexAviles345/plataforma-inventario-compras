import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  History,
  PackageSearch,
  Pencil,
  Send,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { OrderHistoryPanel } from '@/app/orders/OrderHistoryPanel';
import {
  CancelOrderDialog,
  SubmitOrderDialog,
  type TransitionVariables,
} from '@/app/orders/OrderTransitionDialogs';
import { orderQueryKeys, useOrderDetail } from '@/app/orders/queries';
import { cancelOrder, submitOrder } from '@/app/orders/service';
import type { PurchaseOrder, PurchaseOrderLine } from '@/app/orders/types';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import { StatusBadge } from '@/app/shared/StatusBadge';
import { formatMxn, formatUtcDateTime } from '@/app/shared/format';

function catalogChanged(line: PurchaseOrderLine): boolean {
  const current = line.currentCatalog;
  return Boolean(
    current &&
    (current.sku !== line.skuSnapshot ||
      current.name !== line.nameSnapshot ||
      current.unit !== line.unit ||
      !current.active),
  );
}

function OrderLines({ order }: { order: PurchaseOrder }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="border-b border-line p-5">
        <h2 className="font-semibold">Productos de la orden</h2>
        <p className="mt-1 text-sm text-muted">
          Los datos registrados son snapshots y no cambian con el catálogo.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-4xl border-collapse text-left">
          <caption className="sr-only">
            Productos registrados en la orden y su referencia actual
          </caption>
          <thead className="bg-canvas/60 text-xs text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Producto registrado
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Cantidad
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Precio
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Importe
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Catálogo actual
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {order.lines.map((line) => {
              const changed = catalogChanged(line);
              return (
                <tr key={line.id}>
                  <td className="px-4 py-4">
                    <p className="font-medium">{line.nameSnapshot}</p>
                    <p className="mt-1 text-xs text-muted">
                      {line.skuSnapshot} · {line.unit}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-right">{line.quantity}</td>
                  <td className="px-4 py-4 text-right font-mono text-sm">
                    {formatMxn(line.unitPrice)}
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-sm font-semibold">
                    {formatMxn(line.lineTotal)}
                  </td>
                  <td className="px-4 py-4">
                    {line.currentCatalog ? (
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm">
                            {line.currentCatalog.name}
                          </span>
                          {changed && (
                            <span className="rounded-full border border-amber-200 bg-amber-400/10 px-2 py-0.5 text-xs text-amber-800">
                              Cambió
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted">
                          {line.currentCatalog.sku} · Existencia reportada:{' '}
                          {line.currentCatalog.stockOnHand}
                        </p>
                        {!line.currentCatalog.active && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-red-800">
                            <AlertTriangle className="size-3" /> Producto
                            inactivo
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <PackageSearch className="size-4" /> Sin referencia
                        actual
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Metadata({ order }: { order: PurchaseOrder }) {
  const entries = [
    ['Solicitante', order.requesterId, true],
    ['Creada', formatUtcDateTime(order.createdAt), false],
    ['Actualizada', formatUtcDateTime(order.updatedAt), false],
    ['Modificada por', order.lastModifiedBy, true],
    ...(order.submittedAt
      ? [['Enviada', formatUtcDateTime(order.submittedAt), false] as const]
      : []),
    ...(order.cancelledAt
      ? [['Cancelada', formatUtcDateTime(order.cancelledAt), false] as const]
      : []),
  ] as const;
  return (
    <section className="grid gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map(([label, value, monospaced]) => (
        <div key={label}>
          <p className="text-xs text-muted">{label}</p>
          <p
            className={`mt-1 break-all text-sm ${monospaced ? 'font-mono text-xs' : ''}`}
          >
            {value}
          </p>
        </div>
      ))}
    </section>
  );
}

export function OrderDetailPage() {
  const { orderId = '' } = useParams<{ orderId: string }>();
  const queryClient = useQueryClient();
  const orderQuery = useOrderDetail(orderId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [notice, setNotice] = useState<string>();

  const applyTransition = async (order: PurchaseOrder, message: string) => {
    queryClient.setQueryData(orderQueryKeys.detail(orderId), order);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: orderQueryKeys.lists() }),
      queryClient.invalidateQueries({ queryKey: orderQueryKeys.stats() }),
      queryClient.invalidateQueries({
        queryKey: orderQueryKeys.history(orderId),
      }),
    ]);
    setNotice(message);
  };

  const submitMutation = useMutation<PurchaseOrder, Error, TransitionVariables>(
    {
      mutationFn: ({ expectedVersion, idempotencyKey }) =>
        submitOrder(orderId, { expectedVersion }, idempotencyKey),
      onSuccess: (order) =>
        applyTransition(order, 'La orden se envió correctamente.'),
    },
  );
  const cancelMutation = useMutation<PurchaseOrder, Error, TransitionVariables>(
    {
      mutationFn: ({ expectedVersion, idempotencyKey, reason }) =>
        cancelOrder(
          orderId,
          { expectedVersion, ...(reason ? { reason } : {}) },
          idempotencyKey,
        ),
      onSuccess: (order) =>
        applyTransition(order, 'La orden se canceló correctamente.'),
    },
  );

  const reload = () => {
    submitMutation.reset();
    cancelMutation.reset();
    setNotice(undefined);
    void orderQuery.refetch();
  };

  if (orderQuery.isLoading) {
    return (
      <div role="status" className="space-y-5">
        <span className="sr-only">Cargando detalle</span>
        <div className="h-20 animate-pulse rounded-xl bg-surface" />
        <div className="h-32 animate-pulse rounded-xl bg-surface" />
        <div className="h-80 animate-pulse rounded-xl bg-surface" />
      </div>
    );
  }
  if (orderQuery.error || !orderQuery.data) {
    return (
      <ApiErrorPanel
        error={orderQuery.error ?? new Error('La orden no está disponible')}
        onRetry={() => void orderQuery.refetch()}
      />
    );
  }

  const order = orderQuery.data;
  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
        <div>
          <Link
            to="/ordenes"
            className="mb-4 inline-flex items-center gap-2 text-sm text-muted hover:text-brand"
          >
            <ArrowLeft className="size-4" /> Volver a órdenes
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              Orden {order.id.slice(0, 8)}…
            </h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-2 break-all font-mono text-xs text-muted">
            {order.id} · versión {order.version}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium"
          >
            <History className="size-4" /> Historial
          </button>
          {order.status === 'DRAFT' && (
            <>
              <Link
                to={`/ordenes/${order.id}/editar`}
                className="flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium"
              >
                <Pencil className="size-4" /> Editar
              </Link>
              <button
                type="button"
                aria-expanded={submitOpen}
                onClick={() => setSubmitOpen(true)}
                className="flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-on-brand"
              >
                <Send className="size-4" /> Enviar orden
              </button>
            </>
          )}
          {order.status !== 'CANCELLED' && (
            <button
              type="button"
              aria-expanded={cancelOpen}
              onClick={() => setCancelOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-on-brand"
            >
              <Ban className="size-4" /> Cancelar orden
            </button>
          )}
        </div>
      </header>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          {notice}
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Proveedor', order.supplierName],
          ['Estado', order.status],
          ['Importe total', formatMxn(order.totalAmount)],
          ['Productos', `${order.lines.length} línea(s)`],
        ].map(([label, value]) => (
          <article
            key={label}
            className="rounded-xl border border-line bg-surface p-5"
          >
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-2 truncate font-semibold">{value}</p>
          </article>
        ))}
      </section>

      <OrderLines order={order} />
      <Metadata order={order} />

      <OrderHistoryPanel
        orderId={order.id}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
      />
      {submitOpen && (
        <SubmitOrderDialog
          order={order}
          mutation={submitMutation}
          onClose={() => setSubmitOpen(false)}
          onReload={reload}
        />
      )}
      {cancelOpen && (
        <CancelOrderDialog
          order={order}
          mutation={cancelMutation}
          onClose={() => setCancelOpen(false)}
          onReload={reload}
        />
      )}
    </div>
  );
}
