import { ApiError } from '@shared/services/api-error';
import { ApiErrorPanel } from './ApiErrorPanel';

export function PageState({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: unknown;
  retry: () => void;
}) {
  if (error) return <ApiErrorPanel error={error} onRetry={retry} />;
  return (
    <div role="status" className="grid gap-3 py-4" aria-live="polite">
      {pending && (
        <>
          <span className="sr-only">Cargando…</span>
          <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface" />
          <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface" />
          <div className="h-20 animate-pulse rounded-2xl border border-line bg-surface" />
        </>
      )}
    </div>
  );
}
export function MutationError({
  error,
  reload,
}: {
  error: unknown;
  reload: () => void;
}) {
  if (error instanceof ApiError && error.code === 'VERSION_CONFLICT')
    return (
      <section role="alert" className="panel border-warning-line text-warning">
        <h2>El producto cambió</h2>
        <p className="my-3">
          Otra operación modificó este producto. Revisa la existencia y los
          datos actuales antes de volver a guardar.
        </p>
        <button className="secondary" onClick={reload} type="button">
          Recargar valores actuales
        </button>
      </section>
    );
  return error ? <ApiErrorPanel error={error} /> : null;
}
