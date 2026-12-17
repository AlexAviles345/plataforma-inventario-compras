import { Link } from 'react-router-dom';
import {
  actionLabel,
  formatDateTime,
  personLabel,
} from '../utils/logbook-format';
import { operationPath } from '../logbook-routes';
import type { LogbookGroup } from '../types/logbook.types';

export function RecordTimeline({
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
