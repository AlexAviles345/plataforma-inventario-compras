import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  Hash,
  KeyRound,
  Mail,
  Phone,
  X,
  type LucideIcon,
} from 'lucide-react';

import { useSessionStore } from '@shared/stores/auth-session.store';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { ThemePicker } from './ThemePicker';
import { useThemePreference } from '@shared/hooks/useThemePreference';

import { initialsOf, memberSince, roleLabel } from '@shared/utils/profile.util';
import { usePasswordChange } from '@shared/hooks/usePasswordChange';
import { useProfile } from '@shared/hooks/useProfile';

type AccountView = 'profile' | 'security';

/** Dato del gafete; sin valor se muestra como pendiente de registrar. */
function BadgeField({
  icon: Icon,
  label,
  value,
  wide,
}: {
  icon: LucideIcon;
  label: string;
  value?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={`flex min-w-0 items-center gap-2.5 rounded-lg border border-line bg-canvas/60 px-2.5 py-2 ${wide ? 'sm:col-span-2' : ''}`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-brand">
        <Icon aria-hidden="true" className="size-3.5" />
      </span>
      <div className="min-w-0">
        <dt className="text-[10px] font-semibold tracking-[0.1em] text-muted uppercase">
          {label}
        </dt>
        <dd className="text-[13px] font-semibold [overflow-wrap:anywhere]">
          {value || (
            <span className="font-normal text-muted italic">Sin registrar</span>
          )}
        </dd>
      </div>
    </div>
  );
}

/**
 * Mi cuenta en Inventario: un modal con forma de gafete de almacén. Muestra
 * los datos de la persona, el tema de la app y el cambio de contraseña.
 */
export function AccountMenu() {
  const session = useSessionStore((state) => state.sessions.INVENTORY);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AccountView>('profile');
  const { theme, changeTheme, saveFailed } = useThemePreference();
  const profile = useProfile(session?.claims.sub, open);
  const password = usePasswordChange(() => setOpen(false));
  const data = profile.data;
  // Un clic fuera cierra el gafete, salvo que haya una contraseña a medio
  // escribir: así un clic accidental no descarta lo capturado.
  const { currentPassword, newPassword, confirmation } = password.fields;
  const passwordTyped = Boolean(currentPassword || newPassword || confirmation);

  // La vista vuelve al perfil al abrir, no al cerrar: así no cambia el
  // contenido mientras corre la animación de salida.
  function close() {
    setOpen(false);
    password.reset();
  }

  function showView(next: AccountView) {
    password.reset();
    setView(next);
  }

  const accountRole = session
    ? roleLabel(session.claims.role)
    : 'Cuenta de inventario';
  const email = data?.email ?? session?.claims.email ?? '';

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
        closeDisabled={password.pending}
        closeOnBackdrop={view === 'profile' || !passwordTyped}
        animated
        className={`w-full overflow-hidden rounded-3xl border border-line bg-surface text-ink shadow-2xl ${view === 'profile' ? 'max-w-lg lg:max-w-[52rem]' : 'max-w-lg'}`}
      >
        {view === 'profile' ? (
          // El foco inicial cae en el gafete y no en la X, para que al abrirlo
          // con el mouse no aparezca el anillo de foco; Tab sigue en orden.
          <div
            className="dialog-view outline-none"
            tabIndex={-1}
            data-autofocus
          >
            <header className="relative overflow-hidden bg-[linear-gradient(140deg,#123124,#245b43_55%,#2f7a58)] px-5 pt-3.5 pb-4 text-white">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-16 size-64 rounded-full bg-white/10 blur-2xl"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.09)_1px,transparent_1px)] [background-size:14px_14px]"
              />
              <span
                aria-hidden="true"
                className="relative mx-auto mb-3 block h-1 w-12 rounded-full bg-white/35"
              />
              <button
                type="button"
                className="absolute top-2 right-2 grid size-9 place-items-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white"
                onClick={close}
                aria-label="Cerrar mi cuenta"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
              <div className="relative flex items-center gap-3.5">
                <span className="grid size-14 shrink-0 place-items-center rounded-xl border-2 border-white/40 bg-white/15 text-lg font-bold tracking-wide shadow-xl backdrop-blur">
                  {initialsOf(data, accountRole)}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold tracking-[0.22em] text-white/70 uppercase">
                    Gafete de almacén
                  </p>
                  <h2
                    id="account-title"
                    className="mt-0.5 text-lg leading-tight font-bold [overflow-wrap:anywhere]"
                  >
                    {data?.fullName ?? 'Mi cuenta'}
                  </h2>
                  <p className="truncate text-xs text-white/80">
                    {data?.jobTitle ?? 'Almacén TechDistribution'}
                  </p>
                </div>
              </div>
              <div className="relative mt-3.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-0.5 text-[#173c2d]">
                  <BadgeCheck aria-hidden="true" className="size-3.5" />
                  {accountRole}
                </span>
                {data?.employeeNumber && (
                  <span className="rounded-full border border-white/35 px-2.5 py-0.5 font-mono tracking-wider">
                    N.º {data.employeeNumber}
                  </span>
                )}
              </div>
            </header>

            <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <div className="grid content-start gap-4">
                {profile.isPending && (
                  <p role="status" className="text-sm text-muted">
                    Cargando perfil…
                  </p>
                )}
                {profile.error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger-strong"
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

                <section aria-labelledby="inventory-account-data">
                  <h3
                    id="inventory-account-data"
                    className="mb-2 text-sm font-semibold"
                  >
                    Datos de contacto
                  </h3>
                  <dl className="grid gap-1.5 sm:grid-cols-2">
                    <BadgeField icon={Mail} label="Correo" value={email} wide />
                    <BadgeField
                      icon={Phone}
                      label="Teléfono o extensión"
                      value={data?.phone}
                    />
                    <BadgeField
                      icon={Hash}
                      label="Número de empleado"
                      value={data?.employeeNumber}
                    />
                    <BadgeField
                      icon={BriefcaseBusiness}
                      label="Puesto o área"
                      value={data?.jobTitle}
                    />
                    <BadgeField
                      icon={CalendarDays}
                      label="En TechDistribution desde"
                      value={memberSince(data?.createdAt)}
                    />
                  </dl>
                </section>
              </div>

              <div className="grid content-start gap-4 border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                <ThemePicker
                  value={theme}
                  onChange={changeTheme}
                  saveFailed={saveFailed}
                />

                <button
                  type="button"
                  className="group flex w-full items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-left transition hover:border-brand/40 hover:bg-brand-soft"
                  onClick={() => showView('security')}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                    <KeyRound className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      Seguridad
                    </span>
                    <span className="block text-xs text-muted">
                      Cambia la contraseña de tu cuenta
                    </span>
                  </span>
                  <ArrowRight
                    className="size-4 text-muted transition-transform group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form
            className="dialog-view"
            onSubmit={(event) => void password.submit(event)}
          >
            <div className="relative border-b border-line bg-brand-soft p-6 pr-14">
              <button
                type="button"
                className="absolute top-4 right-4 grid size-10 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                onClick={close}
                disabled={password.pending}
                aria-label="Cerrar cambio de contraseña"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
                onClick={() => showView('profile')}
                disabled={password.pending}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Volver a mi perfil
              </button>
              <div className="flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-xl bg-brand text-on-brand">
                  <KeyRound className="size-6" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="account-title" className="text-2xl font-bold">
                    Cambiar contraseña
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    Actualiza tu contraseña de acceso.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 p-6">
              <div className="rounded-xl border border-line bg-canvas p-3 text-sm text-muted">
                Por seguridad, después del cambio deberás iniciar sesión
                nuevamente.
              </div>
              <label className="grid gap-2 text-sm font-medium">
                Contraseña actual
                <input
                  data-autofocus
                  className="field bg-canvas"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={password.fields.currentPassword}
                  onChange={(event) =>
                    password.fields.setCurrentPassword(event.target.value)
                  }
                  disabled={password.pending}
                />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                Nueva contraseña
                <input
                  className="field bg-canvas"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password.fields.newPassword}
                  onChange={(event) =>
                    password.fields.setNewPassword(event.target.value)
                  }
                  disabled={password.pending}
                />
              </label>
              <label className="grid gap-2 text-sm font-medium">
                Confirmar nueva contraseña
                <input
                  className="field bg-canvas"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password.fields.confirmation}
                  onChange={(event) =>
                    password.fields.setConfirmation(event.target.value)
                  }
                  disabled={password.pending}
                />
              </label>
              {password.error && (
                <p
                  role="alert"
                  className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
                >
                  {password.error}
                </p>
              )}
              <div className="mt-2 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={password.pending}
                  onClick={() => showView('profile')}
                  className="secondary"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={password.pending}
                  className="primary"
                >
                  {password.pending ? 'Guardando…' : 'Guardar contraseña'}
                </button>
              </div>
            </div>
          </form>
        )}
      </AccessibleDialog>
    </>
  );
}
