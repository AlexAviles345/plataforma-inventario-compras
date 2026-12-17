import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AccountController } from './account.controller';
import { ConsolePreferencesService } from './console-preferences.service';

/** «Mi cuenta»: datos propios, cambio de contraseña y preferencias de consola. */
@Module({
  imports: [AuthModule, UsersModule],
  controllers: [AccountController],
  providers: [ConsolePreferencesService],
})
export class AccountModule {}
