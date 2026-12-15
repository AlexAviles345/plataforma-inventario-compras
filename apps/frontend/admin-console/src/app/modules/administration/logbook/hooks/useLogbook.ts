import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  selectIsAdmin,
  useAuthSessionStore,
} from '@shared/stores/auth-session.store';
import { isAccessTokenExpired } from '@shared/utils/access-token.util';

import { listLogbook } from '../services/logbook.service';
import type { LogbookQuery, LogbookSystem } from '../types/logbook.types';

export const logbookQueryKeys = {
  all: ['logbook'] as const,
  list: (system: LogbookSystem, query: LogbookQuery) =>
    [...logbookQueryKeys.all, system, query] as const,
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
