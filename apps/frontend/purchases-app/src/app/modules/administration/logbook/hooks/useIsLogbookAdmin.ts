import { useSessionStore } from '@shared/stores/auth-session.store';
import { MANAGED_SYSTEM } from '../logbook.config';

/** Solo el ADMIN del sistema consulta la bitácora; el servicio lo vuelve a comprobar. */
export function useIsLogbookAdmin() {
  return useSessionStore(
    (state) => state.sessions[MANAGED_SYSTEM]?.claims.role === 'ADMIN',
  );
}
