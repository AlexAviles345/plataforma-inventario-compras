import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { Response } from 'express';
import { ResponseMessage } from '../common/api-response';
import { AccountGuard } from './account.guard';
import { CurrentPrincipal, type Principal } from './admin.guard';
import {
  ConsoleNotificationsService,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from './console-notifications.service';

/** Cada cuánto revisa el flujo SSE si hay avisos nuevos. */
const STREAM_POLL_MS = 3000;
/** Latido para que nginx (15 s de lectura) y el Gateway no cierren el flujo. */
const STREAM_HEARTBEAT_MS = 9000;
/**
 * Duración máxima de un flujo. El cliente se reconecta con su token vigente,
 * así un acceso revocado deja de recibir avisos en pocos minutos.
 */
const STREAM_MAX_MS = 5 * 60_000;

class ListNotificationsQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'nextCursor de la página anterior',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: `Debe estar entre 1 y ${MAX_PAGE_SIZE}` })
  @Max(MAX_PAGE_SIZE, { message: `Debe estar entre 1 y ${MAX_PAGE_SIZE}` })
  limit: number = DEFAULT_PAGE_SIZE;
}

const NOTIFICATION_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    type: { type: 'string', example: 'ACCESS_CHANGED' },
    title: { type: 'string' },
    body: { type: 'string' },
    link: { type: 'string', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    readAt: { type: 'string', format: 'date-time', nullable: true },
  },
};

const envelope = (data: object) => ({
  schema: {
    type: 'object',
    properties: {
      error: { type: 'boolean', example: false },
      statusCode: { type: 'integer', example: 200 },
      message: { type: 'string' },
      data,
    },
  },
});

const UNREAD_SCHEMA = {
  type: 'object',
  properties: { unreadCount: { type: 'integer', example: 0 } },
};

@ApiTags('account')
@ApiBearerAuth()
@UseGuards(AccountGuard)
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: ConsoleNotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Avisos obtenidos exitosamente')
  @ApiOperation({
    summary: 'Avisos de la consola del usuario autenticado',
    description:
      'Más recientes primero. Para la página siguiente se envía cursor = nextCursor. Solo usuarios con acceso a la consola (403).',
  })
  @ApiOkResponse(
    envelope({
      type: 'object',
      properties: {
        items: { type: 'array', items: NOTIFICATION_SCHEMA },
        nextCursor: { type: 'string', format: 'uuid', nullable: true },
        unreadCount: { type: 'integer' },
      },
    }),
  )
  list(
    @CurrentPrincipal() principal: Principal,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notifications.list(principal.userId, query.cursor, query.limit);
  }

  @Post('read-all')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Avisos marcados como leídos')
  @ApiOperation({ summary: 'Marca como leídos todos los avisos propios' })
  @ApiOkResponse(envelope(UNREAD_SCHEMA))
  readAll(@CurrentPrincipal() principal: Principal) {
    return this.notifications.markAllRead(principal.userId);
  }

  @Post(':id/read')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ResponseMessage('Aviso marcado como leído')
  @ApiOperation({ summary: 'Marca como leído un aviso propio' })
  @ApiOkResponse(envelope(UNREAD_SCHEMA))
  read(
    @CurrentPrincipal() principal: Principal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notifications.markRead(principal.userId, id);
  }

  @Get('stream')
  @ApiOperation({
    summary: 'Avisos en tiempo real (Server-Sent Events)',
    description:
      'Envía `event: notifications` con {unreadCount, latest} al conectar y cada vez que cambian; comentarios de latido cada 9 s. Se cierra a los 5 minutos y el cliente se reconecta con su token vigente.',
  })
  async stream(
    @CurrentPrincipal() principal: Principal,
    @Res() response: Response,
  ): Promise<void> {
    await this.notifications.assertAccess(principal.userId);
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    response.write('retry: 5000\n\n');

    let lastState = '';
    let lastWrite = Date.now();
    let closed = false;
    const write = (chunk: string) => {
      if (closed) return;
      response.write(chunk);
      lastWrite = Date.now();
    };
    const check = async () => {
      const summary = await this.notifications.summary(principal.userId);
      const state = `${summary.unreadCount}|${summary.latest?.id ?? ''}|${summary.latest?.readAt ?? ''}`;
      if (state === lastState) return;
      lastState = state;
      write(`event: notifications\ndata: ${JSON.stringify(summary)}\n\n`);
    };
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      clearTimeout(limit);
      response.end();
    };
    let checking = false;
    const timer = setInterval(() => {
      // Si la base tarda más que el intervalo, no se apilan revisiones.
      if (checking) return;
      checking = true;
      check()
        .then(() => {
          if (Date.now() - lastWrite >= STREAM_HEARTBEAT_MS)
            write(': ping\n\n');
        })
        .catch(close)
        .finally(() => {
          checking = false;
        });
    }, STREAM_POLL_MS);
    const limit = setTimeout(close, STREAM_MAX_MS);
    // 'close' de la respuesta avisa cuando el cliente corta la conexión.
    response.on('close', close);
    await check().catch(close);
  }
}
