import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRight,
  Boxes,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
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
  const accessError = useSessionStore((state) => state.accessError);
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
    <main className="grid min-h-screen bg-canvas text-ink lg:grid-cols-[0.9fr_1.1fr]">
      <section className="warehouse-login hidden p-12 lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div className="flex items-center gap-3 font-semibold">
          <span className="grid size-11 place-items-center rounded-md border border-white/30 text-on-brand">
            <Boxes aria-hidden="true" />
          </span>
          TechDistribution
        </div>
        <div>
          <p className="text-xs font-bold tracking-[0.24em] text-amber-200 uppercase">
            Operación de inventario
          </p>
          <h1 className="mt-5 max-w-xl text-5xl leading-tight font-bold tracking-tight xl:text-6xl">
            Tu almacén, bajo control.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-on-brand/80">
            Accede con una cuenta asignada al sistema de Inventario.
          </p>
          <div className="mt-12 grid gap-5 border-t border-white/20 pt-8">
            {[
              'Catálogo de productos',
              'Existencias auditadas',
              'Conteo, entradas y salidas',
            ].map((label, index) => (
              <p key={label} className="flex items-center gap-4 text-sm">
                <span className="font-mono text-amber-200">0{index + 1}</span>
                {label}
              </p>
            ))}
          </div>
        </div>
        <p className="text-xs tracking-widest text-on-brand/60 uppercase">
          TechDistribution / Almacén
        </p>
      </section>

      <section className="grid place-items-center p-6">
        <div className="w-full max-w-md rounded-lg border border-line border-t-4 border-t-brand bg-surface p-7 shadow-sm sm:p-9">
          <div className="mb-5 flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-md bg-brand-soft text-brand">
              <Boxes aria-hidden="true" />
            </div>
            <span className="warehouse-eyebrow">Inventario</span>
          </div>
          <h2 className="text-3xl font-semibold">Inicia sesión</h2>
          <p className="mt-2 text-sm text-muted">
            Ingresa tus credenciales para acceder a Inventario.
          </p>

          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <label className="grid gap-2 text-sm font-medium" htmlFor="email">
              Correo electrónico
              <input
                id="email"
                type="email"
                autoComplete="username"
                className="rounded-md border border-line bg-canvas px-4 py-3 outline-none focus:border-brand"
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
                  className="w-full rounded-md border border-line bg-canvas py-3 pr-12 pl-4 outline-none focus:border-brand"
                  aria-invalid={Boolean(form.formState.errors.password)}
                  {...form.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-md text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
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

            {(error || accessError) && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error || accessError}
              </div>
            )}

            <button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-3 font-semibold text-on-brand disabled:opacity-60"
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
