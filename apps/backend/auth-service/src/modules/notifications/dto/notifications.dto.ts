import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../console-notifications.service';

export class ListNotificationsQueryDto {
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
