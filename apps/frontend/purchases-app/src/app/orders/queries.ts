import { keepPreviousData, useQuery } from '@tanstack/react-query';

import {
  getOrder,
  getOrderHistory,
  getOrdersStats,
  listOrders,
  listProducts,
} from '@/app/orders/service';
import type { OrdersFilters } from '@/app/orders/types';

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

export function useOrdersStats() {
  return useQuery({
    queryKey: orderQueryKeys.stats(),
    queryFn: getOrdersStats,
  });
}

export function useOrdersList(filters: OrdersFilters) {
  return useQuery({
    queryKey: orderQueryKeys.list(filters),
    queryFn: () => listOrders(filters),
    placeholderData: keepPreviousData,
  });
}

export function useOrderDetail(orderId?: string) {
  return useQuery({
    queryKey: orderQueryKeys.detail(orderId ?? ''),
    queryFn: () => getOrder(orderId ?? ''),
    enabled: Boolean(orderId),
  });
}

export function useOrderHistory(orderId: string, enabled = true) {
  return useQuery({
    queryKey: orderQueryKeys.history(orderId),
    queryFn: () => getOrderHistory(orderId),
    enabled: enabled && Boolean(orderId),
  });
}

export function useProducts(search: string, enabled = true) {
  return useQuery({
    queryKey: productQueryKeys.search(search.trim()),
    queryFn: () => listProducts(search),
    enabled,
    placeholderData: keepPreviousData,
  });
}
