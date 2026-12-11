import { useMemo } from 'react';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import {
  SYSTEM_CODES,
  type SystemCode,
} from '@shared/types/auth-session.types';

import type { UserSystemAssignment } from '../types/users-admin.types';

/**
 * Sistemas en los que la sesión de consola es ADMIN. Auth limita a ellos las
 * asignaciones que se pueden cambiar; la interfaz solo refleja esa regla.
 */
export function useAdministeredSystems(): readonly SystemCode[] {
  const sessions = useAuthSessionStore((state) => state.sessions);
  return useMemo(
    () =>
      SYSTEM_CODES.filter(
        (system) => sessions[system]?.claims.role === 'ADMIN',
      ),
    [sessions],
  );
}

/**
 * Email, nombre, contraseña y estado solo los cambia quien administra todos
 * los sistemas a los que pertenece el usuario.
 */
export function canManageAccount(
  assignments: readonly UserSystemAssignment[],
  administered: readonly SystemCode[],
): boolean {
  return assignments.every((assignment) =>
    administered.includes(assignment.system),
  );
}
