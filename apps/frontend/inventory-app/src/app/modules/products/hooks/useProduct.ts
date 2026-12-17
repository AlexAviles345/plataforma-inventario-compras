import { useQuery } from '@tanstack/react-query';
import { getProduct } from '../services/products.service';
import { productKeys } from './product-query-keys';

export const useProduct = (id: string) =>
  useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => getProduct(id),
    enabled: Boolean(id),
  });
