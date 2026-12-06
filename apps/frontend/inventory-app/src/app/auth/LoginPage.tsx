import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, LoaderCircle, LockKeyhole, Boxes } from 'lucide-react';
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
  const accessError = useSessionStore((state) => state.accessError);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = form.handleSubmit(async ({ email, password }) => {
    setError(undefined);
    try {
      const response = await loginSession(email.trim(), password);
      installBundle(
        response.accessToken,
        response.tokens?.map((entry) => entry.accessToken),
      );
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
    <main className="grid min-h-screen bg-slate-950 text-slate-100 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="hidden border-r border-slate-800 p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3 font-semibold">
          <span className="grid size-10 place-items-center rounded-xl bg-cyan-400 text-slate-950">
            TD
          </span>
          TechDistribution
        </div>
        <div>
          <p className="text-sm font-semibold tracking-[0.24em] text-cyan-300 uppercase">
            Operación de inventario
          </p>
          <h1 className="mt-4 max-w-xl text-5xl font-semibold tracking-tight">
            Tu almacén, bajo control.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-slate-300">
            Accede con una cuenta asignada al sistema de Inventario.
          </p>
        </div>
        <p className="text-xs text-slate-500">Plataforma interna</p>
      </section>

      <section className="grid place-items-center p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
          <div className="mb-6 grid size-12 place-items-center rounded-2xl bg-cyan-400 text-slate-950">
            <Boxes aria-hidden="true" />
          </div>
          <h2 className="text-3xl font-semibold">Inicia sesión</h2>
          <p className="mt-2 text-sm text-slate-400">
            Ingresa tus credenciales para acceder a Inventario.
          </p>

          <form className="mt-8 space-y-5" onSubmit={submit} noValidate>
            <label className="grid gap-2 text-sm font-medium" htmlFor="email">
              Correo electrónico
              <input
                id="email"
                type="email"
                autoComplete="username"
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400"
                aria-invalid={Boolean(form.formState.errors.email)}
                {...form.register('email')}
              />
              {form.formState.errors.email && (
                <span className="text-red-300">
                  {form.formState.errors.email.message}
                </span>
              )}
            </label>
            <label
              className="grid gap-2 text-sm font-medium"
              htmlFor="password"
            >
              Contraseña
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400"
                aria-invalid={Boolean(form.formState.errors.password)}
                {...form.register('password')}
              />
              {form.formState.errors.password && (
                <span className="text-red-300">
                  {form.formState.errors.password.message}
                </span>
              )}
            </label>

            {(error || accessError) && (
              <div
                role="alert"
                className="rounded-xl border border-red-400/30 bg-red-950/30 px-4 py-3 text-sm text-red-200"
              >
                {error || accessError}
              </div>
            )}

            <button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 py-3 font-semibold text-slate-950 disabled:opacity-60"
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
