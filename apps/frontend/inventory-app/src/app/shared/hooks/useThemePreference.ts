import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ACCOUNT_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from '@shared/services/http-client';
import { useSessionStore } from '@shared/stores/auth-session.store';
import {
  useThemeStore,
  type ThemePreference,
} from '@shared/stores/theme.store';

export interface UserPreferences {
  theme: ThemePreference;
  updatedAt: string | null;
}

/**
 * Tema de Inventario guardado en la cuenta. Al iniciar sesión aplica el
 * guardado (o el predeterminado, según el sistema, si nunca eligió uno).
 * Cada cambio se aplica al momento y se guarda en el servidor.
 */
export function useThemePreference() {
  const userId = useSessionStore(
    (state) => state.sessions.INVENTORY?.claims.sub,
  );
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const cache = useQueryClient();
  const changedBy = useRef<string | undefined>(undefined);

  const saved = useQuery({
    queryKey: ['preferences', userId],
    queryFn: async () =>
      (
        await apiRequest<UserPreferences>({
          method: 'GET',
          url: ACCOUNT_ENDPOINTS.preferences,
        })
      ).data,
    enabled: Boolean(userId),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  }).data;

  useEffect(() => {
    // Un cambio hecho antes de que llegue la respuesta tiene prioridad.
    if (saved && changedBy.current !== userId) setTheme(saved.theme);
  }, [saved, setTheme, userId]);

  const save = useMutation({
    mutationFn: async (next: ThemePreference) =>
      (
        await apiRequest<UserPreferences, { theme: ThemePreference }>({
          method: 'PUT',
          url: ACCOUNT_ENDPOINTS.preferences,
          data: { theme: next },
        })
      ).data,
    onSuccess: (preferences) =>
      cache.setQueryData(['preferences', userId], preferences),
  });

  function changeTheme(next: ThemePreference) {
    changedBy.current = userId;
    setTheme(next);
    if (userId) save.mutate(next);
  }

  return { theme, changeTheme, saveFailed: save.isError };
}
