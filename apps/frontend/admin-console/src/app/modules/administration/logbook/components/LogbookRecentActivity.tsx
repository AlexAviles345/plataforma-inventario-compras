import { useMemo } from 'react';
import { ArrowRight, ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Button } from '@shared/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shared/components/ui/card';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/utils/cn';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import { useLogbook, useLogbookSystems } from '../hooks/useLogbook';
import { logbookPath } from '../logbook-routes';
import type { LogbookSystem } from '../types/logbook.types';
import { groupByTransaction, personLabel } from '../utils/logbook-entries';
import { actionLabel } from '../utils/logbook-labels';
import { ResultBadge, SourceBadge } from './LogbookBadges';

/** Filas que se piden para formar las operaciones (una transacción son varias). */
const FETCH_LIMIT = 25;

/**
 * Últimas operaciones de la bitácora sobre un registro, con acceso a su
 * historial completo. Solo aparece si la sesión puede leer esa bitácora.
 */
export function LogbookRecentActivity({
  system,
  recordId,
  description,
  limit = 6,
}: {
  system: LogbookSystem;
  recordId: string;
  description: string;
  limit?: number;
}) {
  const systems = useLogbookSystems();
  const readable = systems.includes(system);
  const logbook = useLogbook(readable ? system : undefined, {
    page: 1,
    limit: FETCH_LIMIT,
    recordId,
  });
  const groups = useMemo(
    () => groupByTransaction(logbook.data?.entries ?? []).slice(0, limit),
    [logbook.data, limit],
  );

  if (!readable) return null;

  return (
    <Card className="gap-5">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScrollText
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          Actividad reciente
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          <Button asChild variant="ghost" size="sm">
            <Link to={logbookPath(system, { recordId })}>
              Consultar el historial completo <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {logbook.isLoading && (
          <div className="space-y-3" aria-label="Cargando actividad">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-14" />
            ))}
          </div>
        )}
        {logbook.error && <ApiErrorAlert error={logbook.error} />}
        {logbook.data && groups.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No hay operaciones registradas.
          </p>
        )}
        {groups.length > 0 && (
          <ol className="divide-y">
            {groups.map(({ key, primary: entry }) => (
              <li key={key} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    !entry.isSuccessful
                      ? 'bg-red-500'
                      : entry.source === 'DATABASE'
                        ? 'bg-amber-500'
                        : 'bg-indigo-500',
                  )}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
                      {actionLabel(entry.action)}
                    </span>
                    {!entry.isSuccessful && <ResultBadge successful={false} />}
                    {entry.source !== 'SYSTEM' && (
                      <SourceBadge source={entry.source} />
                    )}
                  </div>
                  {entry.description && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {entry.description}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {formatUtcDateTime(entry.createdAt)} · Realizado por{' '}
                    {personLabel(entry).name}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
