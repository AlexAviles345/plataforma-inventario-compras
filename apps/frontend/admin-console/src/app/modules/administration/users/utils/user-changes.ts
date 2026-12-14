import {
  PERSON_FIELDS,
  type InventoryAssignmentRole,
  type PersonField,
  type PurchasesAssignmentRole,
  type UserEditFormValues,
} from '../schemas/user-form.schema';
import type { AdminUser } from '../types/users-admin.types';
import { toPersonPayload } from './person-data';
import { fromAssignments } from './user-assignments';

const PERSON_LABELS: Record<PersonField, string> = {
  givenNames: 'Nombre(s)',
  firstSurname: 'Primer apellido',
  secondSurname: 'Segundo apellido',
  phone: 'Teléfono o extensión',
  jobTitle: 'Puesto o área',
  employeeNumber: 'Número de empleado',
};

const orEmpty = (value: string | null) => value ?? 'Sin capturar';

const INVENTORY_ROLE_LABELS: Record<InventoryAssignmentRole, string> = {
  NONE: 'Sin acceso',
  INVENTORY_MANAGER: 'Gestor de inventario',
  ADMIN: 'Administrador',
};

const PURCHASES_ROLE_LABELS: Record<PurchasesAssignmentRole, string> = {
  NONE: 'Sin acceso',
  PURCHASES_AGENT: 'Agente de compras',
  ADMIN: 'Administrador',
};

export interface UserChange {
  label: string;
  from?: string;
  to: string;
}

const yesNo = (value: boolean) => (value ? 'Permitido' : 'Sin acceso');
const status = (value: boolean) => (value ? 'Activo' : 'Inactivo');

/** Resume lo que cambiará al guardar, para mostrarlo en la confirmación. */
export function describeUserChanges(
  user: AdminUser,
  values: UserEditFormValues,
): UserChange[] {
  const current = fromAssignments(user);
  const changes: UserChange[] = [];
  const email = values.email.trim().toLowerCase();
  const person = toPersonPayload(values);

  if (email !== user.email) {
    changes.push({ label: 'Correo', from: user.email, to: email });
  }
  for (const field of PERSON_FIELDS) {
    if (person[field] !== user[field]) {
      changes.push({
        label: PERSON_LABELS[field],
        from: orEmpty(user[field]),
        to: orEmpty(person[field]),
      });
    }
  }
  if (values.password.length > 0) {
    changes.push({
      label: 'Contraseña',
      to: 'Se restablecerá y se cerrarán sus sesiones activas',
    });
  }
  if (values.inventoryRole !== current.inventoryRole) {
    changes.push({
      label: 'Inventario',
      from: INVENTORY_ROLE_LABELS[current.inventoryRole],
      to: INVENTORY_ROLE_LABELS[values.inventoryRole],
    });
  }
  if (values.purchasesRole !== current.purchasesRole) {
    changes.push({
      label: 'Compras',
      from: PURCHASES_ROLE_LABELS[current.purchasesRole],
      to: PURCHASES_ROLE_LABELS[values.purchasesRole],
    });
  }
  if (values.consoleAccess !== user.consoleAccess) {
    changes.push({
      label: 'Acceso a la consola',
      from: yesNo(user.consoleAccess),
      to: yesNo(values.consoleAccess),
    });
  }
  if (values.active !== user.active) {
    changes.push({
      label: 'Estado',
      from: status(user.active),
      to: status(values.active),
    });
  }

  return changes;
}
