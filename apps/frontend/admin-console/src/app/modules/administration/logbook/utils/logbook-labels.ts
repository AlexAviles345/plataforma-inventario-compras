import type { LogbookSource, LogbookSystem } from '../types/logbook.types';

export const SYSTEM_LABELS: Record<LogbookSystem, string> = {
  AUTH: 'Usuarios y accesos',
  INVENTORY: 'Inventario',
  PURCHASES: 'Compras',
};

export const SOURCE_LABELS: Record<LogbookSource, string> = {
  SYSTEM: 'Aplicación',
  JOB: 'Proceso automático',
  DATABASE: 'Base de datos',
};

export const SOURCE_HINTS: Record<LogbookSource, string> = {
  SYSTEM: 'Operación realizada por un usuario desde la aplicación.',
  JOB: 'Operación ejecutada por un proceso automático del sistema.',
  DATABASE:
    'Modificación efectuada directamente en la base de datos, fuera de la aplicación. Se recomienda verificarla.',
};

/** Acciones de negocio de cada servicio, en el orden en que se ofrecen como filtro. */
export const ACTIONS_BY_SYSTEM: Record<LogbookSystem, readonly string[]> = {
  AUTH: [
    'LOGIN_SUCCEEDED',
    'LOGIN_FAILED',
    'LOGOUT',
    'USER_CREATED',
    'USER_UPDATED',
    'PASSWORD_CHANGED',
    'PASSWORD_CHANGE_FAILED',
    'REFRESH_TOKEN_REUSE',
    'BOOTSTRAP_ADMIN',
  ],
  INVENTORY: [
    'PRODUCT_CREATED',
    'PRODUCT_UPDATED',
    'STOCK_ADJUSTED',
    'PRODUCT_DEACTIVATED',
    'PRODUCT_REACTIVATED',
    'PRODUCT_CREATE_FAILED',
    'PRODUCT_UPDATE_FAILED',
  ],
  PURCHASES: [
    'ORDER_CREATED',
    'ORDER_UPDATED',
    'ORDER_SUBMITTED',
    'ORDER_CANCELLED',
    'ORDER_CREATE_FAILED',
    'ORDER_UPDATE_FAILED',
    'ORDER_SUBMIT_FAILED',
    'ORDER_CANCEL_FAILED',
  ],
};

/** Cambios sin contexto de la aplicación: la acción es la operación misma. */
export const DIRECT_ACTIONS = ['INSERT', 'UPDATE', 'DELETE'] as const;

const ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCEEDED: 'Inicio de sesión',
  LOGIN_FAILED: 'Inicio de sesión fallido',
  LOGOUT: 'Cierre de sesión',
  USER_CREATED: 'Alta de usuario',
  USER_UPDATED: 'Modificación de usuario',
  PASSWORD_CHANGED: 'Cambio de contraseña',
  PASSWORD_CHANGE_FAILED: 'Cambio de contraseña fallido',
  REFRESH_TOKEN_REUSE: 'Reutilización de una sesión revocada',
  BOOTSTRAP_ADMIN: 'Alta del administrador inicial',
  PRODUCT_CREATED: 'Alta de producto',
  PRODUCT_UPDATED: 'Modificación de producto',
  STOCK_ADJUSTED: 'Ajuste de existencias',
  PRODUCT_DEACTIVATED: 'Desactivación de producto',
  PRODUCT_REACTIVATED: 'Reactivación de producto',
  PRODUCT_CREATE_FAILED: 'Alta de producto rechazada',
  PRODUCT_UPDATE_FAILED: 'Modificación de producto rechazada',
  ORDER_CREATED: 'Alta de orden de compra',
  ORDER_UPDATED: 'Modificación de orden de compra',
  ORDER_SUBMITTED: 'Envío de orden de compra',
  ORDER_CANCELLED: 'Cancelación de orden de compra',
  ORDER_CREATE_FAILED: 'Alta de orden de compra rechazada',
  ORDER_UPDATE_FAILED: 'Modificación de orden de compra rechazada',
  ORDER_SUBMIT_FAILED: 'Envío de orden de compra rechazado',
  ORDER_CANCEL_FAILED: 'Cancelación de orden de compra rechazada',
  INSERT: 'Inserción directa',
  UPDATE: 'Modificación directa',
  DELETE: 'Eliminación directa',
};

export const OPERATION_LABELS: Record<string, string> = {
  INSERT: 'Inserción',
  UPDATE: 'Modificación',
  DELETE: 'Eliminación',
};

const FIELD_LABELS: Record<string, string> = {
  id: 'Identificador',
  email: 'Correo electrónico',
  given_names: 'Nombre(s)',
  first_surname: 'Primer apellido',
  second_surname: 'Segundo apellido',
  phone: 'Teléfono',
  job_title: 'Puesto',
  employee_number: 'Número de empleado',
  password_hash: 'Contraseña',
  active: 'Activo',
  console_access: 'Acceso a la consola',
  version: 'Versión',
  created_at: 'Fecha de creación',
  updated_at: 'Fecha de actualización',
  created_by: 'Creado por',
  updated_by: 'Actualizado por',
  user_id: 'Usuario',
  system_code: 'Sistema',
  system: 'Sistema',
  role: 'Rol',
  code: 'Código',
  name: 'Nombre',
  sku: 'SKU',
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
  request_id: 'Petición',
  requester_id: 'Solicitante',
  supplier_name: 'Proveedor',
  currency: 'Moneda',
  status: 'Estado',
  total_amount: 'Total',
  last_modified_by: 'Modificado por',
  submitted_at: 'Fecha de envío',
  cancelled_at: 'Fecha de cancelación',
  order_id: 'Orden',
  position: 'Posición',
  sku_snapshot: 'SKU',
  name_snapshot: 'Producto',
  quantity: 'Cantidad',
  unit_price: 'Precio unitario',
  line_total: 'Importe',
  // Datos de los eventos de sesión de Auth.
  familyId: 'Identificador de la sesión',
  // Registros trasladados de la auditoría anterior de Auth.
  changes: 'Campos modificados',
  assignments: 'Accesos a los sistemas',
  consoleAccess: 'Acceso a la consola',
  selfService: 'Realizado por el propio usuario',
  givenNames: 'Nombre(s)',
  firstSurname: 'Primer apellido',
  secondSurname: 'Segundo apellido',
  jobTitle: 'Puesto',
  employeeNumber: 'Número de empleado',
  password: 'Contraseña',
  source: 'Origen',
};

const VALUE_LABELS: Record<string, Record<string, string>> = {
  status: { DRAFT: 'Borrador', SUBMITTED: 'Enviada', CANCELLED: 'Cancelada' },
  adjustment_type: { INITIAL: 'Inicial', CORRECTION: 'Corrección' },
  unit: { UNIT: 'Pieza' },
  role: {
    ADMIN: 'Administrador',
    INVENTORY_MANAGER: 'Gestor de inventario',
    PURCHASES_AGENT: 'Agente de compras',
  },
  system: { INVENTORY: 'Inventario', PURCHASES: 'Compras', CONSOLE: 'Consola' },
  source: { cli: 'Línea de comandos' },
};
VALUE_LABELS.system_code = VALUE_LABELS.system;

export const MONEY_FIELDS = new Set([
  'total_amount',
  'unit_price',
  'line_total',
]);

function humanize(value: string): string {
  const text = value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? humanize(action);
}

export function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? humanize(field);
}

export function valueLabel(field: string, value: string): string {
  return VALUE_LABELS[field]?.[value] ?? value;
}

/** `PURCHASES:PURCHASES_AGENT` → «Compras · Agente de compras». */
export function roleLabel(role: string | null): string | null {
  if (!role) return null;
  const [system, name] = role.includes(':') ? role.split(':') : [null, role];
  const roleName = VALUE_LABELS.role[name] ?? name;
  return system ? `${valueLabel('system', system)} · ${roleName}` : roleName;
}

/**
 * Orden en que se presentan las columnas: identificador, datos del negocio,
 * relaciones y al final los datos de control (fechas, autores y versión). Las
 * columnas que no aparecen aquí van después de las conocidas del negocio.
 */
const FIELD_ORDER = [
  'id',
  'order_id',
  'user_id',
  'system_code',
  'code',
  'position',
  'sku',
  'sku_snapshot',
  'name',
  'name_snapshot',
  'product_id',
  'email',
  'given_names',
  'first_surname',
  'second_surname',
  'job_title',
  'phone',
  'employee_number',
  'role',
  'supplier_name',
  'status',
  'currency',
  'quantity',
  'unit',
  'unit_price',
  'line_total',
  'total_amount',
  'stock_on_hand',
  'adjustment_type',
  'previous_stock',
  'new_stock',
  'delta',
  'reason',
  'active',
  'console_access',
  'password_hash',
  'requester_id',
  'actor_user_id',
  'submitted_at',
  'cancelled_at',
  'created_by',
  'created_at',
  'updated_by',
  'last_modified_by',
  'updated_at',
  'version',
];
/** Desde aquí, `FIELD_ORDER` son datos de control: van después de los desconocidos. */
const CONTROL_FIELDS_FROM = FIELD_ORDER.indexOf('requester_id');

function fieldRank(field: string): number {
  const index = FIELD_ORDER.indexOf(field);
  if (index < 0) return CONTROL_FIELDS_FROM - 0.5;
  return index;
}

/** Columnas en orden de lectura; el orden de origen desempata. */
export function sortFields(fields: readonly string[]): string[] {
  return fields
    .map((field, index) => ({ field, index }))
    .sort(
      (a, b) => fieldRank(a.field) - fieldRank(b.field) || a.index - b.index,
    )
    .map(({ field }) => field);
}

/** Columnas que guardan el id de un usuario: se muestra su nombre. */
export const USER_REFERENCE_FIELDS = new Set([
  'user_id',
  'requester_id',
  'actor_user_id',
  'created_by',
  'updated_by',
  'last_modified_by',
]);
