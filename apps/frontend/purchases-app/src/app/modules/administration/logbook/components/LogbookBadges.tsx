import { AppWindow, CircleCheck, Cog, Database, OctagonX } from 'lucide-react';
import { SOURCE_LABELS } from '../utils/logbook-format';
import type { LogbookSource } from '../types/logbook.types';

const BADGE =
  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5';

export function ResultBadge({ successful }: { successful: boolean }) {
  return successful ? (
    <span
      className={`${BADGE} border-success-line bg-success-soft text-success`}
    >
      <CircleCheck aria-hidden="true" /> Exitoso
    </span>
  ) : (
    <span className={`${BADGE} border-danger-line bg-danger-soft text-danger`}>
      <OctagonX aria-hidden="true" /> Rechazado
    </span>
  );
}

const SOURCE_ICONS = { SYSTEM: AppWindow, JOB: Cog, DATABASE: Database };

export function SourceBadge({ source }: { source: LogbookSource }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <span
      className={`${BADGE} ${
        source === 'DATABASE'
          ? 'border-warning-line bg-warning-soft text-warning'
          : 'border-line bg-surface-muted text-muted'
      }`}
    >
      <Icon aria-hidden="true" /> {SOURCE_LABELS[source]}
    </span>
  );
}
