import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sustituye `display_name` por los datos de la persona: nombre(s), apellidos,
 * teléfono, puesto y número de empleado. El nombre completo ya no se guarda:
 * se arma con nombre(s) y apellidos. Las filas existentes reparten el nombre
 * visible: la primera palabra pasa a nombre(s) y el resto a primer apellido.
 */
export class SplitUserPersonName1794614400010 implements MigrationInterface {
  name = 'SplitUserPersonName1794614400010';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN "given_names" varchar(100),
        ADD COLUMN "first_surname" varchar(100),
        ADD COLUMN "second_surname" varchar(100),
        ADD COLUMN "phone" varchar(20),
        ADD COLUMN "job_title" varchar(100),
        ADD COLUMN "employee_number" varchar(30)
    `);
    await queryRunner.query(`
      UPDATE "users"
         SET "given_names" = left(split_part("display_name", ' ', 1), 100),
             "first_surname" = left(COALESCE(
               NULLIF(btrim(substr("display_name", strpos("display_name" || ' ', ' ') + 1)), ''),
               'Sin apellido'), 100)
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        ALTER COLUMN "given_names" SET NOT NULL,
        ALTER COLUMN "first_surname" SET NOT NULL,
        DROP CONSTRAINT "ck_users_display_name",
        DROP COLUMN "display_name",
        ADD CONSTRAINT "ck_users_given_names"
          CHECK (given_names = btrim(given_names) AND char_length(given_names) BETWEEN 1 AND 100),
        ADD CONSTRAINT "ck_users_first_surname"
          CHECK (first_surname = btrim(first_surname) AND char_length(first_surname) BETWEEN 1 AND 100),
        ADD CONSTRAINT "ck_users_second_surname"
          CHECK (second_surname IS NULL OR (second_surname = btrim(second_surname) AND char_length(second_surname) BETWEEN 1 AND 100)),
        ADD CONSTRAINT "ck_users_phone"
          CHECK (phone IS NULL OR phone ~ '^\\+?[0-9 ()-]{7,20}$'),
        ADD CONSTRAINT "ck_users_job_title"
          CHECK (job_title IS NULL OR (job_title = btrim(job_title) AND char_length(job_title) BETWEEN 1 AND 100)),
        ADD CONSTRAINT "ck_users_employee_number"
          CHECK (employee_number IS NULL OR employee_number ~ '^[A-Z0-9-]{1,30}$'),
        ADD CONSTRAINT "uq_users_employee_number" UNIQUE ("employee_number")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" ADD COLUMN "display_name" varchar(200)
    `);
    await queryRunner.query(`
      UPDATE "users"
         SET "display_name" = left(concat_ws(' ', "given_names", "first_surname", "second_surname"), 200)
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        ALTER COLUMN "display_name" SET NOT NULL,
        DROP CONSTRAINT "uq_users_employee_number",
        DROP CONSTRAINT "ck_users_employee_number",
        DROP CONSTRAINT "ck_users_job_title",
        DROP CONSTRAINT "ck_users_phone",
        DROP CONSTRAINT "ck_users_second_surname",
        DROP CONSTRAINT "ck_users_first_surname",
        DROP CONSTRAINT "ck_users_given_names",
        DROP COLUMN "employee_number",
        DROP COLUMN "job_title",
        DROP COLUMN "phone",
        DROP COLUMN "second_surname",
        DROP COLUMN "first_surname",
        DROP COLUMN "given_names",
        ADD CONSTRAINT "ck_users_display_name"
          CHECK (display_name = btrim(display_name) AND char_length(display_name) BETWEEN 1 AND 200)
    `);
  }
}
