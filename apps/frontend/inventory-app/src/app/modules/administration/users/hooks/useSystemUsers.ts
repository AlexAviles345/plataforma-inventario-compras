import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listSystemUsers } from '../services/users.service';
import { userKeys } from './user-query-keys';

export const useSystemUsers = (page: number) =>
  useQuery({
    queryKey: userKeys.list(page),
    queryFn: () => listSystemUsers(page),
    placeholderData: keepPreviousData,
  });
