import { LayoutDashboard, LogOut, Menu, ShoppingCart, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { logoutSession } from '@/app/session/service';
import { useSessionStore } from '@/app/session/store';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';

const navigation = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: '/ordenes', label: 'Órdenes', icon: ShoppingCart, end: false },
];

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Navegación principal" className="grid gap-1 px-3 py-4">
      {navigation.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition ${
              isActive
                ? 'bg-brand text-on-brand shadow-sm'
                : 'text-white/70 hover:bg-white/10 hover:text-white'
            }`
          }
        >
          <Icon className="size-5" aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function SignOutDialog({
  open,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  pending: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  return (
    <AccessibleDialog
      open={open}
      labelledBy="signout-title"
      describedBy="signout-description"
      onClose={onCancel}
      closeDisabled={pending}
      className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-2xl"
    >
      <h2 id="signout-title" className="text-xl font-semibold">
        ¿Cerrar sesión?
      </h2>
      <p id="signout-description" className="mt-2 text-sm leading-6 text-muted">
        Se cerrará tu sesión en las aplicaciones de TechDistribution abiertas.
      </p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-800">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          data-autofocus
          disabled={pending}
          onClick={onCancel}
          className="rounded-lg border border-line px-4 py-2 text-sm"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-on-brand disabled:opacity-60"
        >
          {pending ? 'Cerrando…' : 'Cerrar sesión'}
        </button>
      </div>
    </AccessibleDialog>
  );
}

export function OperationalLayout() {
  const navigate = useNavigate();
  const session = useSessionStore((state) => state.sessions.PURCHASES);
  const sessions = useSessionStore((state) => state.sessions);
  const clear = useSessionStore((state) => state.clear);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signOutPending, setSignOutPending] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();

  const signOut = async () => {
    setSignOutPending(true);
    setSignOutError(undefined);
    try {
      await logoutSession();
      clear();
      navigate('/login', { replace: true });
    } catch (error) {
      setSignOutError(
        error instanceof Error ? error.message : 'No fue posible cerrar sesión',
      );
    } finally {
      setSignOutPending(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a
        href="#main-content"
        className="fixed top-2 left-2 z-60 -translate-y-20 rounded-lg bg-brand px-4 py-2 font-semibold text-on-brand focus:translate-y-0"
      >
        Saltar al contenido
      </a>
      <aside className="hidden bg-masthead text-on-brand lg:fixed lg:inset-y-0 lg:flex lg:w-62 lg:flex-col">
        <div className="flex items-center gap-3 border-b border-white/10 px-6 py-8">
          <span className="grid size-11 place-items-center rounded-lg bg-white/10 font-display text-2xl text-on-brand">
            td.
          </span>
          <div>
            <p className="font-display text-2xl tracking-tight">Compras</p>
            <p className="mt-1 text-[10px] tracking-widest text-white/60 uppercase">
              TechDistribution
            </p>
          </div>
        </div>
        <p className="px-6 pt-7 text-[10px] font-semibold tracking-[0.2em] text-white/65 uppercase">
          Operación
        </p>
        <Navigation />
        <div className="mt-auto border-t border-white/10 p-6">
          <p className="font-display text-lg">De la captura al envío.</p>
          <p className="mt-2 text-xs leading-5 text-white/60">
            Órdenes, proveedores e importes en un solo espacio.
          </p>
          <span className="mt-5 inline-block rounded border border-white/20 px-2 py-1 text-[10px] tracking-widest text-white/70">
            MXN
          </span>
        </div>
      </aside>

      <div className="min-w-0 lg:col-start-2">
        <header className="sticky top-0 z-30 flex min-h-20 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation-title"
            className="rounded-lg border border-line p-2 lg:hidden"
            aria-label="Abrir navegación"
            onClick={() => setMobileOpen(true)}
          >
            <Menu />
          </button>
          <span className="font-display text-xl text-ink lg:hidden">
            Compras
          </span>
          <p className="hidden text-sm text-muted lg:block">
            TechDistribution <span className="mx-2 text-line">/</span>
            <span className="font-medium text-ink">Gestión de compras</span>
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-3 sm:gap-4">
            <nav aria-label="Aplicaciones" className="flex gap-3 text-sm">
              {sessions.INVENTORY && <a href="/inventario/">Inventario</a>}
              {Object.values(sessions).some(
                (s) => s.claims.role === 'ADMIN',
              ) && <a href="/">Consola</a>}
            </nav>
            <Link
              to="/ordenes/nueva"
              className="purchase-primary hidden xl:inline-flex"
            >
              Crear orden
            </Link>
            <div className="hidden text-right sm:block">
              <p className="max-w-64 truncate text-sm font-medium">
                {session?.claims.email}
              </p>
              <p className="text-xs text-muted">
                {session?.claims.role === 'ADMIN'
                  ? 'Administrador'
                  : 'Agente de compras'}
              </p>
            </div>
            <button
              type="button"
              aria-expanded={signOutOpen}
              aria-controls="signout-title"
              onClick={() => setSignOutOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"
            >
              <LogOut className="size-4" />
              <span className="hidden sm:inline">Cerrar sesión</span>
            </button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:px-10 lg:py-9"
        >
          <Outlet />
        </main>
      </div>

      <AccessibleDialog
        open={mobileOpen}
        labelledBy="mobile-navigation-title"
        onClose={() => setMobileOpen(false)}
        placement="left"
        closeOnBackdrop
        className="h-full w-72 bg-masthead text-white shadow-2xl lg:hidden"
      >
        <div className="flex h-20 items-center justify-between border-b border-white/10 px-4">
          <h2 id="mobile-navigation-title" className="font-semibold">
            TechDistribution Compras
          </h2>
          <button
            type="button"
            data-autofocus
            aria-label="Cerrar navegación"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-2"
          >
            <X />
          </button>
        </div>
        <Navigation onNavigate={() => setMobileOpen(false)} />
      </AccessibleDialog>

      <SignOutDialog
        open={signOutOpen}
        pending={signOutPending}
        error={signOutError}
        onCancel={() => setSignOutOpen(false)}
        onConfirm={() => void signOut()}
      />
    </div>
  );
}
