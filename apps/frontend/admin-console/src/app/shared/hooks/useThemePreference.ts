import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';

import { ACCOUNT_ENDPOINTS } from '@shared/config/api-endpoints';
import { apiRequest } from '@shared/services/http-client';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface ConsolePreferences {
  theme: ThemePreference;
  updatedAt: string | null;
}

/**
 * Tema de la consola guardado en la cuenta (Auth). Al iniciar sesión aplica el
 * guardado (o el predeterminado, según el sistema, si nunca eligió uno).
 * Cada cambio se aplica al momento y se guarda en el servidor.
 */
export function useThemePreference() {
  const userId = useAuthSessionStore(
    (state) => Object.values(state.sessions)[0]?.claims.sub,
  );
  const { theme, resolvedTheme, setTheme } = useTheme();
  const cache = useQueryClient();
  const changedBy = useRef<string | undefined>(undefined);
  const queryKey = ['preferences', userId];

  const saved = useQuery({
    queryKey,
    queryFn: async () =>
      (
        await apiRequest<ConsolePreferences>({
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
        await apiRequest<ConsolePreferences, { theme: ThemePreference }>({
          method: 'PUT',
          url: ACCOUNT_ENDPOINTS.preferences,
          data: { theme: next },
        })
      ).data,
    onSuccess: (preferences) => cache.setQueryData(queryKey, preferences),
    onError: () =>
      toast.error('No se pudo guardar el tema en tu cuenta', {
        description: 'Se aplicó solo en este equipo.',
      }),
  });

  function changeTheme(next: ThemePreference) {
    changedBy.current = userId;
    setTheme(next);
    if (userId) save.mutate(next);
  }

  const current: ThemePreference =
    theme === 'light' || theme === 'dark' ? theme : 'system';

  return { theme: current, resolvedTheme, changeTheme };
}
