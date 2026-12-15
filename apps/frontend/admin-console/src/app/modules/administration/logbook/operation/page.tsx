import { ArrowLeft, ScrollText } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import { cn } from '@shared/utils/cn';

import { LogbookRecordTimeline } from '../components/LogbookRecordTimeline';
import {
  LogbookSection,
  OperationAlerts,
  OperationBadges,
  OperationChanges,
  OperationOrigin,
  RelatedQueries,
} from '../components/LogbookOperation';
import { useLogbookOperation, useLogbookSystems } from '../hooks/useLogbook';
import { LOGBOOK_PATH, logbookLink, systemFromSlug } from '../logbook-routes';
import { parentRecordId } from '../utils/logbook-entries';
import { actionLabel, SYSTEM_LABELS } from '../utils/logbook-labels';

/**
 * Pantalla completa de una operación de la bitácora, con espacio para el
 * historial del registro.
 */
export function LogbookOperationPage() {
  const params = useParams<{ system: string; entryId: string }>();
  const system = systemFromSlug(params.system);
  const readable = useLogbookSystems();
  const allowed = system !== null && readable.includes(system);
  const operation = useLogbookOperation(
    allowed ? system : null,
    params.entryId,
  );

  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-3">
      <Link {...(system ? logbookLink(system) : { to: LOGBOOK_PATH })}>
        <ArrowLeft /> Bitácora
      </Link>
    </Button>
  );

  if (!allowed) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-muted-foreground">
          {system
            ? 'Su cuenta no puede consultar la bitácora de este sistema.'
            : 'La dirección no corresponde a ninguna bitácora.'}
        </p>
      </div>
    );
  }

  if (operation.isLoading) {
    return (
      <div className="space-y-6" aria-label="Cargando la operación">
        <Skeleton className="h-24 w-full max-w-2xl" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (operation.error || !operation.data) {
    return (
      <div className="space-y-4">
        {back}
        <ApiErrorAlert
          error={
            operation.error ??
            new Error('La operación no existe en la bitácora de este sistema')
          }
        />
      </div>
    );
  }

  const group = operation.data;
  const entry = group.primary;

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        {back}
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-medium text-indigo-700 dark:text-indigo-300">
            <ScrollText className="size-4" aria-hidden="true" />
            {SYSTEM_LABELS[system]} · {entry.module}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            {actionLabel(entry.action)}
          </h1>
          {(entry.description ?? entry.entity) && (
            <p className="max-w-3xl text-muted-foreground">
              {entry.description ?? entry.entity}
            </p>
          )}
          <OperationBadges entry={entry} />
        </div>
      </header>

      <OperationAlerts entry={entry} />

      {/*
        La columna principal lleva la operación completa; a un lado, solo el
        historial del registro. Sin dos columnas, el historial va al final.
      */}
      <div
        className={cn(
          'grid gap-6',
          entry.recordId && 'xl:grid-cols-[minmax(0,1fr)_22rem]',
        )}
      >
        <div className="min-w-0 space-y-6">
          <LogbookSection
            title={group.entries.length > 1 ? 'Cambios registrados' : 'Detalle'}
          >
            <OperationChanges system={system} group={group} />
          </LogbookSection>

          <LogbookSection title="Usuario y origen">
            <OperationOrigin entry={entry} wide />
          </LogbookSection>

          <LogbookSection title="Consultas relacionadas">
            <RelatedQueries system={system} entry={entry} wide />
          </LogbookSection>
        </div>

        {entry.recordId && (
          <aside className="min-w-0">
            <LogbookSection title="Historial del registro">
              <LogbookRecordTimeline
                system={system}
                recordId={parentRecordId(entry.recordId)}
                currentEntryId={entry.id}
              />
            </LogbookSection>
          </aside>
        )}
      </div>
    </div>
  );
}
