import { useMemo, useState } from 'react';
import { ChevronDown, Info, Layers } from 'lucide-react';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Skeleton } from '@shared/components/ui/skeleton';
import { usePresence } from '@shared/hooks/usePresence';
import { cn } from '@shared/utils/cn';

import { useRecordHistory } from '../hooks/useLogbook';
import type { LogbookEntry, LogbookSystem } from '../types/logbook.types';
import { reconstructRecord } from '../utils/logbook-entries';
import { fieldLabel, sortFields } from '../utils/logbook-labels';
import { LogbookValue } from './LogbookValue';

/**
 * Estado completo del registro después de una modificación, reconstruido a
 * partir de su historial en la bitácora. El historial se pide al desplegarlo.
 */
export function LogbookRecordSnapshot({
  system,
  entry,
}: {
  system: LogbookSystem;
  entry: LogbookEntry;
}) {
  const [open, setOpen] = useState(false);
  const content = usePresence(open);
  const history = useRecordHistory(system, entry.recordId ?? '', open);
  const snapshot = useMemo(
    () => history.data && reconstructRecord(history.data.entries, entry),
    [history.data, entry],
  );

  return (
    <div className="border-t">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
      >
        <Layers
          className="mt-0.5 size-4 shrink-0 text-indigo-600 dark:text-indigo-300"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            Estado completo del registro en esta fecha
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Reconstruye todos los campos del registro tal como quedaron después
            de esta operación, a partir de su alta y de las modificaciones
            posteriores.
          </span>
        </span>
        <ChevronDown
          className={cn(
            'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>

      {content.present && (
        <div
          data-state={content.state}
          data-motion="collapse"
          onAnimationEnd={content.onAnimationEnd}
          className="motion-collapse space-y-3 px-4 pb-4"
        >
          {history.isLoading && (
            <div className="space-y-2" aria-label="Reconstruyendo el registro">
              {[0, 1, 2].map((item) => (
                <Skeleton key={item} className="h-8" />
              ))}
            </div>
          )}
          {history.error && <ApiErrorAlert error={history.error} />}
          {history.data && !snapshot && (
            <p className="text-sm text-muted-foreground">
              No fue posible reconstruir el registro con el historial
              disponible.
            </p>
          )}
          {snapshot && (
            <>
              {(!snapshot.complete || history.data?.truncated) && (
                <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                  <Info className="size-4 shrink-0" aria-hidden="true" />
                  {history.data?.truncated
                    ? 'El historial del registro es demasiado extenso para leerse completo. El estado puede omitir campos o valores.'
                    : 'El alta de este registro es anterior a la bitácora. Solo se muestran los campos que se han modificado desde entonces.'}
                </p>
              )}
              <table
                aria-label="Estado completo del registro"
                className="w-full overflow-hidden rounded-lg border text-sm"
              >
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Campo</th>
                    <th className="px-3 py-2 text-left font-medium">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sortFields(Object.keys(snapshot.state)).map((field) => {
                    const value = snapshot.state[field];
                    const changed = snapshot.changed.has(field);
                    return (
                      <tr
                        key={field}
                        className={cn(
                          'align-top',
                          changed && 'bg-emerald-50/70 dark:bg-emerald-950/30',
                        )}
                      >
                        <th
                          scope="row"
                          className="w-2/5 px-3 py-2 text-left font-normal text-muted-foreground"
                        >
                          {fieldLabel(field)}
                          {changed && (
                            <span className="mt-0.5 block text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              Modificado en esta operación
                            </span>
                          )}
                        </th>
                        <td
                          className={cn('px-3 py-2', changed && 'font-medium')}
                        >
                          <LogbookValue field={field} value={value} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}
