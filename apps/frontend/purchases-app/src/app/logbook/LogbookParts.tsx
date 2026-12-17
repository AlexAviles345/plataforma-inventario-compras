import { useContext, useMemo, useState, type ReactNode } from 'react';
import {
  AppWindow,
  ChevronDown,
  CircleCheck,
  Cog,
  Database,
  Info,
  Layers,
  Lock,
  OctagonAlert,
  OctagonX,
  TriangleAlert,
} from 'lucide-react';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import { USER_REFERENCE_FIELDS } from './config';
import {
  DATABASE_HINT,
  describeUserAgent,
  errorCode,
  fieldChanges,
  fieldLabel,
  formatDateTime,
  formatValue,
  isProtected,
  OPERATION_LABELS,
  personLabel,
  reconstructRecord,
  roleLabel,
  SOURCE_LABELS,
  sortFields,
} from './format';
import { useRecordHistory } from './queries';
import type { LogbookEntry, LogbookGroup, LogbookSource } from './types';
import { UserNamesContext } from './user-names';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BADGE =
  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5';

export function ResultBadge({ successful }: { successful: boolean }) {
  return successful ? (
    <span
      className={`${BADGE} border-success-line bg-success-soft text-success`}
    >
      <CircleCheck aria-hidden="true" /> Exitoso
    </span>
  ) : (
    <span className={`${BADGE} border-danger-line bg-danger-soft text-danger`}>
      <OctagonX aria-hidden="true" /> Rechazado
    </span>
  );
}

const SOURCE_ICONS = { SYSTEM: AppWindow, JOB: Cog, DATABASE: Database };

export function SourceBadge({ source }: { source: LogbookSource }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span
      className={`${BADGE} ${
        source === 'DATABASE'
          ? 'border-warning-line bg-warning-soft text-warning'
          : 'border-line bg-surface-muted text-muted'
      }`}
    >
      <Icon aria-hidden="true" /> {SOURCE_LABELS[source]}
    </span>
  );
}

/** Valor guardado, legible; los protegidos no se muestran. */
export function LogbookValue({
  field,
  value,
}: {
  field: string;
  value: unknown;
}) {
  const names = useContext(UserNamesContext);
  if (isProtected(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-muted">
        <Lock aria-hidden="true" className="size-3.5" /> Protegido
      </span>
    );
  }
  if (
    USER_REFERENCE_FIELDS.has(field) &&
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  ) {
    const name = names.get(value);
    return name ? (
      <span title={value}>{name}</span>
    ) : (
      <span className="font-mono text-xs break-all">{value}</span>
    );
  }
  return <span className="break-words">{formatValue(field, value)}</span>;
}

export function DetailSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/** Motivo del rechazo y aviso de los cambios hechos fuera de la aplicación. */
export function OperationAlerts({ entry }: { entry: LogbookEntry }) {
  const code = errorCode(entry);
  return (
    <>
      {!entry.isSuccessful && (
        <div
          role="alert"
          className="flex gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger"
        >
          <OctagonAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">
              {entry.errorMessage ?? 'La operación fue rechazada'}
            </p>
            {code && (
              <p className="mt-1 font-mono text-xs opacity-80">{code}</p>
            )}
          </div>
        </div>
      )}
      {entry.source === 'DATABASE' && (
        <div className="flex gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning">
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <p>{DATABASE_HINT}</p>
        </div>
      )}
    </>
  );
}

/** Quién hizo la operación y desde dónde. */
export function OperationOrigin({ entry }: { entry: LogbookEntry }) {
  const person = personLabel(entry);
  const browser = describeUserAgent(entry.userAgent);
  const rows: [string, ReactNode][] = [
    [
      'Usuario',
      <>
        {person.name}
        {person.detail && (
          <span className="block text-xs text-muted">{person.detail}</span>
        )}
      </>,
    ],
    ['Rol', roleLabel(entry.userRole)],
    ['IP', entry.ip],
    [
      'Navegador',
      entry.userAgent && (
        <span title={entry.userAgent}>{browser ?? entry.userAgent}</span>
      ),
    ],
    ['Usuario de base de datos', entry.dbUser],
    [
      'Petición',
      entry.requestId && (
        <span className="font-mono text-xs break-all">{entry.requestId}</span>
      ),
    ],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-2">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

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

/**
 * Estado completo del registro después de una modificación, reconstruido a
 * partir de su historial. El historial se pide al desplegarlo.
 */
function RecordSnapshot({ entry }: { entry: LogbookEntry }) {
  const [open, setOpen] = useState(false);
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

      {open && (
        <div className="space-y-3 px-4 pb-4">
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

/** Fecha y hora de una operación, en la zona del navegador. */
export function EntryTime({ value }: { value: string }) {
  return (
    <time dateTime={value} className="whitespace-nowrap">
      {formatDateTime(value)}
    </time>
  );
}
