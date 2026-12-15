import type { LogbookSystem } from './types/logbook.types';

export const LOGBOOK_PATH = '/administration/logbook';

/** Enlace a la bitácora de un servicio, ya filtrada (por ejemplo, por registro). */
export function logbookPath(
  system: LogbookSystem,
  filters: { recordId?: string; requestId?: string; userId?: string } = {},
): string {
  const params = new URLSearchParams({ system });
  if (filters.recordId || filters.requestId) params.set('period', 'all');
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return `${LOGBOOK_PATH}?${params.toString()}`;
}
