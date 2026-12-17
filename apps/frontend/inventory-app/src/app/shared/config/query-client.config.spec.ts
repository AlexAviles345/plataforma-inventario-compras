import { describe, expect, it } from 'vitest';
import { ApiError } from '@shared/services/api-error';
import { projectionDelay, projectionRetry } from './query-client.config';

describe('consistencia eventual', () => {
  const pending = (seconds = 2) =>
    new ApiError('Pendiente', {
      statusCode: 409,
      code: 'PROJECTION_NOT_READY',
      source: 'inventory',
      retryAfterSeconds: seconds,
    });
  it('reintenta solo proyecciones y conserva el plazo del servidor', () => {
    expect(projectionRetry(0, pending())).toBe(true);
    expect(projectionRetry(3, pending())).toBe(false);
    expect(projectionDelay(0, pending(4))).toBe(4000);
    expect(projectionRetry(0, pending(60))).toBe(false);
    expect(
      projectionRetry(
        0,
        new ApiError('Inactivo', {
          statusCode: 409,
          code: 'PRODUCT_INACTIVE',
          source: 'inventory',
        }),
      ),
    ).toBe(false);
    expect(projectionRetry(0, new Error('Red'))).toBe(false);
  });
});
