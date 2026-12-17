import { describe, expect, it } from 'vitest';
import {
  adjustmentSchema,
  finalStock,
  MAX_STOCK,
  productSchema,
} from './product-form.schemas';

describe('existencias y formularios', () => {
  it('calcula conteo, entrada y salida como existencias absolutas', () => {
    expect(finalStock(10, 'count', 0)).toBe(0);
    expect(finalStock(10, 'in', 3)).toBe(13);
    expect(finalStock(10, 'out', 3)).toBe(7);
  });
  it.each([
    [-1, 'count', 0.5],
    [10, 'out', 11],
    [MAX_STOCK, 'in', 1],
    [1, 'in', NaN],
  ] as const)(
    'rechaza resultados inválidos %s %s %s',
    (current, mode, quantity) => {
      expect(() => finalStock(current, mode, quantity)).toThrow();
    },
  );
  it('exige cantidades enteras y motivo saneado', () => {
    expect(
      adjustmentSchema.safeParse({ mode: 'out', quantity: 0, reason: 'Merma' })
        .success,
    ).toBe(false);
    expect(
      adjustmentSchema.safeParse({ mode: 'count', quantity: 0, reason: ' ' })
        .success,
    ).toBe(false);
    expect(
      adjustmentSchema.safeParse({
        mode: 'in',
        quantity: 1.5,
        reason: 'Entrada',
      }).success,
    ).toBe(false);
    expect(
      adjustmentSchema.parse({
        mode: 'count',
        quantity: 0,
        reason: ' Conteo físico ',
      }).reason,
    ).toBe('Conteo físico');
  });
  it('valida SKU, nombre, stock y motivo antes de enviar', () => {
    const valid = {
      sku: 'ABC-1',
      name: 'Producto',
      stockOnHand: 0,
      active: true,
      reason: '',
    };
    expect(productSchema.safeParse(valid).success).toBe(true);
    for (const update of [
      { sku: 'a b' },
      { name: '' },
      { stockOnHand: -1 },
      { stockOnHand: 1.2 },
      { stockOnHand: MAX_STOCK + 1 },
      { reason: 'x'.repeat(501) },
    ])
      expect(productSchema.safeParse({ ...valid, ...update }).success).toBe(
        false,
      );
  });
});
