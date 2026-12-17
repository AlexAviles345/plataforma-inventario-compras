import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock, UserRoundPen } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError } from '@shared/services/api-error';
import { AccessibleDialog } from '@shared/components/ui/AccessibleDialog';
import { ApiErrorPanel } from '@shared/components/data-display/ApiErrorPanel';
import {
  canManageAccount,
  detailFor,
  roleInSystem,
  withSystemRole,
} from '../utils/user-access';
import { DEFAULT_ROLE, SYSTEM_NAME, type SystemRole } from '../users.config';
import {
  FieldMessage,
  PasswordInput,
  PersonFields,
  RoleSelect,
} from './UserFields';
import {
  changedPerson,
  personDraft,
  personError,
  type PersonField,
} from '../utils/person-data';
import { userKeys } from '../hooks/user-query-keys';
import { updateSystemUser } from '../services/users.service';
import type { ManagedUser, UpdateUserInput } from '../types/users.types';

/**
 * Cambia el rol de la cuenta en este sistema o le retira el acceso. Datos de
 * la persona, contraseña y estado solo se editan aquí si la cuenta pertenece únicamente a
 * este sistema; si no, los administra la consola.
 */
export function EditAccessDialog({
  user,
  onClose,
}: {
  user: ManagedUser;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const initialRole = (roleInSystem(user) ?? DEFAULT_ROLE) as SystemRole;
  const manageable = canManageAccount(user);
  const [role, setRole] = useState<SystemRole>(initialRole);
  const [person, setPerson] = useState(() => personDraft(user));
  const [active, setActive] = useState(user.active);
  const [password, setPassword] = useState('');
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [localError, setLocalError] = useState<{
    field?: PersonField;
    message: string;
  }>();

  const mutation = useMutation({
    mutationFn: (input: UpdateUserInput) => updateSystemUser(user.id, input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: userKeys.all });
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT')
        void client.invalidateQueries({ queryKey: userKeys.all });
    },
  });
  const pending = mutation.isPending;
  const conflict =
    mutation.error instanceof ApiError &&
    mutation.error.code === 'VERSION_CONFLICT';

  function submit(event: FormEvent) {
    event.preventDefault();
    const input: UpdateUserInput = { expectedVersion: user.version };
    if (role !== initialRole)
      input.assignments = withSystemRole(user.assignments, role);
    if (manageable) {
      const problem = personError(person);
      if (problem) {
        setLocalError(problem);
        return;
      }
      Object.assign(input, changedPerson(user, person));
      if (active !== user.active) input.active = active;
      if (password) {
        if (password.length < 12) {
          setLocalError({
            message: 'La nueva contraseña debe tener al menos 12 caracteres',
          });
          return;
        }
        input.password = password;
      }
    }
    setLocalError(undefined);
    if (Object.keys(input).length === 1) {
      onClose();
      return;
    }
    mutation.mutate(input);
  }

  function removeAccess() {
    if (!confirmRemoval) {
      setConfirmRemoval(true);
      return;
    }
    mutation.mutate({
      expectedVersion: user.version,
      assignments: withSystemRole(user.assignments, null),
    });
  }

  return (
    <AccessibleDialog
      open
      labelledBy="edit-access-title"
      describedBy="edit-access-description"
      onClose={onClose}
      closeDisabled={pending}
      className="purchase-panel max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-2xl"
    >
      <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
        <UserRoundPen aria-hidden="true" className="size-5" />
      </div>
      <h2 id="edit-access-title" className="mt-4">
        Editar acceso
      </h2>
      <p id="edit-access-description" className="mt-2 text-sm text-muted">
        {user.fullName} · {user.email}
      </p>

      <form className="mt-5 grid gap-4" onSubmit={submit} noValidate>
        <RoleSelect id="edit-role" value={role} onChange={setRole} />

        {manageable ? (
          <>
            <PersonFields
              idPrefix="edit"
              value={person}
              onChange={setPerson}
              errorFor={(field) =>
                localError?.field === field
                  ? localError.message
                  : detailFor(mutation.error, field)
              }
            />
            <PasswordInput
              id="edit-password"
              label="Restablecer contraseña (opcional)"
              value={password}
              onChange={setPassword}
              hint="Déjala en blanco para conservar la actual. Al cambiarla se cierran sus sesiones."
              error={detailFor(mutation.error, 'password')}
            />
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-line p-4">
              <span>
                <span className="block text-sm font-medium">Cuenta activa</span>
                <span className="block text-xs text-muted">
                  Una cuenta inactiva no puede iniciar sesión.
                </span>
              </span>
              <input
                type="checkbox"
                className="size-5 accent-brand"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
              />
            </label>
          </>
        ) : (
          <p className="flex gap-3 rounded-lg border border-line bg-surface-muted p-4 text-sm text-muted">
            <Lock aria-hidden="true" className="size-5 shrink-0" />
            Desde esta aplicación solo puedes modificar su acceso a{' '}
            {SYSTEM_NAME}. Los datos generales y el estado de la cuenta no están
            disponibles para edición.
          </p>
        )}

        {localError && !localError.field && (
          <FieldMessage message={localError.message} />
        )}
        {conflict ? (
          <p
            role="alert"
            className="rounded-lg bg-warning-soft p-4 text-sm text-warning-strong"
          >
            La cuenta cambió en otra sesión. Cierra este cuadro y vuelve a
            abrirlo para ver sus datos actuales.
          </p>
        ) : (
          mutation.error && <ApiErrorPanel error={mutation.error} />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            className="purchase-secondary text-danger"
            disabled={pending}
            onClick={removeAccess}
          >
            {confirmRemoval
              ? `Confirmar: retirar acceso a ${SYSTEM_NAME}`
              : `Retirar acceso a ${SYSTEM_NAME}`}
          </button>
          <div className="flex gap-3">
            <button
              type="button"
              className="purchase-secondary"
              disabled={pending}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="purchase-primary"
              disabled={pending}
            >
              {pending ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </form>
    </AccessibleDialog>
  );
}
