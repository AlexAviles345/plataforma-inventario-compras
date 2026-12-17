import type { SystemCode } from '@shared/types/auth-session.types';

/**
 * Lo propio de Compras en el módulo de bitácora: su ruta, sus acciones, los
 * nombres de sus columnas y las clases de su identidad visual. El resto del
 * módulo es igual en Inventario y en Compras.
 */

/** Sistema de la bitácora; solo su ADMIN la consulta. */
export const MANAGED_SYSTEM: SystemCode = 'PURCHASES';
export const LOGBOOK_API_PATH = '/api/purchases/logbook';
export const SYSTEM_NAME = 'Compras';
export const EYEBROW = 'Administración de compras';

/** Acciones de negocio, en el orden en que se ofrecen como filtro. */
export const ACTIONS = [
  'ORDER_CREATED',
  'ORDER_UPDATED',
  'ORDER_SUBMITTED',
  'ORDER_CANCELLED',
  'ORDER_CREATE_FAILED',
  'ORDER_UPDATE_FAILED',
  'ORDER_SUBMIT_FAILED',
  'ORDER_CANCEL_FAILED',
] as const;

export const ACTION_LABELS: Record<string, string> = {
  ORDER_CREATED: 'Alta de orden de compra',
  ORDER_UPDATED: 'Modificación de orden de compra',
  ORDER_SUBMITTED: 'Envío de orden de compra',
  ORDER_CANCELLED: 'Cancelación de orden de compra',
  ORDER_CREATE_FAILED: 'Alta de orden de compra rechazada',
  ORDER_UPDATE_FAILED: 'Modificación de orden de compra rechazada',
  ORDER_SUBMIT_FAILED: 'Envío de orden de compra rechazado',
  ORDER_CANCEL_FAILED: 'Cancelación de orden de compra rechazada',
};

export const FIELD_LABELS: Record<string, string> = {
  order_id: 'Orden',
  position: 'Posición',
  product_id: 'Identificador del producto',
  sku_snapshot: 'SKU',
  name_snapshot: 'Producto',
  unit: 'Unidad',
  quantity: 'Cantidad',
  unit_price: 'Precio unitario',
  line_total: 'Importe',
  requester_id: 'Solicitante',
  supplier_name: 'Proveedor',
  currency: 'Moneda',
  status: 'Estado',
  total_amount: 'Total',
  last_modified_by: 'Modificado por',
  submitted_at: 'Fecha de envío',
  cancelled_at: 'Fecha de cancelación',
};

export const VALUE_LABELS: Record<string, Record<string, string>> = {
  status: { DRAFT: 'Borrador', SUBMITTED: 'Enviada', CANCELLED: 'Cancelada' },
  unit: { UNIT: 'Pieza' },
};

/** Columnas del negocio en orden de lectura; los datos de control van al final. */
export const BUSINESS_FIELD_ORDER = [
  'order_id',
  'position',
  'sku_snapshot',
  'name_snapshot',
  'product_id',
  'supplier_name',
  'status',
  'currency',
  'quantity',
  'unit',
  'unit_price',
  'line_total',
  'total_amount',
  'requester_id',
  'submitted_at',
  'cancelled_at',
  'last_modified_by',
];

export const MONEY_FIELDS = new Set([
  'total_amount',
  'unit_price',
  'line_total',
]);

/** Columnas que guardan el id de un usuario: se muestra su nombre. */
export const USER_REFERENCE_FIELDS = new Set([
  'requester_id',
  'last_modified_by',
  'created_by',
  'updated_by',
]);

/** Ejemplo de operaciones que se guardan juntas en una misma solicitud. */
export const REQUEST_EXAMPLE =
  'la modificación de una orden de compra y de sus líneas';

/** Pantalla del registro afectado, si la aplicación tiene una. */
export function recordLink(
  affectedTable: string | null,
  parentId: string,
): { to: string; label: string } | null {
  return affectedTable === 'purchase_orders' ||
    affectedTable === 'purchase_order_lines'
    ? { to: `/ordenes/${parentId}`, label: 'Ir a la orden de compra' }
    : null;
}

/** Clases de la identidad visual de Compras. */
export const UI = {
  panel: 'purchase-panel',
  primary: 'purchase-primary',
  secondary: 'purchase-secondary',
  small: 'purchase-button-sm',
  field: 'purchase-field',
  eyebrow: 'purchase-eyebrow',
  pageHeader: 'purchase-page-header',
  filterPanel: 'purchase-filter-panel',
  tableShell: 'purchase-table-shell',
  responsiveTable: 'purchase-responsive-table',
  empty: 'purchase-empty',
};
