import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listLogbook } from '../services/logbook.service';
import type { LogbookQuery } from '../types/logbook.types';
import { logbookKeys } from './logbook-query-keys';

/** Solo el ADMIN la consulta: a otro rol el servicio respondería 403. */
export const useLogbook = (query: LogbookQuery, enabled: boolean) =>
  useQuery({
    queryKey: logbookKeys.list(query),
    queryFn: () => listLogbook(query),
    placeholderData: keepPreviousData,
    enabled,
  });
