import { ChevronRight } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { useSessionStore } from '@shared/stores/auth-session.store';

import { initialsOf, roleLabel } from '@shared/utils/profile.util';
import { useProfile } from '@shared/hooks/useProfile';

/**
 * Acceso a Mi perfil desde la barra superior. En Compras el perfil es una
 * página completa (`/perfil`), no un modal.
 */
export function AccountMenu() {
  const session = useSessionStore((state) => state.sessions.PURCHASES);
  const profile = useProfile(session?.claims.sub);
  const accountRole = session ? roleLabel(session.claims.role) : 'Compras';

  return (
    <NavLink
      to="/perfil"
      aria-label="Mi cuenta"
      className={({ isActive }) =>
        `account-trigger ${isActive ? 'border-brand/40 bg-brand-soft' : ''}`
      }
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand font-display text-sm text-on-brand">
        {initialsOf(profile.data, accountRole)}
      </span>
      <span className="hidden min-w-0 text-left md:block">
        <span className="block max-w-36 truncate text-xs font-semibold text-ink">
          {profile.data?.givenNames ?? accountRole}
        </span>
        <span className="block text-[10px] text-muted">Mi perfil</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="hidden size-4 text-muted md:block"
      />
    </NavLink>
  );
}
