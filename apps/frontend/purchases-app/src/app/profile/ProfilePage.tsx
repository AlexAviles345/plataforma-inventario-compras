import { useState, type ReactNode } from 'react';
import {
  CalendarDays,
  Hash,
  KeyRound,
  Mail,
  Palette,
  Phone,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';

import { useSessionStore } from '@/app/session/store';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import {
  initialsOf,
  memberSince,
  roleLabel,
  usePasswordChange,
  useProfile,
} from '@/app/shared/profile';
import { ThemePicker } from '@/app/theme/ThemePicker';
import { useThemePreference } from '@/app/theme/useThemePreference';

function Detail({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div className="min-w-0 border-b border-dashed border-line py-3 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0">
      <dt className="text-xs font-semibold tracking-wide text-muted uppercase">
        {label}
      </dt>
      <dd className="mt-1 truncate text-sm font-medium text-ink">
        {value || <span className="text-muted italic">Sin registrar</span>}
      </dd>
    </div>
  );
}

function ContactRow({
  icon: Icon,
  label,
  value,
  wide = false,
}: {
  icon: LucideIcon;
  label: string;
  value?: string | null;
  wide?: boolean;
}) {
  return (
    <li
      className={`flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-muted ${wide ? 'sm:col-span-2' : ''}`}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted">{label}</span>
        <span className="block truncate text-sm font-semibold text-ink">
          {value || (
            <span className="font-normal text-muted italic">Sin registrar</span>
          )}
        </span>
      </span>
    </li>
  );
}

function SectionTitle({
  icon: Icon,
  id,
  children,
}: {
  icon: LucideIcon;
  id: string;
  children: ReactNode;
}) {
  return (
    <h2 id={id} className="flex items-center gap-2 font-display text-xl">
      <Icon aria-hidden="true" className="size-5 text-brand" />
      {children}
    </h2>
  );
}

/**
 * Mi perfil en Compras: página completa con portada, datos de la persona,
 * contacto laboral, preferencias y cambio de contraseña.
 */
export function ProfilePage() {
  const session = useSessionStore((state) => state.sessions.PURCHASES);
  const profile = useProfile(session?.claims.sub);
  const { theme, changeTheme, saveFailed } = useThemePreference();
  const [changingPassword, setChangingPassword] = useState(false);
  const password = usePasswordChange();
  const data = profile.data;
  const since = memberSince(data?.createdAt);
  const accountRole = session ? roleLabel(session.claims.role) : 'Compras';

  return (
    <div className="grid gap-6">
      <section
        aria-labelledby="profile-title"
        className="purchase-paper overflow-hidden"
      >
        <div className="relative h-36 overflow-hidden bg-[linear-gradient(120deg,#202741,#4b3a8f_45%,#7f6bd1)] sm:h-44">
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.07)_0_2px,transparent_2px_18px)]"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-20 -left-10 size-72 rounded-full bg-violet-300/25 blur-3xl"
          />
          <p className="absolute top-5 right-6 font-display text-sm text-white/70 italic">
            Centro de compras
          </p>
        </div>
        <div className="relative px-5 pb-6 sm:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
            <span className="-mt-12 grid size-24 shrink-0 place-items-center rounded-full bg-brand font-display text-3xl text-on-brand shadow-xl ring-4 ring-surface sm:-mt-14 sm:size-28 sm:text-4xl">
              {initialsOf(data, accountRole)}
            </span>
            <div className="min-w-0 sm:pt-5">
              <p className="purchase-eyebrow">Mi perfil</p>
              <h1
                id="profile-title"
                className="mt-1 font-display text-3xl leading-tight text-ink sm:text-4xl"
              >
                {data?.fullName ?? 'Mi perfil'}
              </h1>
              <p className="mt-1 text-sm text-muted">
                {data?.jobTitle ?? 'Compras TechDistribution'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  {accountRole}
                </span>
                {data?.employeeNumber && (
                  <span className="rounded-full border border-line px-3 py-1 font-mono text-xs font-semibold">
                    N.º {data.employeeNumber}
                  </span>
                )}
                {since && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-muted">
                    <CalendarDays aria-hidden="true" className="size-3.5" />
                    Desde {since}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {profile.isPending && (
        <p role="status" className="text-sm text-muted">
          Cargando perfil…
        </p>
      )}
      {profile.error && <ApiErrorPanel error={profile.error} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="grid gap-6">
          <section
            aria-labelledby="profile-person"
            className="purchase-panel sm:p-6"
          >
            <SectionTitle icon={UserRound} id="profile-person">
              Información personal
            </SectionTitle>
            <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
              <Detail label="Nombre(s)" value={data?.givenNames} />
              <Detail label="Primer apellido" value={data?.firstSurname} />
              <Detail label="Segundo apellido" value={data?.secondSurname} />
              <Detail label="Puesto o área" value={data?.jobTitle} />
            </dl>
          </section>

          <section
            aria-labelledby="profile-contact"
            className="purchase-panel sm:p-6"
          >
            <SectionTitle icon={Mail} id="profile-contact">
              Contacto laboral
            </SectionTitle>
            <ul className="mt-3 grid gap-1 sm:grid-cols-2">
              <ContactRow
                icon={Mail}
                label="Correo"
                value={data?.email ?? session?.claims.email}
                wide
              />
              <ContactRow
                icon={Phone}
                label="Teléfono o extensión"
                value={data?.phone}
              />
              <ContactRow
                icon={Hash}
                label="Número de empleado"
                value={data?.employeeNumber}
              />
            </ul>
            <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-xs text-muted">
              Estos datos los mantiene un administrador. Si algo no es correcto,
              pídele que lo actualice.
            </p>
          </section>
        </div>

        <div className="grid gap-6">
          <section
            aria-labelledby="profile-preferences"
            className="purchase-panel sm:p-6"
          >
            <SectionTitle icon={Palette} id="profile-preferences">
              Preferencias
            </SectionTitle>
            <div className="mt-4">
              <ThemePicker
                value={theme}
                onChange={changeTheme}
                saveFailed={saveFailed}
              />
            </div>
          </section>

          <section
            aria-labelledby="profile-security"
            className="purchase-panel sm:p-6"
          >
            <SectionTitle icon={KeyRound} id="profile-security">
              Seguridad
            </SectionTitle>
            {!changingPassword ? (
              <div className="mt-3 grid gap-4">
                <p className="text-sm text-muted">
                  Tu contraseña es la misma en todas las aplicaciones de
                  TechDistribution.
                </p>
                <button
                  type="button"
                  className="purchase-secondary justify-self-start"
                  onClick={() => setChangingPassword(true)}
                >
                  <KeyRound aria-hidden="true" />
                  Cambiar contraseña
                </button>
              </div>
            ) : (
              <form
                className="mt-4 grid gap-4"
                onSubmit={(event) => void password.submit(event)}
              >
                <p className="rounded-xl bg-surface-muted p-3 text-sm text-muted">
                  Después del cambio deberás iniciar sesión nuevamente.
                </p>
                <label className="grid gap-2 text-sm font-semibold">
                  Contraseña actual
                  <input
                    autoFocus
                    className="purchase-field"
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
                <label className="grid gap-2 text-sm font-semibold">
                  Nueva contraseña
                  <input
                    className="purchase-field"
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
                <label className="grid gap-2 text-sm font-semibold">
                  Confirmar nueva contraseña
                  <input
                    className="purchase-field"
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
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    className="purchase-secondary"
                    disabled={password.pending}
                    onClick={() => {
                      password.reset();
                      setChangingPassword(false);
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="purchase-primary"
                    disabled={password.pending}
                  >
                    {password.pending ? 'Guardando…' : 'Guardar contraseña'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
