import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AccessibleDialog } from '@/app/shared/AccessibleDialog';
import { ApiErrorPanel } from '@/app/shared/ApiErrorPanel';
import { detailFor, roleInSystem, withSystemRole } from './access';
import { DEFAULT_ROLE, MANAGED_SYSTEM, SYSTEM_NAME } from './config';
import { FieldMessage, PasswordInput, RoleSelect } from './fields';
import { userKeys } from './queries';
import { createSystemUser, findUserByEmail, updateSystemUser } from './service';
import type { ManagedUser } from './types';

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Da acceso a este sistema: primero busca el email exacto. Si la cuenta ya
 * existe conserva sus otros accesos y solo agrega este sistema; si no existe,
 * crea una cuenta nueva con acceso únicamente a este sistema.
 */
export function GrantAccessDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [lookup, setLookup] = useState<{
    email: string;
    user: ManagedUser | null;
  }>();
  const [role, setRole] = useState(DEFAULT_ROLE);
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<{
    field: string;
    message: string;
  }>();

  const search = useMutation({
    mutationFn: (value: string) => findUserByEmail(value),
    onSuccess: (user, value) => setLookup({ email: value, user }),
  });
  const save = useMutation({
    mutationFn: () => {
      if (!lookup) throw new Error('Busca primero el correo');
      return lookup.user
        ? updateSystemUser(lookup.user.id, {
            expectedVersion: lookup.user.version,
            assignments: withSystemRole(lookup.user.assignments, role),
          })
        : createSystemUser({
            email: lookup.email,
            displayName: displayName.trim(),
            password,
            assignments: [{ system: MANAGED_SYSTEM, role }],
          });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: userKeys.all });
      onClose();
    },
  });
  const pending = search.isPending || save.isPending;
  const alreadyHasAccess = Boolean(lookup?.user && roleInSystem(lookup.user));

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const value = normalize(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setLocalError({ field: 'email', message: 'Ingresa un correo válido' });
      return;
    }
    setLocalError(undefined);
    save.reset();
    search.mutate(value);
  }

  function submitSave(event: FormEvent) {
    event.preventDefault();
    if (!lookup?.user) {
      if (!displayName.trim()) {
        setLocalError({ field: 'displayName', message: 'Ingresa el nombre' });
        return;
      }
      if (password.length < 12) {
        setLocalError({
          field: 'password',
          message: 'La contraseña inicial debe tener al menos 12 caracteres',
        });
        return;
      }
    }
    setLocalError(undefined);
    save.mutate();
  }

  const fieldError = (field: string) =>
    localError?.field === field
      ? localError.message
      : detailFor(save.error ?? search.error, field);

  return (
    <AccessibleDialog
      open
      labelledBy="grant-access-title"
      describedBy="grant-access-description"
      onClose={onClose}
      closeDisabled={pending}
      className="purchase-panel max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-2xl"
    >
      <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
        <UserPlus aria-hidden="true" className="size-5" />
      </div>
      <h2 id="grant-access-title" className="mt-4">
        Dar acceso a {SYSTEM_NAME}
      </h2>
      <p id="grant-access-description" className="mt-2 text-sm text-muted">
        Busca el correo de la persona. Si ya tiene cuenta en otro sistema,
        conservará esos accesos.
      </p>

      <form className="mt-5 grid gap-2" onSubmit={submitSearch} noValidate>
        <label htmlFor="grant-email" className="text-sm font-medium">
          Correo electrónico
        </label>
        <div className="flex gap-2">
          <input
            id="grant-email"
            type="email"
            autoComplete="off"
            maxLength={254}
            className="purchase-field"
            aria-invalid={Boolean(fieldError('email'))}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setLookup(undefined);
            }}
          />
          <button
            type="submit"
            className="purchase-secondary"
            disabled={pending}
          >
            <Search aria-hidden="true" className="size-4" />
            Buscar
          </button>
        </div>
        <FieldMessage message={fieldError('email')} />
      </form>

      {search.error && !detailFor(search.error, 'email') && (
        <div className="mt-4">
          <ApiErrorPanel error={search.error} />
        </div>
      )}

      {lookup && (
        <form className="mt-5 grid gap-4" onSubmit={submitSave} noValidate>
          {lookup.user ? (
            <div className="rounded-lg border border-line bg-surface-muted p-4 text-sm">
              <p className="font-semibold">{lookup.user.displayName}</p>
              <p className="text-muted">{lookup.user.email}</p>
              {!lookup.user.active && (
                <p className="mt-2 text-amber-800">
                  La cuenta está inactiva: no podrá iniciar sesión hasta que la
                  reactiven.
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-lg border border-line bg-surface-muted p-4 text-sm">
              No existe una cuenta con <strong>{lookup.email}</strong>. Se
              creará una nueva con acceso solo a {SYSTEM_NAME}.
            </p>
          )}

          {alreadyHasAccess ? (
            <p role="status" className="text-sm text-muted">
              Esta cuenta ya tiene acceso a {SYSTEM_NAME}. Cambia su rol desde
              «Editar acceso» en la lista.
            </p>
          ) : (
            <>
              {!lookup.user && (
                <>
                  <div className="grid gap-2 text-sm font-medium">
                    <label htmlFor="grant-name">Nombre visible</label>
                    <input
                      id="grant-name"
                      maxLength={200}
                      className="purchase-field"
                      aria-invalid={Boolean(fieldError('displayName'))}
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                    />
                    <FieldMessage message={fieldError('displayName')} />
                  </div>
                  <PasswordInput
                    id="grant-password"
                    label="Contraseña inicial"
                    value={password}
                    onChange={setPassword}
                    hint="Mínimo 12 caracteres. Compártela por un medio seguro."
                    error={fieldError('password')}
                  />
                </>
              )}
              <RoleSelect id="grant-role" value={role} onChange={setRole} />
            </>
          )}

          {save.error && <ApiErrorPanel error={save.error} />}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="purchase-secondary"
              disabled={pending}
              onClick={onClose}
            >
              Cancelar
            </button>
            {!alreadyHasAccess && (
              <button
                type="submit"
                className="purchase-primary"
                disabled={pending}
              >
                {save.isPending
                  ? 'Guardando…'
                  : lookup.user
                    ? 'Dar acceso'
                    : 'Crear cuenta'}
              </button>
            )}
          </div>
        </form>
      )}

      {!lookup && (
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            className="purchase-secondary"
            disabled={pending}
            onClick={onClose}
          >
            Cancelar
          </button>
        </div>
      )}
    </AccessibleDialog>
  );
}
