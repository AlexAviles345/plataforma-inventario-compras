import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthDomainError, ErrorCode } from '../common/errors';
import {
  ConsolePreferenceEntity,
  type Theme,
} from '../database/entities/console-preference.entity';
import { UserEntity } from '../database/entities/user.entity';

export interface ConsolePreferences {
  theme: Theme;
  /** null mientras el usuario no haya guardado ninguna preferencia. */
  updatedAt: string | null;
}

const DEFAULTS: ConsolePreferences = { theme: 'system', updatedAt: null };

/** Preferencias de interfaz de la consola, ligadas al usuario y no al equipo. */
@Injectable()
export class ConsolePreferencesService {
  constructor(private readonly database: DataSource) {}

  async get(userId: string): Promise<ConsolePreferences> {
    await this.assertConsoleUser(userId);
    const row = await this.database
      .getRepository(ConsolePreferenceEntity)
      .findOneBy({ userId });
    return row ? this.view(row) : DEFAULTS;
  }

  async update(userId: string, theme: Theme): Promise<ConsolePreferences> {
    await this.assertConsoleUser(userId);
    const [row] = await this.database.query<
      { theme: Theme; updated_at: Date }[]
    >(
      `INSERT INTO console_preferences (user_id, theme, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (user_id)
       DO UPDATE SET theme = EXCLUDED.theme, updated_at = now()
       RETURNING theme, updated_at`,
      [userId, theme],
    );
    return { theme: row.theme, updatedAt: row.updated_at.toISOString() };
  }

  /** Solo quien entra a la consola tiene preferencias de consola. */
  private async assertConsoleUser(userId: string): Promise<void> {
    const user = await this.database.getRepository(UserEntity).findOne({
      select: { id: true, consoleAccess: true },
      where: { id: userId },
    });
    if (!user?.consoleAccess) {
      throw new AuthDomainError(
        403,
        ErrorCode.FORBIDDEN,
        'Tu cuenta no tiene acceso a la consola',
        [
          {
            code: 'CONSOLE_ACCESS_REQUIRED',
            message: 'Se requiere acceso a la consola',
          },
        ],
      );
    }
  }

  private view(row: ConsolePreferenceEntity): ConsolePreferences {
    return { theme: row.theme, updatedAt: row.updatedAt.toISOString() };
  }
}
