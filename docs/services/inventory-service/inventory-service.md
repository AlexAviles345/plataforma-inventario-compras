# Inventory: contrato de implementación

Las respuestas JSON de negocio siguen el [estándar común](../../standards/api-responses.md).

Inventory valida íntegramente el [access token común](../../standards/jwt-and-sessions.md) y exige `system: "INVENTORY"`. Nunca interpreta ni acepta refresh tokens.

Estado: implementados MySQL con Flyway, validación JWT/RBAC local, los endpoints de productos y estadísticas, el historial de ajustes de stock y el productor de `ProductCreated`/`ProductUpdated` mediante outbox, con pruebas sobre MySQL y Kafka reales (ver el [README del servicio](../../../apps/backend/inventory-service/README.md)). También el consumidor de usuarios hacia `UsersProjection` con inbox, reintentos, DLQ, registro de incidentes de DLQ (readiness `degraded` hasta resolverlos) y `409 PROJECTION_NOT_READY`. La readiness responde `503` si MySQL no contesta en 2 s. Además, los comandos `export-product-snapshot` e `import-user-snapshot` para reconstruir proyecciones después de la retención, con pruebas de reconstrucción. No consulta por HTTP a Auth/Compras.

`Products`: UUID, sku único, name, unit `UNIT`, stockOnHand entero >=0, active, version, createdBy/updatedBy UUID (la API añade sus nombres visibles) y timestamps UTC. Stock inicial/correcciones explícitas las administra INVENTORY_MANAGER o ADMIN con versión esperada, motivo saneado de 1–500 caracteres y auditoría. El MVP no contabiliza automáticamente recepciones de compras. No permitir escrituras de stock basadas en el dato atrasado de una proyección ajena.

`UsersProjection`: snapshot público y versión de usuario proveniente de Auth; solo consumidores/importadores la escriben. Grupo `inventory.auth-users.v1`, tópico `auth.users.events`. Un usuario conocido inactivo se rechaza, igual que un token `ADMIN` cuyo rol proyectado ya no es `ADMIN`; una referencia aún ausente devuelve `409 PROJECTION_NOT_READY`, según el [protocolo común](../../architecture/event-driven-communication.md).

Los atributos físicos previstos de productos, historial de correcciones, inbox,
outbox y la copia local de usuarios están en el
[modelo de datos](../../architecture/data-model.md#inventory-mysql).

| Endpoint | Acceso | Resultado |
| --- | --- | --- |
| `GET /api/inventory/products` | INVENTORY_MANAGER/ADMIN, token INVENTORY | Catálogo paginado; filtros combinables `search`, `active`, `stockAtMost` (0–9007199254740991), `sku` exacto y `sort` (`name`, `stockOnHand`, `-stockOnHand`, `updatedAt`, `-updatedAt`); empates por nombre/id; autores desde la proyección local |
| `GET /api/inventory/products/{id}` | Igual | Detalle con los mismos campos; 404 `RESOURCE_NOT_FOUND` |
| `GET /api/inventory/products/{id}/stock-adjustments` | Igual | Historial paginado (`page`, `limit` hasta 100), fecha y versión descendentes; incluye motivo, actor y correlación |
| `GET /api/inventory/products/stats` | INVENTORY_MANAGER/ADMIN, token INVENTORY | Estadísticas agregadas del catálogo (`totalProducts`, `activeProducts`, `inactiveProducts`, `outOfStockProducts`, `totalUnitsOnHand`, `lowStockProducts`, `topStockProducts`) |
| `POST /api/inventory/products` | Igual | 201, SKU único, creador del JWT |
| `PUT /api/inventory/products/{id}` | Igual | expectedVersion obligatorio; 409 ante conflicto; desactivación lógica |
| `GET /api/inventory/logbook` | ADMIN, token INVENTORY | Bitácora del servicio: cambios de productos y ajustes que registran triggers (origen `SYSTEM`, `JOB` o `DATABASE`) y conflictos 409 como `PRODUCT_*_FAILED`; más reciente primero, paginada, filtros `from`, `to`, `source`, `success`, `action`, `module`, `table`, `recordId` (el id de un producto incluye sus ajustes), `userId`, `requestId`, `operationOf` (id de una entrada: la devuelve con las demás filas de su transacción) y `search` (descripción o correo); 403 para INVENTORY_MANAGER |
| `GET /api/inventory/me/preferences` | Igual | Preferencias del usuario en Inventario (`theme`: `light`, `dark` o `system`; `updatedAt`); sin preferencias guardadas responde `system` y `null` |
| `PUT /api/inventory/me/preferences` | Igual | `{theme}`; crea o reemplaza la preferencia (tabla `user_preferences`); tema desconocido: 400 |
| `GET /api/inventory/me/notifications?cursor=&limit=` | Igual | Avisos propios de Inventario, más recientes primero (`items`, `nextCursor`, `unreadCount`); `limit` 1–50, 20 por defecto; cursor ajeno o inexistente: 400 `INVALID_CURSOR` |
| `POST /api/inventory/me/notifications/{id}/read` | Igual | Marca un aviso propio como leído; `{unreadCount}`; aviso ajeno: 404 |
| `POST /api/inventory/me/notifications/read-all` | Igual | Marca todos los avisos propios como leídos |
| `GET /api/inventory/me/notifications/stream` | Igual | Server-Sent Events: `event: notifications` con `{unreadCount, latest}` al conectar y cuando cambian; latido cada 9 s; cierre a los 5 min para reconectar con el token vigente |
| `GET /api/inventory/openapi.json` | Desarrollo | Springdoc en esta ruta (y `/swagger-config` debajo, también sin token); paths `/api/inventory/...`, server `/` |

### Contrato de respuesta para `GET /api/inventory/products/stats`

```json
{
  "error": false,
  "statusCode": 200,
  "message": "Estadísticas de inventario obtenidas exitosamente",
  "data": {
    "totalProducts": 48,
    "activeProducts": 45,
    "inactiveProducts": 3,
    "outOfStockProducts": 4,
    "totalUnitsOnHand": 1280
  }
}
```

Verificar JWT y RBAC localmente, sin confiar exclusivamente en x-user headers. Cada cambio confirma entidad + outbox y publica `ProductCreated`/`ProductUpdated` con snapshot completo según [schema](../../../contracts/events/product-event.schema.json). No borrar físicamente productos referenciados por compras: emitir active:false.

Aceptación: migraciones, validación de SKU/stock, control concurrente, permisos de sistema, inbox/proyección atómica, eventos duplicados y desordenados, recuperación outbox, DLQ y reconstrucción desde snapshot. Configuración Spring por placeholders/perfiles; secretos locales fuera de git. README propio debe incluir migraciones y pruebas.
