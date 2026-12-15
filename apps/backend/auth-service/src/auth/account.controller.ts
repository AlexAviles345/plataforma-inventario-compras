import {
  Body,
  Controller,
  Get,
  Header,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { ResponseMessage } from '../common/api-response';
import {
  THEMES,
  type Theme,
} from '../database/entities/console-preference.entity';
import { UsersService } from '../users/users.service';
import { AccountGuard } from './account.guard';
import { CurrentPrincipal, type Principal } from './admin.guard';
import { ConsolePreferencesService } from './console-preferences.service';
import { clearAllSessionCookies } from './session-cookies';

class ChangePasswordDto {
  @ApiProperty({ format: 'password', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ format: 'password', minLength: 8, maxLength: 128 })
  @IsString()
  newPassword!: string;
}

class UpdateConsolePreferencesDto {
  @ApiProperty({ enum: [...THEMES], example: 'dark' })
  @IsIn(THEMES)
  theme!: Theme;
}

const PREFERENCES_SCHEMA = {
  type: 'object',
  properties: {
    error: { type: 'boolean', example: false },
    statusCode: { type: 'integer', example: 200 },
    message: { type: 'string' },
    data: {
      type: 'object',
      required: ['theme', 'updatedAt'],
      properties: {
        theme: { type: 'string', enum: [...THEMES] },
        updatedAt: { type: 'string', format: 'date-time', nullable: true },
      },
    },
  },
};

@ApiTags('account')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('me')
export class AccountController {
  constructor(
    private readonly users: UsersService,
    private readonly config: ConfigService,
    private readonly preferences: ConsolePreferencesService,
  ) {}

  @Get('preferences')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Preferencias obtenidas exitosamente')
  @ApiOperation({
    summary: 'Preferencias de la consola del usuario autenticado',
    description:
      'Solo usuarios con acceso a la consola (403 FORBIDDEN). Sin preferencias guardadas responde theme: system y updatedAt: null. Inventario y Compras guardan las suyas en su propio servicio.',
  })
  @ApiOkResponse({ schema: PREFERENCES_SCHEMA })
  getPreferences(@CurrentPrincipal() principal: Principal) {
    return this.preferences.get(principal.userId);
  }

  @Put('preferences')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Preferencias actualizadas exitosamente')
  @ApiOperation({
    summary: 'Guarda las preferencias de la consola del usuario autenticado',
    description: 'Solo usuarios con acceso a la consola (403 FORBIDDEN).',
  })
  @ApiOkResponse({ schema: PREFERENCES_SCHEMA })
  updatePreferences(
    @CurrentPrincipal() principal: Principal,
    @Body() input: UpdateConsolePreferencesDto,
  ) {
    return this.preferences.update(principal.userId, input.theme);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Perfil obtenido exitosamente')
  @ApiOperation({
    summary: 'Perfil y asignaciones actuales del usuario autenticado',
  })
  @ApiOkResponse({
    description:
      'Datos de la cuenta y de la persona, y asignaciones; nunca credenciales',
    schema: {
      type: 'object',
      properties: {
        error: { type: 'boolean', example: false },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string' },
        data: {
          type: 'object',
          required: [
            'id',
            'email',
            'givenNames',
            'firstSurname',
            'secondSurname',
            'fullName',
            'phone',
            'jobTitle',
            'employeeNumber',
            'consoleAccess',
            'createdAt',
            'assignments',
          ],
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            givenNames: { type: 'string' },
            firstSurname: { type: 'string' },
            secondSurname: { type: 'string', nullable: true },
            fullName: {
              type: 'string',
              description: 'Nombre(s) y apellidos; solo lectura',
            },
            phone: { type: 'string', nullable: true },
            jobTitle: { type: 'string', nullable: true },
            employeeNumber: { type: 'string', nullable: true },
            consoleAccess: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
            assignments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  system: { type: 'string', enum: ['INVENTORY', 'PURCHASES'] },
                  role: {
                    type: 'string',
                    enum: ['ADMIN', 'INVENTORY_MANAGER', 'PURCHASES_AGENT'],
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  async profile(@CurrentPrincipal() principal: Principal) {
    const user = await this.users.findById(principal.userId);
    return {
      id: user.id,
      email: user.email,
      givenNames: user.givenNames,
      firstSurname: user.firstSurname,
      secondSurname: user.secondSurname,
      fullName: user.fullName,
      phone: user.phone,
      jobTitle: user.jobTitle,
      employeeNumber: user.employeeNumber,
      consoleAccess: user.consoleAccess,
      createdAt: user.createdAt,
      assignments: user.assignments,
    };
  }

  @Put('password')
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Contraseña actualizada exitosamente')
  @ApiOperation({
    summary:
      'Cambia la contraseña central y revoca todas las sesiones renovables',
  })
  @ApiOkResponse({
    description: 'data: null. Se requiere iniciar sesión nuevamente.',
    schema: {
      type: 'object',
      properties: {
        error: { type: 'boolean', example: false },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string' },
        data: { nullable: true, example: null },
      },
    },
  })
  async password(
    @CurrentPrincipal() principal: Principal,
    @Body() input: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.users.changeOwnPassword(
      principal.userId,
      input.currentPassword,
      input.newPassword,
    );
    clearAllSessionCookies(
      response,
      this.config.getOrThrow<boolean>('REFRESH_COOKIE_SECURE'),
    );
    return null;
  }
}
