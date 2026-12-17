import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Preferencias de interfaz de la consola por usuario. Las apps de Inventario y
 * Compras guardan las suyas en su propio servicio; Auth solo conserva las de la
 * consola, que no tiene backend propio.
 */
export class CreateConsolePreferences1794614400008 implements MigrationInterface {
  name = 'CreateConsolePreferences1794614400008';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "console_preferences" (
        "user_id" uuid NOT NULL,
        "theme" varchar(16) NOT NULL DEFAULT 'system',
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_console_preferences" PRIMARY KEY ("user_id"),
        CONSTRAINT "ck_console_preferences_theme"
          CHECK (theme IN ('light', 'dark', 'system')),
        CONSTRAINT "fk_console_preferences_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "console_preferences"`);
  }
}
