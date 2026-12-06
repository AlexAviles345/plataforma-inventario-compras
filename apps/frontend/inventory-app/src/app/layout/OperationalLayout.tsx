import { useState } from 'react';
import {
  Boxes,
  LogOut,
  ScanLine,
  LayoutDashboard,
  Package,
  PackagePlus,
  TriangleAlert,
} from 'lucide-react';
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
    <div className="min-h-screen bg-canvas text-ink">
      <a href="#main-content" className="skip-link">
        Saltar al contenido
      </a>
      <header className="warehouse-header px-4 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 py-5">
          <NavLink
            to="/"
            aria-label="TechDistribution Inventario"
            className="flex items-center gap-3"
          >
            <span className="grid size-11 place-items-center rounded-md bg-brand text-on-brand">
              <Boxes aria-hidden="true" className="size-6" />
            </span>
            <span>
              <span className="block text-lg font-bold tracking-tight">
                Inventario<span className="text-amber-600">.</span>
              </span>
              <span className="block text-xs text-muted">
                TechDistribution · Almacén
              </span>
            </span>
          </NavLink>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="hidden max-w-56 truncate text-muted md:block">
              {sessions.INVENTORY?.claims.email}
            </span>
            {Object.values(sessions).some((s) => s.claims.role === 'ADMIN') && (
              <a href="/">Consola</a>
            )}
            {sessions.PURCHASES && <a href="/compras/">Compras</a>}
            <button
              className="secondary"
              aria-label="Cerrar sesión"
              onClick={() => setOpen(true)}
            >
              <LogOut className="size-4" aria-hidden="true" />{' '}
              <span className="hidden sm:inline">Cerrar sesión</span>
            </button>
          </div>
        </div>
        <div className="mx-auto grid max-w-7xl items-end gap-4 pb-3 lg:grid-cols-[1fr_25rem]">
          <form
            role="search"
            className="order-1 flex gap-2 lg:order-2"
            onSubmit={(event) => {
              event.preventDefault();
              navigate(
                `/productos?search=${encodeURIComponent(search.trim())}`,
              );
            }}
          >
            <label htmlFor="global-search" className="sr-only">
              Buscar en catálogo
            </label>
            <div className="relative min-w-0 flex-1">
              <ScanLine
                aria-hidden="true"
                className="pointer-events-none absolute top-3.5 left-3 size-5 text-muted"
              />
              <input
                id="global-search"
                type="search"
                className="field min-w-0 bg-canvas pl-11"
                placeholder="Buscar por SKU o nombre"
                maxLength={200}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <button type="submit" className="primary">
              Buscar
            </button>
          </form>
          <nav
            aria-label="Navegación de Inventario"
            className="order-2 flex flex-wrap gap-1 lg:order-1"
          >
            {[
              { to: '/', label: 'Resumen', icon: LayoutDashboard },
              { to: '/productos', label: 'Catálogo', icon: Package },
              {
                to: '/productos/nuevo',
                label: 'Alta de producto',
                icon: PackagePlus,
              },
              {
                to: '/reabastecer',
                label: 'Por reabastecer',
                icon: TriangleAlert,
              },
            ].map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end
                className={({ isActive }) =>
                  `warehouse-tab ${isActive ? 'warehouse-tab-active' : ''}`
                }
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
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
        <p className="mt-3 text-muted">
          Se cerrará tu sesión en todas las aplicaciones de TechDistribution.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-red-800">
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
