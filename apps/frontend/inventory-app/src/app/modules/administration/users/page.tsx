import {
  CircleCheck,
  CircleOff,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { PageState } from '@shared/components/data-display/PageState';
import { Pagination } from '@shared/components/data-display/Pagination';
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
      <header className="warehouse-page-header">
        <div>
          <p className="warehouse-eyebrow">Administración de almacén</p>
          <h1 className="mt-2">Usuarios de {SYSTEM_NAME}</h1>
          <p className="mt-2 text-muted">
            Administra quién puede ingresar a {SYSTEM_NAME} y el rol que tendrá
            en la operación.
          </p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => setGranting(true)}
        >
          <UserPlus aria-hidden="true" className="size-5" />
          Dar acceso
        </button>
      </header>

      <section className="panel">
        {query.error || !query.data ? (
          <PageState
            pending={query.isPending}
            error={query.error}
            retry={() => void query.refetch()}
          />
        ) : (
          <>
            <div className="mb-5 flex items-center justify-between gap-4 border-b border-line pb-4">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
                  <ShieldCheck aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2 className="text-base">Accesos vigentes</h2>
                  <p className="text-xs text-muted">
                    {query.data.meta.total} usuario(s) en Inventario
                  </p>
                </div>
              </div>
            </div>
            <div className="warehouse-table-shell warehouse-responsive-table overflow-x-auto">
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
                            className={`warehouse-status ${user.active ? 'warehouse-status-active' : 'warehouse-status-inactive'}`}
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
                            className="secondary button-sm"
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
              <div className="warehouse-empty">
                <Users aria-hidden="true" className="mb-3 size-8" />
                <p className="font-semibold text-ink">
                  Sin usuarios adicionales
                </p>
                <p className="mt-1 text-sm">
                  Da acceso a la primera persona que operará {SYSTEM_NAME}.
                </p>
              </div>
            )}
            <Pagination
              meta={query.data.meta}
              change={(next) => setParams({ page: String(next) })}
              disabled={query.isFetching}
            />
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
