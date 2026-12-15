import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { Skeleton } from '@shared/components/ui/skeleton';
import { loginState } from '@shared/hooks/useHistoryParams';
import { GatewayApiError } from '@shared/services/gateway-api-error';
import {
  hasRenewableSession,
  refreshSession,
} from '@shared/services/auth-session.service';
import { useAuthSessionStore } from '@shared/stores/auth-session.store';
import type {
  SystemCode,
  SystemSession,
} from '@shared/types/auth-session.types';
import { isAccessTokenExpired } from '@shared/utils/access-token.util';

/** Margen para renovar antes de que venza el access token. */
const RENEW_BEFORE_MS = 30_000;
/** Espera entre reintentos cuando hay red pero Auth o el Gateway fallan. */
export const REFRESH_RETRY_MS = 10_000;

/**
 * Sin red, Auth caído o límite de peticiones: la cookie de refresh sigue siendo
 * válida, así que no se descarta la sesión. Solo un rechazo explícito (401, 403 o
 * falta de cookie) la termina.
 */
function isTransientRefreshFailure(error: unknown): boolean {
  if (!(error instanceof GatewayApiError)) return false;
  return (
    error.code === 'NETWORK_ERROR' ||
    error.statusCode === 0 ||
    error.statusCode === 429 ||
    error.statusCode >= 500
  );
}

function SessionRenewalPending({ offline }: { offline: boolean }) {
  return (
    <div
      className="mx-auto max-w-5xl space-y-4 p-8"
      role="status"
      aria-label="Renovando sesión"
    >
      <p className="text-sm text-muted-foreground">
        {offline
          ? 'Sin conexión. Tu sesión se renovará automáticamente al reconectarte.'
          : 'Renovando tu sesión…'}
      </p>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export function ProtectedRouteGuard() {
  const location = useLocation();
  const sessions = useAuthSessionStore((state) => state.sessions);
  const removeSystemSession = useAuthSessionStore(
    (state) => state.removeSystemSession,
  );
  const renewableSystem = useAuthSessionStore((state) => state.renewableSystem);
  const setRenewableSessionBundle = useAuthSessionStore(
    (state) => state.setRenewableSessionBundle,
  );
  const [offline, setOffline] = useState(() => navigator.onLine === false);

  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const valid = Object.values(sessions).some(
    (entry) => entry && !isAccessTokenExpired(entry.claims),
  );
  const renewalPending = Boolean(
    !valid &&
    renewableSystem &&
    sessions[renewableSystem] &&
    hasRenewableSession(),
  );

  useEffect(() => {
    const entries = (
      Object.entries(sessions) as Array<[SystemCode, SystemSession | undefined]>
    ).filter((entry): entry is [SystemCode, SystemSession] =>
      Boolean(
        entry[1] &&
        (entry[0] === renewableSystem ||
          !isAccessTokenExpired(entry[1].claims)),
      ),
    );
    if (entries.length === 0) return;

    const [targetSystem, targetSession] = entries.reduce((earliest, current) =>
      current[1].claims.exp < earliest[1].claims.exp ? current : earliest,
    );

    const renewable = Boolean(renewableSystem);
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
      void refreshSession()
        .then((response) => {
          if (cancelled) return;
          setRenewableSessionBundle(
            response.accessToken,
            response.tokens?.map((entry) => entry.accessToken),
          );
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          if (isTransientRefreshFailure(error) && hasRenewableSession()) {
            scheduleRetry();
            return;
          }
          removeSystemSession(targetSystem);
        });
    }

    const milliseconds = Math.max(
      targetSession.claims.exp * 1_000 -
        Date.now() -
        (renewable ? RENEW_BEFORE_MS : 0),
      0,
    );
    timeout = window.setTimeout(() => {
      if (!renewable) {
        removeSystemSession(targetSystem);
        return;
      }
      renew();
    }, milliseconds);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.removeEventListener('online', renew);
    };
  }, [
    removeSystemSession,
    renewableSystem,
    sessions,
    setRenewableSessionBundle,
  ]);

  if (renewalPending) return <SessionRenewalPending offline={offline} />;

  if (!valid) {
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
