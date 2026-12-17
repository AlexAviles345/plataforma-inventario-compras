import type { PaginationMeta } from '@shared/types/api-envelope.types';
import type { SystemCode, UserRole } from '@shared/types/auth-session.types';

export interface UserAssignment {
  system: SystemCode;
  role: UserRole;
}

/** Datos de la persona; los opcionales son null cuando no se capturaron. */
export interface PersonData {
  givenNames: string;
  firstSurname: string;
  secondSurname: string | null;
  phone: string | null;
  jobTitle: string | null;
  employeeNumber: string | null;
}

/** Cuenta tal como la entrega Auth; nunca incluye la contraseña. */
export interface ManagedUser extends PersonData {
  id: string;
  email: string;
  /** Nombre(s) y apellidos; lo calcula Auth. */
  fullName: string;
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

export interface CreateUserInput extends PersonData {
  email: string;
  password: string;
  assignments: UserAssignment[];
}

/** Actualización parcial: Auth conserva los campos omitidos. */
export interface UpdateUserInput extends Partial<PersonData> {
  expectedVersion: number;
  password?: string;
  active?: boolean;
  assignments?: UserAssignment[];
}
