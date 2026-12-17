import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listOrders } from '../services/orders.service';
import type { OrdersFilters } from '../types/orders.types';
import { orderQueryKeys } from './order-query-keys';

export function useOrdersList(filters: OrdersFilters) {
  return useQuery({
    queryKey: orderQueryKeys.list(filters),
    queryFn: () => listOrders(filters),
    placeholderData: keepPreviousData,
  });
}
