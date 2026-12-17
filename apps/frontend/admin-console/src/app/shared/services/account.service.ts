import { ACCOUNT_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from '@shared/services/http-client';
import type { Profile } from '@shared/types/account.types';

export async function getProfile(): Promise<Profile> {
  const result = await apiRequest<Profile>({
    method: 'GET',
    url: ACCOUNT_ENDPOINTS.profile,
  });
  return result.data;
}

/** Al cambiarla, Auth cierra todas las sesiones de la cuenta. */
export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await apiRequest<null>({
    method: 'PUT',
    url: ACCOUNT_ENDPOINTS.password,
    data: { currentPassword, newPassword },
  });
}
