import { Link, useParams } from 'react-router-dom';
import { PageState } from '@shared/components/data-display/PageState';
import { Pagination } from '@shared/components/data-display/Pagination';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';
import { useHistory } from '../hooks/useHistory';

export function HistoryPage() {
  const { productId = '' } = useParams();
  const [params, setParams] = useHistoryParams();
  const raw = Number(params.get('page'));
  const page = Number.isSafeInteger(raw) && raw > 0 && raw < 1000000 ? raw : 1;
  const query = useHistory(productId, page);
  return (
    <div className="space-y-6">
      <Link className="text-brand underline" to={`/productos/${productId}`}>
        Volver al producto
      </Link>
      <h1>Historial de existencias</h1>
      <section className="panel">
        {!query.data ? (
          <PageState
            pending={query.isPending}
            error={query.error}
            retry={() => void query.refetch()}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table
                aria-label="Historial de existencias"
                className="w-full text-left text-sm"
              >
                <thead>
                  <tr>
                    {[
                      'Fecha / versión',
                      'Tipo',
                      'Anterior',
                      'Nueva',
                      'Diferencia',
                      'Motivo',
                      'Actor',
                      'Solicitud',
                    ].map((label) => (
                      <th key={label} className="border-b border-line p-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="p-3">
                        {new Date(item.createdAt).toLocaleString('es-MX')}
                        <span className="block text-muted">
                          Versión {item.productVersion}
                        </span>
                      </td>
                      <td className="p-3">
                        {item.adjustmentType === 'INITIAL'
                          ? 'Inicial'
                          : 'Corrección'}
                      </td>
                      <td className="p-3">{item.previousStock}</td>
                      <td className="p-3">{item.newStock}</td>
                      <td className="p-3">
                        {item.delta > 0 ? '+' : ''}
                        {item.delta}
                      </td>
                      <td className="min-w-40 p-3">{item.reason}</td>
                      <td className="p-3">
                        {item.actorName ?? 'usuario sin sincronizar'}
                      </td>
                      <td className="p-3 font-mono text-xs">
                        {item.requestId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {query.data.items.length === 0 && (
              <p className="py-6">No hay ajustes en esta página.</p>
            )}
            <Pagination
              meta={query.data.meta}
              change={(n) => setParams({ page: String(n) })}
              disabled={query.isFetching}
            />
          </>
        )}
      </section>
    </div>
  );
}
