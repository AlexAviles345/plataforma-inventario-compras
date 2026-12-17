import { useState } from 'react';
import {
  Boxes,
  LayoutDashboard,
  LogOut,
  Package,
  PackagePlus,
  ScanLine,
  ScrollText,
  Search,
  TriangleAlert,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { NotificationBell } from '@shared/notifications/NotificationBell';
import { logoutSession } from '@shared/services/auth-session.service';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { AccountMenu } from '@shared/components/layout/AccountMenu';
import { filtersState } from '@shared/hooks/useHistoryParams';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Activa solo con la ruta exacta (por defecto). */
  end?: boolean;
}

const navigation: NavItem[] = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard },
  { to: '/productos', label: 'Catálogo', icon: Package },
  { to: '/productos/nuevo', label: 'Alta de producto', icon: PackagePlus },
  { to: '/reabastecer', label: 'Por reabastecer', icon: TriangleAlert },
];
const adminNavigation: NavItem[] = [
  { to: '/usuarios', label: 'Usuarios', icon: UsersRound },
  // Sin coincidencia exacta: sigue activa en la pantalla de una operación.
  { to: '/bitacora', label: 'Bitácora', icon: ScrollText, end: false },
];

export function OperationalLayout() {
  const clear = useSessionStore((state) => state.clear);
  const isAdmin = useSessionStore(
    (state) => state.sessions.INVENTORY?.claims.role === 'ADMIN',
  );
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

      <header className="warehouse-header sticky top-0 z-50">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6">
          <NavLink
            to="/"
            aria-label="TechDistribution Inventario"
            className="flex min-w-0 items-center gap-3"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-on-brand shadow-sm ring-1 ring-brand-strong/10">
              <Boxes aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-lg font-bold tracking-tight">
                Inventario<span className="text-accent">.</span>
              </span>
              <span className="block truncate text-[11px] font-medium tracking-wide text-muted">
                TechDistribution · Almacén
              </span>
            </span>
          </NavLink>

          <div className="ml-auto flex items-center gap-2">
            <NotificationBell />
            <AccountMenu />
            <button
              className="warehouse-icon-button"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={() => setOpen(true)}
            >
              <LogOut className="size-4.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="border-t border-line bg-surface/80 px-4 sm:px-8">
          <div className="mx-auto grid max-w-6xl items-center gap-2 py-2.5 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <nav
              aria-label="Navegación de Inventario"
              className="flex min-w-0 snap-x gap-1 overflow-x-auto pb-1 xl:pb-0"
            >
              {[...navigation, ...(isAdmin ? adminNavigation : [])].map(
                ({ to, label, icon: Icon, end = true }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `warehouse-tab snap-start ${isActive ? 'warehouse-tab-active' : ''}`
                    }
                  >
                    <Icon aria-hidden="true" className="size-4" />
                    {label}
                  </NavLink>
                ),
              )}
            </nav>

            <form
              role="search"
              className="flex min-w-0 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                // La búsqueda viaja en el estado de navegación, no en la URL.
                navigate('/productos', {
                  state: filtersState({ search: search.trim() }),
                });
              }}
            >
              <label htmlFor="global-search" className="sr-only">
                Buscar en catálogo
              </label>
              <div className="relative min-w-0 flex-1">
                <ScanLine
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                />
                <input
                  id="global-search"
                  type="search"
                  className="field bg-canvas/70 pl-9"
                  placeholder="SKU o nombre"
                  maxLength={200}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <button type="submit" className="primary" aria-label="Buscar">
                <Search aria-hidden="true" />
                <span className="hidden sm:inline">Buscar</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl p-4 sm:p-6 lg:py-8"
      >
        <Outlet />
      </main>

      <AccessibleDialog
        open={open}
        labelledBy="logout-title"
        describedBy="logout-description"
        onClose={() => setOpen(false)}
        closeDisabled={pending}
        className="panel w-full max-w-md shadow-2xl"
      >
        <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
          <LogOut aria-hidden="true" className="size-4.5" />
        </div>
        <h2 id="logout-title" className="mt-4">
          ¿Cerrar sesión?
        </h2>
        <p id="logout-description" className="mt-3 text-muted">
          Se cerrará únicamente tu sesión de Inventario en este dispositivo.
        </p>
        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-danger-soft p-3 text-danger"
          >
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
