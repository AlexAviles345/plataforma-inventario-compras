import type { PaginationMeta } from '@shared/types/api-envelope.types';

export interface Product {
  id: string;
  sku: string;
  name: string;
  unit: 'UNIT';
  stockOnHand: number;
  active: boolean;
  version: number;
  createdBy: string;
  createdByName: string | null;
  updatedBy: string;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface StockItem {
  id: string;
  sku: string;
  name: string;
  stockOnHand: number;
}
export interface ProductStats {
  totalProducts: number;
  activeProducts: number;
  inactiveProducts: number;
  outOfStockProducts: number;
  totalUnitsOnHand: number;
  lowStockProducts: StockItem[];
  topStockProducts: StockItem[];
}
export interface Adjustment {
  id: string;
  productVersion: number;
  adjustmentType: 'INITIAL' | 'CORRECTION';
  previousStock: number;
  newStock: number;
  delta: number;
  reason: string;
  actorUserId: string;
  actorName: string | null;
  requestId: string;
  createdAt: string;
}
export interface ProductInput {
  sku: string;
  name: string;
  stockOnHand: number;
}
export interface ProductUpdate extends ProductInput {
  expectedVersion: number;
  active: boolean;
  reason?: string;
}
export interface Filters {
  stockAtMost?: string;
  sku?: string;
  sort?: string;
  page: number;
  limit: number;
  search?: string;
  active?: string;
}
export interface Page<T> {
  items: T[];
  meta: PaginationMeta;
}
