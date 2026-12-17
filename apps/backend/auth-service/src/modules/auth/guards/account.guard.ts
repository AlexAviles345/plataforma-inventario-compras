import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { AuthDomainError, ErrorCode } from '../../../common/errors/errors';
import { setRequestActor } from '../../../common/request-context';
import type { Principal } from './admin.guard';
import { TokenService } from '../services/token.service';

/** Autenticación propia de Auth, independiente de los headers del Gateway. */
@Injectable()
export class AccountGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly database: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { principal?: Principal }>();
    if (!request.headers.authorization)
      throw new AuthDomainError(
        401,
        ErrorCode.AUTHENTICATION_REQUIRED,
        'Token no proporcionado',
        [],
        { 'WWW-Authenticate': 'Bearer' },
      );
    const match =
      /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(
        request.headers.authorization ?? '',
      );
    if (!match)
      throw new AuthDomainError(
        401,
        ErrorCode.INVALID_TOKEN,
        'Token inválido o expirado',
        [],
        { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
      );
    const claims = await this.tokens.verify(match[1]);
    const [user] = await this.database.query<{ id: string }[]>(
      `SELECT u.id FROM users u JOIN user_systems us ON us.user_id = u.id
        WHERE u.id = $1 AND u.active AND us.system_code = $2 AND us.role = $3`,
      [claims.sub, claims.system, claims.role],
    );
    if (!user)
      throw new AuthDomainError(
        401,
        ErrorCode.INVALID_TOKEN,
        'Token inválido o expirado',
        [],
        { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
      );
    request.principal = {
      userId: claims.sub,
      email: claims.email,
      system: claims.system,
      role: claims.role,
    };
    setRequestActor({
      userId: claims.sub,
      role: claims.role,
      system: claims.system,
    });
    return true;
  }
}
