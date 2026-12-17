/**
 * Lo propio de Inventario en el módulo de bitácora: su ruta, sus acciones, los
 * nombres de sus columnas y las clases de su identidad visual. El resto del
 * módulo es igual en Inventario y en Compras.
 */
import type { SystemCode } from '@shared/types/auth-session.types';

/** Sistema de la bitácora; solo su ADMIN la consulta. */
export const MANAGED_SYSTEM: SystemCode = 'INVENTORY';
export const LOGBOOK_API_PATH = '/api/inventory/logbook';
export const SYSTEM_NAME = 'Inventario';
export const EYEBROW = 'Administración de almacén';

/** Acciones de negocio, en el orden en que se ofrecen como filtro. */
export const ACTIONS = [
  'PRODUCT_CREATED',
  'PRODUCT_UPDATED',
  'STOCK_ADJUSTED',
  'PRODUCT_DEACTIVATED',
  'PRODUCT_REACTIVATED',
  'PRODUCT_CREATE_FAILED',
  'PRODUCT_UPDATE_FAILED',
] as const;

export const ACTION_LABELS: Record<string, string> = {
  PRODUCT_CREATED: 'Alta de producto',
  PRODUCT_UPDATED: 'Modificación de producto',
  STOCK_ADJUSTED: 'Ajuste de existencias',
  PRODUCT_DEACTIVATED: 'Desactivación de producto',
  PRODUCT_REACTIVATED: 'Reactivación de producto',
  PRODUCT_CREATE_FAILED: 'Alta de producto rechazada',
  PRODUCT_UPDATE_FAILED: 'Modificación de producto rechazada',
};

export const FIELD_LABELS: Record<string, string> = {
  sku: 'SKU',
  name: 'Nombre',
  unit: 'Unidad',
  stock_on_hand: 'Existencias',
  product_id: 'Identificador del producto',
  product_version: 'Versión del producto',
  adjustment_type: 'Tipo de ajuste',
  previous_stock: 'Existencias anteriores',
  new_stock: 'Existencias nuevas',
  delta: 'Diferencia',
  reason: 'Motivo',
  actor_user_id: 'Realizado por',
};

export const VALUE_LABELS: Record<string, Record<string, string>> = {
  adjustment_type: { INITIAL: 'Inicial', CORRECTION: 'Corrección' },
  unit: { UNIT: 'Pieza' },
};

/** Columnas del negocio en orden de lectura; los datos de control van al final. */
export const BUSINESS_FIELD_ORDER = [
  'sku',
  'name',
  'product_id',
  'unit',
  'stock_on_hand',
  'adjustment_type',
  'previous_stock',
  'new_stock',
  'delta',
  'reason',
  'active',
  'actor_user_id',
];

export const MONEY_FIELDS = new Set<string>();

/** Columnas que guardan el id de un usuario: se muestra su nombre. */
export const USER_REFERENCE_FIELDS = new Set([
  'actor_user_id',
  'created_by',
  'updated_by',
]);

/** Ejemplo de operaciones que se guardan juntas en una misma solicitud. */
export const REQUEST_EXAMPLE =
  'el alta de un producto y su registro inicial de existencias';

/** Pantalla del registro afectado, si la aplicación tiene una. */
export function recordLink(
  affectedTable: string | null,
  parentId: string,
): { to: string; label: string } | null {
  return affectedTable === 'products' || affectedTable === 'stock_adjustments'
    ? { to: `/productos/${parentId}`, label: 'Ir al producto' }
    : null;
}

/** Clases de la identidad visual de Inventario. */
export const UI = {
  panel: 'panel',
  primary: 'primary',
  secondary: 'secondary',
  small: 'button-sm',
  field: 'field',
  eyebrow: 'warehouse-eyebrow',
  pageHeader: 'warehouse-page-header',
  filterPanel: 'warehouse-filter-panel',
  tableShell: 'warehouse-table-shell',
  responsiveTable: 'warehouse-responsive-table',
  empty: 'warehouse-empty',
};
