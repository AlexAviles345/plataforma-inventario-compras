import {
  CircleCheck,
  CircleOff,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import { useHistoryParams } from '@shared/hooks/useHistoryParams';
import {
  ROLE_LABELS,
  roleInSystem,
  useIsSystemAdmin,
} from './utils/user-access';
import { SYSTEM_NAME } from './users.config';
import { EditAccessDialog } from './components/EditAccessDialog';
import { GrantAccessDialog } from './components/GrantAccessDialog';
import { useSystemUsers } from './hooks/useSystemUsers';
import type { ManagedUser } from './types/users.types';

export function UsersPage() {
  const isAdmin = useIsSystemAdmin();
  const [params, setParams] = useHistoryParams();
  const rawPage = Number(params.get('page'));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = useSystemUsers(page);
  const [granting, setGranting] = useState(false);
  const [editing, setEditing] = useState<ManagedUser>();

  if (!isAdmin) return <Navigate to="/" replace />;

  return (
    <div className="space-y-6">
      <header className="purchase-page-header">
        <div>
          <p className="purchase-eyebrow">Administración de compras</p>
          <h1 className="mt-2 text-3xl">Usuarios de {SYSTEM_NAME}</h1>
          <p className="mt-2 text-muted">
            Administra quién puede ingresar a {SYSTEM_NAME} y el rol que tendrá
            en la operación.
          </p>
        </div>
        <button
          type="button"
          className="purchase-primary"
          onClick={() => setGranting(true)}
        >
          <UserPlus aria-hidden="true" className="size-5" />
          Dar acceso
        </button>
      </header>

      <section className="purchase-panel">
        {query.error ? (
          <ApiErrorPanel
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : !query.data ? (
          <div role="status" className="grid gap-3 py-2">
            <span className="sr-only">Cargando usuarios…</span>
            <div className="h-20 animate-pulse rounded-2xl bg-surface-muted" />
            <div className="h-20 animate-pulse rounded-2xl bg-surface-muted" />
          </div>
        ) : (
          <>
            <div className="mb-5 flex items-center gap-3 border-b border-line pb-4">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                <ShieldCheck aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold">Accesos vigentes</h2>
                <p className="text-xs text-muted">
                  {query.data.meta.total} usuario(s) en Compras
                </p>
              </div>
            </div>
            <div className="purchase-table-shell purchase-responsive-table overflow-x-auto">
              <table
                aria-label={`Usuarios de ${SYSTEM_NAME}`}
                className="w-full min-w-[42rem] text-left text-sm"
              >
                <thead>
                  <tr>
                    <th className="border-b border-line px-4 py-3">Usuario</th>
                    <th className="border-b border-line px-4 py-3">Rol</th>
                    <th className="border-b border-line px-4 py-3">Estado</th>
                    <th className="border-b border-line px-4 py-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((user) => {
                    const role = roleInSystem(user);
                    return (
                      <tr key={user.id}>
                        <td
                          data-label="Usuario"
                          data-primary="true"
                          className="border-b border-line px-4 py-3.5"
                        >
                          <span className="block font-medium">
                            {user.fullName}
                          </span>
                          <span className="block text-xs text-muted">
                            {user.email}
                          </span>
                        </td>
                        <td
                          data-label="Rol"
                          className="border-b border-line px-4 py-3.5"
                        >
                          {role ? ROLE_LABELS[role] : 'Sin acceso'}
                        </td>
                        <td
                          data-label="Estado"
                          className="border-b border-line px-4 py-3.5"
                        >
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${user.active ? 'border-success-line bg-success-soft text-success' : 'border-line bg-surface-muted text-muted'}`}
                          >
                            {user.active ? (
                              <CircleCheck
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            ) : (
                              <CircleOff
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            )}
                            {user.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td
                          data-action="true"
                          className="border-b border-line px-4 py-3.5 text-right"
                        >
                          <button
                            type="button"
                            className="purchase-secondary purchase-button-sm"
                            aria-label={`Editar acceso de ${user.fullName}`}
                            onClick={() => setEditing(user)}
                          >
                            Editar acceso
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {query.data.items.length === 0 && (
              <div className="purchase-empty">
                <Users aria-hidden="true" className="mb-3 size-9 text-muted" />
                <p className="font-semibold">Sin usuarios adicionales</p>
                <p className="mt-1 text-sm text-muted">
                  Da acceso a la primera persona que operará {SYSTEM_NAME}.
                </p>
              </div>
            )}
            {query.data.meta.totalPages > 1 && (
              <nav
                aria-label="Paginación"
                className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <span className="text-muted">
                  Página {query.data.meta.page} de {query.data.meta.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="purchase-secondary"
                    disabled={page <= 1 || query.isFetching}
                    onClick={() => setParams({ page: String(page - 1) })}
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    className="purchase-secondary"
                    disabled={
                      page >= query.data.meta.totalPages || query.isFetching
                    }
                    onClick={() => setParams({ page: String(page + 1) })}
                  >
                    Siguiente
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      {granting && <GrantAccessDialog onClose={() => setGranting(false)} />}
      {editing && (
        <EditAccessDialog
          key={`${editing.id}-${editing.version}`}
          user={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
