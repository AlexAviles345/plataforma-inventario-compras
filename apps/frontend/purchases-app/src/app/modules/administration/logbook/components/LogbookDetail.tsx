import { useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { UI } from '../logbook.config';
import { actionLabel } from '../utils/logbook-format';
import { operationPath } from '../logbook-routes';
import type { LogbookGroup } from '../types/logbook.types';
import { OperationContent } from './LogbookOperation';

/** Panel lateral con el detalle de una operación de la bitácora. */
export function LogbookDetail({
  group,
  onSelect,
  onClose,
}: {
  group: LogbookGroup | null;
  onSelect: (group: LogbookGroup) => void;
  onClose: () => void;
}) {
  // Conserva la última operación mientras el panel corre su salida.
  const [shown, setShown] = useState(group);
  if (group && group !== shown) setShown(group);
  const current = group ?? shown;
  const entry = current?.primary;
  return (
    <AccessibleDialog
      open={group !== null}
      labelledBy="logbook-detail-title"
      describedBy="logbook-detail-description"
      onClose={onClose}
      closeOnBackdrop
      placement="right"
      className={`${UI.panel} h-full w-full max-w-2xl overflow-y-auto rounded-none border-y-0 border-r-0 sm:rounded-l-2xl`}
    >
      {current && entry && (
        <div key={current.key} className="space-y-6">
          <header className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className={UI.eyebrow}>{entry.entity ?? entry.module}</p>
              <h2 id="logbook-detail-title" className="mt-1">
                {actionLabel(entry.action)}
              </h2>
              <p id="logbook-detail-description" className="mt-1 text-muted">
                {entry.description ?? 'Operación registrada en la bitácora.'}
              </p>
            </div>
            <button
              type="button"
              data-autofocus
              className={`${UI.secondary} ${UI.small} px-2`}
              aria-label="Cerrar detalle"
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </button>
          </header>
          <Link
            to={operationPath(entry.id)}
            className={`${UI.secondary} ${UI.small}`}
          >
            <Maximize2 aria-hidden="true" /> Abrir en pantalla completa
          </Link>
          <OperationContent group={current} onSelect={onSelect} />
        </div>
      )}
    </AccessibleDialog>
  );
}
