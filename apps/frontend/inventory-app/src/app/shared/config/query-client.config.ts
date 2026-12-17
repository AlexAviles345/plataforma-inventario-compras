import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@shared/services/api-error';

export const projectionRetry = (count: number, error: unknown) =>
  error instanceof ApiError &&
  error.code === 'PROJECTION_NOT_READY' &&
  (error.retryAfterSeconds ?? 2) <= 10 &&
  count < 3;
export const projectionDelay = (_count: number, error: unknown) =>
  (error instanceof ApiError ? (error.retryAfterSeconds ?? 2) : 2) * 1_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: projectionRetry,
      retryDelay: projectionDelay,
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: projectionRetry, retryDelay: projectionDelay },
  },
});
