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
    <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-slate-100">
      <section className="max-w-lg rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center">
        <p className="text-sm font-semibold text-cyan-300">Sesión activa</p>
        <h1 className="mt-3 text-3xl font-semibold">
          No tienes acceso a Inventario
        </h1>
        <p className="mt-4 text-slate-300">
          Tu cuenta no tiene una asignación activa para este sistema.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <a
            href="/"
            className="rounded-xl bg-slate-100 px-4 py-2 font-semibold text-slate-950"
          >
            Ir a la consola
          </a>
          {sessions.PURCHASES && (
            <a
              href="/compras/"
              className="rounded-xl border border-slate-700 px-4 py-2"
            >
              Ir a Compras
            </a>
          )}
          <Link
            to="/login"
            className="rounded-xl border border-slate-700 px-4 py-2"
          >
            Usar otra cuenta
          </Link>
        </div>
      </section>
    </main>
  );
}
