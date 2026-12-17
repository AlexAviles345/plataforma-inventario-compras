import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePassword } from '@shared/services/account.service';
import { ApiError } from '@shared/services/api-error';
import { publishLogout } from '@shared/services/auth-session.service';
import { useSessionStore } from '@shared/stores/auth-session.store';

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
      await changePassword(currentPassword, newPassword);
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
