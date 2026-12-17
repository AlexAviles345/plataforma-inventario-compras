import { formatDateTime } from '../utils/logbook-format';

/** Fecha y hora de una operación, en la zona del navegador. */
export function EntryTime({ value }: { value: string }) {
  return (
    <time dateTime={value} className="whitespace-nowrap">
      {formatDateTime(value)}
    </time>
  );
}
