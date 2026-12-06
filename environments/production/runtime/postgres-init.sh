#!/bin/sh
set -eu

: "${POSTGRES_ADMIN_PASSWORD:?Falta POSTGRES_ADMIN_PASSWORD}"
: "${AUTH_DB_PASSWORD:?Falta AUTH_DB_PASSWORD}"
: "${PURCHASES_DB_PASSWORD:?Falta PURCHASES_DB_PASSWORD}"
export PGHOST="${PGHOST:-postgres-shared}" PGPORT="${PGPORT:-5432}"
export PGUSER=postgres PGDATABASE=postgres PGPASSWORD="$POSTGRES_ADMIN_PASSWORD"

psql -Xq -v ON_ERROR_STOP=1 -f /runtime/postgres-init.sql
# Existing passwords are checked, never overwritten on redeploy.
PGUSER=auth_user PGDATABASE=auth_db PGPASSWORD="$AUTH_DB_PASSWORD" \
  psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT 1' >/dev/null
PGUSER=purchases_user PGDATABASE=purchases_db PGPASSWORD="$PURCHASES_DB_PASSWORD" \
  psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT 1' >/dev/null
printf 'PostgreSQL compartido preparado: dos bases con usuarios separados.\n'
