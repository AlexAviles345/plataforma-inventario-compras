/**
 * Rutas del Gateway que usan los servicios compartidos. Las rutas propias de
 * cada módulo viven en su servicio.
 */
export const AUTH_ENDPOINTS = {
  login: '/api-1/login',
  refresh: '/api-1/refresh',
  logout: '/api-1/logout',
} as const;

/** «Mi cuenta»: perfil y contraseña en Auth; preferencias y avisos en este servicio. */
export const ACCOUNT_ENDPOINTS = {
  profile: '/api-1/me',
  password: '/api-1/me/password',
  preferences: '/api-2/me/preferences',
  notifications: '/api-2/me/notifications',
} as const;
