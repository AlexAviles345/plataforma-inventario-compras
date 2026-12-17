import {
  EventSubscriber,
  type DataSource,
  type EntityManager,
  type EntitySubscriberInterface,
  type TransactionStartEvent,
} from 'typeorm';
import { currentRequestContext } from '../../common/request-context';

/** Acciones de negocio con nombre estable en la bitácora. */
export const LogbookAction = {
  BOOTSTRAP_ADMIN: 'BOOTSTRAP_ADMIN',
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_CHANGE_FAILED: 'PASSWORD_CHANGE_FAILED',
  LOGIN_SUCCEEDED: 'LOGIN_SUCCEEDED',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  REFRESH_TOKEN_REUSE: 'REFRESH_TOKEN_REUSE',
} as const;
export type LogbookAction = (typeof LogbookAction)[keyof typeof LogbookAction];

/** Valores del contexto tal como los recibe la base (`logbook.*`). */
function contextValues() {
  const context = currentRequestContext();
  const actor = context?.actor;
  return {
    source: context?.kind === 'HTTP' ? 'SYSTEM' : 'JOB',
    requestId: context?.requestId ?? null,
    userId: actor?.userId ?? null,
    userRole: actor
      ? actor.system
        ? `${actor.system}:${actor.role}`
        : actor.role
      : null,
    ip: context?.ip ?? null,
    userAgent: context?.userAgent ?? null,
  };
}

/**
 * Pasa el contexto de la petición a la base al iniciar cada transacción. Con
 * `set_config(..., true)` el valor vive solo dentro de la transacción, así que
 * nunca se filtra a otra petición que reutilice la conexión del pool.
 */
@EventSubscriber()
export class LogbookSubscriber implements EntitySubscriberInterface {
  async afterTransactionStart(event: TransactionStartEvent): Promise<void> {
    const values = contextValues();
    await event.queryRunner.query(
      `SELECT set_config('logbook.source', $1, true),
              set_config('logbook.request_id', $2, true),
              set_config('logbook.user_id', $3, true),
              set_config('logbook.user_role', $4, true),
              set_config('logbook.ip', $5, true),
              set_config('logbook.user_agent', $6, true)`,
      [
        values.source,
        values.requestId ?? '',
        values.userId ?? '',
        values.userRole ?? '',
        values.ip ?? '',
        values.userAgent ?? '',
      ],
    );
  }
}

/**
 * Nombra la operación de negocio de la transacción (por ejemplo
 * `USER_CREATED`). Se llama antes de escribir: el trigger lo copia en cada
 * fila que registra. Sin nombre, la acción es la operación SQL. El id de
 * correlación del outbox, si se da, sustituye al de la petición: así la
 * bitácora y el evento publicado comparten identificador aun fuera de HTTP.
 */
export async function describeTransaction(
  manager: EntityManager,
  action: LogbookAction,
  description: string,
  correlationId?: string,
): Promise<void> {
  await manager.query(
    `SELECT set_config('logbook.action', $1, true),
            set_config('logbook.description', $2, true),
            CASE WHEN $3::text IS NOT NULL
                 THEN set_config('logbook.request_id', $3::text, true) END`,
    [action, description, correlationId ?? null],
  );
}

export interface LogbookEvent {
  module: string;
  action: LogbookAction;
  description: string;
  entity?: string;
  recordId?: string | null;
  /** Usuario al que se refiere el evento si aún no hay persona autenticada. */
  userId?: string | null;
  isSuccessful?: boolean;
  errorMessage?: string;
  /** Metadatos saneados: nunca contraseñas, hashes ni tokens. */
  data?: Record<string, unknown>;
}

/**
 * Registra un evento que no es un cambio de filas: inicios de sesión,
 * intentos fallidos, detección de reúso de tokens. Un intento fallido se
 * registra fuera de la transacción que falla, para que no se pierda con ella.
 */
export async function recordLogbookEvent(
  executor: DataSource | EntityManager,
  event: LogbookEvent,
): Promise<void> {
  const values = contextValues();
  await executor.query(
    `INSERT INTO logbook (
       source, module, entity, record_id, action, description, request_id,
       new_data, user_application, user_role, ip, user_agent, is_successful,
       error_message
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      values.source,
      event.module,
      event.entity ?? null,
      event.recordId ?? null,
      event.action,
      event.description,
      values.requestId,
      event.data ? JSON.stringify(event.data) : null,
      values.userId ?? event.userId ?? null,
      values.userRole,
      values.ip,
      values.userAgent,
      event.isSuccessful ?? true,
      event.errorMessage ?? null,
    ],
  );
}
