import type { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions';
import { ConsoleNotificationEntity } from '../modules/notifications/entities/console-notification.entity';
import { ConsolePreferenceEntity } from '../modules/account/entities/console-preference.entity';
import { OutboxEventEntity } from '../modules/outbox/entities/outbox-event.entity';
import { RefreshSessionEntity } from '../modules/auth/entities/refresh-session.entity';
import { SystemEntity } from '../modules/users/entities/system.entity';
import { UserSystemEntity } from '../modules/users/entities/user-system.entity';
import { UserEntity } from '../modules/users/entities/user.entity';
import { CreateUsers1794614400001 } from './migrations/1794614400001-CreateUsers';
import { CreateSystems1794614400002 } from './migrations/1794614400002-CreateSystems';
import { CreateUserSystems1794614400003 } from './migrations/1794614400003-CreateUserSystems';
import { CreateAuthAuditLog1794614400004 } from './migrations/1794614400004-CreateAuthAuditLog';
import { CreateOutboxEvents1794614400005 } from './migrations/1794614400005-CreateOutboxEvents';
import { CreateRefreshSessions1794614400006 } from './migrations/1794614400006-CreateRefreshSessions';
import { AddUserConsoleAccess1794614400007 } from './migrations/1794614400007-AddUserConsoleAccess';
import { CreateConsolePreferences1794614400008 } from './migrations/1794614400008-CreateConsolePreferences';
import { CreateConsoleNotifications1794614400009 } from './migrations/1794614400009-CreateConsoleNotifications';
import { SplitUserPersonName1794614400010 } from './migrations/1794614400010-SplitUserPersonName';
import { CreateLogbook1794614400011 } from './migrations/1794614400011-CreateLogbook';
import { LogbookSubscriber } from '../modules/logbook/logbook';

/** Listas explícitas: no dependen de globs ni de si se ejecuta .ts o .js. */
export const ENTITIES = [
  UserEntity,
  SystemEntity,
  UserSystemEntity,
  OutboxEventEntity,
  RefreshSessionEntity,
  ConsolePreferenceEntity,
  ConsoleNotificationEntity,
];

export const MIGRATIONS = [
  CreateUsers1794614400001,
  CreateSystems1794614400002,
  CreateUserSystems1794614400003,
  CreateAuthAuditLog1794614400004,
  CreateOutboxEvents1794614400005,
  CreateRefreshSessions1794614400006,
  AddUserConsoleAccess1794614400007,
  CreateConsolePreferences1794614400008,
  CreateConsoleNotifications1794614400009,
  SplitUserPersonName1794614400010,
  CreateLogbook1794614400011,
];

export interface DatabaseSettings {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  poolMax: number;
}

/** Extrae la configuración de base de datos ya validada por validateEnvironment. */
export function databaseSettings(
  env: Record<string, unknown>,
): DatabaseSettings {
  return {
    host: env.DB_HOST as string,
    port: env.DB_PORT as number,
    database: env.DB_NAME as string,
    username: env.DB_USER as string,
    password: env.DB_PASSWORD as string,
    poolMax: env.DB_POOL_MAX as number,
  };
}

/**
 * Opciones únicas para la aplicación, el script de migraciones y las pruebas.
 * El esquema solo cambia mediante migraciones: synchronize siempre es false.
 */
export function buildDataSourceOptions(
  settings: DatabaseSettings,
): PostgresDataSourceOptions {
  return {
    type: 'postgres',
    host: settings.host,
    port: settings.port,
    database: settings.database,
    username: settings.username,
    password: settings.password,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    // Pasa a la base el contexto que lee el trigger de la bitácora.
    subscribers: [LogbookSubscriber],
    migrationsTableName: 'typeorm_migrations',
    migrationsTransactionMode: 'each',
    synchronize: false,
    // gen_random_uuid() es nativo desde PostgreSQL 13; el esquema lo crean las migraciones.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    applicationName: 'auth-service',
    extra: {
      max: settings.poolMax,
      connectionTimeoutMillis: 5_000,
    },
  };
}
