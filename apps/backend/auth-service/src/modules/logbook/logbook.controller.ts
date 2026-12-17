import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminGuard,
  CurrentPrincipal,
  type Principal,
} from '../auth/guards/admin.guard';
import {
  PaginatedResult,
  ResponseMessage,
} from '../../common/responses/api-response';
import { AuthDomainError, ErrorCode } from '../../common/errors/errors';
import {
  ADMIN_AUTH_ERRORS,
  ApiErrors,
  ApiSuccess,
} from '../../common/responses/openapi';
import { ListLogbookQueryDto, LogbookEntryDto } from './dto/logbook.dto';
import { LogbookService } from './logbook.service';

@ApiTags('Bitácora')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('logbook')
export class LogbookController {
  constructor(private readonly logbook: LogbookService) {}

  @Get()
  @ResponseMessage('Bitácora obtenida exitosamente')
  @ApiOperation({
    summary: 'Consulta la bitácora de usuarios, accesos y sesiones',
    description:
      'Solo ADMIN con acceso a la consola. Más reciente primero; los filtros se combinan. Los valores protegidos (contraseñas) aparecen como [protegido].',
  })
  @ApiSuccess({
    status: 200,
    message: 'Bitácora obtenida exitosamente',
    model: LogbookEntryDto,
    paginated: true,
  })
  @ApiErrors(
    [400, 'VALIDATION_ERROR', 'La solicitud contiene datos inválidos'],
    ...ADMIN_AUTH_ERRORS,
  )
  async list(
    @Query() query: ListLogbookQueryDto,
    @CurrentPrincipal() principal: Principal,
  ) {
    if (!principal.consoleAccess)
      throw new AuthDomainError(
        403,
        ErrorCode.FORBIDDEN,
        'La bitácora solo se consulta desde la consola',
      );
    const { items, total } = await this.logbook.list(query);
    return new PaginatedResult(items, query.page, query.limit, total);
  }
}
