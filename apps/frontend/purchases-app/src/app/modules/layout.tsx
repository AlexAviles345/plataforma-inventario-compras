import {
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  ShoppingBag,
  ShoppingCart,
  UsersRound,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { logoutSession } from '@shared/services/auth-session.service';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { NotificationBell } from '@shared/notifications/NotificationBell';
import { AccountMenu } from '@shared/components/layout/AccountMenu';
import { useThemePreference } from '@shared/hooks/useThemePreference';

const navigation = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard, end: true },
  { to: '/ordenes', label: 'Órdenes', icon: ShoppingCart, end: false },
];
const adminNavigation = [
  { to: '/usuarios', label: 'Usuarios', icon: UsersRound, end: false },
  { to: '/bitacora', label: 'Bitácora', icon: ScrollText, end: false },
];

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const isAdmin = useSessionStore(
    (state) => state.sessions.PURCHASES?.claims.role === 'ADMIN',
  );
  const items = isAdmin ? [...navigation, ...adminNavigation] : navigation;
  return (
    <nav aria-label="Navegación principal" className="grid gap-1.5 px-4 py-5">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `purchase-nav-link ${isActive ? 'purchase-nav-link-active' : ''}`
          }
        >
          <span className="purchase-nav-icon">
            <Icon aria-hidden="true" />
          </span>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link
      to="/"
      className="flex items-center gap-3"
      aria-label="Compras, inicio"
    >
      <span className="grid size-11 place-items-center rounded-xl bg-white/12 ring-1 ring-white/15">
        <ShoppingBag aria-hidden="true" className="size-5" />
      </span>
      <span>
        <span className="block font-display text-2xl leading-none tracking-tight">
          Compras
        </span>
        <span className="mt-1.5 block text-[10px] font-semibold tracking-[0.18em] text-white/55 uppercase">
          TechDistribution
        </span>
      </span>
    </Link>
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
  return (
    <AccessibleDialog
      open={open}
      labelledBy="signout-title"
      describedBy="signout-description"
      onClose={onCancel}
      closeDisabled={pending}
      className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl"
    >
      <div className="grid size-11 place-items-center rounded-xl bg-danger-soft text-danger">
        <LogOut aria-hidden="true" className="size-4.5" />
      </div>
      <h2 id="signout-title" className="mt-4 text-xl font-semibold">
        ¿Cerrar sesión?
      </h2>
      <p id="signout-description" className="mt-2 text-sm leading-6 text-muted">
        Se cerrará únicamente tu sesión de Compras en este dispositivo.
      </p>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          data-autofocus
          disabled={pending}
          onClick={onCancel}
          className="purchase-secondary"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="purchase-danger"
        >
          {pending ? 'Cerrando…' : 'Cerrar sesión'}
        </button>
      </div>
    </AccessibleDialog>
  );
}

export function OperationalLayout() {
  const navigate = useNavigate();
  const clear = useSessionStore((state) => state.clear);
  // Aplica el tema guardado en la cuenta en cualquier pantalla, no solo en
  // Mi perfil, que es donde se cambia.
  useThemePreference();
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
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[17rem_1fr]">
      <a href="#main-content" className="skip-link">
        Saltar al contenido
      </a>

      <aside className="purchase-sidebar hidden text-on-brand lg:fixed lg:inset-y-0 lg:z-50 lg:flex lg:w-68 lg:flex-col">
        <div className="border-b border-white/10 px-6 py-5">
          <Brand />
        </div>
        <p className="px-6 pt-7 text-[10px] font-semibold tracking-[0.2em] text-white/50 uppercase">
          Operación
        </p>
        <Navigation />
        <div className="mt-auto border-t border-white/10 px-4 py-5">
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="font-display text-lg text-white">
              De la captura al envío.
            </p>
            <p className="mt-2 text-xs leading-5 text-white/50">
              Órdenes, proveedores e importes en un solo espacio.
            </p>
            <span className="mt-4 inline-flex rounded-md border border-white/15 px-2 py-1 text-[10px] font-semibold tracking-[0.16em] text-white/55">
              OPERACIÓN MXN
            </span>
          </div>
        </div>
      </aside>

      <div className="min-w-0 lg:col-start-2">
        <header className="purchase-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation-title"
              className="purchase-icon-button lg:hidden"
              aria-label="Abrir navegación"
              onClick={() => setMobileOpen(true)}
            >
              <Menu aria-hidden="true" className="size-4.5" />
            </button>
            <span className="font-display text-xl lg:hidden">Compras</span>
            <div className="hidden min-w-0 lg:block">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-brand uppercase">
                Centro de compras
              </p>
              <p className="truncate text-sm font-medium text-ink">
                Gestión de órdenes y proveedores
              </p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <NotificationBell />
            <AccountMenu />
            <button
              type="button"
              aria-expanded={signOutOpen}
              aria-controls="signout-title"
              onClick={() => setSignOutOpen(true)}
              className="purchase-icon-button"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut aria-hidden="true" className="size-4.5" />
            </button>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl p-4 sm:p-6 lg:px-8 lg:py-8"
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
        className="purchase-sidebar h-full w-[min(20rem,88vw)] text-white shadow-2xl lg:hidden"
      >
        <div className="flex h-22 items-center justify-between border-b border-white/10 px-5">
          <h2 id="mobile-navigation-title" className="sr-only">
            Navegación de Compras
          </h2>
          <Brand />
          <button
            type="button"
            data-autofocus
            aria-label="Cerrar navegación"
            onClick={() => setMobileOpen(false)}
            className="grid size-10 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <p className="px-6 pt-6 text-[10px] font-semibold tracking-[0.2em] text-white/50 uppercase">
          Operación
        </p>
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
