import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import { apiRequest } from '@/app/api/client';
import { ApiError } from '@/app/api/error';
import { publishLogout } from '@/app/session/service';
import { useSessionStore } from '@/app/session/store';

/** Perfil propio según `GET /api/auth/me`; nunca incluye credenciales. */
export interface Profile {
  id: string;
  email: string;
  givenNames: string;
  firstSurname: string;
  secondSurname: string | null;
  fullName: string;
  phone: string | null;
  jobTitle: string | null;
  employeeNumber: string | null;
  consoleAccess: boolean;
  createdAt: string;
  assignments: { system: string; role: string }[];
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
};

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/** Iniciales de nombre y primer apellido, para el avatar. */
export function initialsOf(
  profile: Pick<Profile, 'givenNames' | 'firstSurname'> | undefined,
  fallback: string,
): string {
  const letters = profile
    ? `${profile.givenNames.charAt(0)}${profile.firstSurname.charAt(0)}`
    : fallback.charAt(0);
  return letters.toLocaleUpperCase('es-MX');
}

/** «diciembre de 2026»; `null` si la fecha falta o no es válida. */
export function memberSince(iso: string | null | undefined): string | null {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function useProfile(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['account', userId],
    queryFn: async () =>
      (await apiRequest<Profile>({ method: 'GET', url: '/api/auth/me' })).data,
    enabled: Boolean(userId) && enabled,
    retry: false,
    staleTime: 60000,
  });
}

/**
 * Cambio de la contraseña central. Al guardarse, Auth revoca las sesiones:
 * se cierra la local, se avisa a las demás pestañas y se vuelve al login.
 */
export function usePasswordChange(onSaved?: () => void) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const navigate = useNavigate();
  const cache = useQueryClient();

  function reset() {
    setError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmation('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmation) {
      setError('Las contraseñas nuevas no coinciden.');
      return;
    }
    setPending(true);
    try {
      await apiRequest<null>({
        method: 'PUT',
        url: '/api/auth/me/password',
        data: { currentPassword, newPassword },
      });
      onSaved?.();
      publishLogout();
      useSessionStore.getState().clear();
      cache.clear();
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.details?.length
          ? cause.details.map((detail) => detail.message).join(' ')
          : cause instanceof Error
            ? cause.message
            : 'No fue posible cambiar la contraseña.',
      );
    } finally {
      setPending(false);
    }
  }

  return {
    fields: {
      currentPassword,
      setCurrentPassword,
      newPassword,
      setNewPassword,
      confirmation,
      setConfirmation,
    },
    error,
    pending,
    reset,
    submit,
  };
}
