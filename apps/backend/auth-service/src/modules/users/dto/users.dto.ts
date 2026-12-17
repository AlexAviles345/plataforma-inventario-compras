import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/responses/api-response';
import {
  ROLES,
  SYSTEM_CODES,
  type Role,
  type SystemCode,
} from '../../../common/access-matrix';
import {
  EMAIL_MAX_LENGTH,
  EMPLOYEE_NUMBER_MAX_LENGTH,
  JOB_TITLE_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PERSON_NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
} from '../rules/user-rules';

/**
 * Los DTO solo validan tipos y forma. Formato de email, longitudes, política
 * de contraseñas y matriz rol/sistema los aplica el dominio (`user-rules.ts`)
 * con los mismos `details[].field`, porque también los usa el bootstrap.
 */

const PERSON_DOCS = {
  givenNames: {
    example: 'María Fernanda',
    minLength: 1,
    maxLength: PERSON_NAME_MAX_LENGTH,
    description: 'Se recortan y colapsan los espacios',
  },
  firstSurname: {
    example: 'López',
    minLength: 1,
    maxLength: PERSON_NAME_MAX_LENGTH,
  },
  secondSurname: {
    type: String,
    example: 'Hernández',
    maxLength: PERSON_NAME_MAX_LENGTH,
    nullable: true,
    description: 'Opcional; null o cadena vacía lo borran',
  },
  phone: {
    type: String,
    example: '+52 777 123 4567',
    maxLength: PHONE_MAX_LENGTH,
    nullable: true,
    description:
      'Teléfono o extensión de trabajo: 7 a 20 dígitos, espacios, paréntesis, guiones y un + inicial',
  },
  jobTitle: {
    type: String,
    example: 'Jefa de almacén',
    maxLength: JOB_TITLE_MAX_LENGTH,
    nullable: true,
  },
  employeeNumber: {
    type: String,
    example: 'EMP-0042',
    maxLength: EMPLOYEE_NUMBER_MAX_LENGTH,
    nullable: true,
    description:
      'Letras, dígitos y guiones; se guarda en mayúsculas y es único cuando se captura',
  },
} as const;

export class AssignmentDto {
  @ApiProperty({ enum: SYSTEM_CODES, example: 'INVENTORY' })
  @IsString()
  system!: string;

  @ApiProperty({
    enum: ROLES,
    example: 'INVENTORY_MANAGER',
    description:
      'INVENTORY admite ADMIN o INVENTORY_MANAGER; PURCHASES admite ADMIN o PURCHASES_AGENT',
  })
  @IsString()
  role!: string;
}

export class CreateUserDto {
  @ApiProperty({
    example: 'gestor@techdistribution.com',
    maxLength: EMAIL_MAX_LENGTH,
    description: 'Se normaliza con trim + lowercase',
  })
  @IsString()
  email!: string;

  @ApiProperty(PERSON_DOCS.givenNames)
  @IsString()
  givenNames!: string;

  @ApiProperty(PERSON_DOCS.firstSurname)
  @IsString()
  firstSurname!: string;

  @ApiPropertyOptional(PERSON_DOCS.secondSurname)
  @IsOptional()
  @IsString()
  secondSurname?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.phone)
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.jobTitle)
  @IsOptional()
  @IsString()
  jobTitle?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.employeeNumber)
  @IsOptional()
  @IsString()
  employeeNumber?: string | null;

  @ApiProperty({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: 'Se rechazan contraseñas comunes',
  })
  @IsString()
  password!: string;

  @ApiProperty({ type: [AssignmentDto], maxItems: 2 })
  @IsArray()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments!: AssignmentDto[];

  @ApiPropertyOptional({
    example: false,
    default: false,
    description:
      'Permite entrar a la consola de administración. Solo lo otorga quien ya tiene ese acceso',
  })
  @IsOptional()
  @IsBoolean()
  consoleAccess?: boolean;
}

/** Actualización parcial: los campos omitidos se conservan. */
export class UpdateUserDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({ example: 'gestor@techdistribution.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional(PERSON_DOCS.givenNames)
  @IsOptional()
  @IsString()
  givenNames?: string;

  @ApiPropertyOptional(PERSON_DOCS.firstSurname)
  @IsOptional()
  @IsString()
  firstSurname?: string;

  @ApiPropertyOptional(PERSON_DOCS.secondSurname)
  @IsOptional()
  @IsString()
  secondSurname?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.phone)
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.jobTitle)
  @IsOptional()
  @IsString()
  jobTitle?: string | null;

  @ApiPropertyOptional(PERSON_DOCS.employeeNumber)
  @IsOptional()
  @IsString()
  employeeNumber?: string | null;

  @ApiPropertyOptional({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  password?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'false desactiva al usuario (no hay borrado físico)',
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    type: [AssignmentDto],
    maxItems: 2,
    description: 'Reemplaza la lista completa de asignaciones',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments?: AssignmentDto[];

  @ApiPropertyOptional({
    example: true,
    description:
      'Otorga o retira el acceso a la consola. Solo lo cambia quien ya tiene ese acceso',
  })
  @IsOptional()
  @IsBoolean()
  consoleAccess?: boolean;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: SYSTEM_CODES,
    description:
      'Solo usuarios con acceso a ese sistema. Sin acceso a la consola se aplica siempre el sistema del token',
  })
  @IsOptional()
  @IsIn(SYSTEM_CODES, { message: 'Debe ser INVENTORY o PURCHASES' })
  system?: SystemCode;

  @ApiPropertyOptional({
    example: 'gestor@techdistribution.com',
    description:
      'Coincidencia exacta del email normalizado. Permite encontrar una cuenta existente para darle acceso',
  })
  @IsOptional()
  @IsString()
  email?: string;
}

export class AssignmentResponseDto {
  @ApiProperty({ enum: SYSTEM_CODES }) system!: SystemCode;
  @ApiProperty({ enum: ROLES }) role!: Role;
}

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'gestor@techdistribution.com' }) email!: string;
  @ApiProperty({ example: 'María Fernanda' }) givenNames!: string;
  @ApiProperty({ example: 'López' }) firstSurname!: string;
  @ApiProperty({ example: 'Hernández', type: String, nullable: true })
  secondSurname!: string | null;
  @ApiProperty({
    example: 'María Fernanda López Hernández',
    description: 'Calculado con nombre(s) y apellidos; solo lectura',
  })
  fullName!: string;
  @ApiProperty({ example: '+52 777 123 4567', type: String, nullable: true })
  phone!: string | null;
  @ApiProperty({ example: 'Jefa de almacén', type: String, nullable: true })
  jobTitle!: string | null;
  @ApiProperty({ example: 'EMP-0042', type: String, nullable: true })
  employeeNumber!: string | null;
  @ApiProperty({ example: true }) active!: boolean;
  @ApiProperty({ example: false }) consoleAccess!: boolean;
  @ApiProperty({ example: 1 }) version!: number;
  @ApiProperty({ type: [AssignmentResponseDto] })
  assignments!: AssignmentResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class UserStatsResponseDto {
  @ApiProperty({ example: 12 }) totalUsers!: number;
  @ApiProperty({ example: 10 }) activeUsers!: number;
  @ApiProperty({ example: 2 }) inactiveUsers!: number;
  @ApiProperty({ example: 8 }) inventoryUsers!: number;
  @ApiProperty({ example: 7 }) purchasesUsers!: number;
  @ApiProperty({ example: 2 }) adminUsers!: number;
}
