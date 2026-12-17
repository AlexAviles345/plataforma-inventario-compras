import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { AdminGuard } from './guards/admin.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './services/auth.service';
import { AccountGuard } from './guards/account.guard';
import { RefreshSessionPurger } from './services/refresh-session-purger';
import { RefreshSessionService } from './services/refresh-session.service';
import { TokenService } from './services/token.service';

/**
 * Login, emisión y validación de tokens. `JwtModule` se registra sin opciones:
 * `TokenService` pasa secreto, algoritmo, emisor y audiencia en cada llamada.
 */
@Module({
  imports: [JwtModule.register({}), UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    RefreshSessionService,
    RefreshSessionPurger,
    AdminGuard,
    AccountGuard,
  ],
  exports: [TokenService, AdminGuard, AccountGuard],
})
export class AuthModule {}
