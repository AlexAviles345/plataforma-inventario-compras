import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function stripUntrustedHeaders(request: Request): void {
  for (const header of Object.keys(request.headers)) {
    if (
      header.startsWith('x-user-') ||
      header.startsWith('x-forwarded-') ||
      header === 'forwarded'
    )
      delete request.headers[header];
  }
}

export function requestContext(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  // Express resuelve la IP usando únicamente los proxies autorizados. Conservar
  // el resultado antes de retirar los headers evita agrupar a todos los clientes
  // detrás de Nginx en una sola cuota de autenticación.
  const clientIp = request.ip;
  stripUntrustedHeaders(request);
  Object.defineProperty(request, 'ip', { value: clientIp, configurable: true });
  // Los servicios la guardan en su bitácora. Solo el Gateway la fija: la que
  // envíe el cliente nunca pasa.
  delete request.headers['x-client-ip'];
  if (clientIp)
    request.headers['x-client-ip'] = clientIp.replace(/^::ffff:/, '');
  const requestId = randomUUID();
  const path = request.path;
  request.headers['x-request-id'] = requestId;
  response.setHeader('X-Request-Id', requestId);
  const start = performance.now();
  let logged = false;
  const log = () => {
    if (logged) return;
    logged = true;
    console.info(
      JSON.stringify({
        service: 'api-gateway',
        type: 'http',
        requestId,
        method: request.method,
        path,
        status: response.statusCode,
        durationMs: Math.round(performance.now() - start),
        completed: response.writableFinished,
      }),
    );
  };
  response.once('finish', log);
  response.once('close', log);
  next();
}
