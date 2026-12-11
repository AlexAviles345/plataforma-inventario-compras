import { UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { PageState } from '@/app/shared/PageState';
import { Pagination } from '@/app/shared/Pagination';
import { ROLE_LABELS, roleInSystem, useIsSystemAdmin } from './access';
import { SYSTEM_NAME } from './config';
import { EditAccessDialog } from './EditAccessDialog';
import { GrantAccessDialog } from './GrantAccessDialog';
import { useSystemUsers } from './queries';
import type { ManagedUser } from './types';

export function UsersPage() {
  const isAdmin = useIsSystemAdmin();
  const [params, setParams] = useSearchParams();
  const rawPage = Number(params.get('page'));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = useSystemUsers(page);
  const [granting, setGranting] = useState(false);
  const [editing, setEditing] = useState<ManagedUser>();

  if (!isAdmin) return <Navigate to="/" replace />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Usuarios de {SYSTEM_NAME}</h1>
          <p className="mt-2 text-muted">
            Da, cambia o retira el acceso a {SYSTEM_NAME}. Los demás sistemas
            los administra su propio administrador.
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
      </div>

      <section className="panel">
        {query.error || !query.data ? (
          <PageState
            pending={query.isPending}
            error={query.error}
            retry={() => void query.refetch()}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table
                aria-label={`Usuarios de ${SYSTEM_NAME}`}
                className="w-full text-left text-sm"
              >
                <thead>
                  <tr>
                    <th className="border-b border-line p-3">Usuario</th>
                    <th className="border-b border-line p-3">Rol</th>
                    <th className="border-b border-line p-3">Estado</th>
                    <th className="border-b border-line p-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((user) => {
                    const role = roleInSystem(user);
                    return (
                      <tr key={user.id}>
                        <td className="border-b border-line p-3">
                          <span className="block font-medium">
                            {user.displayName}
                          </span>
                          <span className="block text-xs text-muted">
                            {user.email}
                          </span>
                        </td>
                        <td className="border-b border-line p-3">
                          {role ? ROLE_LABELS[role] : 'Sin acceso'}
                        </td>
                        <td className="border-b border-line p-3">
                          {user.active ? 'Activo' : 'Inactivo'}
                        </td>
                        <td className="border-b border-line p-3 text-right">
                          <button
                            type="button"
                            className="secondary min-h-10 px-3 py-2"
                            aria-label={`Editar acceso de ${user.displayName}`}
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
              <p className="flex items-center gap-2 py-8 text-muted">
                <Users aria-hidden="true" className="size-5" />
                Aún no hay otras personas con acceso a {SYSTEM_NAME}.
              </p>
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
