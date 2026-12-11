import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  ShoppingCart,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { loginSession } from '@/app/session/service';
import { useSessionStore } from '@/app/session/store';

const loginSchema = z.object({
  email: z.email('Ingresa un correo electrónico válido'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
type LoginValues = z.infer<typeof loginSchema>;

function safeReturnPath(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/';
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const installBundle = useSessionStore((state) => state.installBundle);
  const [error, setError] = useState<string>();
  const [showPassword, setShowPassword] = useState(false);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = form.handleSubmit(async ({ email, password }) => {
    setError(undefined);
    try {
      const response = await loginSession(email.trim(), password);
      installBundle(response.accessToken);
      navigate(safeReturnPath(searchParams.get('returnTo')), { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'No fue posible iniciar sesión. Intenta nuevamente.',
      );
    }
  });

  return (
    <main className="purchase-login grid min-h-screen text-ink lg:grid-cols-[1fr_0.9fr] lg:gap-8 lg:px-12 xl:px-24">
      <section className="hidden p-10 lg:flex lg:flex-col lg:justify-between xl:py-16">
        <div className="flex items-center gap-3 font-semibold">
          <span className="grid size-12 place-items-center rounded-lg bg-masthead font-display text-2xl text-on-brand">
            td.
          </span>
          TechDistribution
        </div>
        <div>
          <p className="purchase-eyebrow">Gestión de compras</p>
          <h1 className="mt-5 max-w-xl text-5xl leading-tight tracking-tight xl:text-6xl">
            Órdenes y proveedores, en un solo lugar.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-muted">
            Accede con una cuenta asignada al sistema de Compras.
          </p>
          <div className="mt-10 grid max-w-xl grid-cols-3 gap-4 border-t border-line pt-6">
            {['Prepara', 'Revisa', 'Envía'].map((label, index) => (
              <div key={label}>
                <p className="text-xs font-medium text-brand">0{index + 1}</p>
                <p className="mt-2 font-display text-xl">{label}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs tracking-widest text-muted uppercase">
          TechDistribution / Compras
        </p>
      </section>

      <section className="grid place-items-center p-6">
        <div className="purchase-login-card w-full max-w-md rounded-2xl border border-line border-t-4 border-t-brand bg-surface p-7 sm:p-9">
          <div className="mb-6 flex items-center gap-3">
            <div className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand">
              <ShoppingCart aria-hidden="true" />
            </div>
            <span className="purchase-eyebrow">Compras</span>
          </div>
          <h2 className="text-3xl">Inicia sesión</h2>
          <p className="mt-2 text-sm text-muted">
            Ingresa tus credenciales para acceder a Compras.
          </p>

          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <label className="grid gap-2 text-sm font-medium" htmlFor="email">
              Correo electrónico
              <input
                id="email"
                type="email"
                autoComplete="username"
                className="rounded-lg border border-line bg-canvas px-4 py-3 outline-none focus:border-brand"
                aria-invalid={Boolean(form.formState.errors.email)}
                {...form.register('email')}
              />
              {form.formState.errors.email && (
                <span className="text-red-800">
                  {form.formState.errors.email.message}
                </span>
              )}
            </label>
            <div className="grid gap-2 text-sm font-medium">
              <label htmlFor="password">Contraseña</label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-line bg-canvas py-3 pr-12 pl-4 outline-none focus:border-brand"
                  aria-invalid={Boolean(form.formState.errors.password)}
                  {...form.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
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
              {form.formState.errors.password && (
                <span className="text-red-800">
                  {form.formState.errors.password.message}
                </span>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-60"
            >
              {form.formState.isSubmitting ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <LockKeyhole aria-hidden="true" />
              )}
              {form.formState.isSubmitting ? 'Validando…' : 'Continuar'}
              {!form.formState.isSubmitting && (
                <ArrowRight className="size-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
