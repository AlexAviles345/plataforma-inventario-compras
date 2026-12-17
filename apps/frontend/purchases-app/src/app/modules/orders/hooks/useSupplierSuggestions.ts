import { useQuery } from '@tanstack/react-query';
import { listSuppliers } from '../services/orders.service';

/** Sugerencias a partir de dos caracteres; se piden de nuevo al cambiar lo escrito. */
export function useSupplierSuggestions(search: string) {
  return useQuery({
    queryKey: ['suppliers', search],
    queryFn: () => listSuppliers(search),
    enabled: search.trim().length >= 2,
    staleTime: 60000,
    retry: false,
  });
}
