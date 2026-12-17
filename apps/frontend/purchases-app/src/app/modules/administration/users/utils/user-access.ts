import { ApiError } from '@shared/services/api-error';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { MANAGED_SYSTEM, type SystemRole } from '../users.config';
import type { ManagedUser, UserAssignment } from '../types/users.types';

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
};

export const roleInSystem = (user: ManagedUser) =>
  user.assignments.find((item) => item.system === MANAGED_SYSTEM)?.role;

/** Reemplaza (o retira, con `null`) solo la asignación de este sistema. */
export function withSystemRole(
  assignments: readonly UserAssignment[],
  role: SystemRole | null,
): UserAssignment[] {
  const others = assignments.filter((item) => item.system !== MANAGED_SYSTEM);
  return role ? [...others, { system: MANAGED_SYSTEM, role }] : others;
}

/**
 * Auth solo deja cambiar nombre, contraseña o estado de cuentas que pertenecen
 * únicamente a este sistema y no entran a la consola; las demás las administra
 * la consola.
 */
export const canManageAccount = (user: ManagedUser) =>
  !user.consoleAccess &&
  user.assignments.every((item) => item.system === MANAGED_SYSTEM);

/** Solo un ADMIN de este sistema ve el módulo; Auth vuelve a comprobarlo. */
export function useIsSystemAdmin() {
  return useSessionStore(
    (state) => state.sessions[MANAGED_SYSTEM]?.claims.role === 'ADMIN',
  );
}

/** Mensaje que Auth devolvió para un campo concreto, si lo hay. */
export function detailFor(error: unknown, field: string): string | undefined {
  return error instanceof ApiError
    ? error.details?.find((detail) => detail.field === field)?.message
    : undefined;
}
