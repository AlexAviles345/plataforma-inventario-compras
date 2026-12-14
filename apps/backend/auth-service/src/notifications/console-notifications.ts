import type { EntityManager } from 'typeorm';
import { ConsoleNotificationEntity } from '../database/entities/console-notification.entity';

export interface NewConsoleNotification {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}

/**
 * Registra un aviso de consola dentro de la transacción del cambio que lo
 * origina: si el cambio se revierte, el aviso tampoco existe.
 */
export async function enqueueConsoleNotification(
  manager: EntityManager,
  notification: NewConsoleNotification,
): Promise<void> {
  await manager.insert(ConsoleNotificationEntity, {
    userId: notification.userId,
    type: notification.type,
    title: notification.title.slice(0, 200),
    body: notification.body.slice(0, 500),
    link: notification.link ?? null,
  });
}
