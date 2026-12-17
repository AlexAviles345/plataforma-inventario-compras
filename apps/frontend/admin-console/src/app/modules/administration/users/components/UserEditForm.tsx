import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import {
  AlertTriangle,
  IdCard,
  Lock,
  MonitorCog,
  RefreshCw,
  Save,
  ShieldCheck,
  UserRound,
  UserRoundPen,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Badge } from '@shared/components/ui/badge';
import { LogbookLink } from '@modules/administration/logbook';
import { Button } from '@shared/components/ui/button';
import { GatewayApiError } from '@shared/services/gateway-api-error';

import {
  canManageAccount,
  useAdministeredSystems,
} from '../hooks/useAdministeredSystems';
import { useUnsavedChangesWarning } from '../hooks/useUnsavedChangesWarning';
import { useUpdateUser } from '../hooks/useUpdateUser';
import type { UserEditFormValues } from '../schemas/user-form.schema';
import type { AdminUser } from '../types/users-admin.types';
import { USERS_LIST_PATH } from '../users-routes';
import { describeUserChanges } from '../utils/user-changes';
import { formatFullName } from '../utils/person-data';
import { toEditDefaults } from '../utils/user-form-defaults';
import { ConsoleAccessField } from './ConsoleAccessField';
import { UserAccountFields } from './UserAccountFields';
import { UserPersonFields } from './UserPersonFields';
import { UserEditConfirmDialog } from './UserEditConfirmDialog';
import {
  UserFormActions,
  UserFormHeader,
  UserFormSection,
} from './UserFormLayout';
import { UserSystemAssignmentsField } from './UserSystemAssignmentsField';

export function UserEditForm({ user }: { user: AdminUser }) {
  const navigate = useNavigate();
  const [pendingValues, setPendingValues] = useState<UserEditFormValues>();
  const { form, mutation, save } = useUpdateUser(user, () =>
    navigate(USERS_LIST_PATH),
  );
  const administeredSystems = useAdministeredSystems();
  const disabled = mutation.isPending;
  const { errors, isDirty } = form.formState;
  // Auth rechaza estos cambios si el usuario pertenece a un sistema que el
  // administrador actual no gestiona (USER_OUTSIDE_ADMIN_SCOPE).
  const accountLocked = !canManageAccount(
    user.assignments,
    administeredSystems,
  );
  const accountDisabled = disabled || accountLocked;
  const [
    active,
    inventoryRole,
    purchasesRole,
    givenNames,
    firstSurname,
    secondSurname,
  ] = useWatch({
    control: form.control,
    name: [
      'active',
      'inventoryRole',
      'purchasesRole',
      'givenNames',
      'firstSurname',
      'secondSurname',
    ],
  });
  const hasAdminRole = inventoryRole === 'ADMIN' || purchasesRole === 'ADMIN';
  const versionConflict =
    mutation.error instanceof GatewayApiError &&
    mutation.error.code === 'VERSION_CONFLICT';
  useUnsavedChangesWarning(isDirty && !mutation.isSuccess);

  const requestSave = form.handleSubmit((values) => setPendingValues(values));
  const confirmSave = () => {
    if (!pendingValues) return;
    save(pendingValues, { onError: () => setPendingValues(undefined) });
  };
  const reloadLatest = () => {
    mutation.reset();
    form.reset(toEditDefaults(user));
  };

  return (
    <form onSubmit={requestSave} className="space-y-6" noValidate>
      <UserFormHeader
        icon={UserRoundPen}
        title="Editar usuario"
        description={`${user.fullName} · ${user.email}`}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={user.active ? 'secondary' : 'outline'}>
              {user.active ? 'Cuenta activa' : 'Cuenta inactiva'}
            </Badge>
            <LogbookLink system="AUTH" recordId={user.id} variant="ghost" />
          </div>
        }
      />

      {versionConflict && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p>
            El usuario fue modificado en otra sesión. Carga sus datos más
            recientes y vuelve a aplicar tus cambios.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={reloadLatest}
          >
            <RefreshCw /> Cargar datos recientes
          </Button>
        </div>
      )}
      {mutation.error && !versionConflict && (
        <ApiErrorAlert error={mutation.error} />
      )}

      {accountLocked && (
        <div className="flex gap-3 rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
          <Lock className="size-5 shrink-0" aria-hidden="true" />
          Este usuario también pertenece a un sistema que no administras. Solo
          puedes cambiar su acceso a tus sistemas; sus datos personales, correo,
          contraseña y estado los gestiona un administrador de todos sus
          sistemas.
        </div>
      )}

      <UserFormSection
        icon={IdCard}
        title="Datos de la persona"
        description="Nombre y apellidos con los que aparece en los sistemas, y sus datos de contacto laboral."
      >
        <UserPersonFields
          idPrefix="editUser"
          disabled={accountDisabled}
          fullName={formatFullName(givenNames, firstSurname, secondSurname)}
          register={(field) => form.register(field)}
          errors={errors}
        />
      </UserFormSection>

      <UserFormSection
        icon={UserRound}
        title="Datos de la cuenta"
        description="Correo y contraseña con los que inicia sesión."
      >
        <UserAccountFields
          idPrefix="editUser"
          disabled={accountDisabled}
          email={{
            registration: form.register('email'),
            error: errors.email?.message,
          }}
          password={{
            registration: form.register('password'),
            error: errors.password?.message,
            label: 'Restablecer contraseña (opcional)',
            placeholder: 'Dejar en blanco para conservar la actual',
            hint: 'Mínimo 12 caracteres. Al cambiarla se cerrarán las sesiones activas del usuario.',
          }}
        />
      </UserFormSection>

      <UserFormSection
        icon={ShieldCheck}
        title="Permisos por área"
        description="Selecciona el nivel de acceso del usuario en cada área operativa."
      >
        <UserSystemAssignmentsField
          hideHeading
          inventoryRole={inventoryRole}
          purchasesRole={purchasesRole}
          onInventoryRoleChange={(role) =>
            form.setValue('inventoryRole', role, {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
          onPurchasesRoleChange={(role) =>
            form.setValue('purchasesRole', role, {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
          error={errors.inventoryRole?.message ?? errors.purchasesRole?.message}
          administeredSystems={administeredSystems}
          disabled={disabled}
        />
      </UserFormSection>

      <UserFormSection
        icon={MonitorCog}
        title="Acceso y estado"
        description="Entrada a la consola y estado de la cuenta."
      >
        <ConsoleAccessField
          registration={form.register('consoleAccess')}
          disabled={disabled}
        />
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4">
          <span>
            <span className="block text-sm font-medium">Usuario activo</span>
            <span className="block text-xs text-muted-foreground">
              Un usuario inactivo no podrá iniciar sesión.
            </span>
          </span>
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-indigo-600"
            disabled={accountDisabled}
            {...form.register('active')}
          />
        </label>
        {!active && hasAdminRole && (
          <div className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
            No es posible desactivar al último administrador activo.
          </div>
        )}
      </UserFormSection>

      <UserFormActions
        hint={isDirty ? 'Tienes cambios sin guardar.' : 'Sin cambios.'}
      >
        <Button asChild variant="outline">
          <Link to={USERS_LIST_PATH}>Cancelar</Link>
        </Button>
        <Button type="submit" disabled={disabled || !isDirty}>
          <Save /> Guardar cambios
        </Button>
      </UserFormActions>

      <UserEditConfirmDialog
        open={Boolean(pendingValues)}
        userName={user.fullName}
        changes={pendingValues ? describeUserChanges(user, pendingValues) : []}
        pending={disabled}
        onCancel={() => setPendingValues(undefined)}
        onConfirm={confirmSave}
      />
    </form>
  );
}
