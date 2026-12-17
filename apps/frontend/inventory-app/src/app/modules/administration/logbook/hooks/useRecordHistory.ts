import { useQuery } from '@tanstack/react-query';
import { listRecordHistory } from '../services/logbook.service';
import { logbookKeys } from './logbook-query-keys';

/** Historial de un registro; se pide solo cuando se va a mostrar. */
export const useRecordHistory = (recordId: string, enabled: boolean) =>
  useQuery({
    queryKey: logbookKeys.history(recordId),
    queryFn: () => listRecordHistory(recordId),
    enabled: enabled && Boolean(recordId),
    staleTime: 30_000,
  });
