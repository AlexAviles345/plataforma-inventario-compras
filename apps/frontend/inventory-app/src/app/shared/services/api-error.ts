import axios, { type AxiosError } from 'axios';

import type {
  ApiErrorResponse,
  FieldErrorDetail,
} from '@shared/types/api-envelope.types';

interface ApiErrorOptions {
  statusCode: number;
  code: string;
  source: string;
  details?: FieldErrorDetail[];
  requestId?: string;
  retryAfterSeconds?: number;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly source: string;
  readonly details?: FieldErrorDetail[];
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;

  constructor(message: string, options: ApiErrorOptions) {
    super(message, { cause: options.cause });
    this.name = 'ApiError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.source = options.source;
    this.details = options.details;
    this.requestId = options.requestId;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ApiErrorResponse>;
  return (
    candidate.error === true &&
    typeof candidate.statusCode === 'number' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string' &&
    typeof candidate.source === 'string'
  );
}

function parseRetryAfter(value: unknown): number | undefined {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!axios.isAxiosError(error)) {
    return new ApiError('No fue posible completar la solicitud', {
      statusCode: 0,
      code: 'NETWORK_ERROR',
      source: 'gateway',
      cause: error,
    });
  }

  const axiosError = error as AxiosError<unknown>;
  const body = axiosError.response?.data;
  const requestId = axiosError.response?.headers['x-request-id'] as
    | string
    | undefined;
  const retryAfterSeconds = parseRetryAfter(
    axiosError.response?.headers['retry-after'],
  );

  if (isApiErrorResponse(body)) {
    return new ApiError(body.message, {
      statusCode: body.statusCode,
      code: body.code,
      source: body.source,
      details: body.details,
      requestId,
      retryAfterSeconds,
      cause: error,
    });
  }

  return new ApiError(
    axiosError.response
      ? 'El servidor devolvió una respuesta no reconocida'
      : 'No se pudo establecer comunicación con el API Gateway',
    {
      statusCode: axiosError.response?.status ?? 0,
      code: axiosError.response ? 'INVALID_API_RESPONSE' : 'NETWORK_ERROR',
      source: 'gateway',
      requestId,
      retryAfterSeconds,
      cause: error,
    },
  );
}
