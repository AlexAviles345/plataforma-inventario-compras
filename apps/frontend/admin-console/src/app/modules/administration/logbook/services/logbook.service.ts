import { apiRequest } from '@shared/services/http-client';

import type {
  LogbookEntry,
  LogbookPage,
  LogbookQuery,
  LogbookSystem,
} from '../types/logbook.types';

/** Cada servicio expone su propia bitácora; el cliente elige el token por la ruta. */
export const LOGBOOK_PATHS: Record<LogbookSystem, string> = {
  AUTH: '/api/auth/logbook',
  INVENTORY: '/api/inventory/logbook',
  PURCHASES: '/api/purchases/logbook',
};

export async function listLogbook(
  system: LogbookSystem,
  query: LogbookQuery,
): Promise<LogbookPage> {
  const params = Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
  const result = await apiRequest<LogbookEntry[]>({
    method: 'GET',
    url: LOGBOOK_PATHS[system],
    params,
  });

  if (!result.meta) {
    throw new Error('La bitácora no incluyó metadatos de paginación');
  }

  return { entries: result.data, meta: result.meta };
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
  system: LogbookSystem,
  recordId: string,
): Promise<RecordHistory> {
  const entries: LogbookEntry[] = [];
  for (let page = 1; page <= HISTORY_MAX_PAGES; page += 1) {
    const result = await listLogbook(system, {
      page,
      limit: HISTORY_PAGE_SIZE,
      recordId,
    });
    entries.push(...result.entries);
    if (page >= result.meta.totalPages) return { entries, truncated: false };
  }
  return { entries, truncated: true };
}
