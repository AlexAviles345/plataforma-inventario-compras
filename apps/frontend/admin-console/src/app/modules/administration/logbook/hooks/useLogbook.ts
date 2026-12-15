import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  selectIsAdmin,
  useAuthSessionStore,
} from '@shared/stores/auth-session.store';
import { isAccessTokenExpired } from '@shared/utils/access-token.util';

import { listLogbook, listRecordHistory } from '../services/logbook.service';
import type { LogbookQuery, LogbookSystem } from '../types/logbook.types';
import { groupByTransaction } from '../utils/logbook-entries';

export const logbookQueryKeys = {
  all: ['logbook'] as const,
  list: (system: LogbookSystem, query: LogbookQuery) =>
    [...logbookQueryKeys.all, system, query] as const,
  history: (system: LogbookSystem, recordId: string) =>
    [...logbookQueryKeys.all, system, 'history', recordId] as const,
  operation: (system: LogbookSystem, entryId: string) =>
    [...logbookQueryKeys.all, system, 'operation', entryId] as const,
};

export function useLogbook(
  system: LogbookSystem | undefined,
  query: LogbookQuery,
) {
  return useQuery({
    queryKey: logbookQueryKeys.list(system ?? 'AUTH', query),
    queryFn: () => listLogbook(system!, query),
    enabled: Boolean(system),
    placeholderData: keepPreviousData,
  });
}

/**
 * Bitácoras que la sesión puede leer: la de Auth con cualquier sesión ADMIN
 * (la consola ya exige acceso a ella), y la de cada sistema con su token ADMIN.
 */
export function useLogbookSystems(): LogbookSystem[] {
  const sessions = useAuthSessionStore((state) => state.sessions);
  const isAdmin = useAuthSessionStore(selectIsAdmin);
  return useMemo(() => {
    const systems: LogbookSystem[] = isAdmin ? ['AUTH'] : [];
    for (const system of ['INVENTORY', 'PURCHASES'] as const) {
      const session = sessions[system];
      if (
        session?.claims.role === 'ADMIN' &&
        !isAccessTokenExpired(session.claims)
      ) {
        systems.push(system);
      }
    }
    return systems;
  }, [sessions, isAdmin]);
}

/** Historial completo de un registro; se pide solo cuando se va a mostrar. */
export function useRecordHistory(
  system: LogbookSystem,
  recordId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: logbookQueryKeys.history(system, recordId),
    queryFn: () => listRecordHistory(system, recordId),
    enabled,
  });
}

/** Operación a la que pertenece una entrada: ella y las filas de su transacción. */
export function useLogbookOperation(
  system: LogbookSystem | null,
  entryId: string | undefined,
) {
  return useQuery({
    queryKey: logbookQueryKeys.operation(system ?? 'AUTH', entryId ?? ''),
    queryFn: async () => {
      const page = await listLogbook(system!, {
        page: 1,
        limit: 100,
        operationOf: entryId,
      });
      return (
        groupByTransaction(page.entries).find((group) =>
          group.entries.some((entry) => entry.id === entryId),
        ) ?? null
      );
    },
    enabled: Boolean(system && entryId),
  });
}
