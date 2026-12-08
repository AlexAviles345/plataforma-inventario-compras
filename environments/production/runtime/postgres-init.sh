#!/bin/sh
set -eu

: "${POSTGRES_ADMIN_PASSWORD:?Falta POSTGRES_ADMIN_PASSWORD}"
: "${AUTH_DB_PASSWORD:?Falta AUTH_DB_PASSWORD}"
: "${PURCHASES_DB_PASSWORD:?Falta PURCHASES_DB_PASSWORD}"
# Names default to a single environment; the separated deployment passes one set
# per environment (auth_db_test, auth_db_prod, ...) on the same server.
export AUTH_DB_NAME="${AUTH_DB_NAME:-auth_db}" AUTH_DB_USER="${AUTH_DB_USER:-auth_user}"
export PURCHASES_DB_NAME="${PURCHASES_DB_NAME:-purchases_db}"
export PURCHASES_DB_USER="${PURCHASES_DB_USER:-purchases_user}"
export PGHOST="${PGHOST:-postgres-shared}" PGPORT="${PGPORT:-5432}"
export PGUSER=postgres PGDATABASE=postgres PGPASSWORD="$POSTGRES_ADMIN_PASSWORD"

psql -Xq -v ON_ERROR_STOP=1 -f /runtime/postgres-init.sql
# Existing passwords are checked, never overwritten on redeploy.
PGUSER="$AUTH_DB_USER" PGDATABASE="$AUTH_DB_NAME" PGPASSWORD="$AUTH_DB_PASSWORD" \
  psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT 1' >/dev/null
PGUSER="$PURCHASES_DB_USER" PGDATABASE="$PURCHASES_DB_NAME" PGPASSWORD="$PURCHASES_DB_PASSWORD" \
  psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT 1' >/dev/null
printf 'PostgreSQL preparado: %s y %s con usuarios separados.\n' "$AUTH_DB_NAME" "$PURCHASES_DB_NAME"
