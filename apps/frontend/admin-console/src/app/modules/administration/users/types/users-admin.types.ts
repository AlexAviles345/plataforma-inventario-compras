import type { PaginationMeta } from '@shared/types/api-envelope.types';
import type { SystemCode, UserRole } from '@shared/types/auth-session.types';

export interface UserSystemAssignment {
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

export interface AdminUser extends PersonData {
  id: string;
  email: string;
  /** Nombre(s) y apellidos; lo calcula Auth. */
  fullName: string;
  active: boolean;
  consoleAccess: boolean;
  assignments: UserSystemAssignment[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUsersListFilters {
  page: number;
  limit: number;
}

export interface PaginatedAdminUsers {
  users: AdminUser[];
  meta: PaginationMeta;
}

export interface CreateAdminUserInput extends PersonData {
  email: string;
  password: string;
  assignments: UserSystemAssignment[];
  consoleAccess: boolean;
}

export interface UpdateAdminUserInput extends PersonData {
  email: string;
  password?: string;
  active: boolean;
  consoleAccess: boolean;
  assignments: UserSystemAssignment[];
  expectedVersion: number;
}

export interface AdminUsersStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  inventoryUsers: number;
  purchasesUsers: number;
  adminUsers: number;
}
