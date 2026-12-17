import { useWatch, type Control } from 'react-hook-form';
import { useSupplierSuggestions } from '../hooks/useSupplierSuggestions';
import type { OrderFormValues } from '../schemas/order-form.schema';

export function SupplierSuggestions({
  control,
}: {
  control: Control<OrderFormValues>;
}) {
  const search = useWatch({ control, name: 'supplierName' }) ?? '';
  const query = useSupplierSuggestions(search);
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
