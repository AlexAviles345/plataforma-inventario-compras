import type { OrderStatus } from '@/app/orders/types';

const LABELS: Record<OrderStatus, string> = {
  DRAFT: 'Borrador',
  SUBMITTED: 'Enviada',
  CANCELLED: 'Cancelada',
};

const STYLES: Record<OrderStatus, string> = {
  DRAFT: 'border-amber-200 bg-amber-50 text-amber-800',
  SUBMITTED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  CANCELLED: 'border-line bg-surface-muted text-muted',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${STYLES[status]}`}
    >
      {LABELS[status]}
    </span>
  );
}
