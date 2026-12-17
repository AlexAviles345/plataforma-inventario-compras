import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bitácora de Auth. Sustituye a `auth_audit_log` (sus filas se trasladan).
 *
 * Los cambios de las tablas de negocio los registra un trigger, venga de donde
 * venga el cambio. La aplicación pasa su contexto al iniciar cada transacción
 * con `set_config('logbook.*', ..., true)`; el trigger decide el origen:
 * - SYSTEM: usuario de base de la aplicación y contexto de una petición HTTP.
 * - JOB: usuario de la aplicación y contexto de un proceso sin persona
 *   (migraciones, bootstrap, tareas programadas).
 * - DATABASE: cualquier otro caso, por ejemplo un cambio directo desde un
 *   cliente SQL. Se ignora el contexto que declare y se guarda la IP de la
 *   conexión y el `application_name`.
 * Los eventos que no son cambios de filas (inicios de sesión, intentos
 * fallidos) los inserta la aplicación directamente.
 *
 * `logbook_app_user()` fija el usuario de base de la aplicación: el que ejecuta
 * esta migración. Si las migraciones se ejecutan con otro usuario, hay que
 * redefinir la función con el de la aplicación.
 */
export class CreateLogbook1794614400011 implements MigrationInterface {
  name = 'CreateLogbook1794614400011';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "logbook" (
        "id" bigint GENERATED ALWAYS AS IDENTITY,
        "source" varchar(20) NOT NULL,
        "affected_table" varchar(100),
        "operation" varchar(10),
        "record_id" varchar(100),
        "module" varchar(100) NOT NULL,
        "entity" varchar(100),
        "action" varchar(255) NOT NULL,
        "description" text,
        "transaction_id" varchar(36),
        "request_id" uuid,
        "previous_data" jsonb,
        "new_data" jsonb,
        "user_application" varchar(100),
        "user_role" varchar(100),
        "db_user" varchar(100) NOT NULL DEFAULT current_user,
        "ip" varchar(45),
        "user_agent" text,
        "is_successful" boolean NOT NULL DEFAULT true,
        "error_message" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_logbook" PRIMARY KEY ("id"),
        CONSTRAINT "ck_logbook_source"
          CHECK (source IN ('SYSTEM', 'JOB', 'DATABASE')),
        CONSTRAINT "ck_logbook_operation"
          CHECK (operation IS NULL OR operation IN ('INSERT', 'UPDATE', 'DELETE')),
        CONSTRAINT "ck_logbook_error"
          CHECK (is_successful OR error_message IS NOT NULL)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "ix_logbook_created" ON "logbook" ("created_at" DESC, "id" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_logbook_user" ON "logbook" ("user_application", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_logbook_record" ON "logbook" ("affected_table", "record_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_logbook_action" ON "logbook" ("action", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_logbook_request" ON "logbook" ("request_id")`,
    );

    // Usuario de base de la aplicación: quien ejecuta esta migración.
    await queryRunner.query(`
      DO $$
      BEGIN
        EXECUTE format(
          'CREATE FUNCTION "logbook_app_user"() RETURNS name
             LANGUAGE sql IMMUTABLE AS %L',
          format('SELECT %L::name', current_user)
        );
      END
      $$
    `);

    // Solo se agregan filas; nadie puede reescribir el origen ni el usuario.
    await queryRunner.query(`
      CREATE FUNCTION "logbook_guard"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP <> 'INSERT' THEN
          RAISE EXCEPTION 'logbook solo admite inserciones';
        END IF;
        NEW.db_user := current_user;
        IF current_user <> logbook_app_user() THEN
          NEW.source := 'DATABASE';
        END IF;
        RETURN NEW;
      END
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "tr_logbook_guard"
        BEFORE INSERT OR UPDATE OR DELETE ON "logbook"
        FOR EACH ROW EXECUTE FUNCTION "logbook_guard"()
    `);

    // Captura genérica. Argumentos: módulo, entidad, columnas de la clave
    // (separadas por coma) y columnas protegidas cuyo valor nunca se guarda.
    await queryRunner.query(`
      CREATE FUNCTION "logbook_capture"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      DECLARE
        old_row jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
        new_row jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
        hidden text[] := string_to_array(NULLIF(TG_ARGV[3], ''), ',');
        before_data jsonb;
        after_data jsonb;
        record_key text;
        hidden_column text;
        context_source text := NULLIF(current_setting('logbook.source', true), '');
        from_app boolean;
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          SELECT jsonb_object_agg(o.key, o.value), jsonb_object_agg(o.key, n.value)
            INTO before_data, after_data
            FROM jsonb_each(old_row) o
            JOIN jsonb_each(new_row) n ON n.key = o.key
           WHERE o.value IS DISTINCT FROM n.value;
          IF before_data IS NULL THEN
            RETURN NULL;
          END IF;
        ELSE
          before_data := old_row;
          after_data := new_row;
        END IF;

        FOREACH hidden_column IN ARRAY COALESCE(hidden, '{}') LOOP
          IF before_data ? hidden_column THEN
            before_data := jsonb_set(before_data, ARRAY[hidden_column], '"[protegido]"');
          END IF;
          IF after_data ? hidden_column THEN
            after_data := jsonb_set(after_data, ARRAY[hidden_column], '"[protegido]"');
          END IF;
        END LOOP;

        SELECT string_agg(COALESCE(new_row, old_row) ->> key_column, ':' ORDER BY ordinal)
          INTO record_key
          FROM unnest(string_to_array(TG_ARGV[2], ',')) WITH ORDINALITY AS k(key_column, ordinal);

        from_app := current_user = logbook_app_user()
          AND context_source IN ('SYSTEM', 'JOB');

        INSERT INTO logbook (
          source, affected_table, operation, record_id, module, entity, action,
          description, transaction_id, request_id, previous_data, new_data,
          user_application, user_role, ip, user_agent
        ) VALUES (
          CASE WHEN from_app THEN context_source ELSE 'DATABASE' END,
          TG_TABLE_NAME,
          TG_OP,
          record_key,
          TG_ARGV[0],
          TG_ARGV[1],
          CASE WHEN from_app
            THEN COALESCE(NULLIF(current_setting('logbook.action', true), ''), TG_OP)
            ELSE TG_OP END,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.description', true), '') END,
          pg_current_xact_id()::text,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.request_id', true), '')::uuid END,
          before_data,
          after_data,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.user_id', true), '') END,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.user_role', true), '') END,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.ip', true), '')
            ELSE host(inet_client_addr()) END,
          CASE WHEN from_app
            THEN NULLIF(current_setting('logbook.user_agent', true), '')
            ELSE NULLIF(current_setting('application_name', true), '') END
        );
        RETURN NULL;
      END
      $$
    `);

    for (const [table, entity, key, hidden] of TRACKED_TABLES)
      await queryRunner.query(`
        CREATE TRIGGER "tr_logbook_${table}"
          AFTER INSERT OR UPDATE OR DELETE ON "${table}"
          FOR EACH ROW EXECUTE FUNCTION "logbook_capture"(
            'Usuarios y accesos', '${entity}', '${key}', '${hidden}'
          )
      `);

    // Traslado de la auditoría anterior: conserva quién, qué y cuándo.
    await queryRunner.query(`
      INSERT INTO "logbook" (
        source, affected_table, operation, record_id, module, entity, action,
        request_id, new_data, user_application, created_at
      )
      SELECT CASE WHEN a.actor_user_id IS NULL THEN 'JOB' ELSE 'SYSTEM' END,
             CASE a.target_type WHEN 'USER' THEN 'users'
                                WHEN 'SYSTEM' THEN 'systems'
                                ELSE 'user_systems' END,
             CASE WHEN a.action IN ('USER_CREATED', 'BOOTSTRAP_ADMIN') THEN 'INSERT'
                  WHEN a.action = 'REFRESH_TOKEN_REUSE' THEN NULL
                  ELSE 'UPDATE' END,
             a.target_key,
             CASE WHEN a.action = 'REFRESH_TOKEN_REUSE' THEN 'Sesiones'
                  ELSE 'Usuarios y accesos' END,
             CASE a.target_type WHEN 'USER' THEN 'Usuario'
                                WHEN 'SYSTEM' THEN 'Sistema'
                                ELSE 'Acceso a sistema' END,
             a.action,
             a.request_id,
             a.details,
             a.actor_user_id::text,
             a.created_at
        FROM "auth_audit_log" a
       ORDER BY a.created_at
    `);
    await queryRunner.query(`DROP TABLE "auth_audit_log"`);
    await queryRunner.query(`DROP FUNCTION "auth_audit_log_reject_changes"()`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "auth_audit_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "actor_user_id" uuid,
        "action" varchar(64) NOT NULL,
        "target_type" varchar(64) NOT NULL,
        "target_key" varchar(128),
        "target_version" bigint,
        "request_id" uuid,
        "details" jsonb NOT NULL DEFAULT '{}',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_auth_audit_log" PRIMARY KEY ("id"),
        CONSTRAINT "ck_auth_audit_log_target_type"
          CHECK (target_type IN ('USER', 'SYSTEM', 'ASSIGNMENT')),
        CONSTRAINT "ck_auth_audit_log_target_version"
          CHECK (target_version IS NULL OR target_version >= 1),
        CONSTRAINT "ck_auth_audit_log_details" CHECK (jsonb_typeof(details) = 'object')
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "ix_auth_audit_log_target"
        ON "auth_audit_log" ("target_type", "target_key", "created_at")
    `);
    await queryRunner.query(`
      CREATE INDEX "ix_auth_audit_log_actor"
        ON "auth_audit_log" ("actor_user_id", "created_at")
    `);
    await queryRunner.query(`
      CREATE FUNCTION "auth_audit_log_reject_changes"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'auth_audit_log es append-only';
      END
      $$
    `);
    await queryRunner.query(`
      CREATE TRIGGER "tr_auth_audit_log_append_only"
        BEFORE UPDATE OR DELETE ON "auth_audit_log"
        FOR EACH ROW EXECUTE FUNCTION "auth_audit_log_reject_changes"()
    `);
    for (const [table] of TRACKED_TABLES)
      await queryRunner.query(
        `DROP TRIGGER "tr_logbook_${table}" ON "${table}"`,
      );
    await queryRunner.query(`DROP TABLE "logbook"`);
    await queryRunner.query(`DROP FUNCTION "logbook_capture"()`);
    await queryRunner.query(`DROP FUNCTION "logbook_guard"()`);
    await queryRunner.query(`DROP FUNCTION "logbook_app_user"()`);
  }
}

/** Tabla, entidad, columnas de la clave y columnas protegidas. */
const TRACKED_TABLES: readonly [string, string, string, string][] = [
  ['users', 'Usuario', 'id', 'password_hash'],
  ['user_systems', 'Acceso a sistema', 'user_id,system_code', ''],
  ['systems', 'Sistema', 'code', ''],
];
