import { ApiError } from '@shared/services/api-error';

export const MAX_PROJECTION_RETRIES = 3;
const DEFAULT_RETRY_SECONDS = 2;

export function shouldRetryProjection(
  failureCount: number,
  error: unknown,
): boolean {
  return (
    error instanceof ApiError &&
    error.code === 'PROJECTION_NOT_READY' &&
    failureCount < MAX_PROJECTION_RETRIES
  );
}

export function projectionRetryDelay(
  _failureCount: number,
  error: unknown,
): number {
  const seconds =
    error instanceof ApiError
      ? (error.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS)
      : DEFAULT_RETRY_SECONDS;
  return seconds * 1_000;
}

export function isProjectionSyncing(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'PROJECTION_NOT_READY';
}
