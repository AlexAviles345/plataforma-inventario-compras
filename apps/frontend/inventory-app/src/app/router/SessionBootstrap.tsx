import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  hasRenewableSession,
  refreshSession,
  subscribeToLogout,
} from '@shared/services/auth-session.service';
import { useSessionStore } from '@shared/stores/auth-session.store';
import { returnState } from '@shared/hooks/useHistoryParams';

function safeReturnPath(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/';
}

export function SessionBootstrap({ children }: PropsWithChildren) {
  const location = useLocation();
  const navigate = useNavigate();
  const locationRef = useRef(location);
  const navigateRef = useRef(navigate);
  locationRef.current = location;
  navigateRef.current = navigate;

  const [ready, setReady] = useState(false);
  const installBundle = useSessionStore((state) => state.installBundle);
  const clear = useSessionStore((state) => state.clear);

  useEffect(() => subscribeToLogout(clear), [clear]);

  useEffect(() => {
    let mounted = true;

    async function restore() {
      if (!hasRenewableSession()) {
        if (mounted) setReady(true);
        return;
      }
      try {
        const response = await refreshSession();
        if (!mounted) return;
        installBundle(response.accessToken);
        if (
          locationRef.current.pathname === '/login' &&
          useSessionStore.getState().sessions.INVENTORY
        ) {
          const search = new URLSearchParams(locationRef.current.search);
          navigateRef.current(safeReturnPath(search.get('returnTo')), {
            replace: true,
            state: returnState(locationRef.current.state),
          });
        }
      } catch {
        clear();
      } finally {
        if (mounted) setReady(true);
      }
    }

    void restore();
    return () => {
      mounted = false;
    };
  }, [clear, installBundle]);

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas text-ink">
        <p role="status" className="text-sm text-muted">
          Restaurando sesión…
        </p>
      </main>
    );
  }
  return children;
}
