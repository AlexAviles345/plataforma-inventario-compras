import type { OrderStatus } from '@modules/orders/types/orders.types';
import { Ban, CircleCheck, FileClock } from 'lucide-react';

const LABELS: Record<OrderStatus, string> = {
  DRAFT: 'Borrador',
  SUBMITTED: 'Enviada',
  CANCELLED: 'Cancelada',
};

const STYLES: Record<OrderStatus, string> = {
  DRAFT: 'border-warning-line bg-warning-soft text-warning',
  SUBMITTED: 'border-success-line bg-success-soft text-success',
  CANCELLED: 'border-line bg-surface-muted text-muted',
};

const ICONS = {
  DRAFT: FileClock,
  SUBMITTED: CircleCheck,
  CANCELLED: Ban,
} as const;

export function StatusBadge({ status }: { status: OrderStatus }) {
  const Icon = ICONS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${STYLES[status]}`}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {LABELS[status]}
    </span>
  );
}
