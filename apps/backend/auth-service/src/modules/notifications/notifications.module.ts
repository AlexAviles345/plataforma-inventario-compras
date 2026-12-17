import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ConsoleNotificationsService } from './console-notifications.service';
import { NotificationsController } from './notifications.controller';

/** Avisos de la consola: listado, marcado como leído y flujo SSE. */
@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [ConsoleNotificationsService],
})
export class NotificationsModule {}
