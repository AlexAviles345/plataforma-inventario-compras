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
