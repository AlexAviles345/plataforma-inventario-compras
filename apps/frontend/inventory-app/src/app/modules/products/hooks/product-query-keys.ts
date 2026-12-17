export const productKeys = {
  all: ['inventory-products'] as const,
  detail: (id: string) => ['inventory-products', 'detail', id] as const,
};
