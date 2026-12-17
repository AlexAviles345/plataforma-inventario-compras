import { ArrowLeft, SearchX } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { useIsLogbookAdmin } from '../hooks/useIsLogbookAdmin';
import { UI } from '../logbook.config';
import { actionLabel } from '../utils/logbook-format';
import { OperationContent } from '../components/LogbookOperation';
import { useLogbookOperation } from '../hooks/useLogbookOperation';

/** Pantalla completa de una operación de la bitácora. */
export function LogbookOperationPage() {
  const isAdmin = useIsLogbookAdmin();
  const { entryId = '' } = useParams<{ entryId: string }>();
  const operation = useLogbookOperation(entryId, isAdmin);

  if (!isAdmin) return <Navigate to="/" replace />;

  const back = (
    <Link to="/bitacora" className={`${UI.secondary} ${UI.small} w-fit`}>
      <ArrowLeft aria-hidden="true" /> Bitácora
    </Link>
  );

  if (operation.error) {
    return (
      <div className="space-y-6">
        {back}
        <ApiErrorPanel
          error={operation.error}
          onRetry={() => void operation.refetch()}
        />
      </div>
    );
  }
  if (operation.isPending) {
    return (
      <div className="space-y-6">
        {back}
        <p role="status" className="text-muted">
          Cargando la operación…
        </p>
      </div>
    );
  }
  if (!operation.data) {
    return (
      <div className="space-y-6">
        {back}
        <div className={UI.empty}>
          <SearchX aria-hidden="true" className="mb-3 size-8" />
          <p className="font-semibold text-ink">Operación no encontrada</p>
          <p className="mt-1 text-sm">
            La operación solicitada no existe en la bitácora.
          </p>
        </div>
      </div>
    );
  }

  const entry = operation.data.primary;
  return (
    <div className="space-y-6">
      {back}
      <header className={UI.pageHeader}>
        <div>
          <p className={UI.eyebrow}>{entry.entity ?? entry.module}</p>
          <h1 className="mt-2 text-3xl">{actionLabel(entry.action)}</h1>
          <p className="mt-2 text-muted">
            {entry.description ?? 'Operación registrada en la bitácora.'}
          </p>
        </div>
      </header>
      <section className={UI.panel} aria-label="Detalle de la operación">
        <OperationContent
          key={operation.data.key}
          group={operation.data}
          layout="page"
        />
      </section>
    </div>
  );
}
