import { useQuery } from '@tanstack/react-query';

import { getAdminUser } from '../services/users-admin.service';
import { userQueryKeys } from './user-query-keys';

export function useAdminUser(userId: string | undefined) {
  return useQuery({
    queryKey: userQueryKeys.detail(userId ?? ''),
    queryFn: () => getAdminUser(userId ?? ''),
    enabled: Boolean(userId),
    // El formulario parte de la versión cargada; refrescarla en segundo plano
    // reiniciaría los cambios en curso.
    refetchOnWindowFocus: false,
  });
}
