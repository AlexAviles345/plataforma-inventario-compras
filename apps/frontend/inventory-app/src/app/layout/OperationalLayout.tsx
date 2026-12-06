import { useState } from 'react';
import { Boxes, LogOut } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { logoutSession } from '@/app/session/service';
import { useSessionStore } from '@/app/session/store';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';

export function OperationalLayout() {
  const sessions = useSessionStore((state) => state.sessions);
  const clear = useSessionStore((state) => state.clear);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  async function logout() {
    setPending(true);
    setError('');
    try {
      await logoutSession();
      clear();
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'No fue posible cerrar sesión',
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <a href="#main-content" className="skip-link">
        Saltar al contenido
      </a>
      <header className="border-b border-slate-800 p-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <NavLink to="/" className="flex items-center gap-3 font-semibold">
            <Boxes aria-hidden="true" className="text-cyan-300" />{' '}
            TechDistribution Inventario
          </NavLink>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="max-w-56 truncate">
              {sessions.INVENTORY?.claims.email}
            </span>
            {Object.values(sessions).some((s) => s.claims.role === 'ADMIN') && (
              <a href="/">Consola</a>
            )}
            {sessions.PURCHASES && <a href="/compras/">Compras</a>}
            <button className="secondary" onClick={() => setOpen(true)}>
              <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
        </div>
        <form
          role="search"
          className="mx-auto mt-4 flex max-w-7xl gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            navigate(`/productos?search=${encodeURIComponent(search.trim())}`);
          }}
        >
          <label htmlFor="global-search" className="sr-only">
            Buscar en catálogo
          </label>
          <input
            id="global-search"
            type="search"
            className="field min-w-0"
            placeholder="Buscar por SKU o nombre"
            maxLength={200}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <button type="submit" className="secondary">
            Buscar
          </button>
        </form>
        <nav
          aria-label="Navegación de Inventario"
          className="mx-auto mt-4 flex max-w-7xl flex-wrap gap-2"
        >
          {[
            ['/', 'Resumen'],
            ['/productos', 'Catálogo'],
            ['/productos/nuevo', 'Alta de producto'],
            ['/reabastecer', 'Por reabastecer'],
          ].map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `rounded-xl px-4 py-3 text-sm ${isActive ? 'bg-cyan-300 text-slate-950' : 'bg-slate-900 text-slate-300'}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl p-4 sm:p-8"
      >
        <Outlet />
      </main>
      <AccessibleDialog
        open={open}
        labelledBy="logout-title"
        onClose={() => setOpen(false)}
        closeDisabled={pending}
        className="panel w-full max-w-md"
      >
        <h2 id="logout-title">¿Cerrar sesión?</h2>
        <p className="mt-3 text-slate-300">
          Se cerrará tu sesión en todas las aplicaciones de TechDistribution.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-red-300">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            data-autofocus
            className="secondary"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancelar
          </button>
          <button
            className="primary"
            disabled={pending}
            onClick={() => void logout()}
          >
            {pending ? 'Cerrando…' : 'Cerrar sesión'}
          </button>
        </div>
      </AccessibleDialog>
    </div>
  );
}
