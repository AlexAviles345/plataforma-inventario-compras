import { useContext } from 'react';
import { Lock } from 'lucide-react';
import { USER_REFERENCE_FIELDS } from '../logbook.config';
import { formatValue, isProtected } from '../utils/logbook-format';
import { UserNamesContext } from '../utils/user-names';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Valor guardado, legible; los protegidos no se muestran. */
export function LogbookValue({
  field,
  value,
}: {
  field: string;
  value: unknown;
}) {
  const names = useContext(UserNamesContext);
  if (isProtected(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-muted">
        <Lock aria-hidden="true" className="size-3.5" /> Protegido
      </span>
    );
  }
  if (
    USER_REFERENCE_FIELDS.has(field) &&
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  ) {
    const name = names.get(value);
    return name ? (
      <span title={value}>{name}</span>
    ) : (
      <span className="font-mono text-xs break-all">{value}</span>
    );
  }
  return <span className="break-words">{formatValue(field, value)}</span>;
}
