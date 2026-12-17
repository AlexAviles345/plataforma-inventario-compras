import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import type { Role, SystemCode } from '../../../common/access-matrix';
import { LogbookAction, recordLogbookEvent } from '../../logbook/logbook';
import { AuthDomainError, ErrorCode } from '../../../common/errors/errors';
import {
  TokenService,
  type IssuedSystemToken,
  type IssuedToken,
} from './token.service';

const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface RefreshCredentials {
  refreshToken: string;
  csrfToken: string;
  maxAgeSeconds: number;
}

export interface RenewableSession {
  token: IssuedToken;
  credentials: RefreshCredentials;
}

export interface SystemAssignment {
  system: SystemCode;
  role: Role;
  ttl: number;
}

interface SessionPrincipal {
  userId: string;
  email: string;
  role: Role;
  system: SystemCode;
}

interface RefreshRow {
  id: string;
  family_id: string;
  user_id: string;
  system_code: SystemCode;
  csrf_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_id: string | null;
  email: string;
  active: boolean;
  console_access: boolean;
  role: Role | null;
  ttl: number;
}

interface UserSystemAssignmentRow {
  system_code: SystemCode;
  role: Role;
  ttl: number;
}

type RotationResult =
  | {
      status: 'rotated';
      principal: SessionPrincipal;
      ttl: number;
      assignments: SystemAssignment[];
      credentials: RefreshCredentials;
    }
  | { status: 'invalid' };

const hashSecret = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');

function safeTextEqual(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left, 'utf8').digest();
  const rightHash = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(leftHash, rightHash);
}

function newSecret(): string {
  return randomBytes(32).toString('base64url');
}

const invalidRefresh = () =>
  new AuthDomainError(
    401,
    ErrorCode.INVALID_REFRESH_TOKEN,
    'La sesión no es válida o ha expirado',
  );

const invalidCsrf = () =>
  new AuthDomainError(
    403,
    ErrorCode.CSRF_VALIDATION_FAILED,
    'No fue posible validar la solicitud',
  );

@Injectable()
export class RefreshSessionService {
  private readonly ttlSeconds: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly tokens: TokenService,
    config: ConfigService,
  ) {
    this.ttlSeconds = config.getOrThrow<number>('REFRESH_TOKEN_TTL_SECONDS');
  }

  async start(
    principal: SessionPrincipal,
    accessTokenTtl: number,
    assignments: SystemAssignment[] = [],
    verifiedPasswordHash?: string,
  ): Promise<RenewableSession> {
    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlSeconds * 1_000);
    const credentials = this.createCredentials(this.ttlSeconds);

    return this.dataSource.transaction(async (manager) => {
      // El cambio de contraseña toma FOR UPDATE sobre esta misma fila.
      // El login se confirma antes de la revocación o rechaza el hash anterior.
      const [user] = await manager.query<
        { active: boolean; password_hash: string }[]
      >('SELECT active, password_hash FROM users WHERE id = $1 FOR SHARE', [
        principal.userId,
      ]);
      if (
        !user?.active ||
        (verifiedPasswordHash !== undefined &&
          user.password_hash !== verifiedPasswordHash)
      )
        throw new AuthDomainError(
          401,
          ErrorCode.INVALID_CREDENTIALS,
          'Credenciales inválidas',
        );
      await manager.query(
        `INSERT INTO refresh_sessions
        (id, family_id, user_id, system_code, token_hash, csrf_hash,
         created_at, expires_at)
       VALUES ($1, $1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          principal.userId,
          principal.system,
          hashSecret(credentials.refreshToken),
          hashSecret(credentials.csrfToken),
          now,
          expiresAt,
        ],
      );

      return {
        token: await this.issueTokenBundle(
          principal,
          accessTokenTtl,
          assignments,
        ),
        credentials,
      };
    });
  }

  async rotate(input: {
    refreshToken?: string;
    csrfCookie?: string;
    csrfHeader?: string;
    system?: SystemCode;
  }): Promise<RenewableSession> {
    if (!input.refreshToken || !SECRET_PATTERN.test(input.refreshToken))
      throw invalidRefresh();
    const refreshToken = input.refreshToken;
    const tokenHash = hashSecret(refreshToken);

    const rotation = await this.dataSource.transaction(
      async (manager): Promise<RotationResult> => {
        // Orden uniforme de bloqueos: usuario -> sesión. Así una revocación
        // no deja escapar un hijo insertado por una rotación concurrente.
        const [identity] = await manager.query<{ user_id: string }[]>(
          'SELECT user_id FROM refresh_sessions WHERE token_hash = $1',
          [tokenHash],
        );
        if (!identity) return { status: 'invalid' };
        await manager.query('SELECT id FROM users WHERE id = $1 FOR SHARE', [
          identity.user_id,
        ]);
        const [row] = await manager.query<RefreshRow[]>(
          `SELECT rs.id, rs.family_id, rs.user_id, rs.system_code,
                  rs.csrf_hash, rs.expires_at, rs.revoked_at,
                  rs.replaced_by_id, u.email, u.active, u.console_access,
                  us.role,
                  s.access_token_ttl_seconds AS ttl
             FROM refresh_sessions rs
             JOIN users u ON u.id = rs.user_id
             JOIN systems s ON s.code = rs.system_code
             LEFT JOIN user_systems us
               ON us.user_id = rs.user_id
              AND us.system_code = rs.system_code
            WHERE rs.token_hash = $1
            FOR UPDATE OF rs`,
          [tokenHash],
        );
        if (!row) return { status: 'invalid' };

        if (input.system && row.system_code !== input.system)
          return { status: 'invalid' };

        this.assertCsrf(row.csrf_hash, input.csrfCookie, input.csrfHeader);

        const now = new Date();
        if (row.revoked_at || row.replaced_by_id) {
          await this.revokeFamily(manager, row.family_id, now);
          await recordLogbookEvent(manager, {
            module: 'Sesiones',
            entity: 'Usuario',
            recordId: row.user_id,
            userId: row.user_id,
            action: LogbookAction.REFRESH_TOKEN_REUSE,
            description: 'Reúso de un token de sesión ya rotado',
            isSuccessful: false,
            errorMessage: 'Se revocaron todas las sesiones de esa familia',
            data: { familyId: row.family_id, system: row.system_code },
          });
          return { status: 'invalid' };
        }

        // Sin `system` la sesión es de la consola: perder ese acceso la cierra.
        const lostConsole = !input.system && !row.console_access;
        if (row.expires_at <= now || !row.active || !row.role || lostConsole) {
          await this.revokeFamily(manager, row.family_id, now);
          return { status: 'invalid' };
        }

        const assignmentRows = input.system
          ? []
          : await manager.query<UserSystemAssignmentRow[]>(
              `SELECT us.system_code, us.role, s.access_token_ttl_seconds AS ttl
                 FROM user_systems us
                 JOIN systems s ON s.code = us.system_code
                WHERE us.user_id = $1
                ORDER BY s.code ASC`,
              [row.user_id],
            );

        const successorId = randomUUID();
        const remainingSeconds = Math.max(
          1,
          Math.floor((row.expires_at.getTime() - now.getTime()) / 1_000),
        );
        const credentials = this.createCredentials(remainingSeconds);

        await manager.query(
          `INSERT INTO refresh_sessions
            (id, family_id, user_id, system_code, token_hash, csrf_hash,
             created_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            successorId,
            row.family_id,
            row.user_id,
            row.system_code,
            hashSecret(credentials.refreshToken),
            hashSecret(credentials.csrfToken),
            now,
            row.expires_at,
          ],
        );
        await manager.query(
          `UPDATE refresh_sessions
              SET replaced_by_id = $2, last_used_at = $3
            WHERE id = $1`,
          [row.id, successorId, now],
        );

        return {
          status: 'rotated',
          principal: {
            userId: row.user_id,
            email: row.email,
            role: row.role,
            system: row.system_code,
          },
          ttl: this.tokens.effectiveTtl(row.ttl),
          assignments: assignmentRows.map((item) => ({
            system: item.system_code,
            role: item.role,
            ttl: item.ttl,
          })),
          credentials,
        };
      },
    );

    if (rotation.status === 'invalid') throw invalidRefresh();
    return {
      token: await this.issueTokenBundle(
        rotation.principal,
        rotation.ttl,
        rotation.assignments,
      ),
      credentials: rotation.credentials,
    };
  }

  private async issueTokenBundle(
    principal: SessionPrincipal,
    primaryTtl: number,
    assignments: SystemAssignment[],
  ): Promise<IssuedToken> {
    const primaryToken = await this.tokens.issue(principal, primaryTtl);
    const additionalAssignments = assignments.filter(
      (item) => item.system !== principal.system,
    );
    const additionalTokens: IssuedSystemToken[] = await Promise.all(
      additionalAssignments.map((assignment) =>
        this.tokens.issue(
          {
            userId: principal.userId,
            email: principal.email,
            role: assignment.role,
            system: assignment.system,
          },
          this.tokens.effectiveTtl(assignment.ttl),
        ),
      ),
    );
    return {
      ...primaryToken,
      tokens: [primaryToken, ...additionalTokens],
    };
  }

  async revoke(input: {
    refreshToken?: string;
    csrfCookie?: string;
    csrfHeader?: string;
    system?: SystemCode;
  }): Promise<void> {
    if (!input.refreshToken || !SECRET_PATTERN.test(input.refreshToken)) return;

    await this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query<
        Pick<
          RefreshRow,
          'family_id' | 'csrf_hash' | 'system_code' | 'user_id'
        >[]
      >(
        `SELECT family_id, csrf_hash, system_code, user_id
           FROM refresh_sessions
          WHERE token_hash = $1
          FOR UPDATE`,
        [hashSecret(input.refreshToken!)],
      );
      if (!row) return;
      if (input.system && row.system_code !== input.system) return;
      this.assertCsrf(row.csrf_hash, input.csrfCookie, input.csrfHeader);
      await this.revokeFamily(manager, row.family_id, new Date());
      await recordLogbookEvent(manager, {
        module: 'Sesiones',
        entity: 'Usuario',
        recordId: row.user_id,
        userId: row.user_id,
        action: LogbookAction.LOGOUT,
        description: 'Cierre de sesión',
        data: { system: row.system_code },
      });
    });
  }

  private createCredentials(maxAgeSeconds: number): RefreshCredentials {
    return {
      refreshToken: newSecret(),
      csrfToken: newSecret(),
      maxAgeSeconds,
    };
  }

  private assertCsrf(
    expectedHash: string,
    cookie?: string,
    header?: string,
  ): void {
    if (
      !cookie ||
      !header ||
      !SECRET_PATTERN.test(cookie) ||
      !SECRET_PATTERN.test(header) ||
      !safeTextEqual(cookie, header) ||
      !safeTextEqual(hashSecret(header), expectedHash)
    )
      throw invalidCsrf();
  }

  /**
   * Elimina las familias cuya expiración absoluta venció hace más de
   * `graceMs`. Pasada esa fecha ningún token de la familia es aceptado, así que
   * ya no aporta evidencia para detectar reutilización. Primero desvincula las
   * rotaciones porque la llave foránea entre ellas es RESTRICT.
   */
  async purgeExpired(
    now = new Date(),
    graceMs = 24 * 60 * 60_000,
  ): Promise<number> {
    const cutoff = new Date(now.getTime() - graceMs);
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE refresh_sessions
            SET replaced_by_id = NULL
          WHERE expires_at < $1 AND replaced_by_id IS NOT NULL`,
        [cutoff],
      );
      const result: unknown = await manager.query(
        `DELETE FROM refresh_sessions WHERE expires_at < $1`,
        [cutoff],
      );
      return Array.isArray(result) && typeof result[1] === 'number'
        ? result[1]
        : 0;
    });
  }

  private async revokeFamily(
    manager: EntityManager,
    familyId: string,
    revokedAt: Date,
  ): Promise<void> {
    await manager.query(
      `UPDATE refresh_sessions
          SET revoked_at = COALESCE(revoked_at, $2)
        WHERE family_id = $1`,
      [familyId, revokedAt],
    );
  }
}
