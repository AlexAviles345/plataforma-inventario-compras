// API pública del módulo: otros módulos solo importan desde aquí.
export * from './types/users-admin.types';
export { userQueryKeys } from './hooks/user-query-keys';
export {
  getAdminUser,
  getAdminUsersStats,
  listAdminUsers,
} from './services/users-admin.service';
export { userDetailPath } from './users-routes';
