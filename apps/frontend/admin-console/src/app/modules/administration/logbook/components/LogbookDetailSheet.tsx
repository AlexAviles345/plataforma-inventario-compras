import type { ReactNode } from 'react';
import {
  ExternalLink,
  History,
  Lock,
  OctagonAlert,
  Route,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@shared/components/ui/sheet';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import type {
  LogbookEntry,
  LogbookGroup,
  LogbookSystem,
} from '../types/logbook.types';
import {
  describeUserAgent,
  errorCode,
  fieldChanges,
  formatValue,
  isProtected,
  parentRecordId,
  personLabel,
} from '../utils/logbook-entries';
import {
  actionLabel,
  OPERATION_LABELS,
  roleLabel,
  SOURCE_HINTS,
} from '../utils/logbook-labels';
import { ResultBadge, SourceBadge } from './LogbookBadges';

export interface LogbookDrillDown {
  recordId?: string;
  requestId?: string;
  userId?: string;
  userLabel?: string;
}

interface LogbookDetailSheetProps {
  system: LogbookSystem;
  group: LogbookGroup | null;
  onClose: () => void;
  onDrillDown: (filters: LogbookDrillDown) => void;
}

export function LogbookDetailSheet({
  system,
  group,
  onClose,
  onDrillDown,
}: LogbookDetailSheetProps) {
  const entry = group?.primary;
  return (
    <Sheet open={Boolean(group)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {entry && group && (
          <>
            <SheetHeader>
              <SheetTitle>{actionLabel(entry.action)}</SheetTitle>
              <SheetDescription>
                {entry.description ?? entry.entity ?? entry.module}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-8">
              <div className="flex flex-wrap items-center gap-2">
                <ResultBadge successful={entry.isSuccessful} />
                <SourceBadge source={entry.source} />
                <span className="text-sm text-muted-foreground">
                  {formatUtcDateTime(entry.createdAt)}
                </span>
              </div>

              {!entry.isSuccessful && (
                <div
                  role="alert"
                  className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"
                >
                  <OctagonAlert className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-medium">
                      {entry.errorMessage ?? 'La operación fue rechazada'}
                    </p>
                    {errorCode(entry) && (
                      <p className="mt-1 font-mono text-xs opacity-80">
                        {errorCode(entry)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {entry.source === 'DATABASE' && (
                <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  <p>{SOURCE_HINTS.DATABASE}</p>
                </div>
              )}

              <Section title="Usuario y origen">
                <WhoAndWhere entry={entry} />
              </Section>

              <Section
                title={
                  group.entries.length > 1 ? 'Cambios registrados' : 'Detalle'
                }
              >
                <div className="space-y-4">
                  {[
                    entry,
                    ...group.entries.filter((item) => item !== entry),
                  ].map((item) => (
                    <EntryChanges key={item.id} entry={item} />
                  ))}
                </div>
              </Section>

              <div className="flex flex-wrap gap-2 border-t pt-4">
                {entry.recordId && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onDrillDown({
                        recordId: parentRecordId(entry.recordId as string),
                      })
                    }
                  >
                    <History /> Historial del registro
                  </Button>
                )}
                {entry.requestId && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onDrillDown({ requestId: entry.requestId as string })
                    }
                  >
                    <Route /> Operaciones de la misma petición
                  </Button>
                )}
                {entry.user && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onDrillDown({
                        userId: entry.user?.id,
                        userLabel: personLabel(entry).name,
                      })
                    }
                  >
                    <UserRound /> Operaciones del mismo usuario
                  </Button>
                )}
                <EntityLink system={system} entry={entry} />
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function WhoAndWhere({ entry }: { entry: LogbookEntry }) {
  const person = personLabel(entry);
  const browser = describeUserAgent(entry.userAgent);
  const rows: [string, ReactNode][] = [
    [
      'Usuario',
      <>
        {person.name}
        {person.detail && (
          <span className="block text-xs text-muted-foreground">
            {person.detail}
          </span>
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
    [
      'Transacción',
      entry.transactionId && (
        <span className="font-mono text-xs break-all">
          {entry.transactionId}
        </span>
      ),
    ],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-xl border p-4 text-sm sm:grid-cols-2">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function Value({ field, value }: { field: string; value: unknown }) {
  if (isProtected(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Lock className="size-3.5" /> Protegido
      </span>
    );
  }
  return <span className="break-words">{formatValue(field, value)}</span>;
}

function EntryChanges({ entry }: { entry: LogbookEntry }) {
  const changes = fieldChanges(entry).filter(
    (change) => entry.operation || change.field !== 'code',
  );
  const title = entry.operation
    ? `${OPERATION_LABELS[entry.operation]} · ${entry.entity ?? entry.affectedTable}`
    : 'Datos de la operación';

  return (
    <article className="overflow-hidden rounded-xl border">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <h4 className="text-sm font-medium">{title}</h4>
        {entry.recordId && (
          <span className="font-mono text-xs break-all text-muted-foreground">
            {entry.recordId}
          </span>
        )}
      </header>
      {changes.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          Sin datos adicionales.
        </p>
      ) : (
        <table className="w-full text-sm">
          {entry.operation === 'UPDATE' && (
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Campo</th>
                <th className="px-4 py-2 text-left font-medium">Antes</th>
                <th className="px-4 py-2 text-left font-medium">Después</th>
              </tr>
            </thead>
          )}
          <tbody className="divide-y">
            {changes.map((change) => (
              <tr key={change.field} className="align-top">
                <th
                  scope="row"
                  className="w-2/5 px-4 py-2 text-left font-normal text-muted-foreground"
                >
                  {change.label}
                </th>
                {entry.operation === 'UPDATE' ? (
                  <>
                    <td className="px-4 py-2 text-red-700 line-through decoration-red-300 dark:text-red-300">
                      <Value field={change.field} value={change.before} />
                    </td>
                    <td className="px-4 py-2 font-medium text-emerald-700 dark:text-emerald-300">
                      <Value field={change.field} value={change.after} />
                    </td>
                  </>
                ) : (
                  <td className="px-4 py-2">
                    <Value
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
    </article>
  );
}

/** Enlace a la pantalla del registro, cuando la consola tiene una. */
function EntityLink({
  system,
  entry,
}: {
  system: LogbookSystem;
  entry: LogbookEntry;
}) {
  if (!entry.recordId) return null;
  const parent = parentRecordId(entry.recordId);
  let target: { to: string; label: string } | null = null;
  if (system === 'PURCHASES') {
    target = {
      to: `/purchases/orders/${parent}`,
      label: 'Ver orden de compra',
    };
  } else if (
    system === 'AUTH' &&
    (entry.affectedTable === 'users' || entry.affectedTable === 'user_systems')
  ) {
    target = {
      to: `/administration/users/${parent}/edit`,
      label: 'Ver usuario',
    };
  } else if (system === 'INVENTORY') {
    const sku = entry.newData?.sku ?? entry.previousData?.sku;
    if (typeof sku === 'string') {
      target = {
        to: `/inventory/products?search=${encodeURIComponent(sku)}`,
        label: 'Ver producto',
      };
    }
  }
  if (!target) return null;
  return (
    <Button asChild variant="ghost" size="sm">
      <Link to={target.to}>
        <ExternalLink /> {target.label}
      </Link>
    </Button>
  );
}
