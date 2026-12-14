import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { AdminGuard } from './admin.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccountController } from './account.controller';
import { AccountGuard } from './account.guard';
import { ConsoleNotificationsService } from './console-notifications.service';
import { ConsolePreferencesService } from './console-preferences.service';
import { NotificationsController } from './notifications.controller';
import { RefreshSessionPurger } from './refresh-session-purger';
import { RefreshSessionService } from './refresh-session.service';
import { TokenService } from './token.service';

/**
 * Login, emisión y validación de tokens. `JwtModule` se registra sin opciones:
 * `TokenService` pasa secreto, algoritmo, emisor y audiencia en cada llamada.
 */
@Module({
  imports: [JwtModule.register({}), UsersModule],
  controllers: [AuthController, AccountController, NotificationsController],
  providers: [
    AuthService,
    TokenService,
    RefreshSessionService,
    RefreshSessionPurger,
    AdminGuard,
    AccountGuard,
    ConsolePreferencesService,
    ConsoleNotificationsService,
  ],
  exports: [TokenService, AdminGuard],
})
export class AuthModule {}
