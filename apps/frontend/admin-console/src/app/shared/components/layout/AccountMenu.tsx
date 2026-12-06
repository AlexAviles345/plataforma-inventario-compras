import { GatewayApiError as AccountApiError } from '@shared/services/gateway-api-error';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '@shared/services/http-client';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { publishLogout } from '@shared/services/auth-session.service';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@shared/components/ui/dialog';

interface Profile {
  id: string;
  email: string;
  displayName: string;
  assignments: { system: string; role: string }[];
}
export function AccountMenu() {
  const session = useAuthSessionStore(
    (state) => Object.values(state.sessions)[0],
  );
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const navigate = useNavigate();
  const cache = useQueryClient();
  const profile = useQuery({
    queryKey: ['account', session?.claims.sub],
    queryFn: async () =>
      (await apiRequest<Profile>({ method: 'GET', url: '/api/auth/me' })).data,
    enabled: Boolean(session),
    retry: false,
    staleTime: 60000,
  });
  function close() {
    setOpen(false);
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
      close();
      publishLogout();
      useAuthSessionStore.getState().clearSession();
      cache.clear();
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(
        cause instanceof AccountApiError && cause.details?.length
          ? cause.details.map((detail) => detail.message).join(' ')
          : cause instanceof Error
            ? cause.message
            : 'No fue posible cambiar la contraseña.',
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="max-w-64 truncate rounded-lg border border-border px-3 py-2 text-sm text-foreground"
        onClick={() => setOpen(true)}
        aria-label="Mi cuenta"
      >
        <span className="hidden sm:inline">
          {profile.data?.displayName ?? session?.claims.email} ·{' '}
        </span>
        Mi cuenta
      </button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending && !value) close();
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Mi cuenta</DialogTitle>
          {profile.isPending && <p role="status">Cargando perfil…</p>}
          {profile.error && (
            <p role="alert">
              No fue posible cargar el perfil.{' '}
              <button type="button" onClick={() => void profile.refetch()}>
                Reintentar
              </button>
            </p>
          )}
          {profile.data && (
            <div className="my-4 text-sm">
              <p>{profile.data.displayName}</p>
              <p>{profile.data.email}</p>
              <ul>
                {profile.data.assignments.map((a) => (
                  <li key={a.system}>
                    {a.system === 'INVENTORY' ? 'Inventario' : 'Compras'} ·{' '}
                    {a.role === 'ADMIN'
                      ? 'Administrador'
                      : a.role === 'INVENTORY_MANAGER'
                        ? 'Gestor de inventario'
                        : 'Agente de compras'}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form
            onSubmit={(event) => void submit(event)}
            className="mt-5 grid gap-4"
          >
            <h3 className="font-semibold">Cambiar contraseña</h3>
            <p className="text-sm text-muted-foreground">
              La contraseña es la misma para todos tus sistemas. Al cambiarla se
              cerrarán tus sesiones y tendrás que iniciar sesión de nuevo.
            </p>
            <label className="grid gap-2 text-sm">
              Contraseña actual
              <input
                className="rounded-lg border border-border bg-background px-3 py-2"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={pending}
              />
            </label>
            <label className="grid gap-2 text-sm">
              Nueva contraseña
              <input
                className="rounded-lg border border-border bg-background px-3 py-2"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={pending}
              />
            </label>
            <label className="grid gap-2 text-sm">
              Confirmar nueva contraseña
              <input
                className="rounded-lg border border-border bg-background px-3 py-2"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                disabled={pending}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={pending}
                onClick={close}
                className="rounded-lg border border-border px-4 py-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-lg bg-primary px-4 py-2 text-primary-foreground"
              >
                {pending ? 'Guardando…' : 'Cambiar contraseña'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
