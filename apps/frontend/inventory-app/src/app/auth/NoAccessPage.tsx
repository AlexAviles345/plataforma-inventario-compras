import { Link, Navigate } from 'react-router-dom';

import { getValidSessions, useSessionStore } from '@/app/session/store';

export function NoAccessPage() {
  const sessions = useSessionStore((state) => state.sessions);
  const validSessions = getValidSessions();
  if (validSessions.length === 0) return <Navigate to="/login" replace />;
  if (validSessions.some((session) => session.claims.system === 'INVENTORY')) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <section className="max-w-lg rounded-xl border border-line bg-surface p-8 text-center">
        <p className="text-sm font-semibold text-brand">Sesión activa</p>
        <h1 className="mt-3 text-3xl font-semibold">
          No tienes acceso a Inventario
        </h1>
        <p className="mt-4 text-muted">
          Tu cuenta no tiene una asignación activa para este sistema.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <a
            href="/"
            className="rounded-md bg-brand px-4 py-2 font-semibold text-on-brand"
          >
            Ir a la consola
          </a>
          {sessions.PURCHASES && (
            <a
              href="/compras/"
              className="rounded-md border border-line px-4 py-2"
            >
              Ir a Compras
            </a>
          )}
          <Link to="/login" className="rounded-md border border-line px-4 py-2">
            Usar otra cuenta
          </Link>
        </div>
      </section>
    </main>
  );
}
