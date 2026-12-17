import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { ArrowLeft, PackagePlus, Save } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@shared/services/api-error';
import {
  PageState,
  MutationError,
} from '@shared/components/data-display/PageState';
import { productKeys } from '../hooks/product-query-keys';
import { useProduct } from '../hooks/useProduct';
import { createProduct, updateProduct } from '../services/products.service';
import {
  productSchema,
  type ProductValues,
} from '../schemas/product-form.schemas';
import type { Product } from '../types/products.types';

function ProductForm({
  product,
  reload,
}: {
  product?: Product;
  reload: () => void;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const attemptPending = useRef(false);
  const form = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      sku: product?.sku ?? '',
      name: product?.name ?? '',
      stockOnHand: product?.stockOnHand ?? 0,
      active: product?.active ?? true,
      reason: '',
    },
  });
  const mutation = useMutation({
    mutationFn: async (values: ProductValues) => {
      if (
        product &&
        values.stockOnHand !== product.stockOnHand &&
        !values.reason.trim()
      ) {
        form.setError('reason', { message: 'Explica el motivo del ajuste' });
        throw new Error('El motivo es obligatorio al cambiar las existencias');
      }
      const input = {
        sku: values.sku.trim().toUpperCase(),
        name: values.name.trim(),
        stockOnHand: values.stockOnHand,
      };
      return product
        ? updateProduct(product.id, {
            ...input,
            active: product.active,
            reason: values.reason,
            expectedVersion: product.version,
          })
        : createProduct(input);
    },
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: productKeys.all });
      navigate(`/productos/${saved.id}`, { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError)
        for (const detail of error.details ?? []) {
          if (
            ['sku', 'name', 'stockOnHand', 'reason'].includes(
              detail.field ?? '',
            )
          )
            form.setError(detail.field as keyof ProductValues, {
              message: detail.message,
            });
        }
      if (error instanceof ApiError && error.code === 'SKU_ALREADY_EXISTS')
        form.setError('sku', { message: 'Ya existe un producto con ese SKU' });
    },
  });
  const submit = form.handleSubmit(async (values) => {
    if (attemptPending.current) return;
    attemptPending.current = true;
    try {
      await mutation.mutateAsync(values);
    } catch {
      /* Rendered below. */
    } finally {
      attemptPending.current = false;
    }
  });
  return (
    <form noValidate onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
        to={product ? `/productos/${product.id}` : '/productos'}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Volver {product ? 'al producto' : 'al catálogo'}
      </Link>
      <header className="warehouse-page-header">
        <div>
          <p className="warehouse-eyebrow">Ficha de almacén</p>
          <h1 className="mt-2">
            {product ? 'Editar producto' : 'Registrar producto'}
          </h1>
          <p className="mt-2 text-muted">
            {product
              ? 'Actualiza la identificación y documenta cualquier cambio de existencias.'
              : 'Crea una referencia clara para localizar y controlar el producto.'}
          </p>
        </div>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
          <PackagePlus aria-hidden="true" className="size-6" />
        </span>
      </header>
      <MutationError
        error={mutation.error}
        reload={() => {
          mutation.reset();
          reload();
        }}
      />
      <fieldset
        disabled={mutation.isPending}
        className="panel grid gap-5 sm:grid-cols-2"
      >
        <legend className="sr-only">Datos del producto</legend>
        {(['sku', 'name', 'stockOnHand'] as const).map((field) => (
          <div
            key={field}
            className={`grid gap-2 ${field === 'name' ? 'sm:col-span-2' : ''}`}
          >
            <label htmlFor={field} className="text-sm font-medium">
              {
                {
                  sku: 'SKU',
                  name: 'Nombre',
                  stockOnHand: 'Existencias (piezas)',
                }[field]
              }
            </label>
            <input
              id={field}
              className="field"
              type={field === 'stockOnHand' ? 'number' : 'text'}
              min={field === 'stockOnHand' ? 0 : undefined}
              step={field === 'stockOnHand' ? 1 : undefined}
              aria-invalid={Boolean(form.formState.errors[field])}
              aria-describedby={`${field}-error`}
              {...form.register(field, {
                valueAsNumber: field === 'stockOnHand',
              })}
            />
            <span id={`${field}-error`} className="text-sm text-danger">
              {form.formState.errors[field]?.message}
            </span>
          </div>
        ))}
        {product && (
          <div className="grid gap-2 sm:col-span-2">
            <label htmlFor="reason" className="text-sm font-medium">
              Motivo del cambio de existencias
            </label>
            <textarea
              id="reason"
              className="field"
              maxLength={500}
              aria-invalid={Boolean(form.formState.errors.reason)}
              aria-describedby="reason-error"
              {...form.register('reason')}
            />
            <span id="reason-error" className="text-sm text-danger">
              {form.formState.errors.reason?.message}
            </span>
          </div>
        )}
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-muted sm:col-span-2">
          Unidad: piezas. Los ajustes de existencias quedan auditados.
        </p>
      </fieldset>
      <div className="flex justify-end">
        <button
          className="primary w-full sm:w-auto"
          disabled={
            mutation.isPending ||
            (mutation.error instanceof ApiError &&
              mutation.error.code === 'VERSION_CONFLICT')
          }
        >
          <Save aria-hidden="true" className="size-5" />
          {mutation.isPending ? 'Guardando…' : 'Guardar producto'}
        </button>
      </div>
      {mutation.isPending &&
        mutation.failureReason instanceof ApiError &&
        mutation.failureReason.code === 'PROJECTION_NOT_READY' && (
          <p role="status">Sincronizando usuario…</p>
        )}
    </form>
  );
}
export function ProductFormPage() {
  const { productId = '' } = useParams();
  const query = useProduct(productId);
  if (productId && !query.data)
    return (
      <PageState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    );
  return (
    <ProductForm
      key={`${productId}-${query.data?.version ?? 'new'}`}
      product={query.data}
      reload={() => void query.refetch()}
    />
  );
}
