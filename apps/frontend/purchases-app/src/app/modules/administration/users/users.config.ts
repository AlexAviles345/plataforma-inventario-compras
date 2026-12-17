import type { SystemCode } from '@shared/types/auth-session.types';

/** Sistema cuyos accesos administra este módulo. */
export const MANAGED_SYSTEM: SystemCode = 'PURCHASES';
export const SYSTEM_NAME = 'Compras';

export const SYSTEM_ROLES = [
  {
    value: 'PURCHASES_AGENT',
    label: 'Agente de compras',
    hint: 'Prepara, envía y cancela sus propias órdenes de compra.',
  },
  {
    value: 'ADMIN',
    label: 'Administrador',
    hint: 'Supervisa todas las órdenes y administra quién tiene acceso a Compras.',
  },
] as const;

export type SystemRole = (typeof SYSTEM_ROLES)[number]['value'];
export const DEFAULT_ROLE: SystemRole = 'PURCHASES_AGENT';
