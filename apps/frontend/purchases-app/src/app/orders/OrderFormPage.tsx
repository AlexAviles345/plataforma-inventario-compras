import { SupplierSuggestions } from './SupplierSuggestions';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle, Save } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { ApiError } from '@/app/api/error';
import { OrderLinesEditor } from '@/app/orders/OrderLinesEditor';
import {
  orderFormSchema,
  type OrderFormValues,
} from '@/app/orders/order-form.schema';
import {
  isProjectionSyncing,
  MAX_PROJECTION_RETRIES,
  projectionRetryDelay,
  shouldRetryProjection,
} from '@/app/orders/projection-retry';
import { orderQueryKeys, useOrderDetail } from '@/app/orders/queries';
import { createOrder, updateOrder } from '@/app/orders/service';
import type {
  CreatePurchaseOrderInput,
  PurchaseOrder,
} from '@/app/orders/types';
import type { SelectedProduct } from '@/app/orders/ProductSearchSelect';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import { toMoneyString } from '@/app/shared/format';

const EMPTY_VALUES: OrderFormValues = {
  supplierName: '',
  lines: [{ productId: '', quantity: 1, unitPrice: '' }],
};

function valuesFromOrder(order: PurchaseOrder): OrderFormValues {
  return {
    supplierName: order.supplierName,
    lines: order.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    })),
  };
}

function normalizeValues(values: OrderFormValues): CreatePurchaseOrderInput {
  return {
    supplierName: values.supplierName.trim(),
    lines: values.lines.map((line) => ({
      productId: line.productId.trim(),
      quantity: line.quantity,
      unitPrice: toMoneyString(line.unitPrice),
    })),
  };
}

function formFieldFromApi(field: string): FieldPath<OrderFormValues> {
  return field.replace(/\[(\d+)\]/g, '.$1') as FieldPath<OrderFormValues>;
}

function initialProductsFromOrder(
  order?: PurchaseOrder,
): Map<string, SelectedProduct> {
  return new Map(
    (order?.lines ?? []).map((line) => [
      line.productId,
      {
        productId: line.productId,
        sku: line.currentCatalog?.sku ?? line.skuSnapshot,
        name: line.currentCatalog?.name ?? line.nameSnapshot,
        unit: line.currentCatalog?.unit ?? line.unit,
        stockOnHand: line.currentCatalog?.stockOnHand ?? 0,
        active: line.currentCatalog?.active ?? true,
      },
    ]),
  );
}

function OrderForm({
  order,
  onReload,
}: {
  order?: PurchaseOrder;
  onReload: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createAttempt = useRef<
    { fingerprint: string; key: string } | undefined
  >(undefined);
  const form = useForm<OrderFormValues>({
    resolver: zodResolver(orderFormSchema),
    defaultValues: order ? valuesFromOrder(order) : EMPTY_VALUES,
  });
  const initialProducts = useMemo(
    () => initialProductsFromOrder(order),
    [order],
  );

  useEffect(() => {
    if (order) form.reset(valuesFromOrder(order));
  }, [form, order]);

  const mutation = useMutation<PurchaseOrder, Error, OrderFormValues>({
    mutationFn: async (values: OrderFormValues) => {
      const input = normalizeValues(values);
      if (order) {
        return updateOrder(order.id, {
          ...input,
          expectedVersion: order.version,
        });
      }

      const fingerprint = JSON.stringify(input);
      if (createAttempt.current?.fingerprint !== fingerprint) {
        createAttempt.current = {
          fingerprint,
          key: crypto.randomUUID(),
        };
      }
      return createOrder(input, createAttempt.current.key);
    },
    retry: shouldRetryProjection,
    retryDelay: projectionRetryDelay,
    onSuccess: async (savedOrder) => {
      createAttempt.current = undefined;
      await queryClient.invalidateQueries({ queryKey: orderQueryKeys.all });
      navigate('/ordenes', {
        replace: true,
        state: {
          notice: order
            ? `La orden ${savedOrder.id.slice(0, 8)} se actualizó correctamente.`
            : `La orden ${savedOrder.id.slice(0, 8)} se creó como borrador.`,
        },
      });
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      error.details?.forEach((detail) => {
        if (!detail.field) return;
        form.setError(formFieldFromApi(detail.field), {
          type: 'server',
          message: detail.message,
        });
      });
      if (error.code === 'IDEMPOTENCY_CONFLICT') {
        createAttempt.current = undefined;
      }
    },
  });

  const apiError = mutation.error instanceof ApiError ? mutation.error : null;
  const syncing =
    mutation.isPending && isProjectionSyncing(mutation.failureReason);

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
    >
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <Link
            to="/ordenes"
            className="mb-4 inline-flex items-center gap-2 text-sm text-muted hover:text-brand"
          >
            <ArrowLeft className="size-4" /> Volver a órdenes
          </Link>
          <p className="text-sm font-semibold text-brand">Compras</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            {order ? 'Editar orden' : 'Nueva orden de compra'}
          </h1>
          <p className="mt-2 max-w-2xl text-muted">
            {order
              ? 'Modifica el proveedor o las líneas mientras siga en borrador.'
              : 'La orden se guardará inicialmente como borrador.'}
          </p>
        </div>
        <button
          type="submit"
          disabled={mutation.isPending}
          aria-describedby={syncing ? 'projection-sync-status' : undefined}
          className="flex items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 font-semibold text-on-brand disabled:opacity-60"
        >
          {mutation.isPending ? (
            <LoaderCircle className="size-5 animate-spin" />
          ) : (
            <Save className="size-5" />
          )}
          {syncing
            ? 'Sincronizando catálogo…'
            : mutation.isPending
              ? 'Guardando…'
              : order
                ? 'Guardar cambios'
                : 'Crear borrador'}
        </button>
      </header>

      {apiError?.code === 'VERSION_CONFLICT' ? (
        <section
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5"
        >
          <h2 className="font-semibold text-amber-800">
            La orden cambió mientras la editabas
          </h2>
          <p className="mt-1 text-sm text-amber-800">
            Recarga la versión actual antes de volver a guardar. No se
            sobrescribió ningún cambio del servidor.
          </p>
          <button
            type="button"
            onClick={() => {
              mutation.reset();
              onReload();
            }}
            className="mt-4 rounded-lg border border-amber-200 px-4 py-2 text-sm font-medium"
          >
            Recargar orden
          </button>
        </section>
      ) : (
        mutation.error && <ApiErrorPanel error={mutation.error} />
      )}

      {syncing && (
        <p
          id="projection-sync-status"
          role="status"
          aria-live="polite"
          className="rounded-xl border border-brand/30 bg-brand/20 p-4 text-sm text-brand"
        >
          Sincronizando catálogo. Reintento automático{' '}
          {Math.min(mutation.failureCount, MAX_PROJECTION_RETRIES)} de{' '}
          {MAX_PROJECTION_RETRIES}.
        </p>
      )}

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="font-semibold">Datos generales</h2>
        <p className="mt-1 text-sm text-muted">
          La orden quedará asociada al usuario de la sesión.
        </p>
        <label className="mt-5 grid max-w-2xl gap-2 text-sm font-medium">
          Proveedor
          <input
            id="supplierName"
            list="supplier-suggestions"
            autoFocus
            maxLength={200}
            disabled={mutation.isPending}
            aria-invalid={Boolean(form.formState.errors.supplierName)}
            aria-describedby={
              form.formState.errors.supplierName
                ? 'supplierName-error'
                : undefined
            }
            placeholder="Nombre comercial del proveedor"
            className="rounded-lg border border-line bg-canvas px-3 py-2.5"
            {...form.register('supplierName')}
          />
          {form.formState.errors.supplierName?.message && (
            <span
              id="supplierName-error"
              role="alert"
              className="text-xs text-red-800"
            >
              {form.formState.errors.supplierName.message}
            </span>
          )}
        </label>
        <SupplierSuggestions control={form.control} />
      </section>

      <OrderLinesEditor
        form={form}
        initialProducts={initialProducts}
        disabled={mutation.isPending}
      />
    </form>
  );
}

export function OrderFormPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const orderQuery = useOrderDetail(orderId);

  if (orderId && orderQuery.isLoading) {
    return (
      <div role="status" className="h-96 animate-pulse rounded-xl bg-surface">
        <span className="sr-only">Cargando orden</span>
      </div>
    );
  }
  if (orderId && orderQuery.error) {
    return (
      <ApiErrorPanel
        error={orderQuery.error}
        onRetry={() => void orderQuery.refetch()}
      />
    );
  }
  if (orderQuery.data && orderQuery.data.status !== 'DRAFT') {
    return (
      <ApiErrorPanel
        error={new Error('Solo las órdenes en borrador pueden editarse')}
      />
    );
  }

  return (
    <OrderForm
      order={orderQuery.data}
      onReload={() => void orderQuery.refetch()}
    />
  );
}
