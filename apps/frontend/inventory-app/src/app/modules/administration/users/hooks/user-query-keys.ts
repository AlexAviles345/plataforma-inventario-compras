export const userKeys = {
  all: ['system-users'] as const,
  list: (page: number) => ['system-users', 'list', page] as const,
};
