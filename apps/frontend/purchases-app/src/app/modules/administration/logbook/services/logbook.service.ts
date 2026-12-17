import { apiRequest } from '@shared/services/http-client';
import { LOGBOOK_API_PATH } from '../logbook.config';
import type {
  LogbookEntry,
  LogbookPage,
  LogbookQuery,
} from '../types/logbook.types';

export async function listLogbook(query: LogbookQuery): Promise<LogbookPage> {
  const params = Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
  const response = await apiRequest<LogbookEntry[]>({
    method: 'GET',
    url: LOGBOOK_API_PATH,
    params,
  });
  if (!response.meta) {
    throw new Error('La bitácora no incluyó su paginación');
  }
  return { entries: response.data, meta: response.meta };
}

/** Filas por página y páginas máximas al leer el historial de un registro. */
const HISTORY_PAGE_SIZE = 100;
const HISTORY_MAX_PAGES = 20;

export interface RecordHistory {
  /** Del más reciente al más antiguo, como las devuelve el servicio. */
  entries: LogbookEntry[];
  /** Hay más filas que las que se leyeron. */
  truncated: boolean;
}

/**
 * Todas las filas de un registro (incluidas las de sus registros hijos). Se
 * leen todas las páginas porque la reconstrucción parte del alta, que es la
 * fila más antigua.
 */
export async function listRecordHistory(
  recordId: string,
): Promise<RecordHistory> {
  const entries: LogbookEntry[] = [];
  for (let page = 1; page <= HISTORY_MAX_PAGES; page += 1) {
    const result = await listLogbook({
      page,
      limit: HISTORY_PAGE_SIZE,
      recordId,
    });
    entries.push(...result.entries);
    if (page >= result.meta.totalPages) return { entries, truncated: false };
  }
  return { entries, truncated: true };
}
