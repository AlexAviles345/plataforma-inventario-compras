import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listSystemUsers } from './service';

export const userKeys = {
  all: ['system-users'] as const,
  list: (page: number) => ['system-users', 'list', page] as const,
};

export const useSystemUsers = (page: number) =>
  useQuery({
    queryKey: userKeys.list(page),
    queryFn: () => listSystemUsers(page),
    placeholderData: keepPreviousData,
  });
