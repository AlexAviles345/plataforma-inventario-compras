import { describe, expect, it } from 'vitest';

import { orderFormSchema } from '@/app/orders/order-form.schema';

const PRODUCT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PRODUCT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';

describe('esquema de captura de órdenes', () => {
  it('acepta hasta dos decimales y conserva las cantidades enteras', () => {
    const result = orderFormSchema.safeParse({
      supplierName: '  Proveedor Central  ',
      lines: [
        { productId: PRODUCT_A, quantity: 2, unitPrice: '1250.50' },
        { productId: PRODUCT_B, quantity: 1, unitPrice: '80' },
      ],
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.supplierName).toBe('Proveedor Central');
    }
  });

  it('rechaza productos repetidos, fracciones en cantidad y dinero impreciso', () => {
    const invalidAmounts = orderFormSchema.safeParse({
      supplierName: 'Proveedor',
      lines: [{ productId: PRODUCT_A, quantity: 1.5, unitPrice: '10.999' }],
    });
    const duplicatedProduct = orderFormSchema.safeParse({
      supplierName: 'Proveedor',
      lines: [
        { productId: PRODUCT_A, quantity: 1, unitPrice: '10.00' },
        { productId: PRODUCT_A, quantity: 1, unitPrice: '20.00' },
      ],
    });

    expect(invalidAmounts.success).toBe(false);
    if (!invalidAmounts.success) {
      expect(invalidAmounts.error.issues.map((issue) => issue.message)).toEqual(
        expect.arrayContaining([
          'La cantidad debe ser un entero',
          'Usa un importe positivo con máximo dos decimales',
        ]),
      );
    }
    expect(duplicatedProduct.success).toBe(false);
    if (!duplicatedProduct.success) {
      expect(
        duplicatedProduct.error.issues.map((issue) => issue.message),
      ).toContain('El producto ya está incluido en otra línea');
    }
  });
});
