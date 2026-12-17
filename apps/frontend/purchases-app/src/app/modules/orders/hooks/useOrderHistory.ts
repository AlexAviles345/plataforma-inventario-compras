import { useQuery } from '@tanstack/react-query';
import { getOrderHistory } from '../services/orders.service';
import { orderQueryKeys } from './order-query-keys';

export function useOrderHistory(orderId: string, enabled = true) {
  return useQuery({
    queryKey: orderQueryKeys.history(orderId),
    queryFn: () => getOrderHistory(orderId),
    enabled: enabled && Boolean(orderId),
  });
}
