import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Skeleton } from '@shared/components/ui/skeleton';
import { returnState } from '@shared/hooks/useHistoryParams';
import {
  hasRenewableSession,
  refreshSession,
  subscribeToSessionLogout,
} from '@shared/services/auth-session.service';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';

function safeReturnPath(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//')
    ? value
    : '/dashboard';
}

function SessionLoader() {
  return (
    <div
      className="mx-auto max-w-5xl space-y-4 p-8"
      aria-label="Restaurando sesión"
    >
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export function SessionBootstrap({ children }: PropsWithChildren) {
  const location = useLocation();
  const navigate = useNavigate();
  const locationRef = useRef(location);
  const navigateRef = useRef(navigate);
  locationRef.current = location;
  navigateRef.current = navigate;

  const [ready, setReady] = useState(false);
  const setRenewableSessionBundle = useAuthSessionStore(
    (state) => state.setRenewableSessionBundle,
  );
  const clearSession = useAuthSessionStore((state) => state.clearSession);

  useEffect(() => subscribeToSessionLogout(clearSession), [clearSession]);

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
        setRenewableSessionBundle(
          response.accessToken,
          response.tokens?.map((entry) => entry.accessToken),
        );

        if (locationRef.current.pathname === '/login') {
          const search = new URLSearchParams(locationRef.current.search);
          navigateRef.current(safeReturnPath(search.get('returnTo')), {
            replace: true,
            state: returnState(locationRef.current.state),
          });
        }
      } catch {
        // Auth limpia las cookies inválidas. Sin sesión, las rutas protegidas
        // redirigen al login de forma normal.
      } finally {
        if (mounted) setReady(true);
      }
    }

    void restore();
    return () => {
      mounted = false;
    };
  }, [clearSession, setRenewableSessionBundle]);

  return ready ? children : <SessionLoader />;
}
