# Purchases: contrato de implementación

Las respuestas JSON de negocio siguen el [estándar común](../../standards/api-responses.md).

Purchases valida íntegramente el [access token común](../../standards/jwt-and-sessions.md) y exige `system: "PURCHASES"`. Nunca interpreta ni acepta refresh tokens.

Estado: servicio Django REST Framework completo y ejecutable con configuración PostgreSQL, salud, OpenAPI, Docker, arquitectura modular (`core`, `orders`, `projections`, `health`), consumidores Kafka e inbox transaccional con DLQ e incidentes de DLQ que dejan la readiness en `degraded` hasta resolverlos (`/health/ready` responde `503` si PostgreSQL no contesta), catálogo proyectado de productos, endpoints de órdenes con snapshots históricos, concurrencia optimista e idempotencia, y suite de pruebas de aceptación conforme al [plan detallado de implementación por fases](./purchases-implementation-plan.md). En el MVP registra órdenes a proveedores; recepción, reservas y modificaciones automáticas de stock quedan fuera del alcance. Por ello no produce eventos de stock ni requiere sagas.

Configurar los routers DRF con `trailing_slash=False`: las rutas del contrato son exactas y el Gateway no sigue redirects para añadir barras.

## Datos e invariantes

`PurchaseOrders`: UUID, requesterId del JWT, supplierName obligatorio (1–200 caracteres), currency `MXN`, status DRAFT/SUBMITTED/CANCELLED, version y timestamps UTC. `PurchaseOrderLines`: UUID, orderId, productId, skuSnapshot, nameSnapshot, unit `UNIT`, quantity entero >0 y unitPrice decimal exacto positivo (18,2), recibido como string. Rechazar más de dos decimales y desbordamientos; total calculado en servidor con Decimal. Producto repetido en la orden: 400. Al menos una línea; máximo 100.

Capturar sku/nombre/unidad al crear o editar líneas desde ProductsProjection; al enviar congelar esos valores y precios. Las consultas históricas usan esos snapshots, aunque cambie el catálogo. Datos actuales de proyecciones pueden mostrarse aparte, sin sustituir históricos.

Transiciones: DRAFT→SUBMITTED; DRAFT o SUBMITTED→CANCELLED. SUBMITTED/CANCELLED no admiten edición de líneas. CANCELLED es terminal. Toda escritura usa expectedVersion, actor y auditoría, sin perder actualizaciones concurrentes. ADMIN puede operar cualquier orden; PURCHASES_AGENT solo sus propias órdenes; el API no acepta requesterId arbitrario.

POST de creación requiere `Idempotency-Key` UUID. Guardar `(requesterId,key)`, hash canónico del request y respuesta en la misma transacción de la orden con unicidad. Repetir el mismo request devuelve el resultado original; cambiar el cuerpo con la misma key devuelve 409. Conservar las keys al menos durante la vida de la orden. Validaciones rechazadas antes del commit no consumen la key. Submit/cancel verifican versión y estado; repetir una transición ya aplicada con la misma key devuelve su respuesta original.

## Proyecciones y HTTP

Usuarios: grupo `purchases.auth-users.v1`. Productos: grupo `purchases.inventory-products.v1`. Nunca compartir grupo con Inventory. Inbox y proyección se guardan atómicamente antes del offset. Ver [contratos](../../../contracts/events) y [recuperación](../../architecture/event-driven-communication.md).

Los atributos físicos previstos de órdenes, líneas, idempotencia, historial, inbox
y ambas copias locales están en el
[modelo de datos](../../architecture/data-model.md#purchases-postgresql).

Verificar JWT completo de PURCHASES y RBAC. Usuario conocido inactivo: 403. Token `ADMIN` cuyo rol proyectado ya no es `ADMIN`: 403. Producto conocido inactivo: 409 PRODUCT_INACTIVE. UUID válido ausente en proyección: `409 PROJECTION_NOT_READY`, Retry-After 2; sin HTTP a propietarios y sin afirmar que nunca existió. SKU y stock de la proyección no garantizan disponibilidad presente, y no se usan para descontar existencias.

| Endpoint | Comportamiento |
| --- | --- |
| `GET /api/purchases/products` | Catálogo local proyectado desde Inventory, paginado y ordenado por nombre/SKU/id; busca por `search`, filtra por `active` (por defecto `true`) y está disponible para `PURCHASES_AGENT` y `ADMIN` con token `PURCHASES` |
| `GET /api/purchases/orders` | Listado paginado; agente solo sus órdenes; filtros `status`, `requesterId`, `search` por proveedor y rango `createdFrom` inclusivo / `createdTo` exclusivo, instantes ISO 8601 con zona; cada orden incluye `requester` (`fullName`, `email`) o `null` si el usuario aún no llega a la proyección |
| `GET /api/purchases/requesters` | Solo ADMIN. Usuarios con al menos una orden, con `fullName`, `email` y `orderCount`, tomados de la proyección de usuarios; `search` por palabras contra nombre, apellidos, correo o inicio del identificador (también el identificador completo), `limit` 1–20 (por defecto 10); orden alfabético por nombre |
| `GET /api/purchases/suppliers` | Nombres usados en las órdenes visibles del usuario, con `orderCount` y `lastUsedAt`; busca por `search` (máximo 200), `limit` 1–20 (por defecto 10); orden de uso descendente; no agrega un catálogo ni tabla de proveedores |
| `GET /api/purchases/me/preferences` | Preferencias del usuario en Compras (`theme`: `light`, `dark` o `system`; `updatedAt`); sin preferencias guardadas responde `system` y `null`; `PURCHASES_AGENT` y `ADMIN` con token `PURCHASES` |
| `PUT /api/purchases/me/preferences` | `{theme}`; crea o reemplaza la preferencia (tabla `user_preferences`); tema desconocido o campo extra: 400 |
| `GET /api/purchases/me/notifications?cursor=&limit=` | Avisos propios de Compras, más recientes primero (`items`, `nextCursor`, `unreadCount`); `limit` 1–50, 20 por defecto; cursor ajeno o inexistente: 400 `INVALID_CURSOR` |
| `POST /api/purchases/me/notifications/{id}/read` | Marca un aviso propio como leído; `{unreadCount}`; aviso ajeno: 404 |
| `POST /api/purchases/me/notifications/read-all` | Marca todos los avisos propios como leídos |
| `GET /api/purchases/me/notifications/stream` | Server-Sent Events: `event: notifications` con `{unreadCount, latest}` al conectar y cuando cambian; latido cada 9 s; cierre a los 5 min. Cada flujo ocupa un hilo de Gunicorn, así que hay un cupo por proceso (`NOTIFICATION_STREAMS_PER_WORKER`); al llenarse responde 429 `RATE_LIMITED` y el cliente consulta la lista cada cierto tiempo |
| `GET /api/purchases/orders/stats` | Estadísticas agregadas (`totalOrders`, `draftOrders`, `submittedOrders`, `cancelledOrders`, `submittedAmount`, `draftAmount`, `currency`, `topSuppliers`); agente acotado a sus propias órdenes y ADMIN global |
| `POST /api/purchases/orders` | Crear DRAFT con Idempotency-Key; 201 |
| `GET /api/purchases/orders/{id}` | Detalle con líneas (snapshots históricos y datos actuales de la proyección aparte); agente solo sus órdenes |
| `GET /api/purchases/orders/{id}/history` | Historial auditable de versiones y transiciones de la orden |
| `GET /api/purchases/logbook` | Bitácora del servicio, solo `ADMIN`: cambios de órdenes y líneas que registra un trigger (origen `SYSTEM`, `JOB` o `DATABASE`) y rechazos 403/409 como `ORDER_*_FAILED`; más reciente primero, paginada, filtros `from`, `to`, `source`, `success`, `action`, `module`, `table`, `recordId` (el id de una orden incluye sus líneas), `userId`, `requestId`, `operationOf` (id de una entrada: la devuelve con las demás filas de su transacción) y `search` (descripción o correo) |
| `PUT /api/purchases/orders/{id}` | Editar DRAFT con expectedVersion |
| `POST /api/purchases/orders/{id}/submit` | Congelar orden DRAFT; key y versión obligatorias |
| `POST /api/purchases/orders/{id}/cancel` | Cancelar; key y versión obligatorias |
| `GET /api/purchases/openapi.json` | Schema DRF de desarrollo, paths completos y server `/` |

Aceptación: migraciones, permisos/propiedad, dinero exacto, snapshots históricos, transiciones, conflictos concurrentes, idempotencia incluso con solicitudes simultáneas, proyecciones atrasadas/inactivas, duplicados/DLQ/bootstrap y ausencia de llamadas HTTP a dominios. README propio con instalación, migraciones, configuración y pruebas.
