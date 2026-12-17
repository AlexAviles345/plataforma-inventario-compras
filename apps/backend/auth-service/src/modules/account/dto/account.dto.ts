import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { THEMES, type Theme } from '../entities/console-preference.entity';

export class ChangePasswordDto {
  @ApiProperty({ format: 'password', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ format: 'password', minLength: 8, maxLength: 128 })
  @IsString()
  newPassword!: string;
}

export class UpdateConsolePreferencesDto {
  @ApiProperty({ enum: [...THEMES], example: 'dark' })
  @IsIn(THEMES)
  theme!: Theme;
}
