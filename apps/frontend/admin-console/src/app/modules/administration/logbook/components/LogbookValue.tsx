import { Lock } from 'lucide-react';

import { formatValue, isProtected } from '../utils/logbook-entries';

/** Valor guardado en la bitácora, legible; los protegidos no se muestran. */
export function LogbookValue({
  field,
  value,
}: {
  field: string;
  value: unknown;
}) {
  if (isProtected(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <Lock className="size-3.5" /> Protegido
      </span>
    );
  }
  return <span className="break-words">{formatValue(field, value)}</span>;
}
