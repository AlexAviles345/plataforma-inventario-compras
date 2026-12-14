import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'system', label: 'Según el sistema' },
];

/**
 * Clave propia de Inventario: Compras y la consola comparten el origen y usan
 * otra, así el tema de un sistema no cambia el de los demás. Debe coincidir con
 * public/theme-init.js.
 */
export const THEME_STORAGE_KEY = 'techdistribution.inventory.theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_OPTIONS.some((option) => option.value === value);
}

function readStoredTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function systemPrefersDark() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_QUERY).matches
  );
}

export function applyTheme(theme: ThemePreference) {
  const dark = theme === 'dark' || (theme === 'system' && systemPrefersDark());
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

interface ThemeState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  theme: readStoredTheme(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // El tema se aplica igual aunque no pueda recordarse en este equipo.
    }
    applyTheme(theme);
    set({ theme });
  },
}));

/**
 * Aplica el tema recordado y lo mantiene al día con el sistema operativo y con
 * otras pestañas de Inventario. Devuelve la función que deja de escuchar.
 */
export function startThemeSync(): () => void {
  applyTheme(useThemeStore.getState().theme);
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY && isThemePreference(event.newValue)) {
      applyTheme(event.newValue);
      useThemeStore.setState({ theme: event.newValue });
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
