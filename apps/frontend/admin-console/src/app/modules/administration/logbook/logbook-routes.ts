import { filtersState } from '@shared/hooks/useHistoryParams';

import { LOGBOOK_SYSTEMS, type LogbookSystem } from './types/logbook.types';

export const LOGBOOK_PATH = '/administration/logbook';

/** Destino de un enlace: la ruta y, fuera de la URL, los filtros. */
export interface LinkTarget {
  to: string;
  state?: Record<string, string>;
}

/**
 * Enlace a la bitácora de un servicio, ya filtrada (por ejemplo, por registro).
 * Los filtros viajan en el estado de navegación: pueden incluir el nombre o el
 * correo de una persona y no deben quedar en el historial del navegador.
 */
export function logbookLink(
  system: LogbookSystem,
  filters: {
    recordId?: string;
    requestId?: string;
    userId?: string;
    userLabel?: string;
    source?: string;
    action?: string;
    period?: string;
  } = {},
): LinkTarget {
  const params = new URLSearchParams({ system });
  if (filters.recordId || filters.requestId) params.set('period', 'all');
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return { to: LOGBOOK_PATH, state: filtersState(params) };
}

/** Ruta de la pantalla completa de una operación: `…/compras/42`. */
export const LOGBOOK_OPERATION_ROUTE = `${LOGBOOK_PATH}/:system/:entryId`;

const SYSTEM_SLUGS: Record<LogbookSystem, string> = {
  AUTH: 'usuarios',
  INVENTORY: 'inventario',
  PURCHASES: 'compras',
};

export function logbookOperationPath(
  system: LogbookSystem,
  entryId: string,
): string {
  return `${LOGBOOK_PATH}/${SYSTEM_SLUGS[system]}/${entryId}`;
}

export function systemFromSlug(slug: string | undefined): LogbookSystem | null {
  return (
    LOGBOOK_SYSTEMS.find((system) => SYSTEM_SLUGS[system] === slug) ?? null
  );
}
