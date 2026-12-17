import { AlertTriangle, RefreshCw } from 'lucide-react';

import { ApiError } from '@shared/services/api-error';

export function ApiErrorPanel({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const message =
    error instanceof Error
      ? error.message
      : 'No fue posible completar la operación';
  const requestId = error instanceof ApiError ? error.requestId : undefined;
  return (
    <section
      role="alert"
      className="rounded-2xl border border-danger-line bg-danger-soft p-4 text-danger-strong sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-muted text-danger">
          <AlertTriangle aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            No fue posible completar la operación
          </h2>
          <p className="mt-1 text-sm text-danger">{message}</p>
          {requestId && (
            <p className="mt-2 font-mono text-xs text-danger">
              Solicitud: {requestId}
            </p>
          )}
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-danger-line bg-surface/60 px-3 text-xs font-semibold hover:bg-surface [&_svg]:size-3.5"
          >
            <RefreshCw aria-hidden="true" className="size-4" /> Reintentar
          </button>
        )}
      </div>
    </section>
  );
}
