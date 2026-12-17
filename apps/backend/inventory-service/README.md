# Inventory Service

Servicio de catálogo y existencias de TechDistribution. Spring Boot 4.1.2, Java 21,
MySQL 8 con migraciones Flyway, publicación de eventos de producto hacia Kafka
mediante outbox transaccional y proyección local de usuarios consumida desde Auth. Contrato: [`docs/services/inventory-service/inventory-service.md`](../../../docs/services/inventory-service/inventory-service.md).

## Requisitos

- JDK 21 o posterior compatible (compila con `--release 21`). No se requiere Maven global.
- Docker: MySQL y Kafka locales en desarrollo, y Testcontainers en las pruebas.

## Ejecución local

Desde la raíz, `npm run dev` crea el `.env`, levanta MySQL/Kafka e inicia Inventory
junto al resto. Para arrancarlo solo:

```bash
npm run dev:infra                      # desde la raíz: MySQL, Kafka y tópicos
cd apps/backend/inventory-service
./mvnw spring-boot:run                 # Windows: mvnw.cmd spring-boot:run
```

Spring lee `.env` del directorio del servicio (`spring.config.import`); las variables
de entorno reales tienen prioridad. `npm run setup` lo genera desde `.env.example` con
el mismo `JWT_SECRET` que Gateway, Auth y Purchases. El arranque falla si el secreto
falta, es el valor de ejemplo o mide menos de 32 bytes.

| Variable | Defecto | Uso |
| --- | --- | --- |
| `PORT` | 8081 | Puerto HTTP |
| `DOCS_ENABLED` | true | OpenAPI y Swagger; `false` en producción (la imagen Docker ya lo fija) |
| `DB_URL` | — | URL JDBC completa (por ejemplo, con TLS en producción); si se define, reemplaza a `DB_HOST`, `DB_PORT` y `DB_NAME` |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | 127.0.0.1, 3306, inventory_db | MySQL propio |
| `DB_USER`, `DB_PASSWORD`, `DB_POOL_MAX` | inventory_user, inventory_password, 10 | Credenciales y pool |
| `JWT_SECRET` | — (obligatorio) | Mismo secreto que Auth, Gateway y Purchases |
| `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_MAX_TTL_SECONDS` | techdistribution-auth, techdistribution-api, 900 | Deben coincidir con Auth |
| `KAFKA_BOOTSTRAP_SERVERS` | 127.0.0.1:9092 | Broker de Kafka |
| `OUTBOX_PUBLISHER_ENABLED` | true | Con `false` los eventos esperan en `outbox_events` |
| `OUTBOX_POLL_INTERVAL_MS` | 1000 | Frecuencia del publicador |
| `USERS_CONSUMER_ENABLED` | true | Consumidor de usuarios de Auth |
| `USERS_CONSUMER_AUTO_OFFSET_RESET` | earliest | Solo para un grupo nuevo (bootstrap) |

## Estructura del código

El código vive en `com.techdistribution.inventory`. Lo que usan todas las funcionalidades queda en la raíz; cada funcionalidad es un paquete dentro de `modules`. Las pruebas repiten los mismos paquetes en `src/test/java`.

```text
com.techdistribution.inventory
  InventoryServiceApplication   arranque y comandos (snapshots, incidentes de DLQ)
  common/       api/ (respuesta estándar, errores, paginación) y web/ (manejador de errores, requestId)
  config/       OpenAPI y configuración web
  security/     validación del JWT y actor autenticado
  health/       /health/live y /health/ready
  modules/
    product/        ProductController, ProductService y ProductApiDocs
                    dto/, entity/ y repository/
    projection/     proyección de usuarios de Auth
                    consumer/ (Kafka), event/ (validación del evento) y dlq/ (incidentes)
    outbox/         eventos de producto y su publicación en Kafka; entity/ y repository/
    notification/   avisos y su flujo SSE
    preference/     preferencias del usuario
    logbook/        consulta de la bitácora y contexto para sus triggers
    snapshot/       exportación e importación de snapshots
```

## Migraciones

Flyway aplica `src/main/resources/db/migration` automáticamente al arrancar; no hay
paso manual. Las migraciones aplicadas son inmutables: un cambio de esquema es un
archivo `V<n>__descripcion.sql` nuevo. Hibernate no genera ni valida el esquema
(`ddl-auto: none`).

| Versión | Tablas |
| --- | --- |
| V1 | `products` (SKU único, stock >= 0, versión) |
| V2 | `stock_adjustments` (historial append-only de stock inicial y correcciones) |
| V3 | `outbox_events` (eventos pendientes de publicar) |
| V4 | `inbox_events`, `user_projections` (consumidor de usuarios de Auth) |
| V5 | `dlq_incidents` (mensajes enviados a la DLQ pendientes de atender) |
| V6 | `user_preferences` (tema de la aplicación de Inventario por usuario) |

## Endpoints

Todos exigen un access token del sistema `INVENTORY` con rol `ADMIN` o
`INVENTORY_MANAGER`. El servicio vuelve a validar el JWT aunque el Gateway ya lo
haya hecho y no confía en los headers `x-user-*`. Además, igual que Purchases, el
usuario debe existir en la proyección local, estar activo y tener una asignación
INVENTORY: si aún no llegó su evento responde `409 PROJECTION_NOT_READY` con
`Retry-After: 2`; si está inactivo o sin asignación, `403 FORBIDDEN`. Una
desactivación en Auth corta el acceso al llegar el evento, sin esperar a que venza
el token. Un token `ADMIN` también se rechaza con `403` si el rol proyectado ya no
es `ADMIN` (por ejemplo, tras bajar de rol al usuario); un token de rol menor que
el proyectado sigue siendo válido hasta que venza.

| Método | Ruta | Resultado |
| --- | --- | --- |
| GET | `/api/inventory/products?page&limit&search&active&stockAtMost&sku&sort` | Catálogo paginado (limit máx. 100), orden por nombre por defecto; `400 OUT_OF_RANGE` en `page` si `(page-1)*limit` supera 2 147 483 647 |
| GET | `/api/inventory/products/stats` | Totales, activos, inactivos, agotados (activos con 0) y unidades |
| GET | `/api/inventory/products/{id}` | Detalle |
| GET | `/api/inventory/products/{id}/stock-adjustments?page&limit` | Historial paginado de existencias, motivo, actor (`null` si no está proyectado) y requestId; fecha/versión descendentes |
| POST | `/api/inventory/products` | 201; `{sku, name, unit?, stockOnHand}`; 409 `SKU_ALREADY_EXISTS` |
| PUT | `/api/inventory/products/{id}` | `{expectedVersion, sku, name, stockOnHand, active, reason?}`; 409 `VERSION_CONFLICT` |
| GET | `/api/inventory/logbook?page&limit&from&to&source&success&action&module&table&recordId&userId&requestId&operationOf&search` | Bitácora del servicio, solo `ADMIN`; más reciente primero (ver abajo) |
| GET | `/api/inventory/me/preferences` | Tema propio en Inventario (`light`, `dark` o `system`); `system` y `updatedAt: null` si no hay nada guardado |
| PUT | `/api/inventory/me/preferences` | `{theme}`; crea o reemplaza la preferencia; 400 `VALIDATION_ERROR` (`INVALID_THEME`, `UNKNOWN_FIELD`) |
| GET | `/api/inventory/me/notifications?cursor&limit` | Avisos propios, más recientes primero (`items`, `nextCursor`, `unreadCount`); `limit` 1–50 (20 por defecto); 400 `INVALID_CURSOR` si el cursor no es un aviso propio |
| POST | `/api/inventory/me/notifications/{id}/read` | Marca un aviso propio como leído y devuelve `{unreadCount}`; 404 si no es propio |
| POST | `/api/inventory/me/notifications/read-all` | Marca todos como leídos |
| GET | `/api/inventory/me/notifications/stream` | Server-Sent Events con `{unreadCount, latest}`; revisión cada 3 s, latido cada 9 s y cierre a los 5 min |

Reglas: el SKU se guarda en mayúsculas y es único; un cambio de `stockOnHand`
exige `reason` (1–500 caracteres) y queda en `stock_adjustments`; `active:false`
desactiva sin borrar; un PUT sin cambios no incrementa la versión ni emite evento.
Las ediciones del mismo producto se serializan con `SELECT ... FOR UPDATE`.
Cada producto incluye `createdByName` y `updatedByName`, resueltos en una sola
consulta desde `user_projections`; son `null` si el autor aún no está proyectado.

`stockAtMost` filtra existencias menores o iguales al umbral; `sku` busca una
coincidencia exacta normalizada. `sort` admite `name`, `stockOnHand`,
`-stockOnHand`, `updatedAt` y `-updatedAt`, con desempate estable por nombre e id.
Los parámetros desconocidos o repetidos se rechazan con 400.

### Bitácora (`logbook`)

Cada alta, cambio o baja en `products` y `stock_adjustments` la registran triggers
de MySQL (migración `V9`), venga de la aplicación o de un cliente SQL. Antes de
escribir, `ProductService` llama a `Logbook.describe`, que guarda en variables de
sesión (`@logbook_*`) la persona, el rol (`INVENTORY:ROL`), la IP (que el Gateway
reenvía en `X-Client-Ip`), el user agent, el `requestId` y la acción de negocio con
su descripción (`PRODUCT_CREATED`, `PRODUCT_UPDATED`, `STOCK_ADJUSTED`,
`PRODUCT_DEACTIVATED`, `PRODUCT_REACTIVATED`). Al terminar la transacción se
borran, porque la conexión vuelve al pool.

El procedimiento `logbook_capture` decide el origen (`source`): `SYSTEM` si el
cambio llega con el usuario de base de la aplicación (el que ejecutó la migración)
y contexto de petición; `JOB` sin petición; `DATABASE` en cualquier otro caso,
con el usuario y el host de la conexión e ignorando el contexto declarado. En
las actualizaciones solo guarda las columnas que cambiaron, y una actualización
sin cambios no deja fila. MySQL no expone el id de la transacción sin el
privilegio `PROCESS`: la base genera un UUID en la primera fila de cada
transacción. Las filas `DATABASE` de una misma sesión comparten ese id.

Los conflictos (409: versión o SKU repetido) no cambian filas. El controlador los
inserta como `PRODUCT_CREATE_FAILED` o `PRODUCT_UPDATE_FAILED`, con
`is_successful = false`, después del rollback. La tabla solo admite inserciones.
Los ajustes usan `record_id` = `producto:ajuste`, así que `recordId` con el id de
un producto trae también sus ajustes.

Con el binlog activo, MySQL solo deja crear triggers a un usuario sin `SUPER` si
el servidor arranca con `--log-bin-trust-function-creators=1`. Así lo hacen los
Compose de `environments/` y Testcontainers.

Swagger en desarrollo: <http://localhost:8081/docs> y
`GET /api/inventory/openapi.json` (con su `/swagger-config`; son las únicas rutas de
`/api/inventory` sin token). El filtro JWT decide sobre la ruta decodificada, sin
parámetros `;...` ni `//`, para que esas variantes no lo esquiven.

Salud: `/health/live`, `/health/ready` y `/actuator/health`. La readiness consulta
MySQL con un límite de 2 s: si no responde devuelve `503 {"status":"unavailable"}`;
si hay incidentes de DLQ abiertos devuelve `200 {"status":"degraded",
"unresolvedDlqIncidents": n}` para alertar sin sacar la instancia del balanceo.

## Eventos

Cada alta o cambio guarda producto, ajuste y evento en una sola transacción. El
publicador envía a `inventory.products.events` el snapshot completo
(`ProductCreated`/`ProductUpdated`, [schema](../../../contracts/events/product-event.schema.json))
con key = `aggregateId`, productor idempotente y `acks=all`:

- solo el evento de menor versión pendiente de cada producto es candidato, así se
  conserva el orden por producto aunque haya varias instancias;
- cada fila se reclama con un lease de 60 s; la marca `PUBLISHED` se pone solo tras
  el acknowledgement de Kafka;
- si Kafka falla, la fila vuelve a `PENDING` con backoff exponencial (1 s a 60 s) más
  jitter y `last_error` saneado; la API sigue funcionando;
- las filas publicadas se purgan a los 30 días.

## Proyección de usuarios

El consumidor del grupo `inventory.auth-users.v1` corre dentro del propio servicio
(no requiere otro proceso en `npm run dev`) y lee `auth.users.events`:

- valida cada mensaje contra `contracts/events/user-event.schema.json` (campos
  desconocidos incluidos) y que la key y `data.userId` coincidan con `aggregateId`;
- en una transacción inserta el evento en `inbox_events` y actualiza
  `user_projections` solo si la versión es mayor; los duplicados no cambian nada y
  las versiones antiguas quedan registradas como `IGNORED_STALE`;
- el offset se confirma por mensaje y solo después del commit en MySQL;
- un fallo transitorio se reintenta bloqueando la partición (1, 2, 4, 8 y 16 s más
  jitter); agotados los reintentos, o ante un error de schema, el mensaje original va
  a `inventory.auth-users.dlq` con posición, error saneado, intentos y fecha;
- si la DLQ no responde, el offset no se confirma y el mensaje se reprocesa;
- con el acknowledgement de la DLQ se registra un incidente en `dlq_incidents` y se
  emite un log `ERROR` que empieza por `ALERTA DLQ` (el disparador de alertas); la
  readiness queda en `degraded` hasta resolverlo. Si la misma posición vuelve a la
  DLQ, su incidente se reabre en vez de duplicarse.

### Incidentes de DLQ

Después de corregir la causa (y reprocesar el evento o reparar el agregado con un
snapshot, ver abajo), el operador cierra el incidente. Los comandos arrancan el
servicio sin web, sin consumidor ni publicador y terminan:

```bash
# Local (Windows: mvnw.cmd). En Docker: java -jar app.jar <comando>
./mvnw -q spring-boot:run -Dspring-boot.run.arguments="list-dlq-incidents"
./mvnw -q spring-boot:run -Dspring-boot.run.arguments="resolve-dlq-incidents --id=3 --note=Reprocesado"
./mvnw -q spring-boot:run -Dspring-boot.run.arguments="resolve-dlq-incidents --all"
```

Resolver solo registra la atención (`resolved_at`, `resolution_note`); no reenvía
nada a Kafka. Códigos de salida: 0 correcto, 1 nada que resolver, 2 uso incorrecto.

La primera vez que el grupo se conecta lee desde el inicio del tópico (retención de
7 días), así recibe los usuarios ya creados.

## Snapshots y recuperación

Kafka retiene los eventos 7 días. Pasado ese plazo, reconstruir una proyección
requiere un snapshot con watermarks (último offset incluido por partición). Ambos
comandos se ejecutan **con todas las instancias de Inventory detenidas y el tráfico
de escritura bloqueado**; arrancan el servicio sin web, sin consumidor ni publicador
automático, hacen la tarea y terminan. La comprobación de leases evita competir con
una publicación activa, pero no sustituye esta ventana de mantenimiento.

```bash
# Local (Windows: mvnw.cmd). En Docker: java -jar app.jar <comando> --file=...
./mvnw -q spring-boot:run -Dspring-boot.run.arguments="export-product-snapshot --file=productos.json"
./mvnw -q spring-boot:run -Dspring-boot.run.arguments="import-user-snapshot --file=usuarios.json"
```

**`export-product-snapshot`** (Inventory es el dueño de los productos): publica
primero todo lo pendiente del outbox (si Kafka no confirma, falla sin escribir el
archivo), lee el catálogo en una sola transacción y captura el último offset de cada
partición de `inventory.products.events`. Genera el formato que acepta Purchases:

```bash
python manage.py import_projection_snapshot --domain product --file productos.json
```

Con los consumidores de Purchases detenidos, ese comando deja el grupo
`purchases.inventory-products.v1` en `watermark + 1` en cada partición.

**`import-user-snapshot`**: carga un snapshot de usuarios de Auth con el mismo
formato que Purchases (`{"items": [...], "watermarks": {"0": 41}}` o un arreglo).
Valida el archivo completo antes de escribir (si un elemento es inválido no importa
nada), aplica todo en una transacción y solo reemplaza versiones menores, así que
repetirlo no cambia nada. Con watermarks deja el grupo `inventory.auth-users.v1` en
`watermark + 1` para que, al arrancar, reproduzca solo los eventos posteriores; usa
`--skip-offsets` para no moverlo. Auth todavía no tiene un exportador de usuarios.

Códigos de salida: 0 correcto, 1 error (con mensaje), 2 uso incorrecto.

## Pruebas

```bash
./mvnw -B -ntp verify          # Windows: mvnw.cmd -B -ntp verify
```

Requiere Docker: Testcontainers levanta `mysql:8.0` y `confluentinc/cp-kafka:7.4.0`.
Cubren el contrato de respuestas y errores, validación JWT/RBAC, validaciones de
entrada, control de versiones y concurrencia, auditoría de stock, paginación,
estadísticas, el formato del evento contra `contracts/events`, el publicador con
Kafka real y con Kafka caído, y el consumidor de usuarios: schema, duplicados,
versiones desordenadas, reintentos, DLQ, DLQ caída, incidentes de DLQ, readiness
(degradada, MySQL caído o lento) y acceso según la proyección.
Las de snapshots comprueban que snapshot + eventos posteriores al watermark
reproducen exactamente el estado actual, tanto de productos como de usuarios.
