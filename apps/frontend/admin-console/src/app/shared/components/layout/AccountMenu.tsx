import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  KeyRound,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { publishLogout } from '@shared/services/auth-session.service';
import { GatewayApiError as AccountApiError } from '@shared/services/gateway-api-error';
import { apiRequest } from '@shared/services/http-client';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { useThemePreference } from '@shared/hooks/useThemePreference';
import { ThemePicker } from './ThemePicker';

interface Profile {
  id: string;
  email: string;
  displayName: string;
  assignments: { system: string; role: string }[];
}

type AccountView = 'profile' | 'security';

const systemLabel = (system: string) =>
  system === 'INVENTORY' ? 'Inventario' : 'Compras';

const roleLabel = (role: string) =>
  role === 'ADMIN'
    ? 'Administrador'
    : role === 'INVENTORY_MANAGER'
      ? 'Gestor de inventario'
      : 'Agente de compras';

export function AccountMenu() {
  const session = useAuthSessionStore(
    (state) => Object.values(state.sessions)[0],
  );
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AccountView>('profile');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const navigate = useNavigate();
  const cache = useQueryClient();
  // El menú siempre está montado en el encabezado: aquí se carga y guarda el tema.
  const { theme, changeTheme } = useThemePreference();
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

  const displayName = profile.data?.displayName ?? 'Cuenta administrativa';
  const email = profile.data?.email ?? session?.claims.email ?? '';
  const accountRole = session
    ? roleLabel(session.claims.role)
    : 'Cuenta administrativa';

  return (
    <>
      <button
        type="button"
        className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-2.5 py-1.5 text-foreground transition-colors hover:bg-muted"
        onClick={() => {
          setView('profile');
          setOpen(true);
        }}
        aria-label="Mi cuenta"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <UserRound className="size-4" aria-hidden="true" />
        </span>
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-36 truncate text-xs font-semibold">
            {accountRole}
          </span>
          <span className="block text-[10px] text-muted-foreground">
            Mi cuenta
          </span>
        </span>
        <ChevronDown
          className="hidden size-4 shrink-0 text-muted-foreground sm:block"
          aria-hidden="true"
        />
      </button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending && !value) close();
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="overflow-hidden p-0 sm:max-w-xl"
        >
          {view === 'profile' ? (
            <div>
              <div className="border-b bg-gradient-to-br from-primary/15 via-background to-background p-6 pr-12">
                <div className="flex items-center gap-4">
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                    <UserRound className="size-7" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="mb-1 text-xs font-bold tracking-[0.16em] text-primary uppercase">
                      Perfil administrativo
                    </p>
                    <DialogTitle className="text-xl">Mi cuenta</DialogTitle>
                    <p className="mt-1 truncate text-sm font-semibold">
                      {displayName}
                    </p>
                    <DialogDescription className="mt-1 flex items-center gap-2">
                      <Mail className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{email}</span>
                    </DialogDescription>
                  </div>
                </div>
              </div>

              <div className="grid gap-6 p-6">
                {profile.isPending && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Cargando perfil…
                  </p>
                )}
                {profile.error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm"
                  >
                    <p>No fue posible cargar el perfil.</p>
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => void profile.refetch()}
                    >
                      Reintentar
                    </Button>
                  </div>
                )}
                {profile.data && (
                  <section aria-labelledby="account-access-title">
                    <div className="mb-3 flex items-center gap-2">
                      <ShieldCheck
                        className="size-4 text-primary"
                        aria-hidden="true"
                      />
                      <h3
                        id="account-access-title"
                        className="text-sm font-semibold"
                      >
                        Accesos asignados
                      </h3>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {profile.data.assignments.map((assignment) => (
                        <span
                          key={assignment.system}
                          className="rounded-full border bg-muted px-3 py-1.5 text-xs font-medium"
                        >
                          {systemLabel(assignment.system)} ·{' '}
                          {roleLabel(assignment.role)}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                <ThemePicker value={theme} onChange={changeTheme} />

                <button
                  type="button"
                  className="group flex w-full items-center gap-4 rounded-2xl border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/50"
                  onClick={showSecurity}
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <KeyRound className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">Seguridad</span>
                    <span className="block text-sm text-muted-foreground">
                      Actualiza la contraseña de tu cuenta central
                    </span>
                  </span>
                  <ArrowRight
                    className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void submit(event)}>
              <div className="border-b bg-muted/30 p-6 pr-12">
                <button
                  type="button"
                  className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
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
                  <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                    <KeyRound className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <DialogTitle className="text-xl">
                      Cambiar contraseña
                    </DialogTitle>
                    <DialogDescription className="mt-1">
                      Esta contraseña protege todas tus aplicaciones.
                    </DialogDescription>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 p-6">
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-foreground">
                  Al guardar, se cerrarán todas tus sesiones y deberás iniciar
                  sesión nuevamente.
                </div>
                <label className="grid gap-2 text-sm font-medium">
                  Contraseña actual
                  <input
                    className="rounded-lg border border-border bg-background px-3 py-2.5 font-normal outline-none focus:border-ring focus:ring-2 focus:ring-ring/25"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    disabled={pending}
                  />
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  Nueva contraseña
                  <input
                    className="rounded-lg border border-border bg-background px-3 py-2.5 font-normal outline-none focus:border-ring focus:ring-2 focus:ring-ring/25"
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
                <label className="grid gap-2 text-sm font-medium">
                  Confirmar nueva contraseña
                  <input
                    className="rounded-lg border border-border bg-background px-3 py-2.5 font-normal outline-none focus:border-ring focus:ring-2 focus:ring-ring/25"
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
                    className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                  >
                    {error}
                  </p>
                )}
                <div className="mt-2 flex justify-end gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      resetForm();
                      setView('profile');
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? 'Guardando…' : 'Guardar contraseña'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
