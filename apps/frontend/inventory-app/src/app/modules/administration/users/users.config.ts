import type { SystemCode } from '@shared/types/auth-session.types';

/** Sistema cuyos accesos administra este módulo. */
export const MANAGED_SYSTEM: SystemCode = 'INVENTORY';
export const SYSTEM_NAME = 'Inventario';

export const SYSTEM_ROLES = [
  {
    value: 'INVENTORY_MANAGER',
    label: 'Gestor de inventario',
    hint: 'Opera el catálogo de productos y los ajustes de existencias.',
  },
  {
    value: 'ADMIN',
    label: 'Administrador',
    hint: 'Además administra quién tiene acceso a Inventario.',
  },
] as const;

export type SystemRole = (typeof SYSTEM_ROLES)[number]['value'];
export const DEFAULT_ROLE: SystemRole = 'INVENTORY_MANAGER';
