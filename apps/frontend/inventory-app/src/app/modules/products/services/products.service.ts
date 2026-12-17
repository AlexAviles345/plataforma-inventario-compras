import { apiRequest } from '@shared/services/http-client';
import type {
  Adjustment,
  Filters,
  Page,
  Product,
  ProductInput,
  ProductStats,
  ProductUpdate,
} from '../types/products.types';

const PATH = '/api/inventory/products';
export async function listProducts(filters: Filters): Promise<Page<Product>> {
  const response = await apiRequest<Product[]>({
    method: 'GET',
    url: PATH,
    params: {
      ...(filters.stockAtMost ? { stockAtMost: filters.stockAtMost } : {}),
      ...(filters.sku ? { sku: filters.sku } : {}),
      ...(filters.sort ? { sort: filters.sort } : {}),
      page: filters.page,
      limit: filters.limit,
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.active ? { active: filters.active } : {}),
    },
  });
  if (!response.meta) throw new Error('El catálogo no incluyó su paginación');
  return { items: response.data, meta: response.meta };
}
export async function getProduct(id: string) {
  return (await apiRequest<Product>({ method: 'GET', url: `${PATH}/${id}` }))
    .data;
}
export async function getStats() {
  return (
    await apiRequest<ProductStats>({ method: 'GET', url: `${PATH}/stats` })
  ).data;
}
export async function createProduct(input: ProductInput) {
  return (
    await apiRequest<Product, ProductInput>({
      method: 'POST',
      url: PATH,
      data: input,
    })
  ).data;
}
export async function updateProduct(id: string, input: ProductUpdate) {
  return (
    await apiRequest<Product, ProductUpdate>({
      method: 'PUT',
      url: `${PATH}/${id}`,
      data: input,
    })
  ).data;
}
export async function getHistory(
  id: string,
  page: number,
): Promise<Page<Adjustment>> {
  const response = await apiRequest<Adjustment[]>({
    method: 'GET',
    url: `${PATH}/${id}/stock-adjustments`,
    params: { page, limit: 20 },
  });
  if (!response.meta) throw new Error('El historial no incluyó su paginación');
  return { items: response.data, meta: response.meta };
}
