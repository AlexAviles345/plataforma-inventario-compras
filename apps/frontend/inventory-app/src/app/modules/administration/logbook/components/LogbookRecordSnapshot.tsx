import { useMemo, useState } from 'react';
import { ChevronDown, Info, Layers } from 'lucide-react';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { usePresence } from '@shared/hooks/usePresence';
import {
  fieldLabel,
  reconstructRecord,
  sortFields,
} from '../utils/logbook-format';
import { useRecordHistory } from '../hooks/useRecordHistory';
import type { LogbookEntry } from '../types/logbook.types';
import { LogbookValue } from './LogbookValue';

/**
 * Estado completo del registro después de una modificación, reconstruido a
 * partir de su historial. El historial se pide al desplegarlo.
 */
export function RecordSnapshot({ entry }: { entry: LogbookEntry }) {
  const [open, setOpen] = useState(false);
  const content = usePresence(open);
  const history = useRecordHistory(entry.recordId ?? '', open);
  const snapshot = useMemo(
    () => history.data && reconstructRecord(history.data.entries, entry),
    [history.data, entry],
  );

  return (
    <div className="border-t border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
      >
        <Layers
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-brand"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">
            Estado completo del registro en esta fecha
          </span>
          <span className="mt-0.5 block text-xs text-muted">
            Reconstruye todos los campos del registro tal como quedaron después
            de esta operación, a partir de su alta y de las modificaciones
            posteriores.
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`mt-0.5 size-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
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
            <p role="status" className="text-sm text-muted">
              Reconstruyendo el registro…
            </p>
          )}
          {history.error && (
            <ApiErrorPanel
              error={history.error}
              onRetry={() => void history.refetch()}
            />
          )}
          {history.data && !snapshot && (
            <p className="text-sm text-muted">
              No fue posible reconstruir el registro con el historial
              disponible.
            </p>
          )}
          {snapshot && (
            <>
              {(!snapshot.complete || history.data?.truncated) && (
                <p className="flex gap-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs text-warning">
                  <Info aria-hidden="true" className="size-4 shrink-0" />
                  {history.data?.truncated
                    ? 'El historial del registro es demasiado extenso para leerse completo. El estado puede omitir campos o valores.'
                    : 'El alta de este registro es anterior a la bitácora. Solo se muestran los campos que se han modificado desde entonces.'}
                </p>
              )}
              <table
                aria-label="Estado completo del registro"
                className="w-full overflow-hidden rounded-lg border border-line text-left text-sm"
              >
                <thead>
                  <tr>
                    <th className="px-3 py-2">Campo</th>
                    <th className="px-3 py-2">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sortFields(Object.keys(snapshot.state)).map((field) => {
                    const changed = snapshot.changed.has(field);
                    return (
                      <tr
                        key={field}
                        className={`align-top ${changed ? 'bg-success-soft' : ''}`}
                      >
                        <th
                          scope="row"
                          className="w-2/5 bg-transparent px-3 py-2 text-left text-sm font-normal tracking-normal text-muted normal-case"
                        >
                          {fieldLabel(field)}
                          {changed && (
                            <span className="mt-0.5 block text-[11px] font-semibold text-success">
                              Modificado en esta operación
                            </span>
                          )}
                        </th>
                        <td
                          className={`px-3 py-2 ${changed ? 'font-medium' : ''}`}
                        >
                          <LogbookValue
                            field={field}
                            value={snapshot.state[field]}
                          />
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
