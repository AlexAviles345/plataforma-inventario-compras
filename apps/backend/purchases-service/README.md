# Purchases Service

Servicio de compras de TechDistribution sobre Django 6.0.10, Django REST Framework
3.17.2, PostgreSQL (`psycopg` 3.3.8) y Python 3.14. Cuenta con la configuración de
base de datos, el modelo de datos completo (`purchase_orders`, `purchase_order_lines`,
`idempotency_keys`, `purchase_order_history`, `user_projections`,
`product_projections`, `inbox_events`, `dlq_incidents`) y sus migraciones.

## Requisitos

- Python 3.14.
- Acceso a PyPI para instalar las dependencias la primera vez.
- PostgreSQL 15 (`postgres-purchases` en puerto local `5433`) para ejecución y migraciones en desarrollo.

## Instalación y validación

En Windows PowerShell:

```powershell
cd apps\backend\purchases-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --requirement requirements-dev.txt
python -m ruff check .
python -m ruff format --check .
python manage.py check
python manage.py makemigrations --check --dry-run
python -Wa manage.py test
```

En CMD, la activación es `.venv\Scripts\activate.bat`. En Linux o macOS es
`source .venv/bin/activate`.

## Migraciones y Ejecución

Con el contenedor `postgres-purchases` activo (`npm run dev:infra` desde la raíz):

```powershell
python manage.py migrate
python manage.py runserver 0.0.0.0:8000
```

La configuración se recibe desde variables de entorno o desde un archivo local
`.env` (cargado automáticamente por `settings.py` sin sobrescribir variables ya
presentes en el sistema); `.env.example` documenta las variables disponibles.

- `DJANGO_DEBUG`: modo de desarrollo; `false` por defecto. `.env.example` (y por lo tanto el `.env` que crea `npm run setup`) lo activa con `true`.
- `DOCS_ENABLED`: habilita OpenAPI y Swagger; debe ser `false` en producción.
- `DJANGO_SECRET_KEY`: mínimo 32 bytes; obligatoria con debug deshabilitado, salvo en `test`, `check` y `makemigrations`, que usan un valor de desarrollo para poder correr en CI sin `.env`.
- `DJANGO_ALLOWED_HOSTS`: hosts separados por comas.
- `PORT`: puerto de Gunicorn, 8000 por defecto.
- `WEB_CONCURRENCY`: procesos de Gunicorn, 2 por defecto.
- `GUNICORN_THREADS`: hilos por proceso, 8 por defecto (2–64). Cada flujo SSE de avisos ocupa uno mientras dura.
- `NOTIFICATION_STREAMS_PER_WORKER`: flujos SSE de avisos abiertos a la vez por proceso, 4 por defecto (1–64). Debe quedar por debajo de `GUNICORN_THREADS` para que el resto de la API tenga hilos libres; al llenarse, el flujo responde 429 `RATE_LIMITED` con `Retry-After` y el cliente consulta la lista cada cierto tiempo.
- `DB_ENGINE`: `postgresql` por defecto (`sqlite3` solo permitido en desarrollo/pruebas locales sin Docker).
- `DB_HOST`: `127.0.0.1` por defecto.
- `DB_PORT`: `5433` por defecto.
- `DB_NAME`: `purchases_db` por defecto.
- `DB_USER`: `purchases_user` por defecto.
- `DB_PASSWORD`: contraseña de PostgreSQL (`purchases_password` en desarrollo local; obligatoria en producción).
- `DB_CONN_MAX_AGE`: segundos de persistencia de conexión (`60` por defecto).
- `JWT_SECRET`: secreto HS256 compartido con Auth, Gateway e Inventory (mínimo 32 bytes); obligatorio con las mismas excepciones que `DJANGO_SECRET_KEY`.
- `JWT_ISSUER`: emisor esperado (`techdistribution-auth` por defecto).
- `JWT_AUDIENCE`: audiencia esperada (`techdistribution-api` por defecto).
- `JWT_MAX_TTL_SECONDS`: vigencia máxima permitida del access token (`900` por defecto, hasta `3600`).
- `KAFKA_BOOTSTRAP_SERVERS`: brokers de Apache Kafka (`127.0.0.1:9092` por defecto).

## Consumidores Kafka y Bootstrap de Proyecciones

Para ejecutar los consumidores de proyecciones con commit manual de offsets y DLQ:

```powershell
python run_consumer.py --domain user
python run_consumer.py --domain product
```

El supervisor raíz (`npm run dev` o `npm run dev:apps`) inicia ambos consumidores junto con el servidor Django. Los comandos manuales son útiles cuando se ejecuta Purchases de forma aislada.

El supervisor renueva el proceso si el cliente Kafka permanece 60 segundos sin
membresía de grupo. El consumidor termina con código 75 entre ingestas, cierra su
cliente y el supervisor crea un proceso nuevo; conserva los offsets del broker y
la deduplicación del inbox. Los demás códigos de error se propagan. Un miembro
válido sin mensajes o sin particiones asignadas no provoca reinicios. El comando
`manage.py consume_projections` sigue disponible para ejecuciones finitas y
diagnóstico; los procesos continuos deben iniciarse con `run_consumer.py`.

Cada mensaje se ingesta en una transacción (inbox + proyección) con hasta cinco reintentos ante fallos transitorios; después, o ante un error de schema, va a la DLQ. Con el acknowledgement de la DLQ se registra un incidente en `dlq_incidents` y se emite un log `ERROR` que empieza por `ALERTA DLQ`; `/health/ready` queda en `degraded` hasta resolverlo. Si la misma posición vuelve a la DLQ, el incidente se reabre en vez de duplicarse. El commit del offset ocurre fuera de esos reintentos: si Kafka no lo acepta, el consumidor se detiene sin enviar a la DLQ un evento que ya se aplicó, y al reiniciarse relee el mensaje, que el inbox reconoce como duplicado.

Para importar un snapshot JSON consistente con watermarks por partición (formato `{"items": [...], "watermarks": {"0": 41}}` o un arreglo, como el que genera `export-product-snapshot` de Inventory):

```powershell
python manage.py import_projection_snapshot --domain user --file snapshot-users.json
python manage.py import_projection_snapshot --domain product --file snapshot-products.json [--skip-offsets]
```

El comando se ejecuta **con los consumidores de Purchases detenidos**. Valida todo el archivo con el mismo JSON Schema de los eventos, sin convertir tipos (si un elemento es inválido no importa nada), aplica todo en una transacción y solo reemplaza versiones menores, así que repetirlo no cambia nada. Con watermarks deja el grupo del consumidor (`purchases.auth-users.v1` o `purchases.inventory-products.v1`) en `watermark + 1` por partición para que, al arrancar, reproduzca solo los eventos posteriores; `--skip-offsets` lo deja como está. Si Kafka rechaza el cambio (por ejemplo, porque un consumidor sigue conectado), las proyecciones ya quedaron importadas y el comando termina con error: detén los consumidores y repítelo.

Para revisar y cerrar incidentes de DLQ después de reprocesar el evento o reconciliar la proyección (resolver no reenvía nada a Kafka):

```powershell
python manage.py list_dlq_incidents
python manage.py resolve_dlq_incidents --id 3 --note "Reprocesado"
python manage.py resolve_dlq_incidents --all
```

Para generar un token JWT `HS256` de prueba en desarrollo local (`DJANGO_DEBUG=true`) y poblar automáticamente el usuario y 3 productos de muestra en las proyecciones locales (sin necesitar que `auth-service` o `inventory-service` estén encendidos):

```powershell
python manage.py generate_dev_token --role ADMIN
python manage.py generate_dev_token --role PURCHASES_AGENT
```

Endpoints disponibles:

- `GET http://localhost:8000/health/live`
- `GET http://localhost:8000/health/ready` (`503 unavailable` si PostgreSQL no responde; consulta limitada a 2 s y conexión a 5 s; `200 degraded` con `unresolvedDlqIncidents` si hay incidentes de DLQ abiertos)
- `GET http://localhost:8000/api/purchases/openapi.json` en desarrollo
- `GET http://localhost:8000/docs` en desarrollo
- `GET http://localhost:8000/api/purchases/products` (catálogo proyectado paginado para armar órdenes; filtros `search` y `active`)
- `GET http://localhost:8000/api/purchases/orders` (listado paginado; filtros `status`, `requesterId` para ADMIN, `search` por proveedor, `createdFrom` inclusivo y `createdTo` exclusivo con zona horaria)
- `GET http://localhost:8000/api/purchases/suppliers` (sugerencias derivadas de las órdenes visibles, con `search` y `limit` de 1 a 20)
- `POST http://localhost:8000/api/purchases/orders` (crear orden `DRAFT` con `Idempotency-Key`)
- `GET http://localhost:8000/api/purchases/orders/{id}` (detalle de orden y líneas)
- `PUT http://localhost:8000/api/purchases/orders/{id}` (editar orden `DRAFT` con `expectedVersion`)
- `POST http://localhost:8000/api/purchases/orders/{id}/submit` (enviar y congelar orden `DRAFT` con `Idempotency-Key` y `expectedVersion`)
- `POST http://localhost:8000/api/purchases/orders/{id}/cancel` (cancelar orden `DRAFT` o `SUBMITTED` con `Idempotency-Key` y `expectedVersion`)
- `GET http://localhost:8000/api/purchases/orders/{id}/history` (historial auditable de versiones)
- `GET http://localhost:8000/api/purchases/me/preferences` (tema propio en Compras: `light`, `dark` o `system`; `system` y `updatedAt: null` si no hay nada guardado)
- `PUT http://localhost:8000/api/purchases/me/preferences` (`{theme}`; crea o reemplaza la preferencia; 400 `VALIDATION_ERROR` con `INVALID_THEME` o `UNKNOWN_FIELD`)
- `GET http://localhost:8000/api/purchases/me/notifications?cursor=&limit=` (avisos propios, más recientes primero, con `items`, `nextCursor` y `unreadCount`; `limit` 1–50, 20 por defecto; 400 `INVALID_CURSOR` si el cursor no es un aviso propio)
- `POST http://localhost:8000/api/purchases/me/notifications/{id}/read` (marca un aviso propio como leído; 404 si no es propio)
- `POST http://localhost:8000/api/purchases/me/notifications/read-all` (marca todos como leídos)
- `GET http://localhost:8000/api/purchases/me/notifications/stream` (Server-Sent Events con `{unreadCount, latest}`; latido cada 9 s, cierre a los 5 min y 429 `RATE_LIMITED` si el proceso ya atiende `NOTIFICATION_STREAMS_PER_WORKER` flujos)

Los routers DRF están configurados sin barra final (`trailing_slash=False`). La API responde solo JSON (sin la API navegable de DRF), también cuando la abre un navegador.

## Siguientes módulos

El contrato está en
[`docs/services/purchases-service/purchases-service.md`](../../../docs/services/purchases-service/purchases-service.md)
y el desglose detallado de arquitectura e implementación por fases está en
[`docs/services/purchases-service/purchases-implementation-plan.md`](../../../docs/services/purchases-service/purchases-implementation-plan.md).
Las etapas del plan son:

1. PostgreSQL y migraciones de dominio (implementado en Fase 1).
2. Estándar HTTP, trazabilidad, validación JWT y RBAC local en `core/` (implementado en Fase 2).
3. Inbox y proyecciones de usuarios y productos mediante Kafka (implementado en Fase 3).
4. Órdenes, líneas, dinero exacto, snapshots históricos, idempotencia y control optimista (implementado en Fase 4).
5. Pruebas de aceptación integrales y cierre del servicio (implementado en Fase 5).
