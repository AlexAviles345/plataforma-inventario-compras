import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getHistory, getProduct, getStats, listProducts } from './service';
import type { Filters } from './types';

export const productKeys = {
  all: ['inventory-products'] as const,
  detail: (id: string) => ['inventory-products', 'detail', id] as const,
};
export const useProducts = (filters: Filters) =>
  useQuery({
    queryKey: [...productKeys.all, 'list', filters],
    queryFn: () => listProducts(filters),
    placeholderData: keepPreviousData,
  });
export const useProduct = (id: string) =>
  useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => getProduct(id),
    enabled: Boolean(id),
  });
export const useStats = () =>
  useQuery({ queryKey: [...productKeys.all, 'stats'], queryFn: getStats });
export const useHistory = (id: string, page: number) =>
  useQuery({
    queryKey: [...productKeys.detail(id), 'history', page],
    queryFn: () => getHistory(id, page),
    enabled: Boolean(id),
  });
