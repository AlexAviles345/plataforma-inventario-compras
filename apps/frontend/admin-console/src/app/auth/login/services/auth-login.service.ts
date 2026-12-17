import { AUTH_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from '@shared/services/http-client';

import type { LoginRequest, LoginResponse } from '../types/auth-login.types';

export async function login(credentials: LoginRequest): Promise<LoginResponse> {
  const result = await apiRequest<LoginResponse, LoginRequest>({
    method: 'POST',
    url: AUTH_ENDPOINTS.login,
    data: credentials,
    anonymous: true,
  });

  return result.data;
}
