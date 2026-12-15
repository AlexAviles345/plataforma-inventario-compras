import type {
  LogbookData,
  LogbookEntry,
  LogbookGroup,
} from '../types/logbook.types';
import {
  fieldLabel,
  MONEY_FIELDS,
  sortFields,
  valueLabel,
} from './logbook-labels';

export const PROTECTED_VALUE = '[protegido]';

/**
 * Agrupa las filas consecutivas de una misma transacción: crear una orden con
 * tres líneas es una sola operación. La fila principal es la del registro padre
 * (su `recordId` no lleva «padre:hijo»). Los eventos sin transacción van solos.
 */
export function groupByTransaction(entries: LogbookEntry[]): LogbookGroup[] {
  const groups: LogbookGroup[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (
      last &&
      entry.transactionId &&
      last.primary.transactionId === entry.transactionId &&
      last.primary.source === entry.source
    ) {
      last.entries.push(entry);
      continue;
    }
    groups.push({ key: entry.id, primary: entry, entries: [entry] });
  }
  for (const group of groups) {
    group.primary =
      group.entries.find((entry) => !entry.recordId?.includes(':')) ??
      group.entries[0];
  }
  return groups;
}

export interface FieldChange {
  field: string;
  label: string;
  before?: unknown;
  after?: unknown;
  changed: boolean;
}

/** Campo por campo: en un alta solo hay «después»; en una baja, solo «antes». */
export function fieldChanges(entry: LogbookEntry): FieldChange[] {
  const before: LogbookData = entry.previousData ?? {};
  const after: LogbookData = entry.newData ?? {};
  const fields = sortFields([
    ...new Set([...Object.keys(after), ...Object.keys(before)]),
  ]);
  return fields.map((field) => ({
    field,
    label: fieldLabel(field),
    before: field in before ? before[field] : undefined,
    after: field in after ? after[field] : undefined,
    changed:
      entry.operation === 'UPDATE' &&
      JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  }));
}

/**
 * Filas trasladadas de la auditoría anterior de Auth: guardan solo los datos
 * que aquella registraba (sin la fila completa ni los valores anteriores). Las
 * que escribe un trigger siempre traen la llave del registro o, en una
 * modificación, los valores anteriores.
 */
export function isLegacyEntry(entry: LogbookEntry): boolean {
  if (!entry.operation || entry.previousData || !entry.newData) return false;
  return !['id', 'user_id', 'code'].some((key) => key in entry.newData!);
}

/** Código de error que guardan los rechazos en `newData.code`. */
export function errorCode(entry: LogbookEntry): string | null {
  const code = entry.newData?.code;
  return !entry.isSuccessful && typeof code === 'string' ? code : null;
}

const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/;
const dateTime = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'medium',
});
const money = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
});

/** Texto legible de un valor guardado; `[protegido]` se pinta aparte. */
export function formatValue(field: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (MONEY_FIELDS.has(field) && !Number.isNaN(Number(value))) {
    return money.format(Number(value));
  }
  if (typeof value === 'number') return value.toLocaleString('es-MX');
  if (typeof value === 'string') {
    if (TIMESTAMP_PATTERN.test(value)) {
      // MySQL guarda «2026-12-15 10:00:00.000000» en UTC y sin zona.
      const iso = value.replace(' ', 'T');
      const date = new Date(
        /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`,
      );
      if (!Number.isNaN(date.getTime())) return dateTime.format(date);
    }
    return valueLabel(field, value);
  }
  if (Array.isArray(value)) {
    // Lista de campos modificados de la auditoría anterior.
    if (field === 'changes') {
      return value.map((item) => fieldLabel(String(item))).join(', ') || '—';
    }
    if (field === 'assignments') {
      return (
        value
          .map((item: { system?: string; role?: string }) =>
            [
              valueLabel('system', String(item.system)),
              valueLabel('role', String(item.role)),
            ].join(' · '),
          )
          .join(', ') || 'Sin accesos'
      );
    }
    return value.map((item) => formatValue(field, item)).join(', ') || '—';
  }
  return JSON.stringify(value);
}

export function isProtected(value: unknown): boolean {
  return value === PROTECTED_VALUE;
}

/** Quién aparece en la fila: la persona, el proceso o la conexión directa. */
export function personLabel(entry: LogbookEntry): {
  name: string;
  detail: string | null;
} {
  if (entry.user) {
    return {
      name:
        entry.user.fullName ?? entry.user.email ?? 'Usuario no sincronizado',
      detail: entry.user.fullName ? entry.user.email : null,
    };
  }
  if (entry.source === 'DATABASE') {
    return { name: entry.dbUser, detail: 'Conexión directa' };
  }
  const attemptedEmail = entry.newData?.email;
  if (typeof attemptedEmail === 'string') {
    return { name: attemptedEmail, detail: 'Sin sesión iniciada' };
  }
  if (entry.source === 'JOB') {
    return { name: 'Proceso automático', detail: null };
  }
  return { name: 'Usuario no identificado', detail: null };
}

/** «Chrome en Windows» a partir del user agent; null si no se reconoce. */
export function describeUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const browser = [
    ['Edg/', 'Edge'],
    ['OPR/', 'Opera'],
    ['Firefox/', 'Firefox'],
    ['Chrome/', 'Chrome'],
    ['Safari/', 'Safari'],
  ].find(([token]) => userAgent.includes(token))?.[1];
  const system = [
    ['Windows', 'Windows'],
    ['Android', 'Android'],
    ['iPhone', 'iOS'],
    ['iPad', 'iPadOS'],
    ['Mac OS X', 'macOS'],
    ['Linux', 'Linux'],
  ].find(([token]) => userAgent.includes(token))?.[1];
  if (browser && system) return `${browser} en ${system}`;
  return browser ?? system ?? null;
}

export const PERIODS = ['today', '7d', '30d', 'all', 'custom'] as const;
export type LogbookPeriod = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<LogbookPeriod, string> = {
  today: 'Hoy',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
  all: 'Todo el historial',
  custom: 'Personalizado',
};

/**
 * Rango en instantes UTC. Las fechas personalizadas (`YYYY-MM-DD`) se toman en
 * la zona del navegador: desde el inicio del primer día hasta el final del último.
 */
export function periodRange(
  period: LogbookPeriod,
  custom: { from?: string; to?: string },
  now = new Date(),
): { from?: string; to?: string } {
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 86_400_000).toISOString();
  switch (period) {
    case 'today': {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return { from: start.toISOString() };
    }
    case '7d':
      return { from: daysAgo(7) };
    case '30d':
      return { from: daysAgo(30) };
    case 'custom':
      return {
        from: custom.from
          ? new Date(`${custom.from}T00:00:00`).toISOString()
          : undefined,
        to: custom.to
          ? new Date(`${custom.to}T23:59:59.999`).toISOString()
          : undefined,
      };
    default:
      return {};
  }
}

/** El registro padre: «orden:línea» → «orden». */
export function parentRecordId(recordId: string): string {
  return recordId.split(':')[0];
}

export interface RecordSnapshot {
  /** Columnas del registro tal como quedaron después de la operación. */
  state: LogbookData;
  /** Se partió del alta (o de la baja): el estado incluye todas las columnas. */
  complete: boolean;
  /** Columnas que modificó la operación consultada. */
  changed: Set<string>;
}

/**
 * Reconstruye el registro completo tal como quedó después de `target`: parte
 * de su alta (la fila completa) y aplica en orden las modificaciones, que solo
 * traen las columnas que cambiaron. Sin alta en la bitácora (registros
 * anteriores a ella) solo se conocen las columnas modificadas desde entonces.
 */
export function reconstructRecord(
  history: LogbookEntry[],
  target: LogbookEntry,
): RecordSnapshot | null {
  const rows = history
    .filter(
      (entry) =>
        entry.operation &&
        entry.affectedTable === target.affectedTable &&
        entry.recordId === target.recordId &&
        !isLegacyEntry(entry),
    )
    // El servicio las devuelve de la más reciente a la más antigua.
    .reverse();
  const index = rows.findIndex((entry) => entry.id === target.id);
  if (index < 0) return null;

  let state: LogbookData = {};
  let complete = false;
  for (const entry of rows.slice(0, index + 1)) {
    if (entry.operation === 'INSERT') {
      state = { ...entry.newData };
      complete = true;
    } else if (entry.operation === 'UPDATE') {
      state = { ...state, ...entry.newData };
    } else {
      state = { ...entry.previousData };
      complete = true;
    }
  }
  return {
    state,
    complete,
    changed: new Set(Object.keys(target.newData ?? {})),
  };
}
