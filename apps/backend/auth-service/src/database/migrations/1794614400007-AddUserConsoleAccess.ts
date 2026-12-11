import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * El acceso a la consola de administración deja de derivarse de las
 * asignaciones y pasa a ser un permiso explícito. Para no dejar la consola sin
 * nadie que la administre, lo conservan los usuarios activos que ya eran ADMIN
 * en todos los sistemas; los demás administran desde la app de su sistema.
 */
export class AddUserConsoleAccess1794614400007 implements MigrationInterface {
  name = 'AddUserConsoleAccess1794614400007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN "console_access" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(`
      UPDATE "users" u
         SET "console_access" = true
       WHERE u.active
         AND (SELECT count(*) FROM "user_systems" us
               WHERE us.user_id = u.id AND us.role = 'ADMIN')
           = (SELECT count(*) FROM "systems")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "console_access"`);
  }
}
