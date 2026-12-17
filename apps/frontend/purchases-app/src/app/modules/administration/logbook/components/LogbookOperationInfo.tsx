import { type ReactNode } from 'react';
import { OctagonAlert, TriangleAlert } from 'lucide-react';
import {
  DATABASE_HINT,
  describeUserAgent,
  errorCode,
  personLabel,
  roleLabel,
} from '../utils/logbook-format';
import type { LogbookEntry } from '../types/logbook.types';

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
