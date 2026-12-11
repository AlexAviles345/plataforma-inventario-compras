import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/app/api/client';
import { useWatch, type Control } from 'react-hook-form';
import type { OrderFormValues } from './order-form.schema';

interface Supplier {
  supplierName: string;
  orderCount: number;
  lastUsedAt: string;
}
export function SupplierSuggestions({
  control,
}: {
  control: Control<OrderFormValues>;
}) {
  const search = useWatch({ control, name: 'supplierName' }) ?? '';
  const query = useQuery({
    queryKey: ['suppliers', search],
    queryFn: async () =>
      (
        await apiRequest<Supplier[]>({
          method: 'GET',
          url: '/api/purchases/suppliers',
          params: { search, limit: 10 },
        })
      ).data,
    enabled: search.trim().length >= 2,
    staleTime: 60000,
    retry: false,
  });
  return (
    <datalist id="supplier-suggestions">
      {query.data?.map((row) => (
        <option key={row.supplierName} value={row.supplierName}>
          {row.orderCount} órdenes
        </option>
      ))}
    </datalist>
  );
}
