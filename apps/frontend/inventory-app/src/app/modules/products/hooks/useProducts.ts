import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listProducts } from '../services/products.service';
import type { Filters } from '../types/products.types';
import { productKeys } from './product-query-keys';

export const useProducts = (filters: Filters) =>
  useQuery({
    queryKey: [...productKeys.all, 'list', filters],
    queryFn: () => listProducts(filters),
    placeholderData: keepPreviousData,
  });
