import type { PaginationMeta } from '@/app/api/types';
import type { SystemCode, UserRole } from '@/app/session/types';

export interface UserAssignment {
  system: SystemCode;
  role: UserRole;
}

/** Cuenta tal como la entrega Auth; nunca incluye la contraseña. */
export interface ManagedUser {
  id: string;
  email: string;
  displayName: string;
  active: boolean;
  consoleAccess: boolean;
  version: number;
  assignments: UserAssignment[];
  createdAt: string;
  updatedAt: string;
}

export interface UsersPage {
  items: ManagedUser[];
  meta: PaginationMeta;
}

export interface CreateUserInput {
  email: string;
  displayName: string;
  password: string;
  assignments: UserAssignment[];
}

/** Actualización parcial: Auth conserva los campos omitidos. */
export interface UpdateUserInput {
  expectedVersion: number;
  displayName?: string;
  password?: string;
  active?: boolean;
  assignments?: UserAssignment[];
}
