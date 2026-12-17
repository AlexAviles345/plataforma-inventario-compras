import { useQuery } from '@tanstack/react-query';
import { getStats } from '../services/products.service';
import { productKeys } from './product-query-keys';

export const useStats = () =>
  useQuery({ queryKey: [...productKeys.all, 'stats'], queryFn: getStats });
