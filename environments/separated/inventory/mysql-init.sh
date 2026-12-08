#!/bin/sh
set -eu

# One MySQL server holds inventory_db_test and inventory_db_prod. Each deployment
# creates only its own database and user; existing passwords are checked, never
# overwritten on redeploy.
: "${MYSQL_ROOT_PASSWORD:?Falta MYSQL_ROOT_PASSWORD}"
: "${INVENTORY_DB_PASSWORD:?Falta INVENTORY_DB_PASSWORD}"
: "${INVENTORY_DB_NAME:?Falta INVENTORY_DB_NAME}"
: "${INVENTORY_DB_USER:?Falta INVENTORY_DB_USER}"
host="${MYSQL_HOST:-mysql-inventory}"
case "$INVENTORY_DB_NAME$INVENTORY_DB_USER" in
  *[!A-Za-z0-9_]*) echo "Nombre de base o usuario inválido." >&2; exit 1 ;;
esac
# Escape for a single-quoted SQL literal: double backslashes and quotes.
password=$(printf '%s' "$INVENTORY_DB_PASSWORD" | sed -e 's/\\/\\\\/g' -e "s/'/''/g")

MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=TCP -h "$host" -uroot <<SQL
CREATE DATABASE IF NOT EXISTS \`$INVENTORY_DB_NAME\`;
CREATE USER IF NOT EXISTS '$INVENTORY_DB_USER'@'%' IDENTIFIED BY '$password';
GRANT ALL PRIVILEGES ON \`$INVENTORY_DB_NAME\`.* TO '$INVENTORY_DB_USER'@'%';
SQL
MYSQL_PWD="$INVENTORY_DB_PASSWORD" mysql --protocol=TCP -h "$host" \
  -u"$INVENTORY_DB_USER" -D "$INVENTORY_DB_NAME" -e 'SELECT 1' >/dev/null
printf 'MySQL preparado: %s con su usuario.\n' "$INVENTORY_DB_NAME"
