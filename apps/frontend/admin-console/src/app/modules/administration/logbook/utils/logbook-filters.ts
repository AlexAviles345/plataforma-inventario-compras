import {
  LOGBOOK_SOURCES,
  LOGBOOK_SYSTEMS,
  type LogbookSource,
  type LogbookSystem,
} from '../types/logbook.types';
import { PERIODS, type LogbookPeriod } from './logbook-entries';

/** Filtros de la pantalla; viven en el estado del historial, no en la URL. */
export interface LogbookFilters {
  system?: LogbookSystem;
  page: number;
  period: LogbookPeriod;
  from?: string;
  to?: string;
  search?: string;
  source?: LogbookSource;
  success?: boolean;
  action?: string;
  userId?: string;
  userLabel?: string;
  recordId?: string;
  requestId?: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function oneOf<T extends string>(
  values: readonly T[],
  value: string | null,
): T | undefined {
  return values.find((item) => item === value);
}

export function parseLogbookFilters(params: URLSearchParams): LogbookFilters {
  const page = Number(params.get('page'));
  const text = (key: string) => params.get(key)?.trim() || undefined;
  const date = (key: string) => {
    const value = params.get(key);
    return value && DATE_PATTERN.test(value) ? value : undefined;
  };
  const success = params.get('success');
  return {
    system: oneOf(LOGBOOK_SYSTEMS, params.get('system')),
    page: Number.isInteger(page) && page > 0 ? page : 1,
    period: oneOf(PERIODS, params.get('period')) ?? '7d',
    from: date('from'),
    to: date('to'),
    search: text('search'),
    source: oneOf(LOGBOOK_SOURCES, params.get('source')),
    success:
      success === 'true' ? true : success === 'false' ? false : undefined,
    action: text('action'),
    userId: text('userId'),
    userLabel: text('userLabel'),
    recordId: text('recordId'),
    requestId: text('requestId'),
  };
}

export function serializeLogbookFilters(
  filters: LogbookFilters,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === '') continue;
    if (key === 'page' && value === 1) continue;
    if (key === 'period' && value === '7d') continue;
    if ((key === 'from' || key === 'to') && filters.period !== 'custom') {
      continue;
    }
    params.set(key, String(value));
  }
  return params;
}

/** Filtros que dependen del servicio y se descartan al cambiar de pestaña. */
export function switchSystem(
  filters: LogbookFilters,
  system: LogbookSystem,
): LogbookFilters {
  return {
    ...filters,
    system,
    page: 1,
    action: undefined,
    recordId: undefined,
    requestId: undefined,
  };
}

export function hasActiveFilters(filters: LogbookFilters): boolean {
  return Boolean(
    filters.search ||
    filters.source ||
    filters.success !== undefined ||
    filters.action ||
    filters.userId ||
    filters.recordId ||
    filters.requestId ||
    filters.period !== '7d',
  );
}
