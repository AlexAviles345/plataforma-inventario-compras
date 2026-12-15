# App de Inventario

Estado: **MVP operativo implementado** en `apps/frontend/inventory-app`, con
resumen, catálogo, detalle, alta, edición, ajustes e historial. Incluye sesión,
PWA, Docker, Nginx y CI independiente. Forma parte del
[plan de tres frontends](../README.md); la independencia de proyectos y la
infraestructura se describen ahí.

## Para quién

- **`INVENTORY_MANAGER`.** Personal de almacén que da de alta productos, corrige
  existencias y revisa qué hay que reabastecer.
- **`ADMIN` con asignación `INVENTORY`.** Las mismas tareas, sin entrar a la
  consola.

Se diseña primero para tablet y teléfono en el almacén y también funciona en
escritorio. Se instala como PWA propia ("TechDistribution Inventario").

| Dato | Valor |
| --- | --- |
| Carpeta | `apps/frontend/inventory-app` |
| Ruta pública | `/inventario/` |
| Puerto de desarrollo | `5174`, con base `/` y login en `http://localhost:5174/login` |
| Sistema JWT | `INVENTORY` |
| Login | `POST /api/auth/login` con `system: "INVENTORY"` |
| Dependencias | `package.json` y `package-lock.json` propios; sin imports desde los otros frontends |

La aplicación implementa dentro de su propio proyecto el cliente HTTP, la sesión,
los guards, la interfaz y el dominio de Inventario que necesita. Puede tomar el
módulo actual de la consola como referencia durante la migración, pero no lo
consume como workspace ni mediante rutas relativas.

## Tecnologías

- React 19, TypeScript 5 estricto y Vite 6.
- React Router, TanStack Query, TanStack Table y Zustand.
- Tailwind CSS v4 y componentes accesibles locales, siguiendo la base operativa
  de Compras; la consola conserva su sistema shadcn/ui/Radix UI.
- React Hook Form y Zod para altas, ediciones y ajustes.
- Workbox para su PWA independiente con alcance `/inventario/`.
- Vitest, Testing Library, MSW y Playwright.
- Docker multi-stage y Nginx sin privilegios.

Las versiones exactas pertenecen a su `package.json` y lockfile; no se resuelven
desde la consola ni desde un archivo npm en `apps/frontend`.

## Pantallas y endpoints

Las rutas de UI son relativas a la base: `/` en desarrollo y `/inventario/` en
el build publicado por Nginx.

| Pantalla | Ruta | Endpoints | Estado |
| --- | --- | --- | --- |
| Inicio de sesión | `login` | `POST /api/auth/login`, `POST /api/auth/refresh` | Existe |
| Sin acceso | `sin-acceso` | Ninguno; usa los sistemas de `tokens[]` | Solo frontend |
| Resumen | `/` | `GET /api/inventory/products/stats` | Existe |
| Catálogo | `productos` | `GET /api/inventory/products` (`page`, `limit`, `search`, `active`) | Existe |
| Detalle | `productos/:id` | `GET /api/inventory/products/{id}` | Existe |
| Alta | `productos/nuevo` | `POST /api/inventory/products` | Existe |
| Edición y desactivación | `productos/:id/editar` | `PUT /api/inventory/products/{id}` | Existe |
| Ajuste de existencias | `productos/:id/ajuste` | `PUT /api/inventory/products/{id}` con `stockOnHand`, `reason` y `expectedVersion` | Existe |
| Historial de existencias | `productos/:id/historial` | `GET /api/inventory/products/{id}/stock-adjustments` | Implementado, [E3](../new-endpoints.md#e3-get-apiinventoryproductsidstock-adjustments) |
| Por reabastecer | `reabastecer` | `GET /api/inventory/products?active=true&stockAtMost=n&sort=stockOnHand` | Filtros nuevos, [E4](../new-endpoints.md#e4-filtros-en-get-apiinventoryproducts) (P2) |
| Buscar por SKU | Filtro de SKU exacto del catálogo | `GET /api/inventory/products?sku=...` | Filtro nuevo, E4 (P2) |
| Perfil y salida | Menú del encabezado | `GET /api/auth/me` (P2, [E2](../new-endpoints.md#e2-get-apiauthme)), `POST /api/auth/logout` | Implementado; incluye cambio de contraseña central (E7) |

E4 está implementado: "Por reabastecer" consulta el catálogo paginado completo
con umbral configurable (10 piezas por defecto), SKU exacto y orden por stock.
El encabezado conserva una búsqueda por texto; el filtro de SKU exacto está en
el catálogo. E2 permite mostrar el nombre y consultar las asignaciones actuales.
"Mi cuenta" también permite cambiar la contraseña central y cerrar las sesiones
de las tres aplicaciones.

En "Mi cuenta" también se elige el tema: Claro, Oscuro o Según el sistema. Se
guarda en la cuenta con `GET`/`PUT /api/inventory/me/preferences`, así que se
aplica al iniciar sesión en otro equipo y no cambia el tema de Compras ni de la
consola. Mientras dura la sesión se recuerda con la clave
`techdistribution.inventory.theme` y `public/theme-init.js` lo aplica antes del
primer pintado (la CSP no permite scripts en línea). Al cerrar sesión se borra.
El inicio de sesión y "sin acceso" siempre se ven en claro.

La campana del encabezado muestra los avisos de Inventario ([E9](../new-endpoints.md#e9-avisos-apiauthinventorypurchasesmenotifications)):
existencias bajas o agotadas de un producto que ajustó otra persona y cambios en
el propio acceso. El panel carga 20 avisos y trae más al llegar al final; abrir
un aviso lo marca como leído y lleva al producto. El conteo se actualiza en vivo
por SSE y, si el flujo no está disponible, cada 30 s.

## Reglas de negocio que la app respeta

- **Control optimista.** Toda edición y ajuste envía la `version` leída como
  `expectedVersion`. Ante `409 VERSION_CONFLICT`, la app muestra los valores
  actuales y deja reintentar sin sobrescribir a ciegas.
- **Ajuste de existencias.** La API recibe la existencia absoluta. La app ofrece
  dos formas de capturarla y siempre envía la existencia final:
  - **Conteo:** el usuario escribe la existencia contada.
  - **Entrada o salida:** el usuario escribe la cantidad y la app calcula
    `existencia actual ± cantidad`, sin permitir un resultado negativo.
- **Motivo obligatorio.** Cambiar el stock exige `reason` de 1 a 500 caracteres.
  La app propone motivos frecuentes ("Conteo físico", "Merma", "Recepción
  manual") y deja escribir uno libre.
- **Validaciones del servidor.** SKU con letras, números, punto, guion o guion
  bajo (máximo 64), nombre de hasta 200, stock entero mayor o igual a 0 y
  `409 SKU_ALREADY_EXISTS`. Los errores de `details[]` se muestran en su campo.
- **Desactivar, no borrar.** Desactivar envía `active: false`; los productos
  referenciados por compras nunca se borran.
- **Autores.** `createdByName`, `updatedByName` y `actorName` pueden venir en
  `null` mientras la proyección de usuarios se pone al día; la app muestra
  "usuario sin sincronizar", igual que la consola.
- **Rol cambiado.** Un 403 por rol cambiado manda al login con el mensaje del
  servidor.

## Diseño para almacén

- **Objetivos táctiles amplios** y formularios de una columna en pantallas
  angostas.
- **Búsqueda primero.** El catálogo abre con el foco en la búsqueda; con E4, un
  lector de código de barras que actúa como teclado busca el SKU exacto.
- **Cámara opcional.** Escanear con la cámara (API `BarcodeDetector`) queda como
  mejora posterior por su soporte desigual entre navegadores.
- **Sin escrituras offline.** Sin red, la app muestra su página offline y no
  encola ajustes: un ajuste aplicado tarde con una versión vieja daría
  conflictos.

## Criterios de aceptación

1. Mantiene una sesión INVENTORY independiente; abrir Compras o la consola exige
   el login de esa aplicación y sus renovaciones no rotan esta familia.
2. Un usuario sin sistema `INVENTORY` recibe el 401 genérico al iniciar sesión, o
   la pantalla "Sin acceso" si ya tenía sesión.
3. Alta, edición, ajuste y desactivación funcionan con `expectedVersion` y
   muestran `409 VERSION_CONFLICT` y `409 SKU_ALREADY_EXISTS` de forma
   accionable.
4. El historial muestra cada ajuste con motivo, actor y existencia anterior y
   nueva (requiere E3).
5. Cerrar sesión limpia Inventario en todas sus pestañas y no cierra Compras ni
   la consola.
6. Se instala como PWA con alcance `/inventario/` y no la intercepta el worker de
   la consola.
7. Tiene formato, lint, tipos, Vitest y Playwright en CI, y su imagen Docker sin
   root, igual que la consola.

## Fuera de alcance

- Gestión de usuarios y panel global: siguen en la consola.
- Recepción de compras que mueva stock y reservas: fuera del MVP.
- Escrituras offline.

## Entregas del MVP

| Entrega | Estado | Evidencia en el repositorio |
| --- | --- | --- |
| Historial E3 | Implementada | Endpoint, OpenAPI y pruebas HTTP sobre MySQL real en `ProductApiTests` |
| Base independiente y sesión | Implementada | Lockfile propio, tokens en memoria, Web Lock y canal de logout contractuales |
| Catálogo y resumen | Implementada | TanStack Query/Table, filtros en el estado del historial (no en la URL), búsquedas y estadísticas |
| Operaciones de producto | Implementada | Zod/RHF, errores por campo, control optimista y confirmación de desactivación |
| Ajustes e historial | Implementada | Existencia absoluta, motivo obligatorio, protección de rangos y auditoría paginada |
| Resiliencia y accesibilidad | Implementada | Reintentos acotados, offline sin cola, foco, etiquetas y objetivos táctiles |
| Integración y entrega | Implementada | Vite independiente, Nginx Edge, imagen propia y jobs de CI |

Playwright simula los contratos HTTP. La suite `e2e-shared` abre los tres builds
reales bajo un mismo origen de producción, simula el API y verifica que cada app
renueve y cierre sólo su propia sesión. No sustituye la integración de todos los
backends con Kafka.

Las mejoras E2, E4 y E7 están integradas en el frontend. El recorrido sin mocks
se ejecuta con la [suite global](../../integration/README.md).
