import { useQuery } from '@tanstack/react-query';
import { getHistory } from '../services/products.service';
import { productKeys } from './product-query-keys';

export const useHistory = (id: string, page: number) =>
  useQuery({
    queryKey: [...productKeys.detail(id), 'history', page],
    queryFn: () => getHistory(id, page),
    enabled: Boolean(id),
  });
