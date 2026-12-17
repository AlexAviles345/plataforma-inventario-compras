import { useContext, useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { recordLink, REQUEST_EXAMPLE, UI } from '../logbook.config';
import {
  collectUserNames,
  formatDateTime,
  groupByTransaction,
  parentRecordId,
} from '../utils/logbook-format';
import { DetailSection } from './LogbookDetailSection';
import { OperationAlerts, OperationOrigin } from './LogbookOperationInfo';
import { OperationChanges } from './LogbookChanges';
import { ResultBadge, SourceBadge } from './LogbookBadges';
import { useRecordHistory } from '../hooks/useRecordHistory';
import type { LogbookGroup } from '../types/logbook.types';
import { UserNamesContext } from '../utils/user-names';
import { RecordTimeline } from './LogbookRecordTimeline';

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
