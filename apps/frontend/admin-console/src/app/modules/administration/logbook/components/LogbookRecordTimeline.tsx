import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/utils/cn';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import { useRecordHistory } from '../hooks/useLogbook';
import { logbookOperationPath } from '../logbook-routes';
import type { LogbookSystem } from '../types/logbook.types';
import { groupByTransaction, personLabel } from '../utils/logbook-entries';
import { actionLabel } from '../utils/logbook-labels';

/**
 * Operaciones del registro en orden cronológico inverso, con la actual
 * marcada; cada una abre su propia pantalla.
 */
export function LogbookRecordTimeline({
  system,
  recordId,
  currentEntryId,
}: {
  system: LogbookSystem;
  recordId: string;
  currentEntryId: string;
}) {
  const history = useRecordHistory(system, recordId, true);
  const groups = useMemo(
    () => groupByTransaction(history.data?.entries ?? []),
    [history.data],
  );

  if (history.isLoading) {
    return (
      <div className="space-y-2" aria-label="Cargando el historial">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-12" />
        ))}
      </div>
    );
  }
  if (history.error) return <ApiErrorAlert error={history.error} />;

  return (
    <div className="max-h-[28rem] overflow-y-auto rounded-xl border p-4">
      {history.data?.truncated && (
        <p className="mb-3 text-xs text-muted-foreground">
          Se muestran las operaciones más recientes; el historial es demasiado
          extenso para leerse completo.
        </p>
      )}
      <ol className="relative space-y-4 border-l pl-4">
        {groups.map(({ key, primary, entries }) => {
          const current = entries.some((entry) => entry.id === currentEntryId);
          return (
            <li key={key} className="relative">
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-background',
                  current
                    ? 'bg-indigo-600 ring-2 ring-indigo-200 dark:ring-indigo-900'
                    : !primary.isSuccessful
                      ? 'bg-red-500'
                      : primary.source === 'DATABASE'
                        ? 'bg-amber-500'
                        : 'bg-muted-foreground/50',
                )}
              />
              {current ? (
                <p aria-current="true">
                  <span className="block text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                    {actionLabel(primary.action)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Operación consultada
                  </span>
                </p>
              ) : (
                <Link
                  to={logbookOperationPath(system, primary.id)}
                  className="block text-sm font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                >
                  {actionLabel(primary.action)}
                </Link>
              )}
              <p className="text-xs text-muted-foreground">
                {formatUtcDateTime(primary.createdAt)} ·{' '}
                {personLabel(primary).name}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
