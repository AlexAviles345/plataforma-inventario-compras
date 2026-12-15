import { useMemo, useState } from 'react';
import { RefreshCw, ScrollText, SearchX } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { PaginationControls } from '@shared/components/data-display/PaginationControls';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/utils/cn';

import {
  LogbookDetailSheet,
  type LogbookDrillDown,
} from './components/LogbookDetailSheet';
import { LogbookFilterBar } from './components/LogbookFilterBar';
import { LogbookTable } from './components/LogbookTable';
import { useLogbook, useLogbookSystems } from './hooks/useLogbook';
import type {
  LogbookGroup,
  LogbookQuery,
  LogbookSystem,
} from './types/logbook.types';
import { groupByTransaction, periodRange } from './utils/logbook-entries';
import {
  parseLogbookFilters,
  serializeLogbookFilters,
  switchSystem,
  type LogbookFilters,
} from './utils/logbook-filters';
import { SYSTEM_LABELS } from './utils/logbook-labels';

const PAGE_SIZE = 25;

export function LogbookPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const systems = useLogbookSystems();
  const parsed = parseLogbookFilters(searchParams);
  const system: LogbookSystem | undefined =
    parsed.system && systems.includes(parsed.system)
      ? parsed.system
      : systems[0];
  const filters: LogbookFilters = { ...parsed, system };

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
    userId: filters.userId,
    recordId: filters.recordId,
    requestId: filters.requestId,
    search: filters.search,
  };
  const logbook = useLogbook(system, query);
  const groups = useMemo(
    () => groupByTransaction(logbook.data?.entries ?? []),
    [logbook.data],
  );

  const apply = (next: LogbookFilters) =>
    setSearchParams(serializeLogbookFilters(next));
  const update = (changes: Partial<LogbookFilters>) =>
    apply({ ...filters, page: 1, ...changes });
  const drillDown = (target: LogbookDrillDown) => {
    setSelected(null);
    apply(
      target.userId
        ? { ...filters, page: 1, ...target }
        : { system, page: 1, period: 'all', ...target },
    );
  };

  if (!system) {
    return (
      <p className="text-muted-foreground">
        Su cuenta no administra ningún sistema con bitácora.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-700 dark:text-indigo-300">
            <ScrollText className="size-4" /> Administración
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Bitácora</h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Registro de las operaciones realizadas en cada sistema, con el
            usuario responsable, la fecha y el origen de la conexión. Incluye
            las operaciones rechazadas y las modificaciones efectuadas
            directamente en la base de datos.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            // Un periodo relativo cambia la consulta; uno fijo la repite.
            filters.period === 'all' || filters.period === 'custom'
              ? void logbook.refetch()
              : setRefreshedAt(Date.now())
          }
          disabled={logbook.isFetching}
        >
          <RefreshCw className={cn(logbook.isFetching && 'animate-spin')} />
          Actualizar
        </Button>
      </header>

      {systems.length > 1 && (
        <div
          role="tablist"
          aria-label="Sistema"
          className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border bg-muted/50 p-1"
        >
          {systems.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={item === system}
              onClick={() => apply(switchSystem(filters, item))}
              className={cn(
                'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                item === system
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {SYSTEM_LABELS[item]}
            </button>
          ))}
        </div>
      )}

      <LogbookFilterBar
        system={system}
        filters={filters}
        onChange={update}
        onReset={() => apply({ system, page: 1, period: '7d' })}
      />

      {logbook.isLoading && (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className="h-16" />
          ))}
        </div>
      )}

      {logbook.error && <ApiErrorAlert error={logbook.error} />}

      {logbook.data &&
        (groups.length ? (
          <LogbookTable groups={groups} onSelect={setSelected} />
        ) : (
          <div className="rounded-xl border border-dashed bg-card py-16 text-center">
            <SearchX className="mx-auto size-9 text-muted-foreground" />
            <h2 className="mt-4 font-semibold">Sin registros</h2>
            <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
              No se encontraron registros que coincidan con los filtros
              seleccionados. Modifique el periodo o restablezca los filtros.
            </p>
          </div>
        ))}

      {logbook.data && logbook.data.meta.total > 0 && (
        <PaginationControls
          meta={logbook.data.meta}
          onPageChange={(page) => apply({ ...filters, page })}
        />
      )}

      <LogbookDetailSheet
        system={system}
        group={selected}
        onClose={() => setSelected(null)}
        onDrillDown={drillDown}
      />
    </div>
  );
}
