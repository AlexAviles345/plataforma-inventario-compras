# App de Compras

Estado: **MVP operativo completado**. La base independiente, la PWA con alcance
`/compras/`, el servidor de desarrollo, la imagen Nginx y el job de CI ya están
implementados. También están completos el login `PURCHASES`, la restauración y
renovación segura de la sesión, los guards, el logout coordinado, el layout
operativo, el resumen, el listado paginado, la captura/edición de borradores y
el ciclo de vida completo con detalle, historial, envío y cancelación. También
están cerrados los reintentos de proyecciones, la accesibilidad operativa y el
recorrido E2E integral. Forma parte del
[plan de tres frontends](../README.md); la independencia de proyectos y la
infraestructura se describen ahí.

## Para quién

- **`PURCHASES_AGENT`.** Agentes que arman órdenes a proveedores, las envían o
  las cancelan. Solo ven y operan sus propias órdenes.
- **`ADMIN` con asignación `PURCHASES`.** Ve y opera todas las órdenes y puede
  filtrar por solicitante.

Se diseña primero para escritorio, porque armar órdenes de varias líneas es
trabajo de captura, y también funciona en tablet. Se instala como PWA propia
("TechDistribution Compras").

| Dato | Valor |
| --- | --- |
| Carpeta | `apps/frontend/purchases-app` |
| Ruta pública | `/compras/` |
| Puerto de desarrollo | `5175`, con base `/` y login en `http://localhost:5175/login` |
| Sistema JWT | `PURCHASES` |
| Login | `POST /api/auth/login` con `system: "PURCHASES"` |
| Dependencias | `package.json` y `package-lock.json` propios; sin imports desde los otros frontends |

La aplicación implementa dentro de su propio proyecto el cliente HTTP, la sesión,
los guards, la interfaz y el dominio de Compras que necesita. Puede tomar el
módulo actual de la consola como referencia durante la migración, pero no lo
consume como workspace ni mediante rutas relativas.

## Tecnologías

- React 19, TypeScript 5 estricto y Vite 6.
- React Router, TanStack Query, TanStack Table y Zustand.
- Tailwind CSS v4 con componentes shadcn/ui/Radix UI.
- React Hook Form y Zod para órdenes y líneas.
- `decimal.js` para precios, líneas y totales exactos.
- Workbox para su PWA independiente con alcance `/compras/`.
- Vitest, Testing Library, MSW y Playwright.
- Docker multi-stage y Nginx sin privilegios.

Las versiones exactas pertenecen a su `package.json` y lockfile; no se resuelven
desde la consola ni desde un archivo npm en `apps/frontend`.

## Pantallas y endpoints

Las rutas de UI son relativas a la base: `/` en desarrollo y `/compras/` en el
build publicado por Nginx.

| Pantalla | Ruta | Endpoints | Estado |
| --- | --- | --- | --- |
| Inicio de sesión | `login` | `POST /api/auth/login`, `POST /api/auth/refresh` | Implementado |
| Sin acceso | `sin-acceso` | Ninguno; usa los sistemas de `tokens[]` | Implementado |
| Resumen | `/` | `GET /api/purchases/orders/stats` y últimas órdenes (el agente ve solo lo suyo) | Implementado |
| Órdenes | `ordenes` | `GET /api/purchases/orders` (`page`, `limit`, `status`, `requesterId` para `ADMIN`) | Implementado |
| Búsqueda de órdenes | Filtros en `ordenes` | `search`, `createdFrom`, `createdTo` | Implementado, [E5](../new-endpoints.md#e5-filtros-en-get-apipurchasesorders) (P2) |
| Nueva orden | `ordenes/nueva` | `POST /api/purchases/orders` con `Idempotency-Key` | Implementado |
| Selector de productos | Dentro de cada línea | `GET /api/purchases/products` | Implementado, [E1](../new-endpoints.md#e1-get-apipurchasesproducts) (P1) |
| Proveedor | Campo de la orden | `GET /api/purchases/suppliers` | Implementado, [E6](../new-endpoints.md#e6-get-apipurchasessuppliers) (P3) |
| Detalle | `ordenes/:id` | `GET /api/purchases/orders/{id}` | Implementado |
| Historial | Panel del detalle | `GET /api/purchases/orders/{id}/history` | Implementado |
| Editar borrador | `ordenes/:id/editar` | `PUT /api/purchases/orders/{id}` con `expectedVersion` | Implementado |
| Enviar y cancelar | Acciones del detalle | `POST .../submit`, `POST .../cancel` con `Idempotency-Key` y `expectedVersion` | Implementado |
| Perfil y salida | Menú del encabezado | `GET /api/auth/me` (P2, [E2](../new-endpoints.md#e2-get-apiauthme)), `POST /api/auth/logout` | Implementado; incluye cambio de contraseña central (E7) |
| Tema | "Mi cuenta" | `GET`/`PUT /api/purchases/me/preferences` | Implementado; Claro, Oscuro o Según el sistema, guardado en la cuenta y solo para Compras |
| Avisos | Campana del encabezado | `/api/purchases/me/notifications` ([E9](../new-endpoints.md#e9-avisos-apiauthinventorypurchasesmenotifications)) | Implementado; producto desactivado en un borrador propio y cambios de acceso, con carga progresiva y conteo en vivo por SSE |

## Catálogo propio para el agente

E1 resolvió el bloqueo del selector anterior de la consola, que necesitaba un
token de Inventario. La app independiente consulta exclusivamente
`GET /api/purchases/products` con el token PURCHASES y usa el catálogo proyectado
en Compras. El proveedor ofrece sugerencias de nombres usados (E6), sin crear una
entidad de proveedores nueva. Los filtros de fecha convierten días locales a
instantes con zona y un límite final exclusivo (E5).

## Reglas de negocio que la app respeta

- **Dinero exacto.** Precios e importes se calculan con `decimal.js` y se envían
  como texto con dos decimales (`"1250.50"`). El total definitivo lo calcula el
  servidor; el de la app es una vista previa.
- **Límites de la orden.** Proveedor obligatorio de 1 a 200 caracteres, moneda
  `MXN`, de 1 a 100 líneas, cantidad entera mayor que 0, precio positivo con dos
  decimales como máximo y sin productos repetidos.
- **Idempotencia.** Crear, enviar y cancelar generan una `Idempotency-Key` por
  intención y la conservan mientras el intento esté pendiente. Si la red falla,
  reintentar no duplica la orden. Si el usuario cambia el formulario, se genera
  una key nueva.
- **Control optimista.** Editar, enviar y cancelar envían `expectedVersion`. Ante
  `409 VERSION_CONFLICT`, la app recarga la orden y avisa que alguien más la
  cambió.
- **Transiciones.** Solo `DRAFT` se edita; `DRAFT` pasa a `SUBMITTED`; `DRAFT` y
  `SUBMITTED` pasan a `CANCELLED`, que es terminal. La app oculta las acciones
  que no aplican al estado.
- **Proyecciones atrasadas.** `409 PROJECTION_NOT_READY` admite hasta tres
  reintentos automáticos respetando `Retry-After`, conserva la misma clave de
  idempotencia y muestra el aviso "Sincronizando catálogo"; agotado el límite,
  muestra el error trazable. `409 PRODUCT_INACTIVE` no se reintenta y marca la
  línea exacta del producto desactivado.
- **Existencia reportada.** El catálogo de E1 trae `stockOnHand` de la
  proyección. La app lo muestra como "existencia reportada" y no limita
  cantidades con él: comprar sirve justamente para reponer.
- **Snapshots históricos.** El detalle muestra siempre SKU, nombre, precio e
  importe congelados en la línea; si el catálogo actual difiere, lo muestra
  aparte como aviso.
- **Propiedad.** El agente solo ve sus órdenes; el filtro por solicitante solo
  aparece para `ADMIN`.

## Diseño para captura

- **Teclado primero.** Agregar línea, elegir producto y pasar a cantidad y precio
  sin usar el ratón.
- **Borrador seguro.** Una orden se guarda como `DRAFT` antes de enviarla; enviar
  pide confirmación con el total.
- **Red inestable.** La idempotencia permite reintentar sin duplicar; la app
  anuncia la sincronización del catálogo, el estado offline y el momento en que
  se restablece la conexión.
- **Sin escrituras offline.** Sin red, la app muestra su página offline y no
  encola órdenes.

## Criterios de aceptación

1. Mantiene una sesión PURCHASES independiente; abrir Inventario o la consola
   exige el login de esa aplicación y sus renovaciones no rotan esta familia.
2. Un usuario sin sistema `PURCHASES` recibe el 401 genérico al iniciar sesión, o
   la pantalla "Sin acceso" si ya tenía sesión.
3. Un `PURCHASES_AGENT` sin asignación de Inventario busca y elige productos por
   SKU o nombre (requiere E1) y nunca envía peticiones a `/api/inventory`.
4. Crear, enviar y cancelar son idempotentes ante reintentos y respetan
   `expectedVersion`.
5. Los importes coinciden al centavo con los del servidor.
6. Cerrar sesión limpia Compras en todas sus pestañas y no cierra Inventario ni
   la consola.
7. Se instala como PWA con alcance `/compras/` y no la intercepta el worker de la
   consola.
8. Tiene formato, lint, tipos, Vitest y Playwright en CI, y su imagen Docker sin
   root, igual que la consola.

## Cierre de la fase 3D

La implementación final del MVP agrega estas garantías:

- los reintentos de proyección están centralizados, acotados y cubiertos con
  pruebas para `Retry-After`, `PROJECTION_NOT_READY` y `PRODUCT_INACTIVE`;
- los diálogos de historial, transiciones, navegación móvil y cierre de sesión
  atrapan el foco, cierran con `Escape` cuando la operación lo permite y
  devuelven el foco al control que los abrió;
- existe un enlace para saltar al contenido, foco visible, soporte para
  `prefers-reduced-motion`, tablas con nombre accesible y errores de formulario
  asociados a sus campos;
- el selector de productos se recorre con teclado y permite cerrar su lista con
  `Escape`;
- la PWA anuncia tanto la pérdida como la recuperación de conectividad, sin
  intentar encolar escrituras offline;
- Playwright recorre como `PURCHASES_AGENT` el login, la creación con una
  proyección temporalmente atrasada, el listado, el detalle, el historial, el
  envío, el cambio offline/online y el cierre de sesión.

La CI ejecuta por separado formato, ESLint, TypeScript, Vitest, Playwright,
build de producción e imagen Docker desde el `package.json` y lockfile propios
de esta aplicación.

## Fuera de alcance

- Catálogo de proveedores con alta y edición: fuera del modelo MVP. E6 solo
  sugiere nombres ya usados.
- Recepción de mercancía, reservas y movimientos de stock: fuera del MVP.
- Escrituras offline.
