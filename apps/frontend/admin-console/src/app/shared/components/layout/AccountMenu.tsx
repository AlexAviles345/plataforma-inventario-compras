import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  Hash,
  KeyRound,
  LayoutGrid,
  Mail,
  MonitorCog,
  Palette,
  Phone,
  ShieldCheck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@shared/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@shared/components/ui/sheet';
import { publishLogout } from '@shared/services/auth-session.service';
import { GatewayApiError as AccountApiError } from '@shared/services/gateway-api-error';
import { apiRequest } from '@shared/services/http-client';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import { useThemePreference } from '@shared/hooks/useThemePreference';
import { cn } from '@shared/utils/cn';
import { ThemePicker } from './ThemePicker';

interface Profile {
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

type AccountTab = 'profile' | 'preferences' | 'security';

const TABS: { id: AccountTab; label: string; icon: LucideIcon }[] = [
  { id: 'profile', label: 'Perfil', icon: UserRound },
  { id: 'preferences', label: 'Preferencias', icon: Palette },
  { id: 'security', label: 'Seguridad', icon: KeyRound },
];

const systemLabel = (system: string) =>
  system === 'INVENTORY' ? 'Inventario' : 'Compras';

const roleLabel = (role: string) =>
  role === 'ADMIN'
    ? 'Administrador'
    : role === 'INVENTORY_MANAGER'
      ? 'Gestor de inventario'
      : 'Agente de compras';

const initialsOf = (profile: Profile | undefined, fallback: string) =>
  (profile
    ? `${profile.givenNames.charAt(0)}${profile.firstSurname.charAt(0)}`
    : fallback.charAt(0)
  ).toLocaleUpperCase('es-MX');

/** Formatea la fecha de alta; `null` si falta o no es válida. */
function formatDate(
  iso: string | null | undefined,
  options: Intl.DateTimeFormatOptions,
): string | null {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-MX', options).format(date);
}

const fieldClass =
  'rounded-lg border border-border bg-background px-3 py-2.5 font-normal outline-none focus:border-ring focus:ring-2 focus:ring-ring/25';

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Icon
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <dt className="w-28 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 text-right text-sm font-medium [overflow-wrap:anywhere]">
        {value || (
          <span className="font-normal text-muted-foreground italic">
            Sin registrar
          </span>
        )}
      </dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5 text-center">
      <p className="truncate text-base font-semibold">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

/**
 * Mi cuenta en la consola: un panel lateral con pestañas para el perfil, las
 * preferencias y la seguridad de la cuenta central.
 */
export function AccountMenu() {
  const session = useAuthSessionStore(
    (state) => Object.values(state.sessions)[0],
  );
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AccountTab>('profile');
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
  const data = profile.data;
  // Un clic fuera cierra el panel, salvo que haya una contraseña a medio
  // escribir: así un clic accidental no descarta lo capturado.
  const passwordTyped = Boolean(currentPassword || newPassword || confirmation);

  function resetForm() {
    setError('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmation('');
  }

  function close() {
    setOpen(false);
    setTab('profile');
    resetForm();
  }

  function selectTab(next: AccountTab) {
    resetForm();
    setTab(next);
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

  const email = data?.email ?? session?.claims.email ?? '';
  const accountRole = session
    ? roleLabel(session.claims.role)
    : 'Cuenta administrativa';
  const initials = initialsOf(data, accountRole);

  return (
    <>
      <button
        type="button"
        className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-2.5 py-1.5 text-foreground transition-colors hover:bg-muted"
        onClick={() => {
          setTab('profile');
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
      <Sheet
        open={open}
        onOpenChange={(value) => {
          if (!pending && !value) close();
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          onInteractOutside={(event) => {
            if (passwordTyped) event.preventDefault();
          }}
          className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md"
        >
          <SheetClose
            className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none"
            disabled={pending}
            aria-label="Cerrar mi cuenta"
          >
            <X className="size-4" aria-hidden="true" />
          </SheetClose>
          <div className="relative shrink-0 overflow-hidden border-b bg-gradient-to-br from-primary/20 via-primary/5 to-background px-6 pt-10 pb-6">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/20 blur-3xl"
            />
            <div className="relative flex items-center gap-4">
              <span className="relative grid size-16 shrink-0 place-items-center rounded-full bg-primary text-xl font-semibold text-primary-foreground shadow-lg ring-4 ring-background">
                {initials}
                {data?.consoleAccess && (
                  <span
                    className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-background text-primary shadow"
                    title="Acceso a la consola"
                  >
                    <MonitorCog className="size-3.5" aria-hidden="true" />
                  </span>
                )}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.16em] text-primary uppercase">
                  Mi cuenta
                </p>
                <SheetTitle className="truncate text-xl">
                  {data?.fullName ?? accountRole}
                </SheetTitle>
                <SheetDescription className="mt-0.5 truncate">
                  {data?.jobTitle ?? email}
                </SheetDescription>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Secciones de mi cuenta"
              className="relative mt-6 grid grid-cols-3 gap-1 rounded-xl border bg-background/70 p-1 backdrop-blur"
            >
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`account-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls={`account-panel-${id}`}
                  disabled={pending}
                  onClick={() => selectTab(id)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground sm:text-sm',
                    tab === id && 'bg-card text-foreground shadow-sm',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="tabpanel"
            id={`account-panel-${tab}`}
            aria-labelledby={`account-tab-${tab}`}
            className="grid grid-cols-1 gap-6 p-6"
          >
            {tab === 'profile' && (
              <>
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
                {data && (
                  <div className="grid grid-cols-3 gap-2">
                    <Stat
                      label="Sistemas"
                      value={data.assignments.length || '—'}
                    />
                    <Stat
                      label="Consola"
                      value={data.consoleAccess ? 'Sí' : 'No'}
                    />
                    <Stat
                      label="Desde"
                      value={
                        formatDate(data.createdAt, {
                          month: 'short',
                          year: 'numeric',
                        }) ?? '—'
                      }
                    />
                  </div>
                )}

                <section aria-labelledby="account-person-title">
                  <h3
                    id="account-person-title"
                    className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                  >
                    Datos de la persona
                  </h3>
                  <dl className="divide-y rounded-xl border bg-card">
                    <InfoRow
                      icon={UserRound}
                      label="Nombre(s)"
                      value={data?.givenNames}
                    />
                    <InfoRow
                      icon={UserRound}
                      label="Apellidos"
                      value={
                        data &&
                        [data.firstSurname, data.secondSurname]
                          .filter(Boolean)
                          .join(' ')
                      }
                    />
                    <InfoRow
                      icon={BriefcaseBusiness}
                      label="Puesto o área"
                      value={data?.jobTitle}
                    />
                    <InfoRow
                      icon={Hash}
                      label="N.º de empleado"
                      value={data?.employeeNumber}
                    />
                  </dl>
                </section>

                <section aria-labelledby="account-contact-title">
                  <h3
                    id="account-contact-title"
                    className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                  >
                    Contacto
                  </h3>
                  <dl className="divide-y rounded-xl border bg-card">
                    <InfoRow icon={Mail} label="Correo" value={email} />
                    <InfoRow
                      icon={Phone}
                      label="Teléfono"
                      value={data?.phone}
                    />
                    <InfoRow
                      icon={CalendarDays}
                      label="Alta"
                      value={formatDate(data?.createdAt, {
                        dateStyle: 'long',
                      })}
                    />
                  </dl>
                </section>

                {data && (
                  <section aria-labelledby="account-access-title">
                    <h3
                      id="account-access-title"
                      className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                    >
                      <ShieldCheck
                        className="size-4 text-primary"
                        aria-hidden="true"
                      />
                      Accesos asignados
                    </h3>
                    <ul className="grid gap-2">
                      {data.assignments.map((assignment) => (
                        <li
                          key={assignment.system}
                          className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <LayoutGrid
                              className="size-4 text-primary"
                              aria-hidden="true"
                            />
                            {systemLabel(assignment.system)}
                          </span>
                          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                            {roleLabel(assignment.role)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <p className="text-xs text-muted-foreground">
                  Tus datos los actualiza otro administrador desde Usuarios.
                </p>
              </>
            )}

            {tab === 'preferences' && (
              <ThemePicker value={theme} onChange={changeTheme} />
            )}

            {tab === 'security' && (
              <form
                className="grid gap-4"
                onSubmit={(event) => void submit(event)}
              >
                <div>
                  <h3 className="font-semibold">Cambiar contraseña</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Esta contraseña protege todas tus aplicaciones.
                  </p>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-foreground">
                  Al guardar, se cerrarán todas tus sesiones y deberás iniciar
                  sesión nuevamente.
                </div>
                <label className="grid gap-2 text-sm font-medium">
                  Contraseña actual
                  <input
                    className={fieldClass}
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
                    className={fieldClass}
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
                    className={fieldClass}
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
                    onClick={() => selectTab('profile')}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? 'Guardando…' : 'Guardar contraseña'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
