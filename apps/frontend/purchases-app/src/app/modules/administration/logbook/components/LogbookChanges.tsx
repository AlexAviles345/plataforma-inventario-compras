import { fieldChanges, OPERATION_LABELS } from '../utils/logbook-format';
import type { LogbookEntry, LogbookGroup } from '../types/logbook.types';
import { LogbookValue } from './LogbookValue';
import { RecordSnapshot } from './LogbookRecordSnapshot';

/** Cambios de cada fila de la operación; la principal va primero. */
export function OperationChanges({ group }: { group: LogbookGroup }) {
  return (
    <div className="space-y-4">
      {[
        group.primary,
        ...group.entries.filter((item) => item !== group.primary),
      ].map((item) => (
        <EntryChanges key={item.id} entry={item} />
      ))}
    </div>
  );
}

function EntryChanges({ entry }: { entry: LogbookEntry }) {
  const changes = fieldChanges(entry);
  const title = entry.operation
    ? `${OPERATION_LABELS[entry.operation]} · ${entry.entity ?? entry.affectedTable}`
    : 'Datos de la operación';
  const compare = entry.operation === 'UPDATE';

  return (
    <article className="overflow-hidden rounded-xl border border-line">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line bg-surface-muted/60 px-4 py-2.5">
        <h4 className="text-sm font-semibold">{title}</h4>
        {entry.recordId && (
          <span className="font-mono text-xs break-all text-muted">
            {entry.recordId}
          </span>
        )}
      </header>
      {changes.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">Sin datos adicionales.</p>
      ) : (
        <table
          aria-label={`Cambios: ${title}`}
          className="w-full text-left text-sm"
        >
          {compare && (
            <thead>
              <tr>
                <th className="px-4 py-2">Campo</th>
                <th className="px-4 py-2">Antes</th>
                <th className="px-4 py-2">Después</th>
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-line">
            {changes.map((change) => (
              <tr key={change.field} className="align-top">
                <th
                  scope="row"
                  className="w-2/5 bg-transparent px-4 py-2 text-left text-sm font-normal tracking-normal text-muted normal-case"
                >
                  {change.label}
                </th>
                {compare ? (
                  <>
                    <td className="px-4 py-2 text-danger line-through decoration-danger/40">
                      <LogbookValue
                        field={change.field}
                        value={change.before}
                      />
                    </td>
                    <td className="px-4 py-2 font-medium text-success">
                      <LogbookValue field={change.field} value={change.after} />
                    </td>
                  </>
                ) : (
                  <td className="px-4 py-2">
                    <LogbookValue
                      field={change.field}
                      value={
                        entry.operation === 'DELETE'
                          ? change.before
                          : change.after
                      }
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {compare && entry.recordId && <RecordSnapshot entry={entry} />}
    </article>
  );
}
