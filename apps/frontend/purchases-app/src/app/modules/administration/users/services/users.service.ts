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

// Compras solo cierra la sesión ante un 401: un 403 de Auth (sistema o cuenta
// que este ADMIN no administra) llega al formulario como error de negocio.
const request = <T, D = unknown>(config: ApiRequestConfig<D>) =>
  apiRequest<T, D>(config);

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
