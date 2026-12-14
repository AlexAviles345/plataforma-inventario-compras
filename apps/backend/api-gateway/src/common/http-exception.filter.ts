import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ServerResponse } from 'node:http';

/** Códigos estables que el Gateway emite cuando el error se origina en él. */
export type GatewayErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTHENTICATION_REQUIRED'
  | 'INVALID_TOKEN'
  | 'FORBIDDEN'
  | 'RESOURCE_NOT_FOUND'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_TIMEOUT';

/** Excepción con código de negocio explícito para el contrato de errores. */
export class GatewayException extends HttpException {
  constructor(
    status: number,
    readonly code: GatewayErrorCode,
    message: string,
  ) {
    super(message, status);
  }
}

const DEFAULTS: Record<number, [GatewayErrorCode, string]> = {
  400: ['VALIDATION_ERROR', 'La solicitud contiene datos inválidos'],
  401: ['INVALID_TOKEN', 'Token inválido o expirado'],
  403: ['FORBIDDEN', 'No tienes permiso para esta operación'],
  404: ['RESOURCE_NOT_FOUND', 'Recurso no encontrado'],
  413: ['PAYLOAD_TOO_LARGE', 'Cuerpo de petición demasiado grande'],
  429: ['RATE_LIMITED', 'Demasiadas solicitudes'],
};

export function sendGatewayError(
  response: ServerResponse,
  status: number,
  code: GatewayErrorCode,
  message: string,
): void {
  if (response.writableEnded || response.destroyed) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(
    JSON.stringify({
      error: true,
      statusCode: status,
      code,
      message,
      source: 'gateway',
      timestamp: new Date().toISOString(),
    }),
  );
}

@Catch()
export class GatewayExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    if (exception instanceof GatewayException) {
      sendGatewayError(
        response,
        exception.getStatus(),
        exception.code,
        exception.message,
      );
      return;
    }
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const known = DEFAULTS[status];
    if (known) {
      sendGatewayError(response, status, known[0], known[1]);
      return;
    }
    console.error(
      JSON.stringify({
        service: 'api-gateway',
        type: 'error',
        status,
        error: exception instanceof Error ? exception.name : 'UnknownError',
      }),
    );
    sendGatewayError(
      response,
      status >= 500 ? status : HttpStatus.INTERNAL_SERVER_ERROR,
      'INTERNAL_ERROR',
      'Error interno del API Gateway',
    );
  }
}
