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
      className="rounded-lg border border-red-200 bg-red-50 p-5 text-red-800"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-800" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            No fue posible completar la operación
          </h2>
          <p className="mt-1 text-sm text-red-800">{message}</p>
          {requestId && (
            <p className="mt-2 font-mono text-xs text-red-800">
              Solicitud: {requestId}
            </p>
          )}
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-2 rounded-md border border-red-200 px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" /> Reintentar
          </button>
        )}
      </div>
    </section>
  );
}
