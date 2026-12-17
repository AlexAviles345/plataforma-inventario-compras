import type { OrdersFilters } from '../types/orders.types';

export const orderQueryKeys = {
  all: ['purchase-orders'] as const,
  stats: () => [...orderQueryKeys.all, 'stats'] as const,
  lists: () => [...orderQueryKeys.all, 'list'] as const,
  list: (filters: OrdersFilters) =>
    [...orderQueryKeys.lists(), filters] as const,
  details: () => [...orderQueryKeys.all, 'detail'] as const,
  detail: (orderId: string) => [...orderQueryKeys.details(), orderId] as const,
  histories: () => [...orderQueryKeys.all, 'history'] as const,
  history: (orderId: string) =>
    [...orderQueryKeys.histories(), orderId] as const,
};

export const productQueryKeys = {
  all: ['purchase-products'] as const,
  search: (search: string) =>
    [...productQueryKeys.all, 'search', search] as const,
};
