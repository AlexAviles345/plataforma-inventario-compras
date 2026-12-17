/**
 * Rutas del Gateway que usan los servicios compartidos. `http-client` decide
 * con ellas qué token enviar, así que cambiar una ruta aquí la cambia en ambos
 * lugares. Las rutas propias de cada módulo viven en su servicio.
 */
export const AUTH_ENDPOINTS = {
  login: '/api-1/login',
  refresh: '/api-1/refresh',
  logout: '/api-1/logout',
} as const;

/** «Mi cuenta»: cualquier sesión válida puede consultarlas. */
export const ACCOUNT_ENDPOINTS = {
  profile: '/api-1/me',
  password: '/api-1/me/password',
  preferences: '/api-1/me/preferences',
  notifications: '/api-1/me/notifications',
} as const;

/** Prefijos que indican qué servicio atiende la petición. */
export const API_PREFIXES = {
  AUTH: '/api-1/',
  INVENTORY: '/api-2/',
  PURCHASES: '/api-3/',
} as const;
