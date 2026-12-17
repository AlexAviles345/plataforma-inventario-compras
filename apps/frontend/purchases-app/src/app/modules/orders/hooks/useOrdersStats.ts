import { useQuery } from '@tanstack/react-query';
import { getOrdersStats } from '../services/orders.service';
import { orderQueryKeys } from './order-query-keys';

export function useOrdersStats() {
  return useQuery({
    queryKey: orderQueryKeys.stats(),
    queryFn: getOrdersStats,
  });
}
