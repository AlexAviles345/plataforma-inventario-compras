#!/bin/sh
set -eu

# Solo variables conocidas. Los secretos no se interpolan en Compose ni se
# imprimen; el proceso final conserva la señal de parada mediante exec.
if [ -n "${JWT_SECRET_FILE:-}" ]; then
  JWT_SECRET=$(cat "$JWT_SECRET_FILE")
  test -n "$JWT_SECRET"
  export JWT_SECRET
fi
if [ -n "${DB_PASSWORD_FILE:-}" ]; then
  DB_PASSWORD=$(cat "$DB_PASSWORD_FILE")
  test -n "$DB_PASSWORD"
  export DB_PASSWORD
fi
if [ -n "${DJANGO_SECRET_KEY_FILE:-}" ]; then
  DJANGO_SECRET_KEY=$(cat "$DJANGO_SECRET_KEY_FILE")
  test -n "$DJANGO_SECRET_KEY"
  export DJANGO_SECRET_KEY
fi
exec "$@"
