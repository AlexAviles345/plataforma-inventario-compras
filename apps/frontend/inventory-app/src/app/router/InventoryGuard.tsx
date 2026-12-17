import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { ApiError } from '@shared/services/api-error';
import { isAccessTokenExpired } from '@shared/utils/access-token.util';
import {
  hasRenewableSession,
  refreshSession,
} from '@shared/services/auth-session.service';
import {
  getValidSessions,
  useSessionStore,
} from '@shared/stores/auth-session.store';
import { loginState } from '@shared/hooks/useHistoryParams';

const RENEW_BEFORE_MS = 30_000;
const REFRESH_RETRY_MS = 10_000;

function isTransientFailure(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'NETWORK_ERROR' ||
      error.statusCode === 0 ||
      error.statusCode === 429 ||
      error.statusCode >= 500)
  );
}

export function InventoryGuard() {
  const location = useLocation();
  const sessions = useSessionStore((state) => state.sessions);
  const accessError = useSessionStore((state) => state.accessError);
  const installBundle = useSessionStore((state) => state.installBundle);
  const removeSystem = useSessionStore((state) => state.removeSystem);
  const inventorySession = sessions.INVENTORY;
  const [renewing, setRenewing] = useState(false);
  const [offline, setOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    if (!inventorySession) return;
    let cancelled = false;
    let timeout: number | undefined;

    const scheduleRetry = () => {
      if (navigator.onLine === false) {
        window.addEventListener('online', renew, { once: true });
      } else {
        timeout = window.setTimeout(renew, REFRESH_RETRY_MS);
      }
    };

    function renew() {
      if (!hasRenewableSession()) {
        removeSystem('INVENTORY');
        return;
      }
      setRenewing(true);
      void refreshSession()
        .then((response) => {
          if (cancelled) return;
          installBundle(response.accessToken);
          setRenewing(false);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          if (isTransientFailure(error) && hasRenewableSession()) {
            scheduleRetry();
            return;
          }
          setRenewing(false);
          removeSystem('INVENTORY');
        });
    }

    timeout = window.setTimeout(
      renew,
      Math.max(
        inventorySession.claims.exp * 1_000 - Date.now() - RENEW_BEFORE_MS,
        0,
      ),
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.removeEventListener('online', renew);
    };
  }, [installBundle, inventorySession, removeSystem]);

  if (
    renewing &&
    inventorySession &&
    isAccessTokenExpired(inventorySession.claims)
  ) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas text-ink">
        <p role="status" className="max-w-md text-center text-sm text-muted">
          {offline
            ? 'Sin conexión. La sesión se renovará al reconectarte.'
            : 'Renovando sesión…'}
        </p>
      </main>
    );
  }

  if (!inventorySession || isAccessTokenExpired(inventorySession.claims)) {
    if (accessError) return <Navigate to="/login" replace />;
    if (getValidSessions().length > 0) {
      return <Navigate to="/sin-acceso" replace />;
    }
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return (
      <Navigate
        to={`/login?returnTo=${returnTo}`}
        state={loginState(location)}
        replace
      />
    );
  }

  return <Outlet />;
}
