import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import type { Role, SystemCode } from '../../../common/access-matrix';
import { AuthDomainError, ErrorCode } from '../../../common/errors/errors';
import { setRequestActor } from '../../../common/request-context';
import { TokenService } from '../services/token.service';

/** Identidad autenticada de la petición, derivada del token ya validado. */
export interface Principal {
  userId: string;
  email: string;
  role: Role;
  system: SystemCode;
  /**
   * Solo AdminGuard lo establece: sistemas donde el actor es ADMIN según la
   * base, no según el token. Acota qué asignaciones y cuentas puede gestionar.
   */
  adminSystems?: readonly SystemCode[];
  /** Solo AdminGuard lo establece: si el actor entra a la consola. */
  consoleAccess?: boolean;
}

type AuthenticatedRequest = Request & { principal?: Principal };

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

const forbidden = () =>
  new AuthDomainError(
    403,
    ErrorCode.FORBIDDEN,
    'Se requiere rol ADMIN para esta operación',
  );

/**
 * Protege las rutas administrativas de Auth. No confía en los headers
 * `x-user-*` del Gateway: revalida el JWT del header Authorization y exige
 * `role: ADMIN` (de cualquiera de los dos sistemas). Como Auth es dueño de los
 * usuarios, además comprueba que el usuario siga activo y conserve el rol ADMIN
 * en ese sistema, así una desactivación surte efecto de inmediato aquí. Deja en
 * `adminSystems` todos los sistemas donde es ADMIN: UsersService limita a ellos
 * las asignaciones y cuentas que puede modificar. `consoleAccess` distingue a
 * quien administra desde la consola de quien lo hace desde la app de un sistema.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header)
      throw new AuthDomainError(
        401,
        ErrorCode.AUTHENTICATION_REQUIRED,
        'Token no proporcionado',
        [],
        { 'WWW-Authenticate': 'Bearer' },
      );
    const match = BEARER.exec(header);
    if (!match)
      throw new AuthDomainError(
        401,
        ErrorCode.INVALID_TOKEN,
        'Token inválido o expirado',
        [],
        { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
      );

    const claims = await this.tokens.verify(match[1]);
    if (claims.role !== 'ADMIN') throw forbidden();

    const [state] = await this.dataSource.query<
      {
        active: boolean;
        console_access: boolean;
        admin_systems: SystemCode[];
      }[]
    >(
      `SELECT u.active, u.console_access,
              COALESCE(
                json_agg(us.system_code ORDER BY us.system_code)
                  FILTER (WHERE us.role = 'ADMIN'),
                '[]'::json
              ) AS admin_systems
         FROM users u
         LEFT JOIN user_systems us ON us.user_id = u.id
        WHERE u.id = $1
        GROUP BY u.id`,
      [claims.sub],
    );
    if (!state?.active)
      throw new AuthDomainError(
        401,
        ErrorCode.INVALID_TOKEN,
        'Token inválido o expirado',
        [],
        { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
      );
    if (!state.admin_systems.includes(claims.system)) throw forbidden();

    request.principal = {
      userId: claims.sub,
      email: claims.email,
      role: claims.role,
      system: claims.system,
      adminSystems: state.admin_systems,
      consoleAccess: state.console_access,
    };
    setRequestActor({
      userId: claims.sub,
      role: claims.role,
      system: claims.system,
    });
    return true;
  }
}

/** Inyecta el `Principal` establecido por AdminGuard o AccountGuard. */
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal => {
    const { principal } = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    if (!principal)
      throw new Error(
        'CurrentPrincipal requiere un guard de autenticación en la ruta',
      );
    return principal;
  },
);
