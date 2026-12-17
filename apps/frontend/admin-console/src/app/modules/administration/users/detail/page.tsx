import type { ReactNode } from 'react';
import {
  ArrowLeft,
  Boxes,
  IdCard,
  KeyRound,
  MonitorCog,
  Pencil,
  ShieldCheck,
  ShoppingCart,
  UserRound,
  UserRoundX,
  type LucideIcon,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import { LogbookRecentActivity } from '@modules/administration/logbook';
import { ApiErrorAlert } from '@shared/components/data-display/ApiErrorAlert';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { Skeleton } from '@shared/components/ui/skeleton';
import {
  SYSTEM_CODES,
  type SystemCode,
  type UserRole,
} from '@shared/types/auth-session.types';
import { cn } from '@shared/utils/cn';
import { formatUtcDateTime } from '@shared/utils/date-utc.util';

import { UserFormHeader, UserFormSection } from '../components/UserFormLayout';
import { useAdminUser } from '../hooks/useAdminUser';
import type { AdminUser } from '../types/users-admin.types';
import { USERS_LIST_PATH, userEditPath } from '../users-routes';

const NOT_CAPTURED = 'No registrado';

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  INVENTORY_MANAGER: 'Gestor de inventario',
  PURCHASES_AGENT: 'Agente de compras',
};

const SYSTEMS: Record<
  SystemCode,
  {
    label: string;
    icon: LucideIcon;
    iconClass: string;
    roles: Partial<Record<UserRole, string>>;
  }
> = {
  INVENTORY: {
    label: 'Inventario',
    icon: Boxes,
    iconClass: 'text-teal-600 dark:text-teal-300',
    roles: {
      INVENTORY_MANAGER:
        'Opera el catálogo de productos y los ajustes de existencias.',
      ADMIN:
        'Cuenta con control total del inventario y administra las cuentas de este sistema.',
    },
  },
  PURCHASES: {
    label: 'Compras',
    icon: ShoppingCart,
    iconClass: 'text-blue-600 dark:text-blue-300',
    roles: {
      PURCHASES_AGENT:
        'Registra y gestiona únicamente sus propias órdenes de compra.',
      ADMIN:
        'Supervisa las órdenes de todos los usuarios y administra las cuentas de este sistema.',
    },
  },
};

export function UserDetailPage() {
  const { userId } = useParams<{ userId: string }>();
  const userQuery = useAdminUser(userId);

  if (userQuery.isLoading) {
    return (
      <div className="space-y-6" aria-label="Cargando usuario">
        <Skeleton className="h-20 w-full max-w-md" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (userQuery.error || !userQuery.data) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm" className="-ml-3">
          <Link to={USERS_LIST_PATH}>
            <ArrowLeft /> Usuarios
          </Link>
        </Button>
        <ApiErrorAlert
          error={userQuery.error ?? new Error('No se encontró el usuario')}
        />
      </div>
    );
  }

  return <UserDetail user={userQuery.data} />;
}

function UserDetail({ user }: { user: AdminUser }) {
  return (
    <div className="space-y-6">
      <UserFormHeader
        icon={UserRound}
        title={user.fullName}
        description={user.email}
        aside={
          <Button asChild>
            <Link to={userEditPath(user.id)}>
              <Pencil /> Editar usuario
            </Link>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {user.active ? (
          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            <ShieldCheck /> Cuenta activa
          </Badge>
        ) : (
          <Badge variant="secondary">
            <UserRoundX /> Cuenta inactiva
          </Badge>
        )}
        {user.consoleAccess && (
          <Badge className="bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
            <MonitorCog /> Acceso a la consola
          </Badge>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <UserFormSection
          icon={IdCard}
          title="Datos de la persona"
          description="Nombre, apellidos y datos de contacto laboral registrados."
        >
          <DetailList
            rows={[
              ['Nombre(s)', user.givenNames],
              ['Primer apellido', user.firstSurname],
              ['Segundo apellido', user.secondSurname],
              ['Puesto o área', user.jobTitle],
              ['Teléfono o extensión', user.phone],
              ['Número de empleado', user.employeeNumber],
            ]}
          />
        </UserFormSection>

        <UserFormSection
          icon={KeyRound}
          title="Cuenta"
          description="Datos de acceso, estado de la cuenta y fechas de registro."
        >
          <DetailList
            rows={[
              ['Correo electrónico', user.email],
              ['Estado', user.active ? 'Activa' : 'Inactiva'],
              [
                'Acceso a la consola',
                user.consoleAccess ? 'Permitido' : 'No permitido',
              ],
              ['Fecha de alta', formatUtcDateTime(user.createdAt)],
              ['Última actualización', formatUtcDateTime(user.updatedAt)],
              [
                'Identificador',
                <span className="font-mono text-xs break-all">{user.id}</span>,
              ],
            ]}
          />
        </UserFormSection>
      </div>

      <UserFormSection
        icon={ShieldCheck}
        title="Accesos a los sistemas"
        description="Rol asignado en cada sistema y las funciones que habilita."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {SYSTEM_CODES.map((system) => (
            <SystemAccess key={system} system={system} user={user} />
          ))}
        </div>
      </UserFormSection>

      <LogbookRecentActivity
        system="AUTH"
        recordId={user.id}
        description="Últimas operaciones registradas en la bitácora sobre esta cuenta: inicios de sesión, cambios en sus datos y en sus accesos."
      />
    </div>
  );
}

function DetailList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd
            className={cn(
              'mt-0.5 break-words',
              value === null && 'text-muted-foreground italic',
            )}
          >
            {value ?? NOT_CAPTURED}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function SystemAccess({
  system,
  user,
}: {
  system: SystemCode;
  user: AdminUser;
}) {
  const config = SYSTEMS[system];
  const Icon = config.icon;
  const role = user.assignments.find(
    (assignment) => assignment.system === system,
  )?.role;
  return (
    <div
      className={cn(
        'space-y-1.5 rounded-xl border p-4',
        !role && 'bg-muted/30',
      )}
    >
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon className={cn('size-4', config.iconClass)} aria-hidden="true" />
        {config.label}
      </p>
      <p
        className={cn(
          'text-base font-semibold',
          !role && 'text-muted-foreground',
        )}
      >
        {role ? ROLE_LABELS[role] : 'Sin acceso'}
      </p>
      <p className="text-xs text-muted-foreground">
        {role ? config.roles[role] : 'No tiene acceso a este sistema.'}
      </p>
    </div>
  );
}
