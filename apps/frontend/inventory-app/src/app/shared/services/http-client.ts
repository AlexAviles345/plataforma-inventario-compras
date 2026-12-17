import axios, {
  AxiosHeaders,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';

import { ApiError, normalizeApiError } from './api-error';
import type {
  ApiSuccessResponse,
  PaginationMeta,
} from '@shared/types/api-envelope.types';
import {
  getValidSession,
  useSessionStore,
} from '@shared/stores/auth-session.store';

interface RequestMetadata {
  anonymous?: boolean;
  idempotencyKey?: string;
  /**
   * El 403 es una regla de negocio de la operación (por ejemplo, un sistema
   * que el ADMIN no administra) y no una pérdida del acceso a Inventario.
   */
  keepSessionOnForbidden?: boolean;
}

type InternalRequestConfig = InternalAxiosRequestConfig & RequestMetadata;
export type ApiRequestConfig<D = unknown> = AxiosRequestConfig<D> &
  RequestMetadata;

export interface ApiResult<T> {
  data: T;
  message: string;
  statusCode: number;
  meta?: PaginationMeta;
  requestId?: string;
}

function isSuccessEnvelope<T>(value: unknown): value is ApiSuccessResponse<T> {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ApiSuccessResponse<T>>;
  return (
    candidate.error === false &&
    typeof candidate.statusCode === 'number' &&
    typeof candidate.message === 'string' &&
    'data' in candidate
  );
}

const client = axios.create({
  headers: { Accept: 'application/json' },
  timeout: 15_000,
  withCredentials: true,
});

client.interceptors.request.use((request) => {
  const config = request as InternalRequestConfig;
  if (
    navigator.onLine === false &&
    !['get', 'head'].includes(config.method ?? 'get')
  ) {
    throw new ApiError('Sin conexión. Reconéctate para enviar la solicitud.', {
      code: 'NETWORK_ERROR',
      statusCode: 0,
      source: 'gateway',
    });
  }

  const headers = AxiosHeaders.from(config.headers);
  headers.set('X-Request-Id', crypto.randomUUID());
  if (config.idempotencyKey) {
    headers.set('Idempotency-Key', config.idempotencyKey);
  }
  if (!config.anonymous) {
    const session = getValidSession('INVENTORY');
    if (session) headers.set('Authorization', `Bearer ${session.accessToken}`);
  }
  config.headers = headers;
  return config;
});

client.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const normalized = normalizeApiError(error);
    const config = axios.isAxiosError(error)
      ? (error.config as InternalRequestConfig | undefined)
      : undefined;
    if (
      ((normalized.statusCode === 403 && !config?.keepSessionOnForbidden) ||
        (normalized.statusCode === 401 &&
          (normalized.code === 'AUTHENTICATION_REQUIRED' ||
            normalized.code === 'INVALID_TOKEN'))) &&
      axios.isAxiosError(error) &&
      !(error.config as InternalRequestConfig | undefined)?.anonymous
    ) {
      useSessionStore.getState().removeSystem('INVENTORY', normalized.message);
    }
    return Promise.reject(normalized);
  },
);

export async function apiRequest<T, D = unknown>(
  config: ApiRequestConfig<D>,
): Promise<ApiResult<T>> {
  const response = await client.request<ApiSuccessResponse<T>>(config);
  if (!isSuccessEnvelope<T>(response.data)) {
    throw new ApiError('La respuesta no cumple el contrato del API', {
      statusCode: response.status,
      code: 'INVALID_API_RESPONSE',
      source: 'gateway',
      requestId: response.headers['x-request-id'] as string | undefined,
    });
  }
  if (response.data.statusCode !== response.status) {
    throw new ApiError('El status HTTP no coincide con la respuesta', {
      statusCode: response.status,
      code: 'INVALID_API_RESPONSE',
      source: 'gateway',
      requestId: response.headers['x-request-id'] as string | undefined,
    });
  }
  return {
    data: response.data.data,
    message: response.data.message,
    statusCode: response.data.statusCode,
    meta: response.data.meta,
    requestId: response.headers['x-request-id'] as string | undefined,
  };
}
