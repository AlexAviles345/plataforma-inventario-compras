import { describe, expect, it } from 'vitest';

import { ApiError } from '@/app/api/error';
import {
  MAX_PROJECTION_RETRIES,
  projectionRetryDelay,
  shouldRetryProjection,
} from '@/app/orders/projection-retry';

function projectionError(retryAfterSeconds?: number) {
  return new ApiError('Proyección pendiente', {
    statusCode: 409,
    code: 'PROJECTION_NOT_READY',
    source: 'purchases',
    retryAfterSeconds,
  });
}

describe('reintentos de proyección', () => {
  it('limita los reintentos automáticos y respeta Retry-After', () => {
    const error = projectionError(4);
    expect(shouldRetryProjection(0, error)).toBe(true);
    expect(shouldRetryProjection(MAX_PROJECTION_RETRIES - 1, error)).toBe(true);
    expect(shouldRetryProjection(MAX_PROJECTION_RETRIES, error)).toBe(false);
    expect(projectionRetryDelay(0, error)).toBe(4_000);
  });

  it('no reintenta errores que requieren intervención del usuario', () => {
    const error = new ApiError('Producto inactivo', {
      statusCode: 409,
      code: 'PRODUCT_INACTIVE',
      source: 'purchases',
    });
    expect(shouldRetryProjection(0, error)).toBe(false);
  });
});
