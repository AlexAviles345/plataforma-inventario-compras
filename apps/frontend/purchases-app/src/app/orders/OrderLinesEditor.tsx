import { Plus, Trash2 } from 'lucide-react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type UseFormReturn,
} from 'react-hook-form';

import type { OrderFormValues } from '@/app/orders/order-form.schema';
import {
  ProductSearchSelect,
  type SelectedProduct,
} from '@/app/orders/ProductSearchSelect';
import { formatMxn, multiplyMoney, sumMoney } from '@/app/shared/format';

function calculateLine(quantity?: number, unitPrice?: string) {
  try {
    return multiplyMoney(quantity ?? 0, unitPrice ?? '0');
  } catch {
    return undefined;
  }
}

export function OrderLinesEditor({
  form,
  initialProducts,
  disabled,
}: {
  form: UseFormReturn<OrderFormValues>;
  initialProducts: Map<string, SelectedProduct>;
  disabled?: boolean;
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'lines',
  });
  const lines = useWatch({ control: form.control, name: 'lines' });
  const totals = lines
    .map((line) => calculateLine(line.quantity, line.unitPrice))
    .filter((value) => value !== undefined);
  const total = sumMoney(totals);

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-semibold">Líneas de la orden</h2>
          <p className="mt-1 text-sm text-muted">
            Agrega entre 1 y 100 productos sin repetir.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled || fields.length >= 100}
          onClick={() => append({ productId: '', quantity: 1, unitPrice: '' })}
          className="flex items-center justify-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          <Plus className="size-4" /> Agregar línea
        </button>
      </div>

      <div className="mt-5 space-y-4">
        {fields.map((field, index) => {
          const line = lines[index];
          const calculated = calculateLine(line?.quantity, line?.unitPrice);
          const errors = form.formState.errors.lines?.[index];
          return (
            <fieldset
              key={field.id}
              disabled={disabled}
              className="grid gap-4 rounded-xl border border-line bg-canvas/50 p-4 xl:grid-cols-[minmax(18rem,1.6fr)_8rem_11rem_11rem_auto] xl:items-start"
            >
              <legend className="sr-only">Línea {index + 1}</legend>
              <div className="grid gap-2">
                <span className="text-sm font-medium">Producto</span>
                <Controller
                  control={form.control}
                  name={`lines.${index}.productId`}
                  render={({ field: productField }) => (
                    <ProductSearchSelect
                      value={productField.value}
                      initialProduct={initialProducts.get(productField.value)}
                      disabled={disabled}
                      invalid={Boolean(errors?.productId)}
                      describedBy={
                        errors?.productId
                          ? `lines.${index}.productId-error`
                          : undefined
                      }
                      lineNumber={index + 1}
                      onChange={productField.onChange}
                      onSelected={() =>
                        document
                          .getElementById(`lines.${index}.quantity`)
                          ?.focus()
                      }
                    />
                  )}
                />
                {errors?.productId?.message && (
                  <p
                    id={`lines.${index}.productId-error`}
                    role="alert"
                    className="text-xs text-red-800"
                  >
                    {errors.productId.message}
                  </p>
                )}
              </div>

              <label className="grid gap-2 text-sm font-medium">
                Cantidad
                <input
                  id={`lines.${index}.quantity`}
                  type="number"
                  min={1}
                  step={1}
                  aria-invalid={Boolean(errors?.quantity)}
                  aria-describedby={
                    errors?.quantity
                      ? `lines.${index}.quantity-error`
                      : undefined
                  }
                  className="rounded-lg border border-line bg-canvas px-3 py-2.5"
                  {...form.register(`lines.${index}.quantity`, {
                    valueAsNumber: true,
                  })}
                />
                {errors?.quantity?.message && (
                  <span
                    id={`lines.${index}.quantity-error`}
                    role="alert"
                    className="text-xs text-red-800"
                  >
                    {errors.quantity.message}
                  </span>
                )}
              </label>

              <label className="grid gap-2 text-sm font-medium">
                Precio unitario
                <input
                  id={`lines.${index}.unitPrice`}
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-invalid={Boolean(errors?.unitPrice)}
                  aria-describedby={
                    errors?.unitPrice
                      ? `lines.${index}.unitPrice-error`
                      : undefined
                  }
                  className="rounded-lg border border-line bg-canvas px-3 py-2.5 font-mono"
                  {...form.register(`lines.${index}.unitPrice`)}
                />
                {errors?.unitPrice?.message && (
                  <span
                    id={`lines.${index}.unitPrice-error`}
                    role="alert"
                    className="text-xs text-red-800"
                  >
                    {errors.unitPrice.message}
                  </span>
                )}
              </label>

              <div className="grid gap-2 text-sm font-medium">
                <span>Importe</span>
                <output className="rounded-lg bg-surface px-3 py-2.5 font-mono">
                  {calculated ? formatMxn(calculated.toFixed(2)) : '—'}
                </output>
              </div>

              <button
                type="button"
                disabled={disabled || fields.length === 1}
                onClick={() => remove(index)}
                aria-label={`Eliminar línea ${index + 1}`}
                className="mt-7 rounded-lg p-2.5 text-red-800 hover:bg-red-50 disabled:opacity-30"
              >
                <Trash2 className="size-5" />
              </button>
            </fieldset>
          );
        })}
      </div>

      {form.formState.errors.lines?.root?.message && (
        <p role="alert" className="mt-4 text-sm text-red-800">
          {form.formState.errors.lines.root.message}
        </p>
      )}

      <div className="mt-5 flex justify-end">
        <div className="min-w-64 rounded-xl bg-brand p-4 text-on-brand">
          <p className="text-xs font-medium uppercase">Total estimado</p>
          <p className="mt-1 text-2xl font-semibold">
            {formatMxn(total.toFixed(2))}
          </p>
          <p className="mt-1 text-xs opacity-70">
            El servidor confirmará el total definitivo.
          </p>
        </div>
      </div>
    </section>
  );
}
