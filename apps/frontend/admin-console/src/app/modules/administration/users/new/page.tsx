import { useWatch } from 'react-hook-form';
import {
  IdCard,
  LoaderCircle,
  MonitorCog,
  ShieldCheck,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Button } from '@shared/components/ui/button';

import { ConsoleAccessField } from '../components/ConsoleAccessField';
import { UserAccountFields } from '../components/UserAccountFields';
import { UserPersonFields } from '../components/UserPersonFields';
import {
  UserFormActions,
  UserFormHeader,
  UserFormSection,
} from '../components/UserFormLayout';
import { UserSystemAssignmentsField } from '../components/UserSystemAssignmentsField';
import { useAdministeredSystems } from '../hooks/useAdministeredSystems';
import { useCreateUser } from '../hooks/useCreateUser';
import { useUnsavedChangesWarning } from '../hooks/useUnsavedChangesWarning';
import { USERS_LIST_PATH } from '../users-routes';
import { formatFullName } from '../utils/person-data';

export function UserCreatePage() {
  const navigate = useNavigate();
  const { form, mutation, submit } = useCreateUser(() =>
    navigate(USERS_LIST_PATH),
  );
  const administeredSystems = useAdministeredSystems();
  const disabled = mutation.isPending;
  const { errors, isDirty } = form.formState;
  const [
    inventoryRole,
    purchasesRole,
    givenNames,
    firstSurname,
    secondSurname,
  ] = useWatch({
    control: form.control,
    name: [
      'inventoryRole',
      'purchasesRole',
      'givenNames',
      'firstSurname',
      'secondSurname',
    ],
  });
  useUnsavedChangesWarning(isDirty && !mutation.isSuccess);

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <UserFormHeader
        icon={UserPlus}
        title="Nuevo usuario"
        description="Crea la cuenta y asigna su nivel de acceso en cada área."
      />

      {mutation.error && <ApiErrorAlert error={mutation.error} />}

      <UserFormSection
        icon={IdCard}
        title="Datos de la persona"
        description="Nombre y apellidos con los que aparecerá en los sistemas, y sus datos de contacto laboral."
      >
        <UserPersonFields
          idPrefix="createUser"
          disabled={disabled}
          fullName={formatFullName(givenNames, firstSurname, secondSurname)}
          register={(field) => form.register(field)}
          errors={errors}
        />
      </UserFormSection>

      <UserFormSection
        icon={UserRound}
        title="Datos de la cuenta"
        description="Con este correo y contraseña iniciará sesión."
      >
        <UserAccountFields
          idPrefix="createUser"
          disabled={disabled}
          email={{
            registration: form.register('email'),
            error: errors.email?.message,
          }}
          password={{
            registration: form.register('password'),
            error: errors.password?.message,
            label: 'Contraseña inicial',
            hint: 'Debe contener al menos 12 caracteres.',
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
        title="Consola de administración"
        description="Decide si el usuario puede entrar a este panel."
      >
        <ConsoleAccessField
          registration={form.register('consoleAccess')}
          disabled={disabled}
        />
      </UserFormSection>

      <UserFormActions>
        <Button asChild variant="outline" disabled={disabled}>
          <Link to={USERS_LIST_PATH}>Cancelar</Link>
        </Button>
        <Button type="submit" disabled={disabled}>
          {disabled ? <LoaderCircle className="animate-spin" /> : <UserPlus />}
          {disabled ? 'Creando…' : 'Crear usuario'}
        </Button>
      </UserFormActions>
    </form>
  );
}
