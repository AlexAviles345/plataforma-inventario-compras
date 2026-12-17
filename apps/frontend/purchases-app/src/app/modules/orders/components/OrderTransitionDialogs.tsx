import type { UseMutationResult } from '@tanstack/react-query';
import { Ban, LoaderCircle, Send } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { ApiError } from '@shared/services/api-error';
import type { PurchaseOrder } from '../types/orders.types';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { formatMxn } from '@shared/utils/decimal-money.util';

export interface TransitionVariables {
  expectedVersion: number;
  idempotencyKey: string;
  reason?: string;
}

function DialogFrame({
  title,
  description,
  children,
  onClose,
  closeDisabled,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <AccessibleDialog
      open
      labelledBy={titleId}
      describedBy={descriptionId}
      onClose={onClose}
      closeDisabled={closeDisabled}
      className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-2xl"
    >
      <h2 id={titleId} className="text-xl font-semibold">
        {title}
      </h2>
      <p id={descriptionId} className="mt-2 text-sm leading-6 text-muted">
        {description}
      </p>
      <div className="mt-5">{children}</div>
    </AccessibleDialog>
  );
}

function ConflictPanel({
  error,
  onReload,
}: {
  error: unknown;
  onReload: () => void;
}) {
  if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') {
    return error ? <ApiErrorPanel error={error} /> : null;
  }
  return (
    <section role="alert" className="rounded-lg bg-warning-soft p-4">
      <h3 className="font-semibold text-warning">La orden cambió</h3>
      <p className="mt-1 text-sm text-warning">
        Recarga la versión actual antes de continuar.
      </p>
      <button
        type="button"
        onClick={onReload}
        className="purchase-secondary purchase-button-sm mt-3 border-warning-line"
      >
        Recargar orden
      </button>
    </section>
  );
}

export function SubmitOrderDialog({
  order,
  mutation,
  onClose,
  onReload,
}: {
  order: PurchaseOrder;
  mutation: UseMutationResult<PurchaseOrder, Error, TransitionVariables>;
  onClose: () => void;
  onReload: () => void;
}) {
  const attempt = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );
  const submit = () => {
    const fingerprint = `${order.id}:submit:${order.version}`;
    if (
      mutation.error instanceof ApiError &&
      mutation.error.code === 'IDEMPOTENCY_CONFLICT'
    ) {
      attempt.current = undefined;
    }
    if (attempt.current?.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }
    mutation.mutate(
      {
        expectedVersion: order.version,
        idempotencyKey: attempt.current.key,
      },
      {
        onSuccess: () => {
          attempt.current = undefined;
          onClose();
        },
      },
    );
  };

  return (
    <DialogFrame
      title="Enviar orden de compra"
      description="La orden quedará confirmada y sus líneas ya no podrán modificarse."
      onClose={onClose}
      closeDisabled={mutation.isPending}
    >
      <div className="rounded-lg bg-canvas p-4">
        <p className="text-sm text-muted">Importe que se confirmará</p>
        <p className="mt-1 text-2xl font-semibold">
          {formatMxn(order.totalAmount)}
        </p>
      </div>
      {mutation.error && (
        <div className="mt-4">
          <ConflictPanel
            error={mutation.error}
            onReload={() => {
              mutation.reset();
              onReload();
            }}
          />
        </div>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          data-autofocus
          disabled={mutation.isPending}
          onClick={onClose}
          className="purchase-secondary"
        >
          Volver
        </button>
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={submit}
          className="purchase-primary"
        >
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          {mutation.isPending ? 'Enviando…' : 'Confirmar envío'}
        </button>
      </div>
    </DialogFrame>
  );
}

export function CancelOrderDialog({
  order,
  mutation,
  onClose,
  onReload,
}: {
  order: PurchaseOrder;
  mutation: UseMutationResult<PurchaseOrder, Error, TransitionVariables>;
  onClose: () => void;
  onReload: () => void;
}) {
  const [reason, setReason] = useState('');
  const attempt = useRef<{ fingerprint: string; key: string } | undefined>(
    undefined,
  );
  const cancel = () => {
    const normalizedReason = reason.trim();
    const fingerprint = JSON.stringify({
      orderId: order.id,
      operation: 'cancel',
      version: order.version,
      reason: normalizedReason,
    });
    if (
      mutation.error instanceof ApiError &&
      mutation.error.code === 'IDEMPOTENCY_CONFLICT'
    ) {
      attempt.current = undefined;
    }
    if (attempt.current?.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }
    mutation.mutate(
      {
        expectedVersion: order.version,
        idempotencyKey: attempt.current.key,
        ...(normalizedReason ? { reason: normalizedReason } : {}),
      },
      {
        onSuccess: () => {
          attempt.current = undefined;
          setReason('');
          onClose();
        },
      },
    );
  };

  return (
    <DialogFrame
      title="Cancelar orden de compra"
      description="Esta acción no se puede deshacer. Los datos se conservarán para auditoría."
      onClose={onClose}
      closeDisabled={mutation.isPending}
    >
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="cancelReason">
          Motivo opcional
        </label>
        <textarea
          id="cancelReason"
          aria-describedby="cancelReasonCount"
          rows={4}
          maxLength={500}
          value={reason}
          disabled={mutation.isPending}
          onChange={(event) => setReason(event.target.value)}
          className="purchase-field resize-none"
        />
        <span id="cancelReasonCount" className="text-right text-xs text-muted">
          {reason.length}/500
        </span>
      </div>
      {mutation.error && (
        <div className="mt-4">
          <ConflictPanel
            error={mutation.error}
            onReload={() => {
              mutation.reset();
              onReload();
            }}
          />
        </div>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          data-autofocus
          disabled={mutation.isPending}
          onClick={onClose}
          className="purchase-secondary"
        >
          Volver
        </button>
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={cancel}
          className="purchase-danger"
        >
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Ban className="size-4" />
          )}
          {mutation.isPending ? 'Cancelando…' : 'Confirmar cancelación'}
        </button>
      </div>
    </DialogFrame>
  );
}
