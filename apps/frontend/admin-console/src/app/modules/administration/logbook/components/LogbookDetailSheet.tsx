import type { ReactNode } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  History,
  Lock,
  type LucideIcon,
  OctagonAlert,
  Route,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { userDetailPath } from '@modules/administration/users';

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
  isLegacyEntry,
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

              <Section title="Consultas relacionadas">
                <div className="grid gap-2">
                  {entry.recordId && (
                    <RelatedOption
                      icon={History}
                      title="Consultar el historial completo"
                      description={`Muestra todas las operaciones realizadas sobre ${recordNoun(system, entry)} desde su creación, incluidas las rechazadas y las efectuadas directamente en la base de datos. Abarca todo el historial y restablece los demás filtros.`}
                      onClick={() =>
                        onDrillDown({
                          recordId: parentRecordId(entry.recordId as string),
                        })
                      }
                    />
                  )}
                  {entry.requestId && (
                    <RelatedOption
                      icon={Route}
                      title="Consultar las operaciones de la misma solicitud"
                      description={`Muestra los cambios que se registraron junto con esta operación en una misma solicitud al servidor; por ejemplo, ${REQUEST_EXAMPLES[system]}.`}
                      onClick={() =>
                        onDrillDown({ requestId: entry.requestId as string })
                      }
                    />
                  )}
                  {entry.user && (
                    <RelatedOption
                      icon={UserRound}
                      title={`Consultar las operaciones de ${personLabel(entry).name}`}
                      description="Filtra la bitácora por este usuario y conserva el periodo y los demás filtros aplicados."
                      onClick={() =>
                        onDrillDown({
                          userId: entry.user?.id,
                          userLabel: personLabel(entry).name,
                        })
                      }
                    />
                  )}
                  <EntityLink system={system} entry={entry} />
                </div>
              </Section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

const REQUEST_EXAMPLES: Record<LogbookSystem, string> = {
  AUTH: 'la modificación de un usuario y de sus accesos en un solo guardado',
  INVENTORY: 'el alta de un producto y su registro inicial de existencias',
  PURCHASES: 'la modificación de una orden de compra y de sus líneas',
};

const OPTION_CLASS =
  'flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';

/** Opción del detalle que lleva a otra consulta o pantalla, con su explicación. */
function RelatedOption({
  icon: Icon,
  title,
  description,
  onClick,
  to,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  onClick?: () => void;
  to?: string;
}) {
  const content = (
    <>
      <Icon className="mt-0.5 size-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {description}
        </span>
      </span>
      <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
    </>
  );
  return to ? (
    <Link to={to} className={OPTION_CLASS}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={OPTION_CLASS}>
      {content}
    </button>
  );
}

/** Sustantivo del registro afectado, para las explicaciones del detalle. */
function recordNoun(system: LogbookSystem, entry: LogbookEntry): string {
  if (system === 'PURCHASES') return 'la orden de compra';
  if (system === 'INVENTORY') return 'el producto';
  if (entry.affectedTable === 'users' || entry.affectedTable === 'user_systems')
    return 'el usuario';
  return 'el registro';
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
  const legacy = isLegacyEntry(entry);
  // Sin valores anteriores no hay «antes» que comparar.
  const compare = entry.operation === 'UPDATE' && !legacy;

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
      {legacy && (
        <p className="border-b px-4 py-2.5 text-xs text-muted-foreground">
          Registro trasladado de la auditoría anterior. Solo conserva los
          valores que esta registraba, sin los valores previos.
        </p>
      )}
      {changes.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          Sin datos adicionales.
        </p>
      ) : (
        <table className="w-full text-sm">
          {compare && (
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
                {compare ? (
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
  let target: { to: string; title: string; description: string } | null = null;
  if (system === 'PURCHASES') {
    target = {
      to: `/purchases/orders/${parent}`,
      title: 'Ir a la orden de compra',
      description:
        'Abre el detalle de la orden de compra en el módulo de Compras.',
    };
  } else if (
    system === 'AUTH' &&
    (entry.affectedTable === 'users' ||
      entry.affectedTable === 'user_systems' ||
      // Inicios de sesión y demás eventos de la aplicación sobre una cuenta.
      (!entry.affectedTable && entry.entity === 'Usuario'))
  ) {
    target = {
      to: userDetailPath(parent),
      title: 'Ir al usuario',
      description:
        'Abre la ficha del usuario con sus datos, sus accesos a los sistemas y su actividad reciente.',
    };
  } else if (system === 'INVENTORY') {
    const sku = entry.newData?.sku ?? entry.previousData?.sku;
    if (typeof sku === 'string') {
      target = {
        to: `/inventory/products?search=${encodeURIComponent(sku)}`,
        title: 'Ir al producto',
        description: `Abre el catálogo de productos filtrado por el SKU ${sku}.`,
      };
    }
  }
  if (!target) return null;
  return <RelatedOption icon={ArrowUpRight} {...target} />;
}
