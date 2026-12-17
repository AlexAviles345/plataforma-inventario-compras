import type { PaginationMeta } from '@shared/types/api-envelope.types';

export function Pagination({
  meta,
  change,
  disabled = false,
}: {
  meta: PaginationMeta;
  change: (page: number) => void;
  disabled?: boolean;
}) {
  return (
    <nav
      aria-label="Paginación"
      className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <span>
        {meta.total} registros · Página {meta.page} de{' '}
        {Math.max(meta.totalPages, 1)}
      </span>
      <div className="flex gap-2">
        <button
          className="secondary"
          disabled={disabled || meta.page <= 1}
          onClick={() => change(meta.page - 1)}
        >
          Anterior
        </button>
        <button
          className="secondary"
          disabled={disabled || meta.page >= meta.totalPages}
          onClick={() => change(meta.page + 1)}
        >
          Siguiente
        </button>
      </div>
    </nav>
  );
}
