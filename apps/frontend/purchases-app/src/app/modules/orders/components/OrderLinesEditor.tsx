import { Plus, Trash2 } from 'lucide-react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type UseFormReturn,
} from 'react-hook-form';

import type { OrderFormValues } from '../schemas/order-form.schema';
import {
  ProductSearchSelect,
  type SelectedProduct,
} from './ProductSearchSelect';
import {
  formatMxn,
  multiplyMoney,
  sumMoney,
} from '@shared/utils/decimal-money.util';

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
    <section className="purchase-panel">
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
          className="purchase-secondary"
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
              className="relative grid gap-4 rounded-2xl border border-line bg-canvas/50 p-4 pt-12 sm:p-5 sm:pt-12 sm:grid-cols-2 xl:grid-cols-[minmax(16rem,1fr)_7rem_9rem_10rem_auto] xl:items-start"
            >
              <legend className="sr-only">Línea {index + 1}</legend>
              <span className="absolute top-4 left-4 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
                Línea {index + 1}
              </span>
              <div className="grid min-w-0 gap-2 sm:col-span-2 xl:col-span-1">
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
                    className="text-xs text-danger"
                  >
                    {errors.productId.message}
                  </p>
                )}
              </div>

              <label className="grid min-w-0 gap-2 text-sm font-medium">
                Cantidad
                <input
                  id={`lines.${index}.quantity`}
                  type="number"
                  min={1}
                  step={1}
                  autoComplete="off"
                  aria-invalid={Boolean(errors?.quantity)}
                  aria-describedby={
                    errors?.quantity
                      ? `lines.${index}.quantity-error`
                      : undefined
                  }
                  className="purchase-field tabular-nums"
                  {...form.register(`lines.${index}.quantity`, {
                    valueAsNumber: true,
                  })}
                />
                {errors?.quantity?.message && (
                  <span
                    id={`lines.${index}.quantity-error`}
                    role="alert"
                    className="text-xs text-danger"
                  >
                    {errors.quantity.message}
                  </span>
                )}
              </label>

              <label className="grid min-w-0 gap-2 text-sm font-medium">
                Precio unitario
                <input
                  id={`lines.${index}.unitPrice`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  aria-invalid={Boolean(errors?.unitPrice)}
                  aria-describedby={
                    errors?.unitPrice
                      ? `lines.${index}.unitPrice-error`
                      : undefined
                  }
                  className="purchase-field font-mono tabular-nums"
                  {...form.register(`lines.${index}.unitPrice`)}
                />
                {errors?.unitPrice?.message && (
                  <span
                    id={`lines.${index}.unitPrice-error`}
                    role="alert"
                    className="text-xs text-danger"
                  >
                    {errors.unitPrice.message}
                  </span>
                )}
              </label>

              <div className="grid min-w-0 gap-2 text-sm font-medium">
                <span>Importe</span>
                <output className="flex h-10 items-center justify-end rounded-lg border border-line bg-surface px-3 font-mono tabular-nums">
                  {calculated ? formatMxn(calculated.toFixed(2)) : '—'}
                </output>
              </div>

              <button
                type="button"
                disabled={disabled || fields.length === 1}
                onClick={() => remove(index)}
                aria-label={`Eliminar línea ${index + 1}`}
                className="grid size-10 place-items-center self-end rounded-lg border border-danger-line bg-surface text-danger hover:bg-danger-soft disabled:opacity-30 xl:mt-7 xl:self-start"
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </fieldset>
          );
        })}
      </div>

      {form.formState.errors.lines?.root?.message && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {form.formState.errors.lines.root.message}
        </p>
      )}

      <div className="mt-5 flex justify-end">
        <div className="w-full rounded-2xl bg-brand p-5 text-on-brand shadow-lg shadow-brand/15 sm:w-auto sm:min-w-72">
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
