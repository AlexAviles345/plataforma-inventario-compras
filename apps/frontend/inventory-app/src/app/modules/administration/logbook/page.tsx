import { useMemo, useState, type FormEvent } from 'react';
import {
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  SearchX,
} from 'lucide-react';
import { Navigate } from 'react-router-dom';
import type { PaginationMeta } from '@shared/types/api-envelope.types';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';
import { useIsLogbookAdmin } from './hooks/useIsLogbookAdmin';
import { ACTIONS, EYEBROW, SYSTEM_NAME, UI } from './logbook.config';
import {
  hasActiveFilters,
  parseFilters,
  serializeFilters,
  type LogbookFilters,
} from './utils/logbook-filters';
import {
  actionLabel,
  collectUserNames,
  groupByTransaction,
  periodRange,
  PERIOD_LABELS,
  PERIODS,
  personLabel,
  SOURCE_LABELS,
  type LogbookPeriod,
} from './utils/logbook-format';
import { LogbookDetail } from './components/LogbookDetail';
import { EntryTime } from './components/LogbookEntryTime';
import { ResultBadge, SourceBadge } from './components/LogbookBadges';
import { useLogbook } from './hooks/useLogbook';
import {
  LOGBOOK_SOURCES,
  type LogbookGroup,
  type LogbookQuery,
  type LogbookSource,
} from './types/logbook.types';
import { UserNamesContext } from './utils/user-names';

const PAGE_SIZE = 25;
const DIRECT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE'];

export function LogbookPage() {
  const isAdmin = useIsLogbookAdmin();
  const [params, setParams] = useHistoryParams();
  const filters = parseFilters(params);
  const [refreshedAt, setRefreshedAt] = useState(() => Date.now());
  const [selected, setSelected] = useState<LogbookGroup | null>(null);

  // Los periodos relativos se calculan una vez por filtro (o al actualizar),
  // no en cada render: así la consulta conserva su clave de caché.
  const range = useMemo(
    () =>
      periodRange(
        filters.period,
        { from: filters.from, to: filters.to },
        new Date(refreshedAt),
      ),
    [filters.period, filters.from, filters.to, refreshedAt],
  );
  const query: LogbookQuery = {
    page: filters.page,
    limit: PAGE_SIZE,
    ...range,
    source: filters.source,
    success: filters.success,
    action: filters.action,
    recordId: filters.recordId,
    search: filters.search,
  };
  const logbook = useLogbook(query, isAdmin);
  const entries = logbook.data?.entries;
  const groups = useMemo(() => groupByTransaction(entries ?? []), [entries]);
  const names = useMemo(() => collectUserNames(entries ?? []), [entries]);

  if (!isAdmin) return <Navigate to="/" replace />;

  const apply = (next: LogbookFilters) => setParams(serializeFilters(next));
  const update = (changes: Partial<LogbookFilters>) =>
    apply({ ...filters, page: 1, ...changes });
  const refresh = () => {
    if (filters.period === 'all' || filters.period === 'custom') {
      void logbook.refetch();
    } else {
      setRefreshedAt(Date.now());
    }
  };

  return (
    <UserNamesContext.Provider value={names}>
      <div className="space-y-6">
        <header className={UI.pageHeader}>
          <div>
            <p className={UI.eyebrow}>{EYEBROW}</p>
            <h1 className="mt-2 text-3xl">Bitácora</h1>
            <p className="mt-2 text-muted">
              Registro de las operaciones realizadas en {SYSTEM_NAME}.
            </p>
          </div>
          <button
            type="button"
            className={UI.secondary}
            title="Consulta de nuevo las operaciones más recientes"
            disabled={logbook.isFetching}
            onClick={refresh}
          >
            <RefreshCw
              aria-hidden="true"
              className={logbook.isFetching ? 'animate-spin' : ''}
            />
            Actualizar
          </button>
        </header>

        <FilterPanel
          key={filters.search ?? ''}
          filters={filters}
          onChange={update}
          onReset={() => apply({ page: 1, period: '7d' })}
        />

        {filters.recordId && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-brand-soft px-4 py-3 text-sm"
          >
            <p>
              Se muestran únicamente las operaciones del registro{' '}
              <span className="font-mono text-xs break-all">
                {filters.recordId}
              </span>
              .
            </p>
            <button
              type="button"
              className={`${UI.secondary} ${UI.small}`}
              onClick={() => update({ recordId: undefined })}
            >
              Mostrar todas las operaciones
            </button>
          </div>
        )}

        <section className={UI.panel} aria-label="Operaciones registradas">
          {logbook.error ? (
            <ApiErrorPanel
              error={logbook.error}
              onRetry={() => void logbook.refetch()}
            />
          ) : !logbook.data ? (
            <p role="status" className="py-6 text-center text-muted">
              Cargando la bitácora…
            </p>
          ) : groups.length === 0 ? (
            <div className={UI.empty}>
              <SearchX aria-hidden="true" className="mb-3 size-8" />
              <p className="font-semibold text-ink">Sin operaciones</p>
              <p className="mt-1 text-sm">
                No hay operaciones registradas con los filtros seleccionados.
              </p>
            </div>
          ) : (
            <>
              <LogbookTable groups={groups} onSelect={setSelected} />
              <Pagination
                meta={logbook.data.meta}
                disabled={logbook.isFetching}
                change={(page) => apply({ ...filters, page })}
              />
            </>
          )}
        </section>

        <LogbookDetail
          group={selected}
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      </div>
    </UserNamesContext.Provider>
  );
}

function FilterPanel({
  filters,
  onChange,
  onReset,
}: {
  filters: LogbookFilters;
  onChange: (changes: Partial<LogbookFilters>) => void;
  onReset: () => void;
}) {
  const [search, setSearch] = useState(filters.search ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onChange({ search: search.trim() || undefined });
  };
  const label = 'grid gap-2 text-sm font-medium';

  return (
    <form
      role="search"
      aria-label="Filtros de la bitácora"
      onSubmit={submit}
      className={`${UI.filterPanel} grid gap-4 md:grid-cols-2 xl:grid-cols-4`}
    >
      <label className={label}>
        Periodo
        <select
          className={UI.field}
          value={filters.period}
          onChange={(event) =>
            onChange({ period: event.target.value as LogbookPeriod })
          }
        >
          {PERIODS.map((period) => (
            <option key={period} value={period}>
              {PERIOD_LABELS[period]}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Resultado
        <select
          className={UI.field}
          value={filters.success === undefined ? '' : String(filters.success)}
          onChange={(event) =>
            onChange({
              success:
                event.target.value === ''
                  ? undefined
                  : event.target.value === 'true',
            })
          }
        >
          <option value="">Todos</option>
          <option value="true">Exitosos</option>
          <option value="false">Rechazados</option>
        </select>
      </label>
      <label className={label}>
        Origen
        <select
          className={UI.field}
          value={filters.source ?? ''}
          onChange={(event) =>
            onChange({
              source: (event.target.value || undefined) as
                | LogbookSource
                | undefined,
            })
          }
        >
          <option value="">Todos</option>
          {LOGBOOK_SOURCES.map((source) => (
            <option key={source} value={source}>
              {SOURCE_LABELS[source]}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Acción
        <select
          className={UI.field}
          value={filters.action ?? ''}
          onChange={(event) =>
            onChange({ action: event.target.value || undefined })
          }
        >
          <option value="">Todas las acciones</option>
          {ACTIONS.map((action) => (
            <option key={action} value={action}>
              {actionLabel(action)}
            </option>
          ))}
          <optgroup label="Cambios directos en la base de datos">
            {DIRECT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {actionLabel(action)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {filters.period === 'custom' && (
        <>
          <label className={label}>
            Desde
            <input
              type="date"
              className={UI.field}
              value={filters.from ?? ''}
              max={filters.to}
              onChange={(event) =>
                onChange({ from: event.target.value || undefined })
              }
            />
          </label>
          <label className={label}>
            Hasta
            <input
              type="date"
              className={UI.field}
              value={filters.to ?? ''}
              min={filters.from}
              onChange={(event) =>
                onChange({ to: event.target.value || undefined })
              }
            />
          </label>
        </>
      )}
      <label className={`${label} md:col-span-2 xl:col-span-3`}>
        Buscar
        <input
          type="search"
          className={UI.field}
          maxLength={200}
          placeholder="Descripción de la operación o correo del usuario"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className={UI.primary}>
          <Search aria-hidden="true" /> Buscar
        </button>
        {hasActiveFilters(filters) && (
          <button type="button" className={UI.secondary} onClick={onReset}>
            <RotateCcw aria-hidden="true" /> Limpiar
          </button>
        )}
      </div>
    </form>
  );
}

function LogbookTable({
  groups,
  onSelect,
}: {
  groups: LogbookGroup[];
  onSelect: (group: LogbookGroup) => void;
}) {
  const cell = 'border-b border-line px-4 py-3 align-top';
  return (
    <div className={`${UI.tableShell} ${UI.responsiveTable} overflow-x-auto`}>
      <table
        aria-label={`Bitácora de ${SYSTEM_NAME}`}
        className="w-full min-w-[46rem] text-left text-sm"
      >
        <thead>
          <tr>
            <th className="border-b border-line px-4 py-3">Fecha</th>
            <th className="border-b border-line px-4 py-3">Usuario</th>
            <th className="border-b border-line px-4 py-3">Operación</th>
            <th className="border-b border-line px-4 py-3">Origen</th>
            <th className="border-b border-line px-4 py-3">Resultado</th>
            <th className="border-b border-line px-4 py-3">
              <span className="sr-only">Detalle</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const entry = group.primary;
            const person = personLabel(entry);
            const extra = group.entries.length - 1;
            const tone = !entry.isSuccessful
              ? 'bg-danger-soft/60'
              : entry.source === 'DATABASE'
                ? 'bg-warning-soft/60'
                : '';
            return (
              <tr key={group.key} className={tone}>
                <td data-label="Fecha" className={cell}>
                  <EntryTime value={entry.createdAt} />
                </td>
                <td data-label="Usuario" className={cell}>
                  {/* Un solo bloque: en teléfono la celda reparte sus hijos en fila. */}
                  <div className="min-w-0 max-md:text-right md:max-w-56">
                    <span className="block truncate font-medium">
                      {person.name}
                    </span>
                    {person.detail && (
                      <span className="block truncate text-xs text-muted">
                        {person.detail}
                      </span>
                    )}
                  </div>
                </td>
                <td data-label="Operación" data-primary="true" className={cell}>
                  <span className="font-medium">
                    {actionLabel(entry.action)}
                  </span>
                  {extra > 0 && (
                    <span className="ml-2 text-xs text-muted">
                      +{extra} {extra === 1 ? 'cambio' : 'cambios'}
                    </span>
                  )}
                  {(entry.description ?? entry.entity) && (
                    <span className="mt-0.5 line-clamp-2 block text-muted">
                      {entry.description ?? entry.entity}
                    </span>
                  )}
                </td>
                <td data-label="Origen" className={cell}>
                  <SourceBadge source={entry.source} />
                </td>
                <td data-label="Resultado" className={cell}>
                  <ResultBadge successful={entry.isSuccessful} />
                </td>
                <td data-action="true" className={`${cell} text-right`}>
                  <button
                    type="button"
                    className={`${UI.secondary} ${UI.small}`}
                    aria-label={`Ver detalle: ${actionLabel(entry.action)}`}
                    onClick={() => onSelect(group)}
                  >
                    <ScrollText aria-hidden="true" /> Ver detalle
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({
  meta,
  change,
  disabled,
}: {
  meta: PaginationMeta;
  change: (page: number) => void;
  disabled: boolean;
}) {
  return (
    <nav
      aria-label="Paginación"
      className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <span>
        {meta.total} {meta.total === 1 ? 'registro' : 'registros'} · Página{' '}
        {meta.page} de {Math.max(meta.totalPages, 1)}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          className={UI.secondary}
          disabled={disabled || meta.page <= 1}
          onClick={() => change(meta.page - 1)}
        >
          Anterior
        </button>
        <button
          type="button"
          className={UI.secondary}
          disabled={disabled || meta.page >= meta.totalPages}
          onClick={() => change(meta.page + 1)}
        >
          Siguiente
        </button>
      </div>
    </nav>
  );
}
