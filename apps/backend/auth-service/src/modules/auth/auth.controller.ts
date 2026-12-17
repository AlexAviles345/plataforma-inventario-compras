import {
  Body,
  Controller,
  Header,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
  ApiExtraModels,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../common/responses/api-response';
import { AuthService } from './services/auth.service';
import { IssuedTokenDto, LoginDto, SessionScopeDto } from './dto/login.dto';
import type { Request, Response } from 'express';
import {
  clearSessionCookies,
  csrfCookieName,
  readCookie,
  refreshCookieName,
  sessionCookieScope,
  setSessionCookies,
} from './utils/session-cookies';

@ApiTags('auth')
@ApiExtraModels(IssuedTokenDto)
@Controller()
export class AuthController {
  private readonly secureCookies: boolean;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    this.secureCookies = config.getOrThrow<boolean>('REFRESH_COOKIE_SECURE');
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Inicio de sesión exitoso')
  @ApiOperation({
    summary: 'Inicia una sesión independiente para el cliente solicitado',
    description:
      'Público. Con system emite sólo el token y las cookies de esa app. Sin system crea la sesión de consola con los sistemas asignados. Credenciales inválidas responden el mismo 401.',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        error: { type: 'boolean', example: false },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Inicio de sesión exitoso' },
        data: { $ref: getSchemaPath(IssuedTokenDto) },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS' })
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.auth.login(body);
    setSessionCookies(
      response,
      session.credentials,
      this.secureCookies,
      sessionCookieScope(body.system),
    );
    return session.token;
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Sesión renovada exitosamente')
  @ApiOperation({
    summary: 'Rota la sesión seleccionada y emite otro access token',
  })
  @ApiOkResponse({ type: IssuedTokenDto })
  @ApiUnauthorizedResponse({ description: 'INVALID_REFRESH_TOKEN' })
  async refresh(
    @Body() body: SessionScopeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const scope = sessionCookieScope(body.system);
      const session = await this.auth.refresh(
        this.sessionInput(request, body.system),
      );
      setSessionCookies(
        response,
        session.credentials,
        this.secureCookies,
        scope,
      );
      return session.token;
    } catch (error) {
      clearSessionCookies(
        response,
        this.secureCookies,
        sessionCookieScope(body.system),
      );
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Sesión cerrada exitosamente')
  @ApiOperation({ summary: 'Revoca la sesión renovable y limpia sus cookies' })
  @ApiOkResponse({ description: 'Operación idempotente' })
  async logout(
    @Body() body: SessionScopeDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      await this.auth.logout(this.sessionInput(request, body.system));
      return null;
    } finally {
      clearSessionCookies(
        response,
        this.secureCookies,
        sessionCookieScope(body.system),
      );
    }
  }

  private sessionInput(request: Request, system?: SessionScopeDto['system']) {
    const csrfHeader = request.header('x-csrf-token');
    const scope = sessionCookieScope(system);
    return {
      refreshToken: readCookie(request, refreshCookieName(scope)),
      csrfCookie: readCookie(request, csrfCookieName(scope)),
      ...(csrfHeader ? { csrfHeader } : {}),
      ...(system ? { system } : {}),
    };
  }
}
