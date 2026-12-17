import { Maximize2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@shared/components/ui/sheet';

import { logbookOperationPath } from '../logbook-routes';
import type { LogbookGroup, LogbookSystem } from '../types/logbook.types';
import { actionLabel } from '../utils/logbook-labels';
import {
  type LogbookDrillDown,
  LogbookSection,
  OperationAlerts,
  OperationBadges,
  OperationChanges,
  OperationOrigin,
  RelatedQueries,
} from './LogbookOperation';

export type { LogbookDrillDown } from './LogbookOperation';

interface LogbookDetailSheetProps {
  system: LogbookSystem;
  group: LogbookGroup | null;
  onClose: () => void;
  onDrillDown: (filters: LogbookDrillDown) => void;
}

/** Revisión rápida de una operación sin salir de la lista. */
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
              <Button asChild variant="outline" size="sm" className="w-fit">
                <Link to={logbookOperationPath(system, entry.id)}>
                  <Maximize2 /> Abrir en pantalla completa
                </Link>
              </Button>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-8">
              <OperationBadges entry={entry} />
              <OperationAlerts entry={entry} />

              <LogbookSection title="Usuario y origen">
                <OperationOrigin entry={entry} />
              </LogbookSection>

              <LogbookSection
                title={
                  group.entries.length > 1 ? 'Cambios registrados' : 'Detalle'
                }
              >
                <OperationChanges system={system} group={group} />
              </LogbookSection>

              <LogbookSection title="Consultas relacionadas">
                <RelatedQueries
                  system={system}
                  entry={entry}
                  onDrillDown={onDrillDown}
                />
              </LogbookSection>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
