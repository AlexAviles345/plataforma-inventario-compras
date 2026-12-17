import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowRight, Database, KeyRound, ScrollText } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shared/components/ui/card';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/utils/cn';

import { logbookQueryKeys, useLogbookSystems } from '../hooks/useLogbook';
import { LOGBOOK_PATH, logbookLink, type LinkTarget } from '../logbook-routes';
import { listLogbook } from '../services/logbook.service';
import type { LogbookQuery } from '../types/logbook.types';
import { periodRange } from '../utils/logbook-entries';

/**
 * Dos señales para administradores: cambios hechos fuera de la aplicación en
 * los últimos 7 días e inicios de sesión fallidos de hoy. Solo se cuentan.
 */
export function LogbookAlertsCard() {
  const systems = useLogbookSystems();
  const [ranges] = useState(() => ({
    week: periodRange('7d', {}),
    today: periodRange('today', {}),
  }));

  const directQuery: LogbookQuery = {
    page: 1,
    limit: 1,
    source: 'DATABASE',
    ...ranges.week,
  };
  const failedLoginsQuery: LogbookQuery = {
    page: 1,
    limit: 1,
    action: 'LOGIN_FAILED',
    ...ranges.today,
  };
  const direct = useQueries({
    queries: systems.map((system) => ({
      queryKey: logbookQueryKeys.list(system, directQuery),
      queryFn: () => listLogbook(system, directQuery),
      retry: false,
    })),
  });
  const canReadAuth = systems.includes('AUTH');
  const failedLogins = useQuery({
    queryKey: logbookQueryKeys.list('AUTH', failedLoginsQuery),
    queryFn: () => listLogbook('AUTH', failedLoginsQuery),
    enabled: canReadAuth,
    retry: false,
  });

  if (!systems.length) return null;

  const directTotals = direct.map((result) => result.data?.meta.total ?? 0);
  const directTotal = directTotals.reduce((sum, value) => sum + value, 0);
  const directSystem =
    systems[directTotals.findIndex((value) => value > 0)] ?? systems[0];

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <ScrollText className="size-5 text-indigo-600 dark:text-indigo-300" />
            Bitácora
          </CardTitle>
          <CardDescription>Operaciones que requieren revisión.</CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to={LOGBOOK_PATH}>
            Consultar <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        <Signal
          icon={Database}
          loading={direct.some((result) => result.isLoading)}
          value={directTotal}
          label="Cambios directos en la base de datos"
          hint="Últimos 7 días"
          target={logbookLink(directSystem, { source: 'DATABASE' })}
        />
        {canReadAuth && (
          <Signal
            icon={KeyRound}
            loading={failedLogins.isLoading}
            value={failedLogins.data?.meta.total ?? 0}
            label="Inicios de sesión fallidos"
            hint="Hoy"
            target={logbookLink('AUTH', {
              action: 'LOGIN_FAILED',
              period: 'today',
            })}
          />
        )}
      </CardContent>
    </Card>
  );
}

function Signal({
  icon: Icon,
  loading,
  value,
  label,
  hint,
  target,
}: {
  icon: typeof Database;
  loading: boolean;
  value: number;
  label: string;
  hint: string;
  target: LinkTarget;
}) {
  return (
    <Link
      to={target.to}
      state={target.state}
      className={cn(
        'flex items-center gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/50',
        value > 0 &&
          'border-amber-300 bg-amber-50 hover:bg-amber-100/70 dark:border-amber-800 dark:bg-amber-950/30 dark:hover:bg-amber-950/50',
      )}
    >
      <Icon
        className={cn(
          'size-8 shrink-0 text-muted-foreground',
          value > 0 && 'text-amber-600 dark:text-amber-300',
        )}
      />
      <div className="min-w-0">
        {loading ? (
          <Skeleton className="h-7 w-10" />
        ) : (
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
        )}
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </Link>
  );
}
