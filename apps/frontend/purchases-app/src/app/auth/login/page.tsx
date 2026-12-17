import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  ClipboardPen,
  Eye,
  EyeOff,
  LoaderCircle,
  ListChecks,
  LockKeyhole,
  Mail,
  Send,
  ShoppingBag,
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

const ORDER_STEPS = [
  { label: 'Prepara', icon: ClipboardPen },
  { label: 'Revisa', icon: ListChecks },
  { label: 'Envía', icon: Send },
];

function BrandMark() {
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-on-brand shadow-lg shadow-brand/25">
      <ShoppingBag aria-hidden="true" className="size-5" />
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
  const [error, setError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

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
    <main className="grid min-h-dvh text-ink lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)]">
      <section className="purchase-login-panel hidden text-white lg:flex lg:flex-col lg:justify-between lg:p-10 xl:px-14">
        <div className="flex items-center gap-3">
          <BrandMark />
          <span>
            <span className="block font-display text-xl leading-none">
              Compras
            </span>
            <span className="mt-1 block text-[10px] font-semibold tracking-[0.18em] text-white/55 uppercase">
              TechDistribution
            </span>
          </span>
        </div>

        <div className="py-8">
          <p className="text-xs font-semibold tracking-[0.2em] text-violet-200 uppercase">
            Gestión de compras
          </p>
          <h1 className="mt-4 max-w-md text-3xl leading-tight text-white xl:text-4xl">
            Órdenes y proveedores, en un solo lugar.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-white/65 xl:text-base xl:leading-7">
            Prepara borradores, revisa importes y envía órdenes con el historial
            de cada cambio.
          </p>
          <ol className="mt-9 -ml-3 flex max-w-sm items-start">
            {ORDER_STEPS.map(({ label, icon: Icon }, index) => (
              <li
                key={label}
                className="flex flex-1 items-start last:flex-none"
              >
                <span className="flex w-16 flex-col items-center gap-2">
                  <span
                    className={`grid size-10 place-items-center rounded-full border ${
                      index === 0
                        ? 'border-violet-300/50 bg-brand text-white shadow-lg ring-4 shadow-brand/40 ring-brand/20'
                        : 'border-white/20 bg-white/6 text-violet-100'
                    }`}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <span className="font-display text-base text-white">
                    {label}
                  </span>
                </span>
                {index < ORDER_STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="mt-5 h-px flex-1 bg-gradient-to-r from-violet-300/60 to-white/15"
                  />
                )}
              </li>
            ))}
          </ol>
        </div>

        <p className="text-[11px] tracking-[0.16em] text-white/40 uppercase">
          TechDistribution / Compras
        </p>
      </section>

      <section className="purchase-login flex flex-col items-center justify-center gap-6 px-5 py-8 sm:px-8">
        <div className="flex items-center gap-3 lg:hidden">
          <BrandMark />
          <span>
            <span className="block font-display text-xl leading-none">
              Compras
            </span>
            <span className="mt-1 block text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
              TechDistribution
            </span>
          </span>
        </div>

        <div className="purchase-login-card w-full max-w-[26rem] rounded-2xl border border-line bg-surface p-6 sm:p-7">
          <h2 className="text-2xl">Inicia sesión</h2>
          <p className="mt-1.5 text-sm text-muted">
            Ingresa tu correo y contraseña para continuar.
          </p>

          <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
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
                  className="purchase-field pl-9"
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
                  className="purchase-field pr-11 pl-9"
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
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-lg text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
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

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5 text-sm text-danger"
              >
                <AlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="purchase-primary mt-1 w-full"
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
