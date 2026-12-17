import { useQuery } from '@tanstack/react-query';
import { getProfile } from '@shared/services/account.service';

export function useProfile(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['account', userId],
    queryFn: getProfile,
    enabled: Boolean(userId) && enabled,
    retry: false,
    staleTime: 60000,
  });
}
