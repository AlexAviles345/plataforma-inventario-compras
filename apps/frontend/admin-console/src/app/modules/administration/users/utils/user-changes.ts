import type {
  InventoryAssignmentRole,
  PurchasesAssignmentRole,
  UserEditFormValues,
} from '../schemas/user-form.schema';
import type { AdminUser } from '../types/users-admin.types';
import { fromAssignments } from './user-assignments';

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
  const displayName = values.displayName.trim();

  if (email !== user.email) {
    changes.push({ label: 'Correo', from: user.email, to: email });
  }
  if (displayName !== user.displayName) {
    changes.push({
      label: 'Nombre visible',
      from: user.displayName,
      to: displayName,
    });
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
