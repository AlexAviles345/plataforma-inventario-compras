import {
  Bot,
  CircleCheck,
  CircleX,
  Database,
  MonitorSmartphone,
} from 'lucide-react';

import { Badge } from '@shared/components/ui/badge';
import { cn } from '@shared/utils/cn';

import type { LogbookSource } from '../types/logbook.types';
import { SOURCE_HINTS, SOURCE_LABELS } from '../utils/logbook-labels';

const SOURCE_STYLES: Record<LogbookSource, string> = {
  SYSTEM: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  JOB: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  DATABASE:
    'bg-amber-100 text-amber-900 ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-800',
};

const SOURCE_ICONS = {
  SYSTEM: MonitorSmartphone,
  JOB: Bot,
  DATABASE: Database,
} as const;

export function SourceBadge({
  source,
  className,
}: {
  source: LogbookSource;
  className?: string;
}) {
  const Icon = SOURCE_ICONS[source];
  return (
    <Badge
      className={cn(SOURCE_STYLES[source], className)}
      title={SOURCE_HINTS[source]}
    >
      <Icon /> {SOURCE_LABELS[source]}
    </Badge>
  );
}

export function ResultBadge({ successful }: { successful: boolean }) {
  return successful ? (
    <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
      <CircleCheck /> Exitoso
    </Badge>
  ) : (
    <Badge className="bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200">
      <CircleX /> Rechazado
    </Badge>
  );
}
