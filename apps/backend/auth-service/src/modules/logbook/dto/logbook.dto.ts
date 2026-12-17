import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/responses/api-response';

export const LOGBOOK_SOURCES = ['SYSTEM', 'JOB', 'DATABASE'] as const;
export type LogbookSource = (typeof LOGBOOK_SOURCES)[number];

export class ListLogbookQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsISO8601({}, { message: 'Debe ser una fecha ISO 8601' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsISO8601({}, { message: 'Debe ser una fecha ISO 8601' })
  to?: string;

  @ApiPropertyOptional({ enum: LOGBOOK_SOURCES })
  @IsOptional()
  @IsIn(LOGBOOK_SOURCES, { message: 'Debe ser SYSTEM, JOB o DATABASE' })
  source?: LogbookSource;

  @ApiPropertyOptional({ example: 'USER_UPDATED' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  action?: string;

  @ApiPropertyOptional({ example: 'Usuarios y accesos' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Quién hizo la acción' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un UUID' })
  userId?: string;

  @ApiPropertyOptional({ example: 'users' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  table?: string;

  @ApiPropertyOptional({ description: 'Registro afectado' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  recordId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un UUID' })
  requestId?: string;

  @ApiPropertyOptional({
    example: '42',
    description:
      'Id de una entrada: la devuelve junto con las demás filas de su misma transacción',
  })
  @IsOptional()
  @Matches(/^[1-9]\d{0,17}$/, { message: 'Debe ser un identificador numérico' })
  operationOf?: string;

  @ApiPropertyOptional({
    description: 'Solo exitosas (true) o fallidas (false)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'Debe ser true o false' })
  success?: boolean;

  @ApiPropertyOptional({ description: 'Texto en la descripción o el correo' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class LogbookUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) fullName!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}

export class LogbookEntryDto {
  @ApiProperty({ example: '42' }) id!: string;
  @ApiProperty({ enum: LOGBOOK_SOURCES }) source!: LogbookSource;
  @ApiProperty({ example: 'Usuarios y accesos' }) module!: string;
  @ApiProperty({ type: String, nullable: true }) entity!: string | null;
  @ApiProperty({ type: String, nullable: true }) affectedTable!: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'UPDATE' })
  operation!: string | null;
  @ApiProperty({ type: String, nullable: true }) recordId!: string | null;
  @ApiProperty({ example: 'USER_UPDATED' }) action!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) transactionId!: string | null;
  @ApiProperty({ type: String, nullable: true }) requestId!: string | null;
  @ApiProperty({ type: Object, nullable: true })
  previousData!: Record<string, unknown> | null;
  @ApiProperty({ type: Object, nullable: true })
  newData!: Record<string, unknown> | null;
  @ApiProperty({ type: LogbookUserDto, nullable: true })
  user!: LogbookUserDto | null;
  @ApiProperty({ type: String, nullable: true, example: 'INVENTORY:ADMIN' })
  userRole!: string | null;
  @ApiProperty({ example: 'auth_user' }) dbUser!: string;
  @ApiProperty({ type: String, nullable: true }) ip!: string | null;
  @ApiProperty({ type: String, nullable: true }) userAgent!: string | null;
  @ApiProperty() isSuccessful!: boolean;
  @ApiProperty({ type: String, nullable: true }) errorMessage!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
