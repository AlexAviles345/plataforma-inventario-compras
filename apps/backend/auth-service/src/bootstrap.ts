import { NotFoundException, RequestMethod, type Type } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { NestFactory, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AuthExceptionFilter } from './common/errors/http-exception.filter';
import { createRequestContextMiddleware } from './common/request-context';
import { ResponseEnvelopeInterceptor } from './common/responses/response-envelope.interceptor';
import { createValidationPipe } from './common/validation';

const SESSION_ROUTES = [
  '/api/auth/login',
  '/api/auth/refresh',
  '/api/auth/logout',
];

/**
 * Express acepta por defecto barras finales y mayúsculas, y el adaptador de
 * Nest crea su router antes de que puedan cambiarse esas opciones. Responder
 * 404 a `/api/auth/login/` o `/api/auth/LOGIN` impide usarlas como alias que
 * eludan el limitador del Gateway, que solo cuenta la ruta exacta normalizada.
 */
export function rejectNonCanonicalRoutes(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  const path = request.path;
  const isAuthRoute = path.toLowerCase().startsWith('/api/auth/');
  const nonCanonical =
    (path.length > 1 && path.endsWith('/')) ||
    path.includes('//') ||
    (SESSION_ROUTES.includes(path.toLowerCase()) &&
      !SESSION_ROUTES.includes(path));
  if (isAuthRoute && nonCanonical) {
    next(new NotFoundException());
    return;
  }
  next();
}

/**
 * Crea la aplicación con toda la configuración transversal. `rootModule`
 * permite a las pruebas montar controladores adicionales sobre AppModule.
 */
export async function createAuthApplication(
  rootModule: Type = AppModule,
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(rootModule, {
    logger: process.env.NODE_ENV === 'test' ? false : undefined,
  });
  const config = app.get(ConfigService);
  const log = config.getOrThrow<string>('NODE_ENV') !== 'test';

  app.disable('x-powered-by');
  app.enableShutdownHooks();
  // Antes del body parser: los errores de parseo también llevan X-Request-Id.
  app.use(createRequestContextMiddleware({ log }));
  app.use(rejectNonCanonicalRoutes);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalInterceptors(
    new ResponseEnvelopeInterceptor(app.get(Reflector)),
  );
  app.useGlobalFilters(new AuthExceptionFilter({ log }));
  app.setGlobalPrefix('api/auth', {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });

  if (config.getOrThrow<boolean>('DOCS_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('TechDistribution Auth Service')
        .setDescription('Usuarios, sistemas, asignaciones y emisión de tokens')
        .setVersion('1.0')
        .addServer('/')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: '/api/auth/openapi.json',
    });
  }

  return app;
}
