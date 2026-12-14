#!/bin/sh
set -eu

sh /runtime/retry-command.sh node dist/database/migrate.js run
# El CLI es idempotente y nunca modifica la contraseña de un ADMIN existente.
# Solo auth-init recibe la contraseña inicial desde el archivo env de Jenkins.
# El CLI la recibe por stdin, sin incluirla en los argumentos del proceso.
exec sh /runtime/retry-command.sh sh -c 'printf "%s\n" "$BOOTSTRAP_ADMIN_PASSWORD" | node dist/cli/bootstrap-admin.js'
