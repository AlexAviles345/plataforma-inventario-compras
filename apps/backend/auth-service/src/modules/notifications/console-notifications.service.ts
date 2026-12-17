import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthDomainError, ErrorCode } from '../../common/errors/errors';
import { ConsoleNotificationEntity } from './entities/console-notification.entity';
import { assertConsoleAccess } from '../account/console-access';

export interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPage {
  items: NotificationView[];
  /** Id del último aviso de la página; null cuando no hay más. */
  nextCursor: string | null;
  unreadCount: number;
}

export interface NotificationSummary {
  unreadCount: number;
  latest: NotificationView | null;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

/**
 * Avisos de la consola del usuario autenticado. Se pagina por cursor (el id
 * del último aviso recibido) en orden de creación descendente, para que la
 * carga progresiva no repita ni salte avisos cuando llegan nuevos.
 */
@Injectable()
export class ConsoleNotificationsService {
  constructor(private readonly database: DataSource) {}

  assertAccess(userId: string): Promise<void> {
    return assertConsoleAccess(this.database, userId);
  }

  async list(
    userId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<NotificationPage> {
    await this.assertAccess(userId);
    const query = this.repository()
      .createQueryBuilder('n')
      .where('n.user_id = :userId', { userId })
      .orderBy('n.created_at', 'DESC')
      .addOrderBy('n.id', 'DESC')
      .take(limit + 1);
    if (cursor) {
      const anchor = await this.repository().findOneBy({ id: cursor, userId });
      if (!anchor)
        throw new AuthDomainError(
          400,
          ErrorCode.VALIDATION_ERROR,
          'La solicitud contiene datos inválidos',
          [
            {
              field: 'cursor',
              code: 'INVALID_CURSOR',
              message: 'El cursor no corresponde a un aviso tuyo',
            },
          ],
        );
      // Se compara contra la fila en la base: la fecha en JS pierde los
      // microsegundos y la carga progresiva podría saltarse avisos.
      query.andWhere(
        '(n.created_at, n.id) < (SELECT c.created_at, c.id FROM console_notifications c WHERE c.id = :cursor)',
        { cursor: anchor.id },
      );
    }
    const rows = await query.getMany();
    const items = rows.slice(0, limit).map(view);
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
      unreadCount: await this.unreadCount(userId),
    };
  }

  async markRead(userId: string, id: string): Promise<{ unreadCount: number }> {
    await this.assertAccess(userId);
    const result = await this.database.query<{ id: string }[]>(
      `UPDATE console_notifications SET read_at = COALESCE(read_at, now())
        WHERE id = $1 AND user_id = $2 RETURNING id`,
      [id, userId],
    );
    // pg devuelve [filas, conteo] en UPDATE ... RETURNING.
    const rows = Array.isArray(result[0]) ? (result[0] as unknown[]) : result;
    if (rows.length === 0)
      throw new AuthDomainError(
        404,
        ErrorCode.RESOURCE_NOT_FOUND,
        'Aviso no encontrado',
      );
    return { unreadCount: await this.unreadCount(userId) };
  }

  async markAllRead(userId: string): Promise<{ unreadCount: number }> {
    await this.assertAccess(userId);
    await this.database.query(
      `UPDATE console_notifications SET read_at = now()
        WHERE user_id = $1 AND read_at IS NULL`,
      [userId],
    );
    return { unreadCount: 0 };
  }

  /** Lo que el flujo SSE compara en cada revisión: no leídos y el más reciente. */
  async summary(userId: string): Promise<NotificationSummary> {
    const latest = await this.repository().findOne({
      where: { userId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    return {
      unreadCount: await this.unreadCount(userId),
      latest: latest ? view(latest) : null,
    };
  }

  private unreadCount(userId: string): Promise<number> {
    return this.repository()
      .createQueryBuilder('n')
      .where('n.user_id = :userId AND n.read_at IS NULL', { userId })
      .getCount();
  }

  private repository() {
    return this.database.getRepository(ConsoleNotificationEntity);
  }
}

function view(row: ConsoleNotificationEntity): NotificationView {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}
