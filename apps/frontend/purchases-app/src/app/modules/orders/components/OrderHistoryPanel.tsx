import { Clock3, History, X } from 'lucide-react';

import { useOrderHistory } from '../hooks/useOrderHistory';
import type {
  OrderHistoryAction,
  PurchaseOrderHistoryEntry,
} from '../types/orders.types';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { formatMxn } from '@shared/utils/decimal-money.util';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

const ACTION_LABELS: Record<OrderHistoryAction, string> = {
  CREATED: 'Orden creada',
  UPDATED: 'Borrador actualizado',
  SUBMITTED: 'Orden enviada',
  CANCELLED: 'Orden cancelada',
};

function ChangeSummary({ entry }: { entry: PurchaseOrderHistoryEntry }) {
  const reason =
    typeof entry.changes.reason === 'string' ? entry.changes.reason : undefined;
  const supplier =
    typeof entry.changes.supplierName === 'string'
      ? entry.changes.supplierName
      : undefined;
  const total =
    typeof entry.changes.totalAmount === 'string'
      ? entry.changes.totalAmount
      : undefined;
  const lineCount =
    typeof entry.changes.lineCount === 'number'
      ? entry.changes.lineCount
      : undefined;

  if (!reason && !supplier && !total && lineCount === undefined) return null;
  return (
    <dl className="mt-4 grid gap-2 rounded-lg bg-canvas/70 p-3 text-xs">
      {supplier && (
        <div>
          <dt className="text-muted">Proveedor</dt>
          <dd className="mt-0.5">{supplier}</dd>
        </div>
      )}
      {lineCount !== undefined && (
        <div>
          <dt className="text-muted">Líneas</dt>
          <dd className="mt-0.5">{lineCount}</dd>
        </div>
      )}
      {total && (
        <div>
          <dt className="text-muted">Importe</dt>
          <dd className="mt-0.5">{formatMxn(total)}</dd>
        </div>
      )}
      {reason && (
        <div>
          <dt className="text-muted">Motivo</dt>
          <dd className="mt-0.5 whitespace-pre-wrap">{reason}</dd>
        </div>
      )}
    </dl>
  );
}

export function OrderHistoryPanel({
  orderId,
  open,
  onClose,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
}) {
  const historyQuery = useOrderHistory(orderId, open);
  return (
    <AccessibleDialog
      open={open}
      labelledBy="history-title"
      onClose={onClose}
      placement="right"
      closeOnBackdrop
      className="h-full w-full max-w-xl overflow-y-auto border-l border-line bg-surface p-5 shadow-2xl sm:p-6"
    >
      <header className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-brand">
            <History className="size-5" />
            <p className="text-sm font-semibold">Auditoría</p>
          </div>
          <h2 id="history-title" className="mt-2 text-2xl font-semibold">
            Historial de la orden
          </h2>
          <p className="mt-1 text-sm text-muted">
            Movimientos ordenados por versión.
          </p>
        </div>
        <button
          type="button"
          data-autofocus
          onClick={onClose}
          aria-label="Cerrar historial"
          className="purchase-icon-button"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>

      <div className="mt-6 space-y-4">
        {historyQuery.isLoading && (
          <div role="status" className="space-y-3">
            <span className="sr-only">Cargando historial</span>
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-36 animate-pulse rounded-xl bg-surface-muted"
              />
            ))}
          </div>
        )}
        {historyQuery.error && (
          <ApiErrorPanel
            error={historyQuery.error}
            onRetry={() => void historyQuery.refetch()}
          />
        )}
        {historyQuery.data?.length === 0 && (
          <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
            La orden todavía no tiene movimientos registrados.
          </p>
        )}
        {historyQuery.data?.map((entry) => (
          <article
            key={entry.id}
            className="rounded-xl border border-line bg-canvas/40 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">{ACTION_LABELS[entry.action]}</h3>
                <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                  <Clock3 className="size-3.5" />
                  {formatUtcDateTime(entry.createdAt)}
                </p>
              </div>
              <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs">
                Versión {entry.orderVersion}
              </span>
            </div>
            <p className="mt-4 text-sm text-muted">
              {entry.fromStatus ?? 'Sin estado'} → {entry.toStatus}
            </p>
            <ChangeSummary entry={entry} />
            <dl className="mt-4 grid gap-2 text-xs text-muted">
              <div>
                <dt>Realizado por</dt>
                <dd className="mt-0.5 break-all font-mono text-muted">
                  {entry.actorUserId}
                </dd>
              </div>
              <div>
                <dt>Solicitud</dt>
                <dd className="mt-0.5 break-all font-mono text-muted">
                  {entry.requestId}
                </dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
    </AccessibleDialog>
  );
}
