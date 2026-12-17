import { useQuery } from '@tanstack/react-query';
import { getOrder } from '../services/orders.service';
import { orderQueryKeys } from './order-query-keys';

export function useOrderDetail(orderId?: string) {
  return useQuery({
    queryKey: orderQueryKeys.detail(orderId ?? ''),
    queryFn: () => getOrder(orderId ?? ''),
    enabled: Boolean(orderId),
  });
}
