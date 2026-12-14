import type { ComponentProps } from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';

/**
 * Clave propia de la consola: Inventario y Compras comparten el origen y guardan
 * su tema con otra clave, así un sistema no cambia el tema de los demás.
 */
export const THEME_STORAGE_KEY = 'techdistribution.console.theme';
const LEGACY_THEME_KEY = 'theme';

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

export function ThemeProvider({
  children,
  ...props
}: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={THEME_STORAGE_KEY}
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}
