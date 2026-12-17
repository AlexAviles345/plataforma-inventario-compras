import type { AdminUsersListFilters } from '../types/users-admin.types';

export const userQueryKeys = {
  all: ['auth-admin-users'] as const,
  stats: () => [...userQueryKeys.all, 'stats'] as const,
  lists: () => [...userQueryKeys.all, 'list'] as const,
  list: (filters: AdminUsersListFilters) =>
    [...userQueryKeys.lists(), filters] as const,
  detail: (userId: string) => [...userQueryKeys.all, 'detail', userId] as const,
};
