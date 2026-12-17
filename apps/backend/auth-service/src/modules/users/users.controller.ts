import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AdminGuard,
  CurrentPrincipal,
  type Principal,
} from '../auth/guards/admin.guard';
import {
  PaginatedResult,
  ResponseMessage,
} from '../../common/responses/api-response';
import {
  ADMIN_AUTH_ERRORS,
  ApiErrors,
  ApiSuccess,
  type ErrorExample,
} from '../../common/responses/openapi';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserResponseDto,
  UserStatsResponseDto,
} from './dto/users.dto';
import { UsersService } from './services/users.service';

const VALIDATION: ErrorExample = [
  400,
  'VALIDATION_ERROR',
  'La solicitud contiene datos inválidos',
  [
    {
      field: 'assignments[0].role',
      code: 'ROLE_NOT_ALLOWED_FOR_SYSTEM',
      message:
        'Para INVENTORY el rol debe ser uno de: ADMIN, INVENTORY_MANAGER',
    },
  ],
];
const NOT_FOUND: ErrorExample = [
  404,
  'RESOURCE_NOT_FOUND',
  'El usuario no existe',
];
const EMAIL_TAKEN: ErrorExample = [
  409,
  'EMAIL_ALREADY_EXISTS',
  'Ya existe un usuario con ese email',
];
const OUT_OF_SCOPE: ErrorExample = [
  403,
  'FORBIDDEN',
  'La operación incluye sistemas que no administras',
  [
    {
      field: 'assignments',
      code: 'SYSTEM_NOT_ADMINISTERED',
      message: 'No administras el sistema INVENTORY',
    },
  ],
];

/** Contexto de escritura: alcance por sistema y acceso a la consola. */
const actorOf = (principal: Principal) => ({
  actorUserId: principal.userId,
  adminScope: principal.adminSystems ?? [],
  consoleAccess: principal.consoleAccess ?? false,
});

/**
 * Quien no entra a la consola administra desde la app de un sistema: solo ve
 * a los usuarios de ese sistema, salvo al buscar un email exacto para darle
 * acceso a una cuenta que ya existe.
 */
const visibleSystem = (principal: Principal) =>
  principal.consoleAccess ? undefined : principal.system;

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @HttpCode(201)
  @ResponseMessage('Usuario creado exitosamente')
  @ApiOperation({
    summary: 'Crea un usuario con sus asignaciones',
    description:
      'Solo ADMIN. Las asignaciones se limitan a los sistemas que administra el actor (403 FORBIDDEN, SYSTEM_NOT_ADMINISTERED) y solo quien entra a la consola otorga consoleAccess (CONSOLE_NOT_ADMINISTERED). Publica UserCreated mediante el outbox.',
  })
  @ApiSuccess({
    status: 201,
    message: 'Usuario creado exitosamente',
    model: UserResponseDto,
  })
  @ApiErrors(VALIDATION, ...ADMIN_AUTH_ERRORS, OUT_OF_SCOPE, EMAIL_TAKEN)
  async create(
    @Body() body: CreateUserDto,
    @CurrentPrincipal() principal: Principal,
    @Res({ passthrough: true }) response: Response,
  ) {
    const user = await this.users.createUser(body, actorOf(principal));
    response.location(`/api/auth/users/${user.id}`);
    return user;
  }

  @Get()
  @ResponseMessage('Usuarios obtenidos exitosamente')
  @ApiOperation({
    summary: 'Lista usuarios con sus asignaciones',
    description:
      'Solo ADMIN. Paginado y ordenado por email; nunca incluye el hash. Sin acceso a la consola solo lista usuarios del sistema del token, salvo al buscar un email exacto.',
  })
  @ApiSuccess({
    status: 200,
    message: 'Usuarios obtenidos exitosamente',
    model: UserResponseDto,
    paginated: true,
  })
  @ApiErrors(
    [400, 'VALIDATION_ERROR', 'La solicitud contiene datos inválidos'],
    ...ADMIN_AUTH_ERRORS,
  )
  async list(
    @Query() query: ListUsersQueryDto,
    @CurrentPrincipal() principal: Principal,
  ) {
    const { items, total } = await this.users.listUsers(
      query.page,
      query.limit,
      {
        excludeUserId: principal.userId,
        email: query.email,
        system:
          query.email === undefined
            ? (visibleSystem(principal) ?? query.system)
            : query.system,
      },
    );
    return new PaginatedResult(items, query.page, query.limit, total);
  }

  @Get('stats')
  @ResponseMessage('Estadísticas de usuarios obtenidas exitosamente')
  @ApiOperation({
    summary: 'Consulta estadísticas generales de usuarios y asignaciones',
    description: 'Solo ADMIN.',
  })
  @ApiSuccess({
    status: 200,
    message: 'Estadísticas de usuarios obtenidas exitosamente',
    model: UserStatsResponseDto,
  })
  @ApiErrors(...ADMIN_AUTH_ERRORS)
  stats() {
    return this.users.getStats();
  }

  @Get(':id')
  @ResponseMessage('Usuario obtenido exitosamente')
  @ApiOperation({
    summary: 'Consulta un usuario',
    description:
      'Solo ADMIN. Sin acceso a la consola, un usuario sin acceso al sistema del token responde 404.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiSuccess({
    status: 200,
    message: 'Usuario obtenido exitosamente',
    model: UserResponseDto,
  })
  @ApiErrors(...ADMIN_AUTH_ERRORS, NOT_FOUND)
  findOne(@Param('id') id: string, @CurrentPrincipal() principal: Principal) {
    return this.users.findById(id, visibleSystem(principal));
  }

  @Put(':id')
  @ResponseMessage('Usuario actualizado exitosamente')
  @ApiOperation({
    summary: 'Actualiza un usuario con control optimista',
    description:
      'Solo ADMIN. Parcial: conserva los campos omitidos; assignments reemplaza la lista. active:false desactiva. Un ADMIN de un solo sistema solo cambia asignaciones de ese sistema (SYSTEM_NOT_ADMINISTERED) y solo cambia email, nombre, contraseña o estado de usuarios sin asignaciones en otros sistemas (USER_OUTSIDE_ADMIN_SCOPE). Solo quien entra a la consola cambia consoleAccess (CONSOLE_NOT_ADMINISTERED) o la cuenta de otro usuario de consola. Todos responden 403 FORBIDDEN. Publica UserUpdated si cambia el snapshot público; consoleAccess no forma parte de él.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiSuccess({
    status: 200,
    message: 'Usuario actualizado exitosamente',
    model: UserResponseDto,
  })
  @ApiErrors(
    VALIDATION,
    ...ADMIN_AUTH_ERRORS,
    OUT_OF_SCOPE,
    NOT_FOUND,
    [409, 'VERSION_CONFLICT', 'El recurso fue modificado por otra operación'],
    EMAIL_TAKEN,
    [
      409,
      'LAST_ACTIVE_ADMIN',
      'No se puede desactivar ni retirar el rol al último administrador activo',
    ],
  )
  update(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @CurrentPrincipal() principal: Principal,
  ) {
    return this.users.updateUser(id, body, actorOf(principal));
  }
}
