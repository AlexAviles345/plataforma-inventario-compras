import type { LogbookQuery } from '../types/logbook.types';

export const logbookKeys = {
  all: ['logbook'] as const,
  list: (query: LogbookQuery) => ['logbook', 'list', query] as const,
  history: (recordId: string) => ['logbook', 'history', recordId] as const,
  operation: (entryId: string) => ['logbook', 'operation', entryId] as const,
};
