import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { groupByTransaction } from './format';
import { listLogbook, listRecordHistory } from './service';
import type { LogbookQuery } from './types';

export const logbookKeys = {
  all: ['logbook'] as const,
  list: (query: LogbookQuery) => ['logbook', 'list', query] as const,
  history: (recordId: string) => ['logbook', 'history', recordId] as const,
  operation: (entryId: string) => ['logbook', 'operation', entryId] as const,
};

/** Ids de la bitácora: enteros positivos, como los valida el servicio. */
const ENTRY_ID_PATTERN = /^[1-9]\d{0,17}$/;

/** Solo el ADMIN la consulta: a otro rol el servicio respondería 403. */
export const useLogbook = (query: LogbookQuery, enabled: boolean) =>
  useQuery({
    queryKey: logbookKeys.list(query),
    queryFn: () => listLogbook(query),
    placeholderData: keepPreviousData,
    enabled,
  });

/**
 * Una operación completa a partir de una de sus entradas: el servicio devuelve
 * todas las filas de su transacción. null si no existe.
 */
export const useLogbookOperation = (entryId: string, enabled: boolean) =>
  useQuery({
    queryKey: logbookKeys.operation(entryId),
    queryFn: async () => {
      if (!ENTRY_ID_PATTERN.test(entryId)) return null;
      const { entries } = await listLogbook({
        page: 1,
        limit: 100,
        operationOf: entryId,
      });
      return (
        groupByTransaction(entries).find((group) =>
          group.entries.some((entry) => entry.id === entryId),
        ) ?? null
      );
    },
    enabled,
  });

/** Historial de un registro; se pide solo cuando se va a mostrar. */
export const useRecordHistory = (recordId: string, enabled: boolean) =>
  useQuery({
    queryKey: logbookKeys.history(recordId),
    queryFn: () => listRecordHistory(recordId),
    enabled: enabled && Boolean(recordId),
    staleTime: 30_000,
  });
