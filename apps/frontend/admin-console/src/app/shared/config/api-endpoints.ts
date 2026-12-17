/**
 * Rutas del Gateway que usan los servicios compartidos. `http-client` decide
 * con ellas qué token enviar, así que cambiar una ruta aquí la cambia en ambos
 * lugares. Las rutas propias de cada módulo viven en su servicio.
 */
export const AUTH_ENDPOINTS = {
  login: '/api/auth/login',
  refresh: '/api/auth/refresh',
  logout: '/api/auth/logout',
} as const;

/** «Mi cuenta»: cualquier sesión válida puede consultarlas. */
export const ACCOUNT_ENDPOINTS = {
  profile: '/api/auth/me',
  password: '/api/auth/me/password',
  preferences: '/api/auth/me/preferences',
  notifications: '/api/auth/me/notifications',
} as const;

/** Prefijos que indican qué servicio atiende la petición. */
export const API_PREFIXES = {
  AUTH: '/api/auth/',
  INVENTORY: '/api/inventory/',
  PURCHASES: '/api/purchases/',
} as const;
