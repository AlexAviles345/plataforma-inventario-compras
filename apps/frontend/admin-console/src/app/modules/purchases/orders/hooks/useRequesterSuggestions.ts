import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { listRequesters } from '../services/purchase-orders.service';
import { orderQueryKeys } from './order-query-keys';

const DEBOUNCE_MS = 250;

/** Sugerencias de solicitantes; espera a que se deje de escribir. */
export function useRequesterSuggestions(search: string, enabled: boolean) {
  const [debounced, setDebounced] = useState(search);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const term = debounced.trim();
  return useQuery({
    queryKey: orderQueryKeys.requesters(term),
    queryFn: () => listRequesters(term),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
