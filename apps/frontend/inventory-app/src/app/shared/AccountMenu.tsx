import { ApiError as AccountApiError } from '@/app/api/error';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CircleUserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '@/app/api/client';
import { useSessionStore } from '@/app/session/store';
import { publishLogout } from '@/app/session/service';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';

interface Profile {
  id: string;
  email: string;
  displayName: string;
  assignments: { system: string; role: string }[];
}
export function AccountMenu() {
  const session = useSessionStore((state) => state.sessions.INVENTORY);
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
    enabled: Boolean(session) && open,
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
      useSessionStore.getState().clear();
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
        className="account-trigger"
        onClick={() => setOpen(true)}
        aria-label="Mi cuenta"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
          <CircleUserRound aria-hidden="true" className="size-4" />
        </span>
        <span className="hidden min-w-0 text-left md:block">
          <span className="block max-w-36 truncate text-xs font-semibold text-ink">
            {profile.data?.displayName ?? session?.claims.email}
          </span>
          <span className="block text-[10px] text-muted">Mi cuenta</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="hidden size-4 text-muted md:block"
        />
      </button>
      <AccessibleDialog
        open={open}
        labelledBy="account-title"
        onClose={close}
        closeDisabled={pending}
        className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 text-ink shadow-xl"
      >
        <h2 id="account-title" className="text-xl font-semibold">
          Mi cuenta
        </h2>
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
          <p className="text-sm text-muted">
            La contraseña es la misma para todos tus sistemas. Al cambiarla se
            cerrarán tus sesiones y tendrás que iniciar sesión de nuevo.
          </p>
          <label className="grid gap-2 text-sm">
            Contraseña actual
            <input
              className="rounded-lg border border-line bg-canvas px-3 py-2"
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
              className="rounded-lg border border-line bg-canvas px-3 py-2"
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
              className="rounded-lg border border-line bg-canvas px-3 py-2"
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
            <p role="alert" className="text-sm text-red-800">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={close}
              className="rounded-lg border border-line px-4 py-2"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-brand px-4 py-2 text-on-brand"
            >
              {pending ? 'Guardando…' : 'Cambiar contraseña'}
            </button>
          </div>
        </form>
      </AccessibleDialog>
    </>
  );
}
