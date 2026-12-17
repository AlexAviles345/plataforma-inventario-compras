import type { PaginationMeta } from '@shared/types/api-envelope.types';

/** Servicios con bitácora propia: cada uno se consulta por separado. */
export const LOGBOOK_SYSTEMS = ['AUTH', 'INVENTORY', 'PURCHASES'] as const;
export type LogbookSystem = (typeof LOGBOOK_SYSTEMS)[number];

export const LOGBOOK_SOURCES = ['SYSTEM', 'JOB', 'DATABASE'] as const;
export type LogbookSource = (typeof LOGBOOK_SOURCES)[number];

export type LogbookOperation = 'INSERT' | 'UPDATE' | 'DELETE';

export type LogbookData = Record<string, unknown>;

export interface LogbookUser {
  id: string;
  fullName: string | null;
  email: string | null;
}

export interface LogbookEntry {
  id: string;
  source: LogbookSource;
  module: string;
  entity: string | null;
  affectedTable: string | null;
  operation: LogbookOperation | null;
  recordId: string | null;
  action: string;
  description: string | null;
  transactionId: string | null;
  requestId: string | null;
  previousData: LogbookData | null;
  newData: LogbookData | null;
  user: LogbookUser | null;
  userRole: string | null;
  dbUser: string;
  ip: string | null;
  userAgent: string | null;
  isSuccessful: boolean;
  errorMessage: string | null;
  createdAt: string;
}

/** Parámetros que aceptan los tres endpoints `GET /api/{servicio}/logbook`. */
export interface LogbookQuery {
  page: number;
  limit: number;
  from?: string;
  to?: string;
  source?: LogbookSource;
  success?: boolean;
  action?: string;
  userId?: string;
  recordId?: string;
  requestId?: string;
  /** Id de una entrada: la trae con las demás filas de su transacción. */
  operationOf?: string;
  search?: string;
}

export interface LogbookPage {
  entries: LogbookEntry[];
  meta: PaginationMeta;
}

/** Filas de una misma transacción, mostradas como una sola operación. */
export interface LogbookGroup {
  key: string;
  primary: LogbookEntry;
  entries: LogbookEntry[];
}
