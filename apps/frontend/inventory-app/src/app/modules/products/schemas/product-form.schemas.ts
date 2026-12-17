import { z } from 'zod';

export const MAX_STOCK = Number.MAX_SAFE_INTEGER;
export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, 'Ingresa el SKU')
    .max(64, 'Máximo 64 caracteres')
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      'Usa letras, números, punto, guion o guion bajo',
    ),
  name: z
    .string()
    .trim()
    .min(1, 'Ingresa el nombre')
    .max(200, 'Máximo 200 caracteres'),
  stockOnHand: z
    .number({ error: 'Ingresa una existencia válida' })
    .int('Usa piezas enteras')
    .min(0, 'La existencia no puede ser negativa')
    .max(MAX_STOCK, 'Existencia fuera de rango'),
  active: z.boolean(),
  reason: z.string().trim().max(500, 'Máximo 500 caracteres'),
});
export type ProductValues = z.infer<typeof productSchema>;
export const adjustmentSchema = z
  .object({
    mode: z.enum(['count', 'in', 'out']),
    quantity: z
      .number({ error: 'Ingresa una cantidad válida' })
      .int('Usa piezas enteras')
      .min(0, 'No puede ser negativa')
      .max(MAX_STOCK, 'Cantidad fuera de rango'),
    reason: z
      .string()
      .trim()
      .min(1, 'Explica el motivo del ajuste')
      .max(500, 'Máximo 500 caracteres'),
  })
  .superRefine((value, context) => {
    if (value.mode !== 'count' && value.quantity === 0)
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Ingresa al menos una pieza',
      });
  });
export type AdjustmentValues = z.infer<typeof adjustmentSchema>;
export function finalStock(
  current: number,
  mode: AdjustmentValues['mode'],
  quantity: number,
): number {
  const result =
    mode === 'count'
      ? quantity
      : mode === 'in'
        ? current + quantity
        : current - quantity;
  if (!Number.isSafeInteger(result) || result < 0 || result > MAX_STOCK)
    throw new Error(
      'El ajuste debe dejar una existencia entera entre 0 y el máximo permitido',
    );
  return result;
}
