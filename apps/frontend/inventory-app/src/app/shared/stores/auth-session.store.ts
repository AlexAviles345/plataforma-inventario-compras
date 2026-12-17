import { create } from 'zustand';

import {
  decodeAndValidateAccessToken,
  InvalidAccessTokenError,
  isAccessTokenExpired,
} from '@shared/utils/access-token.util';
import type {
  AccessTokenClaims,
  SystemCode,
  SystemSession,
  SystemSessions,
} from '@shared/types/auth-session.types';

interface SessionState {
  sessions: SystemSessions;
  accessError?: string;
  installBundle: (
    primaryToken: string,
    additionalTokens?: string[],
  ) => AccessTokenClaims;
  removeSystem: (system: SystemCode, message?: string) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  sessions: {},
  installBundle: (primaryToken, additionalTokens) =>
    installSessionBundle(primaryToken, additionalTokens),
  removeSystem: (system, message) =>
    set((state) => {
      const sessions = { ...state.sessions };
      delete sessions[system];
      return { sessions, accessError: message };
    }),
  clear: () => set({ sessions: {}, accessError: undefined }),
}));

function installSessionBundle(
  primaryToken: string,
  additionalTokens?: string[],
): AccessTokenClaims {
  const normalizedPrimary = primaryToken.trim();
  const primaryClaims = decodeAndValidateAccessToken(normalizedPrimary);
  const sessions: SystemSessions = {
    [primaryClaims.system]: {
      accessToken: normalizedPrimary,
      claims: primaryClaims,
    },
  };

  for (const rawToken of additionalTokens ?? []) {
    const accessToken = rawToken.trim();
    if (!accessToken) continue;
    const claims = decodeAndValidateAccessToken(accessToken);
    if (claims.sub !== primaryClaims.sub) {
      throw new InvalidAccessTokenError(
        'No se pueden combinar sesiones de usuarios distintos',
      );
    }
    sessions[claims.system] = { accessToken, claims };
  }

  useSessionStore.setState({ sessions, accessError: undefined });
  return primaryClaims;
}

export function getValidSession(system: SystemCode): SystemSession | undefined {
  const session = useSessionStore.getState().sessions[system];
  if (!session || !isAccessTokenExpired(session.claims)) return session;
  return undefined;
}

export function getValidSessions(): SystemSession[] {
  return (Object.keys(useSessionStore.getState().sessions) as SystemCode[])
    .map(getValidSession)
    .filter((session): session is SystemSession => Boolean(session));
}
