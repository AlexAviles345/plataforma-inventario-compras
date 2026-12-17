/**
 * Rutas del Gateway que usan los servicios compartidos. Las rutas propias de
 * cada módulo viven en su servicio.
 */
export const AUTH_ENDPOINTS = {
  login: '/api/auth/login',
  refresh: '/api/auth/refresh',
  logout: '/api/auth/logout',
} as const;

/** «Mi cuenta»: perfil y contraseña en Auth; preferencias y avisos en este servicio. */
export const ACCOUNT_ENDPOINTS = {
  profile: '/api/auth/me',
  password: '/api/auth/me/password',
  preferences: '/api/purchases/me/preferences',
  notifications: '/api/purchases/me/notifications',
} as const;
