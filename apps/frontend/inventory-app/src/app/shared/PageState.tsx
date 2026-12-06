import { ApiError } from '@/app/api/error';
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
    <p role="status" className="py-8 text-slate-300">
      {pending ? 'Cargando…' : ''}
    </p>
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
      <section role="alert" className="panel border-amber-400 text-amber-100">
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
