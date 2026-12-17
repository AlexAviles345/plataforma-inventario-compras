import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { loginSession } from '@shared/services/auth-session.service';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { returnState } from '@shared/hooks/useHistoryParams';
import { useLightTheme } from '@shared/stores/theme.store';

const loginSchema = z.object({
  email: z.email('Ingresa un correo electrónico válido'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
type LoginValues = z.infer<typeof loginSchema>;

function safeReturnPath(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/';
}

function BrandMark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span
      className={`grid size-10 shrink-0 place-items-center rounded-xl shadow-sm ${
        inverted
          ? 'border border-white/25 bg-white/10 text-on-brand'
          : 'bg-brand text-on-brand'
      }`}
    >
      <Boxes aria-hidden="true" className="size-5" />
    </span>
  );
}

export function LoginPage() {
  // Las pantallas de acceso siempre se ven en el tema claro.
  useLightTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const installBundle = useSessionStore((state) => state.installBundle);
  const accessError = useSessionStore((state) => state.accessError);
  const [error, setError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const alert = error || accessError;

  const submit = form.handleSubmit(async ({ email, password }) => {
    setError(undefined);
    try {
      const response = await loginSession(email.trim(), password);
      installBundle(response.accessToken);
      navigate(safeReturnPath(searchParams.get('returnTo')), {
        replace: true,
        state: returnState(location.state),
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'No fue posible iniciar sesión. Intenta nuevamente.',
      );
    }
  });

  const trackCapsLock = (event: KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(event.getModifierState('CapsLock'));

  const passwordHints = [
    errors.password ? 'password-error' : undefined,
    capsLock ? 'password-caps' : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="grid min-h-dvh border-t-4 border-brand bg-surface text-ink lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:border-t-0">
      <section className="warehouse-login hidden lg:flex lg:flex-col lg:justify-between lg:p-10 xl:px-14">
        <div className="flex items-center gap-3">
          <BrandMark inverted />
          <span>
            <span className="block text-lg leading-none font-bold tracking-tight">
              Inventario<span className="text-amber-300">.</span>
            </span>
            <span className="mt-1 block text-[11px] font-medium tracking-wide text-on-brand/60">
              TechDistribution · Almacén
            </span>
          </span>
        </div>

        <div>
          <p className="text-xs font-bold tracking-[0.2em] text-amber-200 uppercase">
            Operación de inventario
          </p>
          <h1 className="mt-4 max-w-md text-3xl leading-tight font-bold tracking-tight xl:text-4xl">
            Tu almacén, bajo control.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-on-brand/75 xl:text-base xl:leading-7">
            Consulta el catálogo, registra entradas y salidas, y conserva la
            auditoría de cada ajuste.
          </p>
          <ol className="mt-8 grid max-w-sm border-t border-white/15 text-sm">
            {[
              'Catálogo de productos',
              'Existencias auditadas',
              'Entradas y salidas',
            ].map((label, index) => (
              <li
                key={label}
                className="flex items-center gap-4 border-b border-white/15 py-2.5"
              >
                <span className="font-mono text-xs text-amber-200">
                  0{index + 1}
                </span>
                <span className="font-medium">{label}</span>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-[11px] tracking-[0.16em] text-on-brand/45 uppercase">
            TechDistribution / Almacén
          </p>
        </div>
      </section>

      <section className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24">
        <div className="mb-10 flex items-center gap-3 lg:hidden">
          <BrandMark />
          <span>
            <span className="block text-lg leading-none font-bold tracking-tight">
              Inventario<span className="text-accent">.</span>
            </span>
            <span className="mt-1 block text-[11px] font-medium tracking-wide text-muted">
              TechDistribution · Almacén
            </span>
          </span>
        </div>

        <div className="w-full max-w-sm">
          <p className="inline-flex border-l-4 border-accent bg-surface-muted py-1 pr-2.5 pl-2 font-mono text-[11px] font-semibold tracking-[0.14em] text-brand-strong uppercase">
            Acceso · Almacén
          </p>
          <h2 className="mt-5 text-3xl font-bold tracking-tight">
            Inicia sesión
          </h2>
          <p className="mt-2 text-sm text-muted">
            Ingresa tu correo y contraseña para continuar.
          </p>

          <form className="mt-6 grid gap-5" onSubmit={submit} noValidate>
            <div className="grid gap-2 text-sm font-medium">
              <label htmlFor="email">Correo electrónico</label>
              <div className="relative">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                />
                <input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="nombre@empresa.com"
                  className="field rounded-md pl-9"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  {...form.register('email')}
                />
              </div>
              {errors.email && (
                <span id="email-error" className="text-xs text-danger">
                  {errors.email.message}
                </span>
              )}
            </div>

            <div className="grid gap-2 text-sm font-medium">
              <label htmlFor="password">Contraseña</label>
              <div className="relative">
                <LockKeyhole
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="field rounded-md pr-11 pl-9"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={passwordHints || undefined}
                  onKeyDown={trackCapsLock}
                  onKeyUp={trackCapsLock}
                  {...form.register('password', {
                    onBlur: () => setCapsLock(false),
                  })}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-md text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
                  aria-label={
                    showPassword ? 'Ocultar contraseña' : 'Ver contraseña'
                  }
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <span id="password-error" className="text-xs text-danger">
                  {errors.password.message}
                </span>
              )}
              {capsLock && (
                <span
                  id="password-caps"
                  className="text-xs font-normal text-warning"
                >
                  Bloq Mayús está activado.
                </span>
              )}
            </div>

            {alert && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5 text-sm text-danger"
              >
                <AlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{alert}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="primary mt-1 w-full rounded-md"
            >
              {isSubmitting && (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              )}
              {isSubmitting ? 'Validando…' : 'Continuar'}
              {!isSubmitting && <ArrowRight aria-hidden="true" />}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
