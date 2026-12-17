import { apiRequest } from '@shared/services/http-client';
import type {
  CreatePurchaseOrderInput,
  OrdersFilters,
  OrdersStats,
  OrderTransitionInput,
  PaginatedOrders,
  PaginatedProducts,
  PurchaseOrder,
  PurchaseOrderHistoryEntry,
  ProductCatalogItem,
  SupplierSuggestion,
  UpdatePurchaseOrderInput,
} from '../types/orders.types';

const ORDERS_PATH = '/api/purchases/orders';
const PRODUCTS_PATH = '/api/purchases/products';
const SUPPLIERS_PATH = '/api/purchases/suppliers';

export async function getOrdersStats(): Promise<OrdersStats> {
  const result = await apiRequest<OrdersStats>({
    method: 'GET',
    url: `${ORDERS_PATH}/stats`,
  });
  return result.data;
}

export async function listOrders(
  filters: OrdersFilters,
): Promise<PaginatedOrders> {
  const result = await apiRequest<PurchaseOrder[]>({
    method: 'GET',
    url: ORDERS_PATH,
    params: {
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.createdFrom ? { createdFrom: filters.createdFrom } : {}),
      ...(filters.createdTo ? { createdTo: filters.createdTo } : {}),
      page: filters.page,
      limit: filters.limit,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.requesterId ? { requesterId: filters.requesterId } : {}),
    },
  });
  if (!result.meta) {
    throw new Error('El listado de órdenes no incluyó la paginación esperada');
  }
  return { orders: result.data, meta: result.meta };
}

export async function getOrder(orderId: string): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder>({
    method: 'GET',
    url: `${ORDERS_PATH}/${orderId}`,
  });
  return result.data;
}

export async function listProducts(
  search: string,
  page = 1,
  limit = 10,
): Promise<PaginatedProducts> {
  const result = await apiRequest<ProductCatalogItem[]>({
    method: 'GET',
    url: PRODUCTS_PATH,
    params: {
      page,
      limit,
      active: true,
      ...(search.trim() ? { search: search.trim() } : {}),
    },
  });
  if (!result.meta) {
    throw new Error('El catálogo no incluyó la paginación esperada');
  }
  return { products: result.data, meta: result.meta };
}

export async function createOrder(
  input: CreatePurchaseOrderInput,
  idempotencyKey: string,
): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder, CreatePurchaseOrderInput>({
    method: 'POST',
    url: ORDERS_PATH,
    data: input,
    idempotencyKey,
  });
  return result.data;
}

export async function updateOrder(
  orderId: string,
  input: UpdatePurchaseOrderInput,
): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder, UpdatePurchaseOrderInput>({
    method: 'PUT',
    url: `${ORDERS_PATH}/${orderId}`,
    data: input,
  });
  return result.data;
}

export async function getOrderHistory(
  orderId: string,
): Promise<PurchaseOrderHistoryEntry[]> {
  const result = await apiRequest<PurchaseOrderHistoryEntry[]>({
    method: 'GET',
    url: `${ORDERS_PATH}/${orderId}/history`,
  });
  return result.data;
}

export async function submitOrder(
  orderId: string,
  input: OrderTransitionInput,
  idempotencyKey: string,
): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder, OrderTransitionInput>({
    method: 'POST',
    url: `${ORDERS_PATH}/${orderId}/submit`,
    data: input,
    idempotencyKey,
  });
  return result.data;
}

export async function cancelOrder(
  orderId: string,
  input: OrderTransitionInput,
  idempotencyKey: string,
): Promise<PurchaseOrder> {
  const result = await apiRequest<PurchaseOrder, OrderTransitionInput>({
    method: 'POST',
    url: `${ORDERS_PATH}/${orderId}/cancel`,
    data: input,
    idempotencyKey,
  });
  return result.data;
}

/** Proveedores usados antes que coinciden con lo escrito, para sugerirlos. */
export async function listSuppliers(
  search: string,
  limit = 10,
): Promise<SupplierSuggestion[]> {
  const result = await apiRequest<SupplierSuggestion[]>({
    method: 'GET',
    url: SUPPLIERS_PATH,
    params: { search, limit },
  });
  return result.data;
}
