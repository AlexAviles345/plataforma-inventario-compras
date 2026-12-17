import { useLayoutEffect } from 'react';
import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';

/** `short` es el texto visible cuando el nombre completo no cabe. */
export const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  short?: string;
}[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'system', label: 'Según el sistema', short: 'Sistema' },
];

/**
 * Clave propia de Inventario: Compras y la consola comparten el origen y usan
 * otra, así el tema de un sistema no cambia el de los demás. Solo existe
 * mientras hay una sesión: se borra al cerrarla. Debe coincidir con
 * public/theme-init.js.
 */
export const THEME_STORAGE_KEY = 'techdistribution.inventory.theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_OPTIONS.some((option) => option.value === value);
}

function readStoredTheme(): ThemePreference | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : null;
  } catch {
    return null;
  }
}

const storedTheme = readStoredTheme();
/** El tema de la cuenta solo rige después de cargarlo; antes todo es claro. */
let accountThemeActive = storedTheme !== null;
/** Pantallas montadas que exigen el tema claro (inicio de sesión, sin acceso). */
let lightLocks = 0;

function systemPrefersDark() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_QUERY).matches
  );
}

export function applyTheme(theme: ThemePreference) {
  const dark =
    accountThemeActive &&
    lightLocks === 0 &&
    (theme === 'dark' || (theme === 'system' && systemPrefersDark()));
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

interface ThemeState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: storedTheme ?? 'system',
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // El tema se aplica igual aunque no pueda recordarse en este equipo.
    }
    accountThemeActive = true;
    applyTheme(theme);
    set({ theme });
  },
}));

/**
 * Al cerrar sesión se olvida el tema descargado de la cuenta: se borra del
 * equipo y la interfaz vuelve al tema claro hasta el siguiente inicio de sesión.
 */
export function resetTheme() {
  try {
    localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Sin almacenamiento local no hay nada que borrar.
  }
  accountThemeActive = false;
  useThemeStore.setState({ theme: 'system' });
  applyTheme('system');
}

/** Mantiene el tema claro mientras la pantalla esté montada. */
export function useLightTheme() {
  useLayoutEffect(() => {
    lightLocks += 1;
    applyTheme(useThemeStore.getState().theme);
    return () => {
      lightLocks -= 1;
      applyTheme(useThemeStore.getState().theme);
    };
  }, []);
}

/**
 * Aplica el tema recordado y lo mantiene al día con el sistema operativo y con
 * otras pestañas de Inventario. Devuelve la función que deja de escuchar.
 */
export function startThemeSync(): () => void {
  applyTheme(useThemeStore.getState().theme);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    if (isThemePreference(event.newValue)) {
      accountThemeActive = true;
      applyTheme(event.newValue);
      useThemeStore.setState({ theme: event.newValue });
    } else if (event.newValue === null) {
      accountThemeActive = false;
      useThemeStore.setState({ theme: 'system' });
      applyTheme('system');
    }
  };
  const onSystemChange = () => {
    if (useThemeStore.getState().theme === 'system') applyTheme('system');
  };
  const media =
    typeof window.matchMedia === 'function'
      ? window.matchMedia(DARK_QUERY)
      : undefined;
  window.addEventListener('storage', onStorage);
  media?.addEventListener('change', onSystemChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    media?.removeEventListener('change', onSystemChange);
  };
}
