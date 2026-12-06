import { AlertTriangle, RefreshCw } from 'lucide-react';

import { ApiError } from '@/app/api/error';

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
      className="rounded-2xl border border-red-400/30 bg-red-950/20 p-5 text-red-100"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-300" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            No fue posible completar la operación
          </h2>
          <p className="mt-1 text-sm text-red-200/80">{message}</p>
          {requestId && (
            <p className="mt-2 font-mono text-xs text-red-200/70">
              Solicitud: {requestId}
            </p>
          )}
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-2 rounded-xl border border-red-300/30 px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" /> Reintentar
          </button>
        )}
      </div>
    </section>
  );
}
