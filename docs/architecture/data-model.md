# Modelo de datos

Este documento define el modelo lógico que materializan las migraciones de Auth
(TypeORM), Inventory (Flyway) y Purchases (Django); todas las tablas descritas están
implementadas. Los nombres
físicos se expresan en `snake_case`; los nombres JSON y de eventos conservan el
contrato público en `camelCase`.

## Propiedad y copias entre servicios

Cada servicio es propietario exclusivo de su base. Una proyección es una copia local
de solo lectura alimentada por Kafka, no una réplica SQL ni una relación entre bases.
No existen foreign keys, joins ni consultas SQL entre microservicios.

| Propietario y tablas fuente | Evento | Copia local destino | Datos copiados |
| --- | --- | --- | --- |
| Auth: `users` + `user_systems` | `UserCreated` / `UserUpdated` | Inventory: `user_projections` | Identidad pública, estado, asignaciones y versión |
| Auth: `users` + `user_systems` | `UserCreated` / `UserUpdated` | Purchases: `user_projections` | Identidad pública, estado, asignaciones y versión |
| Inventory: `products` | `ProductCreated` / `ProductUpdated` | Purchases: `product_projections` | Catálogo público, stock observado, auditoría pública y versión |

Nunca se copian `password_hash`, refresh tokens, hashes de sesión, datos internos de
outbox/inbox ni auditoría privada. `systems` tampoco se replica: los códigos y roles
válidos forman parte del contrato versionado.

El Gateway no posee base de datos. En particular, no conserva sesiones, usuarios,
respuestas de los dominios ni una caché autoritativa.

## Convenciones físicas

| Tipo lógico | PostgreSQL | MySQL | Regla |
| --- | --- | --- | --- |
| UUID | `uuid` | `binary(16)` | API y eventos usan texto canónico con guiones |
| Timestamp | `timestamptz` | `datetime(6)` | Siempre UTC |
| JSON | `jsonb` | `json` | Validar estructura antes de persistir |
| Dinero | `numeric(18,2)` | `decimal(18,2)` | Nunca `float`/`double` |
| Versión | `bigint` | `bigint unsigned` | Inicia en 1 y aumenta una unidad por cambio |
| Estado/rol/unidad | `varchar` + `CHECK` | `varchar` + `CHECK` | Evitar enums nativos difíciles de migrar |

Todos los timestamps son obligatorios salvo que la columna indique lo contrario.
Las entidades de negocio se desactivan o cancelan; no se borran físicamente durante
la operación normal. Las proyecciones no son objetivos válidos de foreign keys desde
tablas de negocio, porque deben poder reconstruirse e intercambiarse.

## Tablas técnicas compartidas

### `outbox_events`

Existe en Auth e Inventory. La entidad y su evento se insertan en la misma
transacción. Purchases no la necesita en el MVP porque no produce eventos.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `event_id` | UUID | No | PK; coincide con `eventId` del evento |
| `aggregate_type` | varchar(64) | No | `USER` o `PRODUCT` |
| `aggregate_id` | UUID | No | Identificador del agregado y key Kafka |
| `event_type` | varchar(64) | No | Tipo permitido por el schema vigente |
| `schema_version` | smallint | No | `1` para los contratos actuales |
| `entity_version` | bigint | No | Versión del agregado incluida en el evento |
| `topic` | varchar(255) | No | Tópico Kafka de destino |
| `partition_key` | varchar(128) | No | UUID canónico del agregado |
| `payload` | JSON | No | Evento completo ya validado |
| `correlation_id` | UUID | No | Request/evento que originó el cambio |
| `occurred_at` | timestamp UTC | No | `timestamp` público del evento |
| `status` | varchar(16) | No | `PENDING`, `PUBLISHING` o `PUBLISHED` |
| `attempt_count` | integer | No | Default 0; nunca negativo |
| `next_attempt_at` | timestamp UTC | No | Próximo intento con backoff |
| `locked_at` | timestamp UTC | Sí | Lease del publicador |
| `locked_by` | varchar(128) | Sí | Instancia propietaria del lease |
| `published_at` | timestamp UTC | Sí | Se asigna solo tras acknowledgement Kafka |
| `last_error` | varchar(1000) | Sí | Error saneado, sin payloads ni secretos |
| `created_at` | timestamp UTC | No | Inserción local |

Restricciones e índices obligatorios:

- `UNIQUE (aggregate_id, entity_version)` y `event_id` como PK.
- Índice `(status, next_attempt_at, created_at)` para el publicador.
- Índice `(aggregate_id, entity_version)` para preservar el orden por agregado.
- Un lease vencido puede recuperarse; solo un evento por agregado queda en vuelo.
- Las filas publicadas se conservan 30 días antes de una purga operativa.

### `inbox_events`

Existe en Inventory y Purchases. Se inserta junto con la actualización de la
proyección, antes de confirmar el offset Kafka.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `event_id` | UUID | No | PK y deduplicación global del evento |
| `consumer_group` | varchar(128) | No | Grupo lógico que procesó el mensaje |
| `topic` | varchar(255) | No | Tópico de origen |
| `partition_number` | integer | No | Partición Kafka, >= 0 |
| `offset_value` | bigint | No | Offset Kafka, >= 0 |
| `aggregate_id` | UUID | No | Usuario o producto afectado |
| `event_type` | varchar(64) | No | Tipo validado |
| `schema_version` | smallint | No | Versión validada del schema |
| `entity_version` | bigint | No | Versión recibida del agregado |
| `correlation_id` | UUID | No | Correlación del evento |
| `event_occurred_at` | timestamp UTC | No | Timestamp del productor |
| `payload_hash` | char(64) | No | SHA-256 del mensaje exacto, sin duplicar PII |
| `outcome` | varchar(24) | No | `APPLIED` o `IGNORED_STALE` |
| `processed_at` | timestamp UTC | No | Commit de inbox y proyección |

También lleva `UNIQUE (consumer_group, topic, partition_number, offset_value)`.
Los eventos inválidos se aíslan en la DLQ y no se fuerzan dentro de esta tabla.

### `dlq_incidents`

Existe en Inventory y Purchases. Registra cada mensaje enviado a la DLQ del consumidor después
del acknowledgement; mientras alguno siga sin resolver, la readiness informa
`degraded`.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | bigint | No | PK autoincremental |
| `consumer_group` | varchar(128) | No | Grupo que aisló el mensaje |
| `original_topic` | varchar(255) | No | Tópico de origen |
| `partition_number` | integer | No | Partición Kafka |
| `offset_value` | bigint | No | Offset Kafka |
| `dlq_topic` | varchar(255) | No | DLQ donde quedó el mensaje |
| `error_type` | varchar(200) | No | Clase del error |
| `error_message` | varchar(500) | No | Error saneado |
| `attempt_count` | integer | No | Intentos realizados, >= 1 |
| `failed_at` | timestamp UTC | No | Envío a la DLQ |
| `resolved_at` | timestamp UTC | Sí | Atención del operador; null = abierto |
| `resolution_note` | varchar(500) | Sí | Nota opcional del operador |

`UNIQUE (consumer_group, original_topic, partition_number, offset_value)`: si la
misma posición vuelve a la DLQ, el incidente se reabre en lugar de duplicarse.

### `logbook`

Bitácora propia de cada servicio de dominio, con la misma forma en los tres: quién
hizo qué, desde dónde y con qué resultado. No sustituye al outbox ni a los
historiales que ve el usuario (`stock_adjustments`, `purchase_order_history`). Solo
admite inserciones: un trigger rechaza `UPDATE` y `DELETE` y fuerza `db_user`.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | bigint identidad | No | PK; orden de inserción |
| `source` | varchar(20) | No | `SYSTEM` (petición HTTP), `JOB` (proceso sin persona) o `DATABASE` (cambio fuera de la aplicación) |
| `affected_table` | varchar(100) | Sí | Tabla del cambio; nulo en eventos de la aplicación |
| `operation` | varchar(10) | Sí | `INSERT`, `UPDATE` o `DELETE`; nulo en eventos de la aplicación |
| `record_id` | varchar(100) | Sí | Clave del registro; las filas hijas usan `padre:hijo` |
| `module` | varchar(100) | No | Área funcional, por ejemplo `Órdenes de compra` |
| `entity` | varchar(100) | Sí | Entidad legible, por ejemplo `Producto` |
| `action` | varchar(255) | No | Acción de negocio (`ORDER_SUBMITTED`) o la operación si no hay contexto |
| `description` | text | Sí | Resumen legible de la operación |
| `transaction_id` | varchar(36) | Sí | Id que asigna la base; agrupa las filas de una transacción |
| `request_id` | UUID | Sí | Correlación con la petición (`X-Request-Id`) |
| `previous_data` | JSON | Sí | Fila anterior; en `UPDATE`, solo las columnas que cambiaron |
| `new_data` | JSON | Sí | Fila nueva, o datos del evento (código de error en un rechazo) |
| `user_application` | varchar(100) | Sí | UUID del usuario de la aplicación |
| `user_role` | varchar(100) | Sí | `SISTEMA:ROL` del token |
| `db_user` | varchar | No | Usuario de base que hizo el cambio; lo fija la base |
| `ip` | varchar | Sí | IP del cliente (`X-Client-Ip` del Gateway) o de la conexión en `DATABASE` |
| `user_agent` | text | Sí | User agent del cliente o `application_name` de la conexión |
| `is_successful` | boolean | No | `false` en intentos rechazados |
| `error_message` | text | Sí | Obligatorio si `is_successful` es `false` |
| `created_at` | timestamp UTC | No | Momento del registro |

Índices: `(created_at, id)`, `(user_application, created_at)`,
`(affected_table, record_id, created_at)`, `(action, created_at)` y `(request_id)`.

Los cambios de las tablas de negocio los escriben triggers, vengan de donde vengan.
La aplicación declara su contexto al inicio de cada transacción (`set_config` local
en PostgreSQL, variables de sesión `@logbook_*` en MySQL). El trigger solo lo acepta
si el cambio llega con el usuario de base de la aplicación; si no, el origen es
`DATABASE` y se guardan los datos de la conexión. Los eventos que no cambian filas
(inicios de sesión, intentos rechazados) los inserta la aplicación, fuera de la
transacción que se deshace. Los valores protegidos, como `password_hash`, se guardan
como `[protegido]`.

| Servicio | Tablas con trigger | Eventos de la aplicación | Consulta |
| --- | --- | --- | --- |
| Auth | `users`, `user_systems`, `systems` | Inicio y cierre de sesión, intentos fallidos, reutilización de refresh token | `GET /api/auth/logbook` (ADMIN con consola) |
| Inventory | `products`, `stock_adjustments` | Conflictos 409 al crear o editar | `GET /api/inventory/logbook` (ADMIN) |
| Purchases | `purchase_orders`, `purchase_order_lines` | Rechazos 403/409 de crear, editar, enviar y cancelar | `GET /api/purchases/logbook` (ADMIN) |

En MySQL el id de transacción no es visible sin el privilegio `PROCESS`: la base
genera un UUID en la primera fila de cada transacción. El servidor arranca con
`--log-bin-trust-function-creators=1` para que el usuario de la aplicación pueda
crear los triggers.

## Auth (PostgreSQL)

Auth es propietario de usuarios, sistemas, asignaciones y credenciales. Sus tablas
del MVP son `users`, `systems`, `user_systems`, `logbook`, `outbox_events` y
`refresh_sessions`.

### `users`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `email` | varchar(254) | No | Normalizado con trim + lowercase; único |
| `given_names` | varchar(100) | No | Nombre(s); 1 a 100 caracteres, espacios recortados y colapsados |
| `first_surname` | varchar(100) | No | Primer apellido; mismas reglas |
| `second_surname` | varchar(100) | Sí | Segundo apellido; mismas reglas cuando existe |
| `phone` | varchar(20) | Sí | Teléfono o extensión de trabajo: 7 a 20 dígitos, espacios, paréntesis, guiones y `+` inicial |
| `job_title` | varchar(100) | Sí | Puesto o área |
| `employee_number` | varchar(30) | Sí | Letras, dígitos y guiones en mayúsculas; único cuando existe |
| `password_hash` | varchar(255) | No | Hash Argon2id; nunca sale de Auth |
| `active` | boolean | No | Default `true`; desactivación lógica |
| `version` | bigint | No | Default 1; control optimista |
| `created_at` | timestamp UTC | No | Creación |
| `updated_at` | timestamp UTC | No | Último cambio confirmado |

`UNIQUE (email)` se aplica sobre el valor ya normalizado; `UNIQUE (employee_number)` admite varios nulos. El nombre completo no se guarda: la API lo devuelve como `fullName` con nombre(s) y apellidos. No hay borrado físico de
usuarios. Un cambio público incrementa `version` e inserta su outbox en la misma
transacción.

### `systems`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `code` | varchar(32) | No | PK; `INVENTORY` o `PURCHASES` |
| `access_token_ttl_seconds` | integer | No | > 0 y <= 3600; además limitado por configuración |
| `version` | bigint | No | Default 1; evita perder cambios de TTL |
| `created_at` | timestamp UTC | No | Seed inicial |
| `updated_at` | timestamp UTC | No | Último cambio |

Una migración de datos crea exactamente los dos sistemas. El valor inicial de TTL es
900 segundos. Cambiarlo no altera tokens ya emitidos.

### `user_systems`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `user_id` | UUID | No | FK local a `users.id`, `ON DELETE RESTRICT` |
| `system_code` | varchar(32) | No | FK local a `systems.code`, `ON DELETE RESTRICT` |
| `role` | varchar(32) | No | Rol permitido para el sistema |
| `created_at` | timestamp UTC | No | Alta de asignación |
| `updated_at` | timestamp UTC | No | Cambio de rol |

Lleva `UNIQUE (user_id, system_code)`. Los checks permiten `ADMIN` o
`INVENTORY_MANAGER` para INVENTORY, y `ADMIN` o `PURCHASES_AGENT` para PURCHASES.
Crear, cambiar o retirar una asignación incrementa la versión del usuario y publica
un snapshot completo.

### `refresh_sessions`

Implementada por Auth para rotación de un solo uso, expiración absoluta y
revocación de familias de sesión. Sólo guarda hashes SHA-256.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK; una fila por token rotado |
| `family_id` | UUID | No | Agrupa toda la cadena de rotación |
| `user_id` | UUID | No | FK local a `users.id` |
| `system_code` | varchar(32) | No | FK local a `systems.code`; nunca cambia |
| `token_hash` | char(64) | No | SHA-256 hexadecimal; único |
| `csrf_hash` | char(64) | No | SHA-256 del token CSRF |
| `created_at` | timestamp UTC | No | Creación de esta rotación |
| `expires_at` | timestamp UTC | No | Expiración absoluta heredada de la familia |
| `last_used_at` | timestamp UTC | Sí | Consumo exitoso de esta rotación |
| `revoked_at` | timestamp UTC | Sí | Revocación de la fila/familia |
| `replaced_by_id` | UUID | Sí | FK (`ON DELETE RESTRICT`) a la siguiente `refresh_sessions.id` |

Índices: `UNIQUE (token_hash)`, `(family_id)` y
`(user_id, revoked_at, expires_at)`. Nunca se almacena el refresh token original.
Una tarea horaria elimina las filas cuya expiración absoluta venció hace más de 24
horas; antes anula `replaced_by_id` en esas filas para respetar la FK.

### `console_preferences`

Preferencias de interfaz de la consola de administración. Cada sistema guarda las
suyas por separado (ver `user_preferences` en Inventory y Purchases).

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `user_id` | UUID | No | PK; FK a `users.id` con `ON DELETE CASCADE` |
| `theme` | varchar(16) | No | `light`, `dark` o `system`; default `system` |
| `updated_at` | timestamp UTC | No | Último guardado |

Sin fila, la API responde `system`. Solo la usan usuarios con acceso a la consola.

### `console_notifications`

Avisos de la consola para cada usuario. Cada sistema guarda los avisos de su app
en su propia base (ver `notifications` en Inventory y Purchases); no hay un
servicio combinado.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK; también es el cursor de la carga progresiva |
| `user_id` | UUID | No | FK a `users.id` con `ON DELETE CASCADE` |
| `type` | varchar(40) | No | `ACCESS_CHANGED` en la fase 1 |
| `title` | varchar(200) | No | Título visible |
| `body` | varchar(500) | No | Detalle visible |
| `link` | varchar(300) | Sí | Ruta interna de la app a la que lleva el aviso |
| `created_at` | timestamp UTC | No | Default `now()` |
| `read_at` | timestamp UTC | Sí | Null mientras no se lea |

Índice: `(user_id, created_at, id)`, que sirve al orden descendente de la
lista y al conteo de no leídos. El aviso se inserta en la misma transacción del
cambio de usuario que lo origina.

## Inventory (MySQL)

Inventory es propietario del catálogo y stock. Sus tablas del MVP son `products`,
`stock_adjustments`, `logbook`, `user_projections`, `inbox_events` y `outbox_events`.

### `products`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `sku` | varchar(64) | No | Canonicalizado; único |
| `name` | varchar(200) | No | Entre 1 y 200 caracteres tras trim |
| `unit` | varchar(16) | No | Solo `UNIT` en el MVP |
| `stock_on_hand` | bigint | No | >= 0 |
| `active` | boolean | No | Default `true`; desactivación lógica |
| `version` | bigint | No | Default 1; control optimista |
| `created_by` | UUID | No | `sub` del JWT; sin FK a la proyección |
| `updated_by` | UUID | No | Actor del último cambio |
| `created_at` | timestamp UTC | No | Creación |
| `updated_at` | timestamp UTC | No | Último cambio |

Lleva `UNIQUE (sku)` e índice `(active, name, id)` para el catálogo. Un cambio crea
`ProductCreated`/`ProductUpdated` en outbox dentro de la misma transacción.

### `stock_adjustments`

Historial tipado y append-only del stock inicial y sus correcciones explícitas.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `product_id` | UUID | No | FK local a `products.id`, `ON DELETE RESTRICT` |
| `product_version` | bigint | No | Versión del producto resultante |
| `adjustment_type` | varchar(16) | No | `INITIAL` o `CORRECTION` |
| `previous_stock` | bigint | No | >= 0; 0 para el alta inicial |
| `new_stock` | bigint | No | >= 0 |
| `delta` | bigint | No | `new_stock - previous_stock` |
| `reason` | varchar(500) | No | Motivo administrativo saneado |
| `actor_user_id` | UUID | No | Usuario del JWT; sin FK a proyección |
| `request_id` | UUID | No | Correlación del Gateway |
| `created_at` | timestamp UTC | No | Momento de la corrección |

Lleva `UNIQUE (product_id, product_version)` e índice
`(product_id, created_at)`. Producto, ajuste y outbox se confirman juntos.

### `user_projections`

Copia local del snapshot público producido por Auth; solo el consumidor o importador
administrativo puede escribirla.

| Columna | Tipo lógico | Nulo | Origen o propósito |
| --- | --- | --- | --- |
| `user_id` | UUID | No | PK; `data.userId` |
| `email` | varchar(254) | No | `data.email`; no contiene credenciales |
| `given_names` | varchar(100) | No | `data.givenNames` |
| `first_surname` | varchar(100) | No | `data.firstSurname` |
| `second_surname` | varchar(100) | Sí | `data.secondSurname` |
| `active` | boolean | No | `data.active` |
| `assignments` | JSON | No | Array completo `{system, role}`, máximo 2 |
| `entity_version` | bigint | No | `entityVersion`; solo aumenta |
| `source_event_id` | UUID | No | Último evento aplicado |
| `source_event_at` | timestamp UTC | No | Timestamp del productor |
| `projected_at` | timestamp UTC | No | Commit local de la proyección |

`email` se indexa sin unicidad: durante cambios entre agregados Kafka no ofrece orden
global. La aplicación consulta `user_id`, `active` y la asignación INVENTORY.

### `user_preferences`

Preferencias de interfaz de cada usuario en la aplicación de Inventario. No tiene FK
a la proyección: la escribe el propio usuario mediante `PUT /api/inventory/me/preferences`.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `user_id` | UUID | No | PK; `sub` del JWT |
| `theme` | varchar(16) | No | `light`, `dark` o `system`; default `system` |
| `updated_at` | timestamp UTC | No | Último guardado |

### `notifications`

Avisos de la aplicación de Inventario. Se escriben en la misma transacción del
cambio que los origina:

- `LOW_STOCK`: un producto activo baja de más de 10 a entre 1 y 10 unidades.
- `OUT_OF_STOCK`: un producto activo llega a 0.
- `ACCESS_CHANGED`: la proyección de un usuario ya conocido recibe un rol de Inventario
  distinto al anterior (o lo recupera).

Los avisos de stock van a los usuarios activos con rol de Inventario, salvo quien hizo
el ajuste.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK; también es el cursor de la carga progresiva |
| `user_id` | UUID | No | Destinatario; sin FK a la proyección |
| `type` | varchar(40) | No | `LOW_STOCK`, `OUT_OF_STOCK` o `ACCESS_CHANGED` |
| `title` | varchar(200) | No | Título visible |
| `body` | varchar(500) | No | Detalle visible |
| `link` | varchar(300) | Sí | Ruta de la app, por ejemplo `/productos/{id}` |
| `created_at` | timestamp UTC | No | Fecha de creación |
| `read_at` | timestamp UTC | Sí | Null mientras no se lea |

Índice: `(user_id, created_at, id)`.

## Purchases (PostgreSQL)

Purchases es propietario de órdenes e idempotencia. Sus tablas del MVP son
`purchase_orders`, `purchase_order_lines`, `idempotency_keys`,
`purchase_order_history`, `logbook`, `user_projections`, `product_projections` e
`inbox_events`. No tiene outbox en el MVP.

### `purchase_orders`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `requester_id` | UUID | No | `sub` creador; sin FK a proyección |
| `supplier_name` | varchar(200) | No | Snapshot obligatorio, 1–200 caracteres |
| `currency` | char(3) | No | Solo `MXN` en el MVP |
| `status` | varchar(16) | No | `DRAFT`, `SUBMITTED` o `CANCELLED` |
| `total_amount` | numeric(18,2) | No | Total exacto calculado por servidor, > 0 |
| `version` | bigint | No | Default 1; control optimista |
| `last_modified_by` | UUID | No | Actor del último cambio |
| `submitted_at` | timestamp UTC | Sí | Fecha de envío; nula si se cancela desde DRAFT |
| `cancelled_at` | timestamp UTC | Sí | Obligatorio únicamente en `CANCELLED` |
| `created_at` | timestamp UTC | No | Creación |
| `updated_at` | timestamp UTC | No | Último cambio |

Índices: `(requester_id, created_at DESC, id)` y
`(status, created_at DESC, id)`. DRAFT mantiene ambas fechas de transición nulas;
SUBMITTED exige `submitted_at`; CANCELLED exige `cancelled_at` y puede conservar
`submitted_at` si antes fue enviada. No se elimina una orden confirmada.

### `purchase_order_lines`

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `order_id` | UUID | No | FK local a `purchase_orders.id`, `ON DELETE RESTRICT` |
| `position` | smallint | No | 1–100; orden estable dentro de la orden |
| `product_id` | UUID | No | ID de Inventory; sin FK a proyección |
| `sku_snapshot` | varchar(64) | No | SKU histórico al editar/enviar |
| `name_snapshot` | varchar(200) | No | Nombre histórico |
| `unit` | varchar(16) | No | Solo `UNIT` |
| `quantity` | integer | No | > 0 |
| `unit_price` | numeric(18,2) | No | > 0; máximo dos decimales |
| `line_total` | numeric(18,2) | No | `quantity * unit_price`, validado por servidor |
| `created_at` | timestamp UTC | No | Alta de línea |
| `updated_at` | timestamp UTC | No | Última edición mientras sea DRAFT |

Restricciones: `UNIQUE (order_id, position)` y
`UNIQUE (order_id, product_id)`. El total de la orden es la suma exacta de sus líneas.
La aplicación y las pruebas garantizan entre 1 y 100 líneas por orden.

### `idempotency_keys`

La key, la orden y la respuesta se confirman en la misma transacción. Una validación
rechazada antes del commit no crea esta fila.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK interna |
| `requester_id` | UUID | No | Actor propietario de la key |
| `idempotency_key` | UUID | No | Valor del header |
| `operation` | varchar(24) | No | `CREATE_ORDER`, `SUBMIT_ORDER` o `CANCEL_ORDER` |
| `order_id` | UUID | No | FK local a `purchase_orders.id` |
| `request_hash` | char(64) | No | SHA-256 del request canónico |
| `response_status` | smallint | No | Status HTTP original |
| `response_body` | JSON | No | Envoltura de respuesta original |
| `created_at` | timestamp UTC | No | Primer resultado confirmado |

Lleva `UNIQUE (requester_id, idempotency_key)` e índice `(order_id, created_at)`.
Una key no puede reutilizarse para otra operación, aunque cambie el endpoint.

### `purchase_order_history`

Auditoría append-only de cada versión confirmada de la orden.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK |
| `order_id` | UUID | No | FK local a `purchase_orders.id` |
| `order_version` | bigint | No | Versión resultante |
| `action` | varchar(24) | No | `CREATED`, `UPDATED`, `SUBMITTED` o `CANCELLED` |
| `from_status` | varchar(16) | Sí | Nulo en creación |
| `to_status` | varchar(16) | No | Estado después del cambio |
| `actor_user_id` | UUID | No | Actor autenticado |
| `request_id` | UUID | No | Correlación del Gateway |
| `changes` | JSON | No | Resumen saneado; sin JWT ni headers sensibles |
| `created_at` | timestamp UTC | No | Momento del cambio |

Lleva `UNIQUE (order_id, order_version)` e índice `(order_id, created_at)`.

### `user_projections`

Tiene el mismo significado que la proyección de Inventory, pero reside en PostgreSQL
de Purchases y la escribe el grupo `purchases.auth-users.v1`.

| Columna | Tipo lógico | Nulo | Origen o propósito |
| --- | --- | --- | --- |
| `user_id` | UUID | No | PK; `data.userId` |
| `email` | varchar(254) | No | `data.email` |
| `given_names` | varchar(100) | No | `data.givenNames` |
| `first_surname` | varchar(100) | No | `data.firstSurname` |
| `second_surname` | varchar(100) | Sí | `data.secondSurname` |
| `active` | boolean | No | `data.active` |
| `assignments` | JSON | No | Snapshot completo de asignaciones |
| `entity_version` | bigint | No | Última versión aplicada |
| `source_event_id` | UUID | No | Último evento aplicado |
| `source_event_at` | timestamp UTC | No | Timestamp del productor |
| `projected_at` | timestamp UTC | No | Commit local |

Índice no único sobre `email`. Para operar una orden se comprueban `active` y la
asignación PURCHASES, además del JWT.

### `product_projections`

Copia local del snapshot público de Inventory escrita exclusivamente por
`purchases.inventory-products.v1`.

| Columna | Tipo lógico | Nulo | Origen o propósito |
| --- | --- | --- | --- |
| `product_id` | UUID | No | PK; `data.productId` |
| `sku` | varchar(64) | No | `data.sku` |
| `name` | varchar(200) | No | `data.name` |
| `unit` | varchar(16) | No | `data.unit`; actualmente `UNIT` |
| `stock_on_hand` | bigint | No | `data.stockOnHand`; dato observado, no reserva stock |
| `active` | boolean | No | `data.active` |
| `created_by` | UUID | No | `data.createdBy` |
| `updated_by` | UUID | No | `data.updatedBy` |
| `entity_version` | bigint | No | Última versión aplicada |
| `source_event_id` | UUID | No | Último evento aplicado |
| `source_event_at` | timestamp UTC | No | Timestamp del productor |
| `projected_at` | timestamp UTC | No | Commit local |

`sku` tiene índice no único para evitar conflictos temporales entre agregados de
particiones distintas. Las órdenes referencian `product_id`; copian SKU, nombre y
unidad a sus líneas. `stock_on_hand` nunca autoriza ni descuenta existencias.

### `user_preferences`

Preferencias de interfaz de cada usuario en la aplicación de Compras, independientes
de las de Inventario y la consola. Sin FK a la proyección.

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `user_id` | UUID | No | PK; `sub` del JWT |
| `theme` | varchar(16) | No | `light`, `dark` o `system`; default `system` |
| `updated_at` | timestamp UTC | No | Último guardado |

### `notifications`

Avisos de la aplicación de Compras. Los escribe el consumidor en la misma
transacción que aplica la proyección:

- `PRODUCT_DEACTIVATED`: un producto activo pasa a inactivo; recibe el aviso quien
  tiene un borrador (`DRAFT`) con ese producto, uno por orden.
- `ACCESS_CHANGED`: la proyección de un usuario ya conocido recibe un rol de Compras
  distinto al anterior (o lo recupera).

| Columna | Tipo lógico | Nulo | Regla o propósito |
| --- | --- | --- | --- |
| `id` | UUID | No | PK; también es el cursor de la carga progresiva |
| `user_id` | UUID | No | Destinatario; sin FK a la proyección |
| `type` | varchar(40) | No | `PRODUCT_DEACTIVATED` o `ACCESS_CHANGED` |
| `title` | varchar(200) | No | Título visible |
| `body` | varchar(500) | No | Detalle visible |
| `link` | varchar(300) | Sí | Ruta de la app, por ejemplo `/ordenes/{id}` |
| `created_at` | timestamp UTC | No | Fecha de creación |
| `read_at` | timestamp UTC | Sí | Null mientras no se lea |

Índice: `(user_id, created_at, id)`.

## Transacciones y orden de migraciones

- Auth confirma `users`/`user_systems` + `outbox_events` en una sola transacción
  cuando corresponda; los triggers añaden sus filas de `logbook` en esa misma
  transacción, igual que en Inventory y Purchases.
- Inventory confirma `products` + `stock_adjustments` + `outbox_events` juntos; su
  consumidor confirma `inbox_events` + `user_projections` juntos.
- Purchases confirma orden + líneas + idempotencia + historial juntos; cada
  consumidor confirma inbox + su proyección en otra transacción local.
- El upsert de una proyección solo aplica si la `entity_version` entrante es mayor.
- Las migraciones crean primero tablas propietarias, después técnicas/proyecciones,
  restricciones e índices, y finalmente los seeds controlados.

Las tablas `auth_*` que el scaffold de Django genera actualmente son infraestructura
del framework, no usuarios del dominio. Pueden eliminarse al reducir las aplicaciones
instaladas si DRF ya no las requiere, pero mientras existan no se siembran ni se
relacionan con órdenes. `user_projections` es la única fuente local de usuarios de
Auth en Purchases.

## Fuera del modelo MVP

No se planifican todavía tablas de proveedores, recepción, reservas, pagos, facturas,
movimientos automáticos de stock por compras ni sagas. Añadir cualquiera exige cerrar
primero sus invariantes, idempotencia y contratos de eventos.
