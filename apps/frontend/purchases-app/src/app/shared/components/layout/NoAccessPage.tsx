import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, ShieldX } from 'lucide-react';

import { getValidSessions } from '@shared/stores/auth-session.store';
import { useLightTheme } from '@shared/stores/theme.store';

export function NoAccessPage() {
  // Las pantallas de acceso siempre se ven en el tema claro.
  useLightTheme();
  const validSessions = getValidSessions();
  if (validSessions.length === 0) return <Navigate to="/login" replace />;
  if (validSessions.some((session) => session.claims.system === 'PURCHASES')) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <section className="w-full max-w-lg rounded-2xl border border-line bg-surface p-7 text-center shadow-2xl shadow-brand/10 sm:p-10">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand">
          <ShieldX aria-hidden="true" className="size-8" />
        </span>
        <p className="mt-5 text-sm font-semibold text-brand">
          Acceso restringido
        </p>
        <h1 className="mt-3 text-3xl font-semibold">
          No tienes acceso a Compras
        </h1>
        <p className="mt-4 text-muted">
          Tu cuenta no tiene una asignación activa para este sistema.
        </p>
        <p className="mt-2 text-sm text-muted">
          Solicita acceso a un administrador de Compras o inicia sesión con otra
          cuenta.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/login" className="purchase-primary">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Usar otra cuenta
          </Link>
        </div>
      </section>
    </main>
  );
}
