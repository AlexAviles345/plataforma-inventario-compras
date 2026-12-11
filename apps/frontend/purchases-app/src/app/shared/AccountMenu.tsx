import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  CircleUserRound,
  KeyRound,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { ApiError as AccountApiError } from '@/app/api/error';
import { apiRequest } from '@/app/api/client';
import { publishLogout } from '@/app/session/service';
import { useSessionStore } from '@/app/session/store';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';

interface Profile {
  id: string;
  email: string;
  displayName: string;
  assignments: { system: string; role: string }[];
}

type AccountView = 'profile' | 'security';

const roleLabel = (role: string) =>
  role === 'ADMIN'
    ? 'Administrador'
    : role === 'INVENTORY_MANAGER'
      ? 'Gestor de inventario'
      : 'Agente de compras';

export function AccountMenu() {
  const session = useSessionStore((state) => state.sessions.PURCHASES);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AccountView>('profile');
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

  function resetForm() {
    setError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmation('');
  }

  function close() {
    setOpen(false);
    setView('profile');
    resetForm();
  }

  function showSecurity() {
    resetForm();
    setView('security');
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

  const displayName = profile.data?.displayName ?? 'Cuenta de compras';
  const email = profile.data?.email ?? session?.claims.email ?? '';
  const accountRole = session
    ? roleLabel(session.claims.role)
    : 'Cuenta de compras';

  return (
    <>
      <button
        type="button"
        className="account-trigger"
        onClick={() => {
          setView('profile');
          setOpen(true);
        }}
        aria-label="Mi cuenta"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
          <CircleUserRound aria-hidden="true" className="size-4" />
        </span>
        <span className="hidden min-w-0 text-left md:block">
          <span className="block max-w-36 truncate text-xs font-semibold text-ink">
            {accountRole}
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
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl"
      >
        {view === 'profile' ? (
          <div>
            <div className="relative border-b border-line bg-brand-soft p-6 pr-14">
              <button
                type="button"
                className="absolute top-4 right-4 grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                onClick={close}
                aria-label="Cerrar mi cuenta"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-brand text-on-brand shadow-lg shadow-brand/20">
                  <CircleUserRound className="size-8" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-bold tracking-[0.18em] text-brand uppercase">
                    Perfil de compras
                  </p>
                  <h2
                    id="account-title"
                    className="truncate font-serif text-2xl font-bold"
                  >
                    Mi cuenta
                  </h2>
                  <p className="mt-1 truncate text-sm font-semibold">
                    {displayName}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-sm text-muted">
                    <Mail className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{email}</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-6 p-6">
              {profile.isPending && (
                <p role="status" className="text-sm text-muted">
                  Cargando perfil…
                </p>
              )}
              {profile.error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
                >
                  <p>No fue posible cargar el perfil.</p>
                  <button
                    type="button"
                    className="mt-2 font-semibold underline"
                    onClick={() => void profile.refetch()}
                  >
                    Reintentar
                  </button>
                </div>
              )}
              {session && (
                <section aria-labelledby="purchases-account-access">
                  <div className="mb-3 flex items-center gap-2">
                    <ShieldCheck
                      className="size-5 text-brand"
                      aria-hidden="true"
                    />
                    <h3 id="purchases-account-access" className="font-semibold">
                      Tu acceso en Compras
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full border border-line bg-canvas px-3 py-1.5 text-xs font-semibold">
                      {accountRole}
                    </span>
                  </div>
                </section>
              )}

              <button
                type="button"
                className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-canvas p-4 text-left transition hover:border-brand/40 hover:bg-brand-soft"
                onClick={showSecurity}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <KeyRound className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Seguridad</span>
                  <span className="block text-sm text-muted">
                    Cambia la contraseña de tu cuenta central
                  </span>
                </span>
                <ArrowRight
                  className="size-5 text-muted transition-transform group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(event) => void submit(event)}>
            <div className="relative border-b border-line bg-brand-soft p-6 pr-14">
              <button
                type="button"
                className="absolute top-4 right-4 grid size-9 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                onClick={close}
                disabled={pending}
                aria-label="Cerrar cambio de contraseña"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
                onClick={() => {
                  resetForm();
                  setView('profile');
                }}
                disabled={pending}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Volver a mi perfil
              </button>
              <div className="flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-xl bg-brand text-on-brand">
                  <KeyRound className="size-6" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="account-title"
                    className="font-serif text-2xl font-bold"
                  >
                    Cambiar contraseña
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Protege el acceso a todas tus aplicaciones.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 p-6">
              <div className="rounded-xl border border-line bg-canvas p-3 text-sm text-muted">
                Al guardar, se cerrarán todas tus sesiones y deberás iniciar
                sesión nuevamente.
              </div>
              <label className="grid gap-2 text-sm font-semibold">
                Contraseña actual
                <input
                  data-autofocus
                  className="rounded-xl border border-line bg-canvas px-3 py-2.5 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  disabled={pending}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold">
                Nueva contraseña
                <input
                  className="rounded-xl border border-line bg-canvas px-3 py-2.5 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  disabled={pending}
                />
              </label>
              <label className="grid gap-2 text-sm font-semibold">
                Confirmar nueva contraseña
                <input
                  className="rounded-xl border border-line bg-canvas px-3 py-2.5 font-normal outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  disabled={pending}
                />
              </label>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800"
                >
                  {error}
                </p>
              )}
              <div className="mt-2 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    resetForm();
                    setView('profile');
                  }}
                  className="rounded-xl border border-line px-4 py-2.5 font-semibold hover:bg-canvas"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-xl bg-brand px-4 py-2.5 font-semibold text-on-brand hover:brightness-95 disabled:opacity-60"
                >
                  {pending ? 'Guardando…' : 'Guardar contraseña'}
                </button>
              </div>
            </div>
          </form>
        )}
      </AccessibleDialog>
    </>
  );
}
