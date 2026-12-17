# Endpoints nuevos para las apps de Inventario y Compras

Estado: **E1 a E9 implementados**. Las mejoras opcionales están conectadas a las
aplicaciones operativas. Perfil y contraseña también están disponibles en la
consola. La integración real se verifica con la [suite global](../integration/README.md).

Este documento acompaña al [plan de tres frontends](README.md). Lista solo lo que
las apps independientes añadieron al backend; los contratos base están documentados
en [Auth](../services/auth-service/auth-service.md),
[Inventory](../services/inventory-service/inventory-service.md) y
[Purchases](../services/purchases-service/purchases-service.md).

## Resumen

| Id | Prioridad | Servicio | Endpoint | Para qué | Cambios fuera del servicio |
| --- | --- | --- | --- | --- | --- |
| E1 — IMPLEMENTADO | P1 | Purchases | `GET /api/purchases/products` | Buscar productos al armar una orden sin token de Inventario | Ninguno |
| E2 — IMPLEMENTADO | P2 | Auth | `GET /api/auth/me` | Nombre completo y asignaciones del usuario en sesión | Ninguno |
| E3 — IMPLEMENTADO | P1 | Inventory | `GET /api/inventory/products/{id}/stock-adjustments` | Historial paginado con motivo, actor y trazabilidad | Ninguno |
| E4 — IMPLEMENTADO | P2 | Inventory | Filtros `stockAtMost`, `sku` y `sort` en `GET /api/inventory/products` | Lista completa por reabastecer y búsqueda exacta por SKU | Ninguno |
| E5 — IMPLEMENTADO | P2 | Purchases | Filtros `search`, `createdFrom` y `createdTo` en `GET /api/purchases/orders` | Encontrar órdenes por proveedor y fecha | Ninguno |
| E6 — IMPLEMENTADO | P3 | Purchases | `GET /api/purchases/suppliers` | Autocompletar el proveedor con nombres ya usados | Ninguno |
| E7 — IMPLEMENTADO | P3 | Auth | `PUT /api/auth/me/password` | Que cada usuario cambie su contraseña | Límite de intentos en el Gateway |
| E8 — IMPLEMENTADO | P3 | Auth, Inventory y Purchases | `GET`/`PUT /api/{auth,inventory,purchases}/me/preferences` | Tema por usuario y por sistema, guardado en la cuenta | Una tabla nueva por servicio |
| E9 — IMPLEMENTADO | P3 | Auth, Inventory y Purchases | `/api/{auth,inventory,purchases}/me/notifications` (lista, leído, flujo SSE) | Avisos de cada app con carga progresiva y conteo en vivo | Una tabla nueva por servicio; el Gateway deja abiertos los flujos SSE |
| E10 — IMPLEMENTADO | P2 | Purchases | `GET /api/purchases/requesters` y `requester` en `GET /api/purchases/orders` | Filtrar las órdenes por solicitante buscándolo por nombre, y mostrar su nombre en el listado | Ninguno |

- **P1:** sin él la app no cumple su función principal.
- **P2:** mejora clara de uso; la app puede salir sin él.
- **P3:** opcional.

Ninguno cambia eventos de Kafka ni esquemas de `contracts/events`. Solo E8 y E9
agregan tablas, una por servicio. E4 y E5 pueden pedir índices nuevos si los volúmenes crecen.

## Reglas comunes

- **Respuestas.** Envoltura del [estándar de respuestas](../standards/api-responses.md);
  colecciones con `meta` de paginación (`page` desde 1, `limit` con máximo
  documentado, `total`, `totalPages`).
- **Rutas exactas.** Sin barra final; Purchases mantiene `trailing_slash=False`.
- **Validación estricta.** Parámetros desconocidos o mal formados devuelven
  400 `VALIDATION_ERROR` con `details[]` por campo, sin coerciones silenciosas.
- **Autorización local.** Cada servicio valida el JWT completo, el sistema, el rol
  y el usuario proyectado, igual que en sus endpoints actuales.
- **Gateway.** Solo E7 necesita un cambio: un límite de intentos. Los demás caen
  en prefijos que ya se enrutan.
- **Documentación.** Cada endpoint se agrega a la tabla de su contrato de
  servicio, a su OpenAPI y a sus pruebas en la misma entrega.

## Purchases

### E1. `GET /api/purchases/products`

Estado: **implementado** en `purchases-service`, incluido en OpenAPI y cubierto
por pruebas de autorización, consulta, paginación y validación.

**Problema resuelto.** El formulario original de la consola usa el selector de productos de Inventario
([ProductSearchableSelect.tsx](../../apps/frontend/admin-console/src/app/modules/inventory/products/components/ProductSearchableSelect.tsx)),
que consulta `GET /api/inventory/products` con el token `INVENTORY`. Un
`PURCHASES_AGENT` no tiene ese token, así que el selector se reemplaza por un
campo donde se escribe el UUID del producto. La app independiente consulta el
catálogo de `product_projections` mediante este endpoint y solo necesita su token
de Compras.

**Acceso.** `PURCHASES_AGENT` y `ADMIN`, token `PURCHASES`.

**Consulta.**

| Parámetro | Regla |
| --- | --- |
| `page` | Entero desde 1; por defecto 1 |
| `limit` | Entero de 1 a 100; por defecto 20 |
| `search` | Texto contenido en SKU o nombre, sin distinguir mayúsculas; máximo 200 caracteres; los caracteres de control se reemplazan por espacio |
| `active` | `true` o `false`; por defecto `true` |

Orden: nombre, SKU y `productId`.

**Respuesta 200.**

```json
{
  "error": false,
  "statusCode": 200,
  "message": "Productos obtenidos exitosamente",
  "data": [
    {
      "productId": "3f1c2a9e-6b1d-4f7e-9a51-2d8c0b7e4a10",
      "sku": "LAP-14-PRO",
      "name": "Laptop 14 pulgadas",
      "unit": "UNIT",
      "stockOnHand": 12,
      "active": true,
      "entityVersion": 7,
      "projectedAt": "2026-12-02T18:04:11.120Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

**Reglas.**

- `stockOnHand` es el dato observado por la proyección. La UI lo rotula como
  "existencia reportada" y no lo usa para validar cantidades.
- Una lista vacía es válida. No responde `PROJECTION_NOT_READY`; ese código queda
  para referencias concretas al crear o editar órdenes.
- Al guardar la orden siguen aplicando `409 PRODUCT_INACTIVE` y
  `409 PROJECTION_NOT_READY`.

**Implementación.** Vista nueva en `apps/orders/views/` registrada como `products` en
[order_urls.py](../../apps/backend/purchases-service/apps/orders/urls/order_urls.py),
con `PurchasesAccessPermission`, la paginación y la envoltura actuales. La
consulta usa `ProductProjection`. Para catálogos grandes conviene un índice
`(active, name)` y, si la búsqueda por texto se vuelve lenta, `pg_trgm`.

**Pruebas.** Agente y admin ven el mismo catálogo; un token `INVENTORY` recibe
403; `search` encuentra por SKU y por nombre; `active=false` lista inactivos;
parámetros inválidos dan 400; paginación con las fórmulas del estándar.

**Uso actual.** La app independiente de Compras utiliza E1 en el selector de
productos de las órdenes.

### E5. Filtros en `GET /api/purchases/orders`

El listado conserva `status` y `requesterId` y agrega:

| Parámetro | Regla |
| --- | --- |
| `search` | Texto contenido en `supplierName`, sin distinguir mayúsculas; máximo 200 caracteres |
| `createdFrom` | Instante ISO 8601 con zona (`2026-12-01T06:00:00Z`); incluye ese instante |
| `createdTo` | Instante ISO 8601 con zona; excluye ese instante |

- **Zona horaria.** El cliente convierte el día local a instantes, así el servidor
  no adivina la zona del usuario.
- **Errores.** `createdFrom` mayor o igual que `createdTo` da 400 con código
  `INVALID_RANGE`; un instante mal formado da `INVALID_DATETIME`.
- **Propiedad.** El agente sigue viendo solo sus órdenes; los filtros se aplican
  después de esa restricción.
- **Índices.** El índice `(requester_id, created_at DESC, id)` ya cubre el rango
  de fechas del agente. Para `search` en volúmenes altos, evaluar `pg_trgm`.

### E6. `GET /api/purchases/suppliers`

**Para qué.** Autocompletar el proveedor con nombres ya usados y evitar variantes
como "Acme" y "ACME SA". Los proveedores siguen fuera del modelo MVP: no hay
tabla nueva; se derivan de `purchase_orders.supplier_name`.

**Acceso.** `PURCHASES_AGENT` (solo sus órdenes) y `ADMIN` (todas), token
`PURCHASES`.

**Consulta.** `search` (contenido, máximo 200 caracteres) y `limit` (1 a 20; por
defecto 10). Sin paginación.

**Respuesta 200.** `data` con elementos
`{ "supplierName": "Acme SA", "orderCount": 14, "lastUsedAt": "2026-11-30T17:20:00Z" }`,
ordenados por `lastUsedAt` descendente.

**Límite conocido.** Los nombres son texto libre: dos escrituras distintas del
mismo proveedor aparecen por separado hasta que exista un catálogo de
proveedores.

### E10. `GET /api/purchases/requesters`

**Para qué.** Que el administrador filtre las órdenes por solicitante sin copiar
su identificador. Los datos salen de la proyección de usuarios de Compras
(`user_projections`); no consulta Auth.

**Acceso.** Solo `ADMIN`, token `PURCHASES`; otro rol recibe 403.

**Consulta.** `search` y `limit` (1 a 20; por defecto 10). Cada palabra de
`search` debe aparecer en el nombre, los apellidos o el correo, o ser el inicio
del identificador; el identificador completo también coincide. Solo aparecen
usuarios con al menos una orden.

**Respuesta 200.** `data` con elementos
`{ "userId": "…", "fullName": "Ana López", "email": "ana@…", "orderCount": 3 }`,
en orden alfabético por nombre.

**Listado de órdenes.** Cada orden de `GET /api/purchases/orders` incluye
`requester` (`{ "fullName", "email" }`), o `null` si el usuario aún no llega a la
proyección. El filtro `requesterId` no cambia.

## Inventory

### E3. `GET /api/inventory/products/{id}/stock-adjustments`

Estado: **implementado**, documentado en OpenAPI y cubierto por pruebas HTTP
sobre MySQL real: orden, paginación, autor ausente, permisos y validación.

**Problema.** Inventory guarda cada alta y corrección de existencias en
`stock_adjustments` (motivo, actor, existencia anterior y nueva), pero no hay
forma de consultarlo. La app de Inventario necesita mostrar quién cambió el stock,
cuándo y por qué.

**Acceso.** `INVENTORY_MANAGER` y `ADMIN`, token `INVENTORY`.

**Consulta.** `page` (desde 1) y `limit` (1 a 100; por defecto 20). Orden:
`createdAt` y `productVersion` descendentes.

**Respuesta 200.**

```json
{
  "error": false,
  "statusCode": 200,
  "message": "Historial de existencias obtenido exitosamente",
  "data": [
    {
      "id": "a8d0f7a2-1c4b-4b8e-8f0e-5d1e2c3b4a59",
      "productVersion": 7,
      "adjustmentType": "CORRECTION",
      "previousStock": 15,
      "newStock": 12,
      "delta": -3,
      "reason": "Conteo físico semanal",
      "actorUserId": "767cc714-0614-4ab9-9510-c4772b403fed",
      "actorName": "Ana López",
      "requestId": "0b6f7d3e-2a41-4c1a-9e57-61b0c9d8e2f4",
      "createdAt": "2026-12-02T16:42:05.318Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

**Reglas.**

- `actorName` sale de la proyección local de usuarios, igual que
  `updatedByName` en productos; vale `null` si el usuario aún no llega.
- Producto inexistente: 404 `RESOURCE_NOT_FOUND`. `id` que no es UUID: 400
  `INVALID_UUID`.
- `requestId` permite cruzar el ajuste con los logs del Gateway y del servicio.

**Implementación.** Método paginado en
[StockAdjustmentRepository.java](../../apps/backend/inventory-service/src/main/java/com/techdistribution/inventory/modules/product/repository/StockAdjustmentRepository.java)
por `productId`; un `StockAdjustmentView` con nombres resueltos en lote por
[UserFullNames.java](../../apps/backend/inventory-service/src/main/java/com/techdistribution/inventory/modules/projection/UserFullNames.java);
y `@GetMapping("/{id}/stock-adjustments")` en
[ProductController.java](../../apps/backend/inventory-service/src/main/java/com/techdistribution/inventory/modules/product/ProductController.java).
El índice `(product_id, created_at)` ya existe.

**Pruebas.** El alta deja un `INITIAL` y cada corrección un `CORRECTION` en orden
inverso; el nombre del actor aparece y es `null` sin proyección; producto
inexistente da 404; un token `PURCHASES` recibe 403; paginación correcta.

### E4. Filtros en `GET /api/inventory/products`

El listado conserva `page`, `limit`, `search` y `active`, con orden por nombre por defecto.
Las estadísticas solo devuelven los 5 productos activos con menos stock. Se
agregan:

| Parámetro | Regla |
| --- | --- |
| `stockAtMost` | Entero de 0 al máximo de stock; devuelve productos con `stockOnHand` menor o igual |
| `sku` | Coincidencia exacta de SKU con el mismo formato que al crear; pensado para lectores de código |
| `sort` | `name` (por defecto), `stockOnHand`, `-stockOnHand`, `updatedAt` o `-updatedAt`; los empates se ordenan por nombre e id |

Los filtros se combinan con `search` y `active`. Valores inválidos dan 400 con
códigos `OUT_OF_RANGE`, `INVALID_FORMAT` o `INVALID_SORT`. Si la lista por
reabastecer crece, conviene un índice `(active, stock_on_hand)`.

## Auth

### E2. `GET /api/auth/me`

**Para qué.** El JWT solo trae `sub`, `email`, `role` y `system`. Las apps
necesitan el nombre completo para el encabezado y las asignaciones completas para
el selector de apps, sin depender de un token `ADMIN`.

**Acceso.** Cualquier access token válido, de cualquier sistema y rol. La ruta cae
en "`/api/auth/*` restante" del Gateway, que ya exige un JWT válido.

**Respuesta 200.**

```json
{
  "error": false,
  "statusCode": 200,
  "message": "Perfil obtenido exitosamente",
  "data": {
    "id": "767cc714-0614-4ab9-9510-c4772b403fed",
    "email": "ana.lopez@techdistribution.com",
    "givenNames": "Ana",
    "firstSurname": "López",
    "secondSurname": null,
    "fullName": "Ana López",
    "assignments": [
      { "system": "INVENTORY", "role": "INVENTORY_MANAGER" }
    ]
  }
}
```

**Reglas.**

- Se consulta la base en cada llamada. Usuario inexistente o inactivo: 401, y el
  cliente cierra la sesión.
- Nunca incluye hash, versión interna ni datos de sesión.
- La ruta es `/api/auth/me` y no `/api/auth/users/me`, para no chocar con
  `GET /api/auth/users/{id}` ni con sus permisos `ADMIN`.

**Implementación.** `AccountController` (`auth-service/src/modules/account`) y `AccountGuard` (`src/modules/auth/guards`) reutilizan el
servicio de usuarios para leer el perfil del `sub` del token.

### E7. `PUT /api/auth/me/password`

**Para qué.** La administración permite restablecer contraseñas de otros usuarios mediante
`PUT /api/auth/users/{id}`. El endpoint de cuenta permite que cada usuario cambie la suya, incluido el administrador.

**Acceso.** Cualquier access token válido. Usa el token, no la cookie, así que no
requiere CSRF.

**Cuerpo.** `{ "currentPassword": "...", "newPassword": "..." }`, con la misma
política de contraseña que al crear usuarios.

**Reglas.**

- `currentPassword` incorrecta: 400 `VALIDATION_ERROR` con detalle
  `currentPassword` / `INVALID_CURRENT_PASSWORD`.
- Si se acepta, revoca todas las familias de sesión del usuario (regla actual de
  Auth para cambios de contraseña) y registra auditoría sin credenciales. No
  publica evento: la contraseña no forma parte del snapshot de usuario.
- La respuesta es 200 con `data: null`. El cliente cierra la sesión en las tres
  apps (con el `BroadcastChannel` del plan) y pide iniciar sesión de nuevo.

**Cambio en el Gateway.** Límite independiente de intentos por IP igual al de login (10 por
minuto) para esta ruta exacta, para que `currentPassword` no se pueda adivinar
por fuerza bruta.

Los access tokens ya emitidos conservan su vigencia hasta `exp` (máximo
`JWT_MAX_TTL_SECONDS`); la revocación inmediata afecta a las familias renovables.
Las tres interfaces borran sus tokens en memoria y notifican el cierre mediante
`BroadcastChannel` al guardar el cambio de contraseña.

### E8. `GET` y `PUT /api/{auth,inventory,purchases}/me/preferences`

**Para qué.** Cada usuario elige el tema (claro, oscuro o según el sistema) en cada
aplicación y lo recupera al iniciar sesión en otro equipo. Cambiarlo en Compras no
afecta a Inventario ni a la consola.

**Diseño.** Cada servicio guarda las preferencias de su propia aplicación, sin
eventos entre servicios:

| Aplicación | Endpoint | Tabla | Acceso |
| --- | --- | --- | --- |
| Consola | `/api/auth/me/preferences` | `console_preferences` (Auth) | Usuario con acceso a la consola |
| Inventario | `/api/inventory/me/preferences` | `user_preferences` (Inventory) | Token `INVENTORY` con rol permitido |
| Compras | `/api/purchases/me/preferences` | `user_preferences` (Purchases) | Token `PURCHASES` con rol permitido |

- `GET` responde `{theme, updatedAt}`; sin preferencia guardada, `theme: "system"`
  y `updatedAt: null`. Lleva `Cache-Control: no-store`.
- `PUT {theme}` crea o reemplaza la preferencia. Un tema desconocido o un campo
  extra responde 400 `VALIDATION_ERROR`.
- Al iniciar sesión el cliente aplica el tema de la cuenta (`system` si nunca
  eligió uno). Mientras dura la sesión lo recuerda en `localStorage` con una clave
  propia de cada app (`techdistribution.{console,inventory,purchases}.theme`) para
  no mostrar un destello al recargar; nunca guarda tokens ahí.
- Al cerrar sesión (también por vencimiento o desde otra ventana) se borra esa
  clave y la interfaz vuelve al tema claro.
- Las pantallas de acceso (inicio de sesión y, en las apps operativas, "sin
  acceso") siempre se ven en claro y sus colores no dependen del tema.

### E9. Avisos: `/api/{auth,inventory,purchases}/me/notifications`

**Para qué.** Una campana en el encabezado de cada aplicación con los avisos que
le importan a quien la usa, el número de no leídos y carga progresiva al
desplazarse por la lista.

**Diseño.** Cada servicio guarda los avisos de su propia aplicación; no hay un
servicio de avisos combinado ni eventos nuevos:

| Aplicación | Base | Tabla | Avisos |
| --- | --- | --- | --- |
| Consola | `/api/auth/me/notifications` | `console_notifications` (Auth) | `ACCESS_CHANGED`: recibió acceso a la consola o cambiaron sus asignaciones |
| Inventario | `/api/inventory/me/notifications` | `notifications` (Inventory) | `LOW_STOCK` y `OUT_OF_STOCK` para los demás usuarios de Inventario al cruzar 10 unidades o llegar a 0; `ACCESS_CHANGED` al recibir o cambiar su rol |
| Compras | `/api/purchases/me/notifications` | `notifications` (Purchases) | `PRODUCT_DEACTIVATED` para quien tiene un borrador con el producto; `ACCESS_CHANGED` al recibir o cambiar su rol |

Inventory y Purchases crean el aviso de acceso al aplicar el evento de usuario en
su proyección, en la misma transacción. Los avisos se escriben en la transacción
del cambio que los origina.

| Método y ruta | Respuesta |
| --- | --- |
| `GET ?cursor=&limit=` | `{items, nextCursor, unreadCount}`, más recientes primero; `limit` 1–50 (20 por defecto); la página siguiente se pide con `cursor = nextCursor` hasta que sea `null`. Un cursor que no es un aviso propio responde 400 `INVALID_CURSOR` |
| `POST /{id}/read` | `{unreadCount}`; repetirlo no falla; un aviso ajeno responde 404 |
| `POST /read-all` | `{unreadCount: 0}` |
| `GET /stream` | `text/event-stream`: `event: notifications` con `{unreadCount, latest}` al conectar y cada vez que cambian |

Cada aviso tiene `id`, `type`, `title`, `body`, `link` (ruta de la app o
`null`), `createdAt` y `readAt`.

**Por qué cursor y no páginas.** Si llega un aviso mientras se desplaza la lista,
`page=2` repetiría el último de la página anterior. El cursor es el id del último
aviso recibido y el servidor compara contra su fecha guardada.

**Flujo SSE.**

- El servidor revisa la base cada 3 s y solo escribe cuando cambia el resumen.
- Si pasan 9 s sin escribir manda un comentario de latido. nginx corta a los 15 s
  sin datos y no almacena (`proxy_buffering off`). El Gateway quita su tiempo
  máximo a las respuestas `text/event-stream`.
- A los 5 minutos el servidor cierra el flujo y el cliente se reconecta con su
  token vigente. Así un acceso revocado deja de recibir avisos en poco tiempo.
- El cliente usa `fetch` con `Authorization` (`EventSource` no permite enviar
  headers).
- Si el flujo falla, el cliente reintenta con espera creciente (5 s a 60 s) y,
  mientras tanto, consulta `GET ?limit=1` cada 30 s.
- En Purchases cada flujo ocupa un hilo de Gunicorn. Hay un cupo por proceso
  (`NOTIFICATION_STREAMS_PER_WORKER`, 4 por defecto con `GUNICORN_THREADS` en 8;
  producción usa 8 y 16). Al llenarse responde 429 `RATE_LIMITED` con
  `Retry-After: 30` y el cliente pasa a consultar la lista.

**En las apps.**

- La campana muestra el conteo (`99+` desde 100) y abre un panel.
- El panel pide la primera página al abrirse y la siguiente cuando el final de la
  lista entra a la vista (`IntersectionObserver`). También hay un botón "Cargar más
  avisos" para teclado.
- Abrir un aviso lo marca como leído y lleva a su enlace. "Marcar todo como leído"
  vacía el conteo.
- La consola muestra un toast cuando llega un aviso nuevo. Inventario y Compras lo
  anuncian a lectores de pantalla.

## Fuera de esta propuesta

- **Refresh sin cookies para apps nativas.** Ver "Fuera de alcance" en el
  [plan](README.md#fuera-de-alcance).
- **Endpoints de escritura de stock por movimiento** (entradas y salidas en vez
  de existencia absoluta). La app de Inventario calcula la nueva existencia en el
  cliente y la envía con `expectedVersion`; el control optimista ya evita
  sobrescrituras.
- **Recepción de compras que mueva stock.** Sigue fuera del MVP.
