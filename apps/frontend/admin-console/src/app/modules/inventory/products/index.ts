// API pública del módulo: otros módulos solo importan desde aquí.
export * from './types/products.types';
export { ProductSearchableSelect } from './components/ProductSearchableSelect';
export { productQueryKeys } from './hooks/product-query-keys';
export {
  getInventoryProductsStats,
  listProducts,
} from './services/products.service';
