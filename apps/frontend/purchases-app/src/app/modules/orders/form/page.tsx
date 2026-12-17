import { SupplierSuggestions } from '../components/SupplierSuggestions';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, LoaderCircle, Save } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { ApiError } from '@shared/services/api-error';
import { OrderLinesEditor } from '../components/OrderLinesEditor';
import {
  orderFormSchema,
  type OrderFormValues,
} from '../schemas/order-form.schema';
import {
  isProjectionSyncing,
  MAX_PROJECTION_RETRIES,
  projectionRetryDelay,
  shouldRetryProjection,
} from '../utils/projection-retry';
import { orderQueryKeys } from '../hooks/order-query-keys';
import { useOrderDetail } from '../hooks/useOrderDetail';
import { createOrder, updateOrder } from '../services/orders.service';
import type {
  CreatePurchaseOrderInput,
  PurchaseOrder,
} from '../types/orders.types';
import type { SelectedProduct } from '../components/ProductSearchSelect';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { toMoneyString } from '@shared/utils/decimal-money.util';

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
      <header className="purchase-page-header">
        <div>
          <Link
            to="/ordenes"
            className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-muted hover:text-brand"
          >
            <ArrowLeft className="size-4" /> Volver a órdenes
          </Link>
          <p className="purchase-eyebrow">Documento de compra</p>
          <h1 className="mt-2 text-3xl tracking-tight">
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
          className="purchase-primary sm:min-w-44"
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
          className="rounded-xl border border-warning-line bg-warning-soft p-5"
        >
          <h2 className="font-semibold text-warning">
            La orden cambió mientras la editabas
          </h2>
          <p className="mt-1 text-sm text-warning">
            Recarga la versión actual antes de volver a guardar. No se
            sobrescribió ningún cambio del servidor.
          </p>
          <button
            type="button"
            onClick={() => {
              mutation.reset();
              onReload();
            }}
            className="purchase-secondary purchase-button-sm mt-4 border-warning-line"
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

      <section className="purchase-panel">
        <h2 className="text-xl font-semibold">Datos generales</h2>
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
            className="purchase-field"
            {...form.register('supplierName')}
          />
          {form.formState.errors.supplierName?.message && (
            <span
              id="supplierName-error"
              role="alert"
              className="text-xs text-danger"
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
