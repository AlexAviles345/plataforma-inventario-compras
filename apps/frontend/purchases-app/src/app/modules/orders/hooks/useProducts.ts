import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listProducts } from '../services/orders.service';
import { productQueryKeys } from './order-query-keys';

export function useProducts(search: string, enabled = true) {
  return useQuery({
    queryKey: productQueryKeys.search(search.trim()),
    queryFn: () => listProducts(search),
    enabled,
    placeholderData: keepPreviousData,
  });
}
