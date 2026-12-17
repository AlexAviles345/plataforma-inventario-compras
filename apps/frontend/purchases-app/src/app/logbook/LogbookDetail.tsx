import { useContext, useMemo } from 'react';
import { ArrowUpRight, Maximize2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import { recordLink, REQUEST_EXAMPLE, UI } from './config';
import {
  actionLabel,
  collectUserNames,
  formatDateTime,
  groupByTransaction,
  parentRecordId,
  personLabel,
} from './format';
import {
  DetailSection,
  OperationAlerts,
  OperationChanges,
  OperationOrigin,
  ResultBadge,
  SourceBadge,
} from './LogbookParts';
import { useRecordHistory } from './queries';
import { operationPath } from './routes';
import type { LogbookGroup } from './types';
import { UserNamesContext } from './user-names';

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
  const entry = group?.primary;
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
      {group && entry && (
        <div key={group.key} className="space-y-6">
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
          <OperationContent group={group} onSelect={onSelect} />
        </div>
      )}
    </AccessibleDialog>
  );
}

/**
 * Contenido del detalle de una operación. En el panel va en una columna y
 * cambia de operación sin salir de él; en la pantalla completa lleva el
 * historial a un costado y cada operación del historial abre su pantalla.
 */
export function OperationContent({
  group,
  onSelect,
  layout = 'panel',
}: {
  group: LogbookGroup;
  onSelect?: (group: LogbookGroup) => void;
  layout?: 'panel' | 'page';
}) {
  const entry = group.primary;
  const recordId = entry.recordId ? parentRecordId(entry.recordId) : null;
  const history = useRecordHistory(recordId ?? '', recordId !== null);
  const pageNames = useContext(UserNamesContext);
  const names = useMemo(
    () =>
      new Map([
        ...pageNames,
        ...collectUserNames(group.entries),
        ...collectUserNames(history.data?.entries ?? []),
      ]),
    [pageNames, group.entries, history.data],
  );
  const link = recordId ? recordLink(entry.affectedTable, recordId) : null;
  const page = layout === 'page';

  const main = (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <ResultBadge successful={entry.isSuccessful} />
        <SourceBadge source={entry.source} />
        <span className="text-sm text-muted">
          {formatDateTime(entry.createdAt)}
        </span>
      </div>

      <OperationAlerts entry={entry} />

      <DetailSection title="Cambios">
        {group.entries.length > 1 && (
          <p className="text-xs text-muted">
            La operación incluye {group.entries.length} cambios guardados en una
            misma transacción; por ejemplo, {REQUEST_EXAMPLE}.
          </p>
        )}
        <OperationChanges group={group} />
      </DetailSection>

      <DetailSection title="Usuario y origen">
        <OperationOrigin entry={entry} />
      </DetailSection>

      {link && (
        <Link to={link.to} className={UI.secondary}>
          <ArrowUpRight aria-hidden="true" /> {link.label}
        </Link>
      )}
    </div>
  );

  const aside = recordId && (
    <DetailSection title="Historial del registro">
      <p className="text-xs text-muted">
        Operaciones realizadas sobre el registro desde su creación, incluidas
        las rechazadas y las efectuadas directamente en la base de datos.
      </p>
      {history.isLoading && (
        <p role="status" className="text-sm text-muted">
          Cargando el historial…
        </p>
      )}
      {history.error && (
        <ApiErrorPanel
          error={history.error}
          onRetry={() => void history.refetch()}
        />
      )}
      {history.data && (
        <RecordTimeline
          groups={groupByTransaction(history.data.entries)}
          truncated={history.data.truncated}
          currentId={entry.id}
          onSelect={onSelect}
        />
      )}
    </DetailSection>
  );

  return (
    <UserNamesContext.Provider value={names}>
      {page ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          {main}
          {aside && <aside className="xl:sticky xl:top-36">{aside}</aside>}
        </div>
      ) : (
        <div className="space-y-6">
          {main}
          {aside}
        </div>
      )}
    </UserNamesContext.Provider>
  );
}

function RecordTimeline({
  groups,
  truncated,
  currentId,
  onSelect,
}: {
  groups: LogbookGroup[];
  truncated: boolean;
  currentId: string;
  onSelect?: (group: LogbookGroup) => void;
}) {
  const itemClass =
    'text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:underline';
  return (
    <div className="max-h-[32rem] overflow-y-auto rounded-xl border border-line p-4">
      {truncated && (
        <p className="mb-3 text-xs text-muted">
          Se muestran las operaciones más recientes; el historial es demasiado
          extenso para leerse completo.
        </p>
      )}
      <ol aria-label="Historial del registro" className="space-y-3">
        {groups.map((item) => {
          const current = item.entries.some((entry) => entry.id === currentId);
          const dot = current
            ? 'bg-brand ring-4 ring-brand-soft'
            : !item.primary.isSuccessful
              ? 'bg-danger'
              : item.primary.source === 'DATABASE'
                ? 'bg-warning'
                : 'bg-line';
          const label = actionLabel(item.primary.action);
          return (
            <li key={item.key} className="flex gap-3">
              <span
                aria-hidden="true"
                className={`mt-1.5 size-2.5 shrink-0 rounded-full ${dot}`}
              />
              <div className="min-w-0">
                {current ? (
                  <p
                    aria-current="true"
                    className="text-sm font-semibold text-brand"
                  >
                    {label}
                    <span className="block text-xs font-normal text-muted">
                      Operación consultada
                    </span>
                  </p>
                ) : onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className={itemClass}
                  >
                    {label}
                  </button>
                ) : (
                  <Link
                    to={operationPath(item.primary.id)}
                    className={itemClass}
                  >
                    {label}
                  </Link>
                )}
                <p className="text-xs text-muted">
                  {formatDateTime(item.primary.createdAt)} ·{' '}
                  {personLabel(item.primary).name}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
