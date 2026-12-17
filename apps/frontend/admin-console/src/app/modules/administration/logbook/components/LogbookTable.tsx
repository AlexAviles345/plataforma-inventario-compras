import { ChevronRight, Layers } from 'lucide-react';

import { formatNotificationTime } from '@shared/notifications/notification-time';
import { Badge } from '@shared/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@shared/components/ui/table';
import { cn } from '@shared/utils/cn';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import type { LogbookGroup } from '../types/logbook.types';
import { personLabel } from '../utils/logbook-entries';
import { actionLabel } from '../utils/logbook-labels';
import { ResultBadge, SourceBadge } from './LogbookBadges';

interface LogbookTableProps {
  groups: LogbookGroup[];
  onSelect: (group: LogbookGroup) => void;
}

export function LogbookTable({ groups, onSelect }: LogbookTableProps) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-36">Fecha</TableHead>
              <TableHead>Usuario</TableHead>
              <TableHead>Acción</TableHead>
              <TableHead className="hidden lg:table-cell">Origen</TableHead>
              <TableHead className="hidden sm:table-cell">Resultado</TableHead>
              <TableHead className="w-8">
                <span className="sr-only">Detalle</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => {
              const entry = group.primary;
              const person = personLabel(entry);
              const extra = group.entries.length - 1;
              return (
                <TableRow
                  key={group.key}
                  tabIndex={0}
                  aria-label={`${actionLabel(entry.action)}: consultar detalle`}
                  onClick={() => onSelect(group)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(group);
                    }
                  }}
                  className={cn(
                    'cursor-pointer focus-visible:bg-muted/60 focus-visible:outline-none',
                    !entry.isSuccessful &&
                      'bg-red-50/70 hover:bg-red-50 dark:bg-red-950/25 dark:hover:bg-red-950/40',
                    entry.source === 'DATABASE' &&
                      entry.isSuccessful &&
                      'bg-amber-50/60 hover:bg-amber-50 dark:bg-amber-950/20 dark:hover:bg-amber-950/35',
                  )}
                >
                  <TableCell className="align-top">
                    <time
                      dateTime={entry.createdAt}
                      title={formatUtcDateTime(entry.createdAt)}
                      className="whitespace-nowrap text-sm"
                    >
                      {formatNotificationTime(entry.createdAt)}
                    </time>
                  </TableCell>
                  <TableCell className="max-w-56 align-top">
                    <p className="truncate font-medium">{person.name}</p>
                    {person.detail && (
                      <p className="truncate text-xs text-muted-foreground">
                        {person.detail}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="max-w-md align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {actionLabel(entry.action)}
                      </span>
                      {extra > 0 && (
                        <Badge variant="secondary" className="font-normal">
                          <Layers /> +{extra}{' '}
                          {extra === 1 ? 'cambio' : 'cambios'}
                        </Badge>
                      )}
                    </div>
                    {(entry.description ?? entry.entity) && (
                      <p className="mt-0.5 line-clamp-1 text-sm whitespace-normal text-muted-foreground">
                        {entry.description ?? entry.entity}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
                      <ResultBadge successful={entry.isSuccessful} />
                    </div>
                    {entry.source !== 'SYSTEM' && (
                      <SourceBadge
                        source={entry.source}
                        className="mt-1.5 lg:hidden"
                      />
                    )}
                  </TableCell>
                  <TableCell className="hidden align-top lg:table-cell">
                    <SourceBadge source={entry.source} />
                  </TableCell>
                  <TableCell className="hidden align-top sm:table-cell">
                    <ResultBadge successful={entry.isSuccessful} />
                  </TableCell>
                  <TableCell className="align-top text-muted-foreground">
                    <ChevronRight className="size-4" />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
