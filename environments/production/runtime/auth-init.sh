#!/bin/sh
set -eu

sh /runtime/retry-command.sh node dist/database/migrate.js run
# El CLI es idempotente y nunca modifica la contraseña de un ADMIN existente.
# La contraseña entra por stdin, no como argumento ni variable de entorno.
exec sh /runtime/retry-command.sh sh -c 'exec node dist/cli/bootstrap-admin.js < /run/secrets/admin_password'
