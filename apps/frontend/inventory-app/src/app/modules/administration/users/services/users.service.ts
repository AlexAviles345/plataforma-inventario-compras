import {
  apiRequest,
  type ApiRequestConfig,
} from '@shared/services/http-client';
import { MANAGED_SYSTEM } from '../users.config';
import type {
  CreateUserInput,
  ManagedUser,
  UpdateUserInput,
  UsersPage,
} from '../types/users.types';

const PATH = '/api/auth/users';

// Auth responde 403 cuando la operación toca un sistema o una cuenta que este
// ADMIN no administra; se muestra como error del formulario, no cierra sesión.
const request = <T, D = unknown>(config: ApiRequestConfig<D>) =>
  apiRequest<T, D>({ ...config, keepSessionOnForbidden: true });

/** Auth limita el catálogo al sistema del token cuando no hay acceso a consola. */
export async function listSystemUsers(
  page: number,
  limit = 20,
): Promise<UsersPage> {
  const response = await request<ManagedUser[]>({
    method: 'GET',
    url: PATH,
    params: { page, limit, system: MANAGED_SYSTEM },
  });
  if (!response.meta) throw new Error('El listado no incluyó su paginación');
  return { items: response.data, meta: response.meta };
}

/** Busca una cuenta existente por email exacto para darle acceso. */
export async function findUserByEmail(
  email: string,
): Promise<ManagedUser | null> {
  const response = await request<ManagedUser[]>({
    method: 'GET',
    url: PATH,
    params: { email, page: 1, limit: 1 },
  });
  return response.data[0] ?? null;
}

export async function createSystemUser(input: CreateUserInput) {
  return (
    await request<ManagedUser, CreateUserInput>({
      method: 'POST',
      url: PATH,
      data: input,
    })
  ).data;
}

export async function updateSystemUser(id: string, input: UpdateUserInput) {
  return (
    await request<ManagedUser, UpdateUserInput>({
      method: 'PUT',
      url: `${PATH}/${id}`,
      data: input,
    })
  ).data;
}
