"""Bitácora de Compras.

Los cambios de las tablas de órdenes los registra un trigger, venga de donde venga
el cambio. La aplicación pasa su contexto al describir cada transacción con
``set_config('logbook.*', ..., true)``; el trigger decide el origen:

- SYSTEM: usuario de base de la aplicación y contexto de una petición HTTP.
- JOB: usuario de la aplicación y contexto de un proceso sin persona
  (consumidores, comandos de administración).
- DATABASE: cualquier otro caso, por ejemplo un cambio directo desde un cliente
  SQL. Se ignora el contexto que declare y se guarda la IP de la conexión y el
  ``application_name``.

Los intentos rechazados (conflictos de versión o de estado, órdenes ajenas) no
cambian filas: la aplicación los inserta directamente.

``logbook_app_user()`` fija el usuario de base de la aplicación: el que ejecuta
esta migración. Si las migraciones se ejecutan con otro usuario, hay que
redefinir la función con el de la aplicación.
"""

from typing import ClassVar

from django.db import migrations

MODULE = "Órdenes de compra"

# Tabla, entidad, columnas de la clave (separadas por coma) y columnas protegidas.
TRACKED_TABLES = (
    ("purchase_orders", "Orden de compra", "id", ""),
    ("purchase_order_lines", "Línea de orden", "order_id,id", ""),
)

CREATE_TABLE = """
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
  CONSTRAINT "ck_logbook_source" CHECK (source IN ('SYSTEM', 'JOB', 'DATABASE')),
  CONSTRAINT "ck_logbook_operation"
    CHECK (operation IS NULL OR operation IN ('INSERT', 'UPDATE', 'DELETE')),
  CONSTRAINT "ck_logbook_error" CHECK (is_successful OR error_message IS NOT NULL)
);
CREATE INDEX "ix_logbook_created" ON "logbook" ("created_at" DESC, "id" DESC);
CREATE INDEX "ix_logbook_user" ON "logbook" ("user_application", "created_at" DESC);
CREATE INDEX "ix_logbook_record"
  ON "logbook" ("affected_table", "record_id", "created_at" DESC);
CREATE INDEX "ix_logbook_action" ON "logbook" ("action", "created_at" DESC);
CREATE INDEX "ix_logbook_request" ON "logbook" ("request_id");
"""

# Usuario de base de la aplicación: quien ejecuta esta migración.
CREATE_APP_USER = """
DO $$
BEGIN
  EXECUTE format(
    'CREATE FUNCTION "logbook_app_user"() RETURNS name LANGUAGE sql IMMUTABLE AS %L',
    format('SELECT %L::name', current_user)
  );
END
$$;
"""

# Solo se agregan filas; nadie puede reescribir el origen ni el usuario.
CREATE_GUARD = """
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
$$;
CREATE TRIGGER "tr_logbook_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "logbook"
  FOR EACH ROW EXECUTE FUNCTION "logbook_guard"();
"""

# Captura genérica. Argumentos: módulo, entidad, columnas de la clave y columnas
# protegidas cuyo valor nunca se guarda. En UPDATE guarda solo lo que cambió.
CREATE_CAPTURE = """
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

  from_app := current_user = logbook_app_user() AND context_source IN ('SYSTEM', 'JOB');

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
    CASE WHEN from_app THEN NULLIF(current_setting('logbook.description', true), '') END,
    pg_current_xact_id()::text,
    CASE WHEN from_app THEN NULLIF(current_setting('logbook.request_id', true), '')::uuid END,
    before_data,
    after_data,
    CASE WHEN from_app THEN NULLIF(current_setting('logbook.user_id', true), '') END,
    CASE WHEN from_app THEN NULLIF(current_setting('logbook.user_role', true), '') END,
    CASE WHEN from_app
      THEN NULLIF(current_setting('logbook.ip', true), '')
      ELSE host(inet_client_addr()) END,
    CASE WHEN from_app
      THEN NULLIF(current_setting('logbook.user_agent', true), '')
      ELSE NULLIF(current_setting('application_name', true), '') END
  );
  RETURN NULL;
END
$$;
"""

CREATE_TRIGGERS = "\n".join(
    f"""
CREATE TRIGGER "tr_logbook_{table}"
  AFTER INSERT OR UPDATE OR DELETE ON "{table}"
  FOR EACH ROW EXECUTE FUNCTION "logbook_capture"('{MODULE}', '{entity}', '{key}', '{hidden}');
"""
    for table, entity, key, hidden in TRACKED_TABLES
)

DROP_ALL = (
    "\n".join(f'DROP TRIGGER "tr_logbook_{table}" ON "{table}";' for table, *_ in TRACKED_TABLES)
    + """
DROP TABLE "logbook";
DROP FUNCTION "logbook_capture"();
DROP FUNCTION "logbook_guard"();
DROP FUNCTION "logbook_app_user"();
"""
)


class Migration(migrations.Migration):
    initial = True

    dependencies: ClassVar[list[tuple[str, str]]] = [
        ("orders", "0001_initial"),
    ]

    operations: ClassVar[list[migrations.operations.base.Operation]] = [
        migrations.RunSQL(
            sql=[CREATE_TABLE, CREATE_APP_USER, CREATE_GUARD, CREATE_CAPTURE, CREATE_TRIGGERS],
            reverse_sql=[DROP_ALL],
        ),
    ]
