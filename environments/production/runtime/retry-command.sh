#!/bin/sh
set -eu

# Las migraciones registran sus versiones y el bootstrap usa una transacción
# idempotente. Reintentar tolera conexiones transitorias tras el primer arranque;
# cualquier error persistente termina el trabajo y bloquea los servicios.
attempt=1
until "$@"; do
  if [ "$attempt" -ge 5 ]; then
    exit 1
  fi
  attempt=$((attempt + 1))
  printf 'Inicialización no completada; reintento %s/5 en 5 segundos.\n' "$attempt" >&2
  sleep 5
done
