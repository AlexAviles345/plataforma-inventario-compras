import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Avisos de la consola por usuario. Inventario y Compras guardan los de su
 * aplicación en su propio servicio; Auth solo conserva los de la consola.
 */
export class CreateConsoleNotifications1794614400009 implements MigrationInterface {
  name = 'CreateConsoleNotifications1794614400009';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "console_notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "type" varchar(40) NOT NULL,
        "title" varchar(200) NOT NULL,
        "body" varchar(500) NOT NULL,
        "link" varchar(300),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "read_at" timestamptz,
        CONSTRAINT "pk_console_notifications" PRIMARY KEY ("id"),
        CONSTRAINT "fk_console_notifications_user" FOREIGN KEY ("user_id")
          REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "ix_console_notifications_user_created"
        ON "console_notifications" ("user_id", "created_at", "id")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "console_notifications"`);
  }
}
