import { useEffect, type ComponentProps } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme } from 'next-themes';
import { useLocation } from 'react-router-dom';

import { useAuthSessionStore } from '@shared/stores/auth-session.store';

/**
 * Clave propia de la consola: Inventario y Compras comparten el origen y guardan
 * su tema con otra clave, así un sistema no cambia el tema de los demás. Solo
 * existe mientras hay sesión: se borra al cerrarla.
 */
export const THEME_STORAGE_KEY = 'techdistribution.console.theme';
const LEGACY_THEME_KEY = 'theme';
/** Pantallas de acceso: siempre se ven en el tema claro. */
const LIGHT_ONLY_PATHS = new Set(['/login']);

function migrateLegacyTheme() {
  try {
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === null) return;
    if (localStorage.getItem(THEME_STORAGE_KEY) === null)
      localStorage.setItem(THEME_STORAGE_KEY, legacy);
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // Sin acceso al almacenamiento local se usa el tema del sistema operativo.
  }
}

migrateLegacyTheme();

/** Al cerrar sesión se olvida el tema descargado de la cuenta. */
function ForgetThemeOnSignOut() {
  const { setTheme } = useTheme();

  useEffect(
    () =>
      useAuthSessionStore.subscribe((next, previous) => {
        const owner = (state: typeof next) =>
          Object.values(state.sessions)[0]?.claims.sub;
        if (!owner(previous) || owner(next)) return;
        setTheme('system');
        try {
          localStorage.removeItem(THEME_STORAGE_KEY);
        } catch {
          // Sin almacenamiento local no hay nada que borrar.
        }
      }),
    [setTheme],
  );

  return null;
}

export function ThemeProvider({
  children,
  ...props
}: ComponentProps<typeof NextThemesProvider>) {
  const { pathname } = useLocation();

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={THEME_STORAGE_KEY}
      forcedTheme={LIGHT_ONLY_PATHS.has(pathname) ? 'light' : undefined}
      {...props}
    >
      <ForgetThemeOnSignOut />
      {children}
    </NextThemesProvider>
  );
}
