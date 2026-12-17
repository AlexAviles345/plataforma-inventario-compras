import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { ArrowLeft, ClipboardCheck, Save } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@shared/services/api-error';
import {
  MutationError,
  PageState,
} from '@shared/components/data-display/PageState';
import { productKeys } from '../hooks/product-query-keys';
import { useProduct } from '../hooks/useProduct';
import { updateProduct } from '../services/products.service';
import {
  adjustmentSchema,
  finalStock,
  type AdjustmentValues,
} from '../schemas/product-form.schemas';
import type { Product } from '../types/products.types';

function AdjustmentForm({
  product,
  reload,
}: {
  product: Product;
  reload: () => void;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const form = useForm<AdjustmentValues>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: { mode: 'count', quantity: product.stockOnHand, reason: '' },
  });
  const mode = useWatch({ control: form.control, name: 'mode' });
  const quantity = useWatch({ control: form.control, name: 'quantity' });
  let preview: string;
  try {
    preview = String(finalStock(product.stockOnHand, mode, quantity));
  } catch {
    preview = 'Fuera de rango';
  }
  const mutation = useMutation({
    mutationFn: async (values: AdjustmentValues) => {
      let stock: number;
      try {
        stock = finalStock(product.stockOnHand, values.mode, values.quantity);
      } catch (error) {
        form.setError('quantity', { message: (error as Error).message });
        throw error;
      }
      return updateProduct(product.id, {
        sku: product.sku,
        name: product.name,
        stockOnHand: stock,
        active: product.active,
        reason: values.reason,
        expectedVersion: product.version,
      });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: productKeys.all });
      navigate(`/productos/${product.id}/historial`, { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError)
        for (const detail of error.details ?? [])
          if (detail.field === 'reason' || detail.field === 'stockOnHand')
            form.setError(detail.field === 'reason' ? 'reason' : 'quantity', {
              message: detail.message,
            });
    },
  });
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      className="mx-auto max-w-2xl space-y-6"
    >
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
        to={`/productos/${product.id}`}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Volver al producto
      </Link>
      <header className="warehouse-page-header">
        <div>
          <p className="warehouse-eyebrow">Movimiento de almacén</p>
          <h1 className="mt-2">Ajustar existencias</h1>
          <p className="mt-2 text-muted">
            {product.name} · <span className="font-mono">{product.sku}</span>
          </p>
        </div>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
          <ClipboardCheck aria-hidden="true" className="size-6" />
        </span>
      </header>
      <MutationError
        error={mutation.error}
        reload={() => {
          mutation.reset();
          reload();
        }}
      />
      <fieldset disabled={mutation.isPending} className="panel grid gap-5">
        <legend className="sr-only">Datos del ajuste</legend>
        <div className="flex items-center justify-between gap-4 rounded-xl bg-surface-muted p-4">
          <span className="text-sm text-muted">Existencia actual</span>
          <strong className="font-mono text-xl tabular-nums">
            {product.stockOnHand} piezas
          </strong>
        </div>
        <label className="grid gap-2 text-sm font-medium">
          Tipo de ajuste
          <select className="field" {...form.register('mode')}>
            <option value="count">Conteo físico</option>
            <option value="in">Entrada</option>
            <option value="out">Salida</option>
          </select>
        </label>
        <div className="grid gap-2">
          <label htmlFor="quantity" className="text-sm font-medium">
            {mode === 'count' ? 'Existencia contada' : 'Cantidad de piezas'}
          </label>
          <input
            id="quantity"
            className="field"
            type="number"
            min={mode === 'count' ? 0 : 1}
            step={1}
            aria-invalid={Boolean(form.formState.errors.quantity)}
            aria-describedby="quantity-error"
            {...form.register('quantity', { valueAsNumber: true })}
          />
          <span id="quantity-error" className="text-sm text-danger">
            {form.formState.errors.quantity?.message}
          </span>
        </div>
        <div className="grid gap-2">
          <label htmlFor="reason" className="text-sm font-medium">
            Motivo
          </label>
          <input
            id="reason"
            list="common-reasons"
            className="field"
            maxLength={500}
            aria-invalid={Boolean(form.formState.errors.reason)}
            aria-describedby="reason-error"
            {...form.register('reason')}
          />
          <datalist id="common-reasons">
            <option value="Conteo físico" />
            <option value="Merma" />
            <option value="Recepción manual" />
          </datalist>
          <span id="reason-error" className="text-sm text-danger">
            {form.formState.errors.reason?.message}
          </span>
        </div>
        <p
          role="status"
          className="flex items-center justify-between gap-4 rounded-xl border border-brand/20 bg-brand-soft p-4"
        >
          <span>Existencia final</span>
          <strong className="font-mono text-xl text-brand tabular-nums">
            {preview} piezas
          </strong>
        </p>
      </fieldset>
      <button
        className="primary w-full sm:w-auto sm:float-right"
        disabled={
          mutation.isPending ||
          (mutation.error instanceof ApiError &&
            mutation.error.code === 'VERSION_CONFLICT')
        }
      >
        <Save aria-hidden="true" className="size-5" />
        {mutation.isPending ? 'Guardando…' : 'Guardar ajuste'}
      </button>
      {mutation.isPending &&
        mutation.failureReason instanceof ApiError &&
        mutation.failureReason.code === 'PROJECTION_NOT_READY' && (
          <p role="status">Sincronizando usuario…</p>
        )}
    </form>
  );
}
export function AdjustmentPage() {
  const { productId = '' } = useParams();
  const query = useProduct(productId);
  if (!query.data)
    return (
      <PageState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    );
  return (
    <AdjustmentForm
      key={`${productId}-${query.data.version}`}
      product={query.data}
      reload={() => void query.refetch()}
    />
  );
}
