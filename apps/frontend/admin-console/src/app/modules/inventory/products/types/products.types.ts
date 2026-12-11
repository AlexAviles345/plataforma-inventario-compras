import type { PaginationMeta } from '@shared/types/api-envelope.types';

export interface InventoryProduct {
  id: string;
  sku: string;
  name: string;
  unit: 'UNIT';
  stockOnHand: number;
  active: boolean;
  version: number;
  createdBy: string;
  /** Nombre visible según la proyección de Inventario; null si aún no se sincroniza. */
  createdByName: string | null;
  updatedBy: string;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductsListFilters {
  page: number;
  limit: number;
  search?: string;
  active?: boolean;
}

export interface PaginatedProducts {
  products: InventoryProduct[];
  meta: PaginationMeta;
}

export interface CreateProductInput {
  sku: string;
  name: string;
  unit: 'UNIT';
  stockOnHand: number;
}

export interface UpdateProductInput {
  expectedVersion: number;
  sku: string;
  name: string;
  stockOnHand: number;
  active: boolean;
  reason?: string;
}

export interface ProductStockStatItem {
  id: string;
  sku: string;
  name: string;
  stockOnHand: number;
}

export interface InventoryProductsStats {
  totalProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  outOfStockProducts: number;
  totalUnitsOnHand: number;
  lowStockProducts?: ProductStockStatItem[];
  topStockProducts?: ProductStockStatItem[];
}
