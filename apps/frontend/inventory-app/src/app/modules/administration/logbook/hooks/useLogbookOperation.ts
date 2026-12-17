import { useQuery } from '@tanstack/react-query';
import { groupByTransaction } from '../utils/logbook-format';
import { listLogbook } from '../services/logbook.service';
import { logbookKeys } from './logbook-query-keys';

/** Ids de la bitácora: enteros positivos, como los valida el servicio. */
const ENTRY_ID_PATTERN = /^[1-9]\d{0,17}$/;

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
