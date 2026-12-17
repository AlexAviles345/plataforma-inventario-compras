import type { PaginationMeta } from '@shared/types/api-envelope.types';

export const ORDER_STATUSES = ['DRAFT', 'SUBMITTED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderHistoryAction =
  | 'CREATED'
  | 'UPDATED'
  | 'SUBMITTED'
  | 'CANCELLED';

export interface PurchaseOrderLine {
  id: string;
  position: number;
  productId: string;
  skuSnapshot: string;
  nameSnapshot: string;
  unit: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  createdAt: string;
  updatedAt: string;
  currentCatalog?: CurrentCatalogReference;
}

export interface CurrentCatalogReference {
  sku: string;
  name: string;
  unit: string;
  active: boolean;
  stockOnHand: number;
  entityVersion: number;
}

export interface ProductCatalogItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  stockOnHand: number;
  active: boolean;
  entityVersion: number;
  projectedAt: string;
}

export interface PurchaseOrder {
  id: string;
  requesterId: string;
  supplierName: string;
  currency: 'MXN';
  status: OrderStatus;
  totalAmount: string;
  version: number;
  lastModifiedBy: string;
  submittedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines: PurchaseOrderLine[];
}

export interface OrdersFilters {
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  page: number;
  limit: number;
  status?: OrderStatus;
  requesterId?: string;
}

export interface PaginatedOrders {
  orders: PurchaseOrder[];
  meta: PaginationMeta;
}

export interface PaginatedProducts {
  products: ProductCatalogItem[];
  meta: PaginationMeta;
}

export interface OrderLineInput {
  productId: string;
  quantity: number;
  unitPrice: string;
}

export interface CreatePurchaseOrderInput {
  supplierName: string;
  lines: OrderLineInput[];
}

export interface UpdatePurchaseOrderInput extends CreatePurchaseOrderInput {
  expectedVersion: number;
}

export interface OrderTransitionInput {
  expectedVersion: number;
  reason?: string;
}

export interface PurchaseOrderHistoryEntry {
  id: string;
  orderId: string;
  orderVersion: number;
  action: OrderHistoryAction;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorUserId: string;
  requestId: string;
  changes: Record<string, unknown>;
  createdAt: string;
}

export interface TopSupplierStat {
  supplierName: string;
  orderCount: number;
  totalAmount: string;
}

export interface OrdersStats {
  totalOrders: number;
  draftOrders: number;
  submittedOrders: number;
  cancelledOrders: number;
  submittedAmount: string;
  draftAmount: string;
  currency: 'MXN';
  topSuppliers: TopSupplierStat[];
}

export function isOrderStatus(value: string | null): value is OrderStatus {
  return Boolean(
    value && (ORDER_STATUSES as readonly string[]).includes(value),
  );
}

export interface SupplierSuggestion {
  supplierName: string;
  orderCount: number;
  lastUsedAt: string;
}
