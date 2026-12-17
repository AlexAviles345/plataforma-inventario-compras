import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  History,
  PackageCheck,
  Pencil,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@shared/services/api-error';
import { LogbookLink } from '@modules/administration/logbook/components/LogbookLink';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import {
  MutationError,
  PageState,
} from '@shared/components/data-display/PageState';
import { productKeys } from '../hooks/product-query-keys';
import { useProduct } from '../hooks/useProduct';
import { updateProduct } from '../services/products.service';

export function ProductDetailPage() {
  const { productId = '' } = useParams();
  const query = useProduct(productId);
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const product = query.data!;
      return updateProduct(product.id, {
        sku: product.sku,
        name: product.name,
        stockOnHand: product.stockOnHand,
        active: !product.active,
        expectedVersion: product.version,
      });
    },
    onSuccess: async () => {
      setConfirm(false);
      await client.invalidateQueries({ queryKey: productKeys.all });
    },
  });
  if (!query.data)
    return (
      <PageState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    );
  const product = query.data;
  return (
    <div className="space-y-6">
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline"
        to="/productos"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Volver al catálogo
      </Link>
      <header className="warehouse-page-header">
        <div className="min-w-0">
          <p className="warehouse-eyebrow">Ficha de producto</p>
          <h1 className="mt-2 break-words">{product.name}</h1>
          <p className="mt-2 font-mono text-sm text-muted">{product.sku}</p>
        </div>
        <span
          className={`warehouse-status self-start ${product.active ? 'warehouse-status-active' : 'warehouse-status-inactive'}`}
        >
          {product.active ? 'Producto activo' : 'Producto inactivo'}
        </span>
      </header>
      <MutationError
        error={mutation.error}
        reload={() => {
          mutation.reset();
          setConfirm(false);
          void query.refetch();
        }}
      />
      <section className="panel">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Existencias', `${product.stockOnHand} piezas`],
            ['Estado', product.active ? 'Activo' : 'Inactivo'],
            ['Versión', product.version],
            ['Creado por', product.createdByName ?? 'usuario sin sincronizar'],
            [
              'Actualizado por',
              product.updatedByName ?? 'usuario sin sincronizar',
            ],
            [
              'Última actualización',
              new Date(product.updatedAt).toLocaleString('es-MX'),
            ],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-surface-muted/60 p-4">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-2 break-words text-lg font-semibold">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link className="primary" to={`/productos/${product.id}/ajuste`}>
          <ClipboardList aria-hidden="true" className="size-5" />
          Ajustar existencias
        </Link>
        <Link className="secondary" to={`/productos/${product.id}/editar`}>
          <Pencil aria-hidden="true" className="size-4" />
          Editar producto
        </Link>
        <Link className="secondary" to={`/productos/${product.id}/historial`}>
          <History aria-hidden="true" className="size-4" />
          Historial de existencias
        </Link>
        <LogbookLink recordId={product.id} />
        <button
          className="secondary"
          onClick={() => setConfirm(true)}
          disabled={
            mutation.isPending ||
            (mutation.error instanceof ApiError &&
              mutation.error.code === 'VERSION_CONFLICT')
          }
        >
          <PackageCheck aria-hidden="true" className="size-4" />
          {product.active ? 'Desactivar producto' : 'Reactivar producto'}
        </button>
      </div>
      <AccessibleDialog
        open={confirm}
        labelledBy="state-title"
        onClose={() => setConfirm(false)}
        closeDisabled={mutation.isPending}
        className="panel w-full max-w-lg"
      >
        <h2 id="state-title">
          {product.active ? '¿Desactivar producto?' : '¿Reactivar producto?'}
        </h2>
        <p className="my-4 text-muted">
          {product.active
            ? 'Dejará de estar disponible para nuevas órdenes. Su historial y las órdenes existentes se conservan.'
            : 'Volverá a estar disponible en el catálogo activo.'}
        </p>
        <MutationError
          error={mutation.error}
          reload={() => {
            mutation.reset();
            setConfirm(false);
            void query.refetch();
          }}
        />
        <div className="mt-5 flex justify-end gap-3">
          <button
            data-autofocus
            className="secondary"
            disabled={mutation.isPending}
            onClick={() => setConfirm(false)}
          >
            Cancelar
          </button>
          <button
            className="primary"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? 'Guardando…' : 'Confirmar'}
          </button>
        </div>
      </AccessibleDialog>
    </div>
  );
}
