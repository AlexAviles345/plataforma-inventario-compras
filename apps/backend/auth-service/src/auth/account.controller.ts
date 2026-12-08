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
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import { ResponseMessage } from '../common/api-response';
import { UsersService } from '../users/users.service';
import { AccountGuard } from './account.guard';
import { CurrentPrincipal, type Principal } from './admin.guard';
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

@ApiTags('account')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('me')
export class AccountController {
  constructor(
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Perfil obtenido exitosamente')
  @ApiOperation({
    summary: 'Perfil y asignaciones actuales del usuario autenticado',
  })
  @ApiOkResponse({
    description: 'id, email, displayName y assignments; nunca credenciales',
    schema: {
      type: 'object',
      properties: {
        error: { type: 'boolean', example: false },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string' },
        data: {
          type: 'object',
          required: ['id', 'email', 'displayName', 'assignments'],
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string', format: 'email' },
            displayName: { type: 'string' },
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
      displayName: user.displayName,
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
