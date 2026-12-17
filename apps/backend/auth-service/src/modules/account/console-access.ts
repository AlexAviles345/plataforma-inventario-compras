import type { DataSource } from 'typeorm';
import { AuthDomainError, ErrorCode } from '../../common/errors/errors';
import { UserEntity } from '../users/entities/user.entity';

/** Solo quien entra a la consola tiene preferencias y avisos de consola. */
export async function assertConsoleAccess(
  database: DataSource,
  userId: string,
): Promise<void> {
  const user = await database.getRepository(UserEntity).findOne({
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
