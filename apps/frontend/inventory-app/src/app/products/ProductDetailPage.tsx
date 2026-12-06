import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@/app/api/error';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';
import { MutationError, PageState } from '@/app/shared/PageState';
import { productKeys, useProduct } from './queries';
import { updateProduct } from './service';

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
      <Link className="text-cyan-300 underline" to="/productos">
        Volver al catálogo
      </Link>
      <div>
        <p className="font-mono text-slate-400">{product.sku}</p>
        <h1 className="mt-2">{product.name}</h1>
      </div>
      <MutationError
        error={mutation.error}
        reload={() => {
          mutation.reset();
          setConfirm(false);
          void query.refetch();
        }}
      />
      <section className="panel">
        <dl className="grid gap-6 sm:grid-cols-3">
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
            <div key={label}>
              <dt className="text-sm text-slate-400">{label}</dt>
              <dd className="mt-2 text-lg">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link className="primary" to={`/productos/${product.id}/ajuste`}>
          Ajustar existencias
        </Link>
        <Link className="secondary" to={`/productos/${product.id}/editar`}>
          Editar producto
        </Link>
        <Link className="secondary" to={`/productos/${product.id}/historial`}>
          Historial de existencias
        </Link>
        <button
          className="secondary"
          onClick={() => setConfirm(true)}
          disabled={
            mutation.isPending ||
            (mutation.error instanceof ApiError &&
              mutation.error.code === 'VERSION_CONFLICT')
          }
        >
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
        <p className="my-4 text-slate-300">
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
