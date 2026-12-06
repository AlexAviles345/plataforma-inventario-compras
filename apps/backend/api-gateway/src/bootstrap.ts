import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { rateLimit } from 'express-rate-limit';
import { AppModule } from './app.module';
import { SCHEMA_PATHS } from './auth/jwt.guard';
import {
  GatewayExceptionFilter,
  sendGatewayError,
} from './common/http-exception.filter';
import { requestContext } from './common/request-context';

/**
 * Normaliza la ruta para el limitador: sin query, decodificada, en minúsculas,
 * sin barras duplicadas ni finales. Así `/api/auth/LOGIN/` cuenta igual que
 * `/api/auth/login` aunque el servicio destino acepte ambas variantes.
 */
export function normalizeSessionPath(url: string): string {
  const path = url.split('?')[0];
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Una secuencia de escape inválida se compara sin decodificar.
  }
  return decoded
    .toLowerCase()
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '');
}

function sessionRateLimit(
  path: string,
  limit: number,
  message: string,
  method = 'POST',
) {
  return rateLimit({
    windowMs: 60000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (request) =>
      request.method !== method ||
      normalizeSessionPath(request.originalUrl) !== path,
    handler: (_request, response) =>
      sendGatewayError(response, 429, 'RATE_LIMITED', message),
  });
}

export async function createGateway(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  const config = app.get(ConfigService);
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  const trustedProxyIps = config.getOrThrow<string[]>('TRUSTED_PROXY_IPS');
  app.set('trust proxy', trustedProxyIps.length ? trustedProxyIps : false);
  app.disable('x-powered-by');
  app.use(requestContext);
  app.enableCors({
    origin: config.getOrThrow<string[]>('CORS_ORIGINS'),
    credentials: true,
    exposedHeaders: [
      'X-Request-Id',
      'Retry-After',
      'RateLimit',
      'RateLimit-Policy',
    ],
  });
  app.useGlobalFilters(new GatewayExceptionFilter());
  app.use(
    sessionRateLimit(
      '/api/auth/login',
      10,
      'Demasiados intentos de autenticación',
    ),
  );
  app.use(
    sessionRateLimit(
      '/api/auth/refresh',
      30,
      'Demasiados intentos de renovación',
    ),
  );
  app.use(
    sessionRateLimit(
      '/api/auth/me/password',
      10,
      'Demasiados intentos de cambio de contraseña',
      'PUT',
    ),
  );
  if (config.getOrThrow<boolean>('DOCS_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('TechDistribution API Gateway')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, document, {
      explorer: true,
      swaggerOptions: {
        urls: SCHEMA_PATHS.map((url, index) => ({
          url,
          name: ['Auth', 'Inventory', 'Purchases'][index],
        })),
      },
    });
  }
  return app;
}
