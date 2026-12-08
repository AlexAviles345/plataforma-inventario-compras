# Plan: tres proyectos frontend independientes

Estado: **MVP de los tres proyectos implementado**. Consola, Inventario y Compras
tienen dependencias, lockfile, build, PWA e imagen propios. La sesión compartida
se comprueba bajo un mismo origen. Los endpoints E1 a E7 están implementados y
las mejoras opcionales ya se usan en las interfaces.

La SPA modular existente ya vive en `apps/frontend/admin-console` como proyecto
independiente y todavía reúne Panel, Administración, Inventario y Compras. Este
plan agrega otros dos proyectos igualmente independientes para los usuarios
operativos. Cada frontend tendrá su propio `package.json`,
`package-lock.json`, dependencias, configuración, pruebas, PWA, Dockerfile e
imagen; `apps/frontend` será únicamente el directorio que los agrupa, no un
workspace de npm.

El backend sigue siendo el mismo: el Gateway, los tokens por sistema, las
proyecciones y los contratos de respuesta no cambian. Solo se agregan unos
endpoints de lectura y uno de autoservicio, descritos en
[endpoints nuevos](new-endpoints.md).

| App | Ruta pública | Usuarios | Sistema JWT | Plan |
| --- | --- | --- | --- | --- |
| Consola de administración (`admin-console`) | `/` | `ADMIN` y, durante la transición, todos | Todos los asignados | Este documento |
| App de Inventario | `/inventario/` | `INVENTORY_MANAGER` y `ADMIN` con asignación `INVENTORY` | `INVENTORY` | [inventory-app](inventory-app/README.md) |
| App de Compras | `/compras/` | `PURCHASES_AGENT` y `ADMIN` con asignación `PURCHASES` | `PURCHASES` | [purchases-app](purchases-app/README.md) |

Las rutas usan `/inventario/` y `/compras/` porque la consola ya ocupa
`/inventory/*` y `/purchases/*` como rutas de UI.

**Por qué separar.** Almacén y compras son usuarios distintos con tareas
distintas. Cada app se instala como PWA propia, se despliega por separado, carga
solo su dominio y puede diseñarse para su dispositivo (tablet en almacén,
escritorio en compras). La consola se queda porque Administración y el panel
principal cruzan los tres dominios.

## Base tecnológica de cada proyecto

### Identidades visuales independientes

Los tres proyectos conservan TechDistribution como marca, con presentaciones
distintas según su operación. La consola administrativa mantiene su diseño actual.

| Aplicación | Paleta | Composición |
| --- | --- | --- |
| Admin | Sistema de colores existente, con temas claro y oscuro | Consola administrativa con sus componentes y distribución actuales |
| Inventario | Verde bosque `#245b43`, ámbar y fondo cálido `#f4f3ed` | Navegación superior por tareas, búsqueda por SKU y controles amplios para almacén |
| Compras | Azul tinta `#202741`, violeta `#6250a3` y fondo `#f3f3f9` | Barra lateral, superficies de documento, títulos serif e importes destacados |

Cada proyecto define sus propios colores semánticos en `globals.css`; no hay
imports de estilos entre aplicaciones. Login, errores, formularios, diálogos,
offline, iconos y manifest siguen la identidad del proyecto. Los colores de
advertencia y error mantienen su significado, así como el foco visible.

La revisión del rediseño incluye las suites existentes (48 pruebas unitarias y
16 recorridos de navegador, incluidos los dos de sesión/PWA compartidas), builds,
formato, lint y revisión visual de escritorio y móvil. Las pruebas de navegador
simulan el API y cargan los builds reales de las aplicaciones.

### Tecnología

Los tres parten de la tecnología ya validada en la consola actual, pero cada uno
la declara y actualiza en su propio `package.json` y lockfile:

- React 19 y TypeScript 5 en modo estricto sobre Vite 6;
- React Router para rutas y guards;
- Tailwind CSS v4 y componentes shadcn/ui sobre Radix UI;
- TanStack Query para estado remoto y TanStack Table donde haya tablas;
- Zustand para access tokens en memoria y estado local de sesión;
- React Hook Form y Zod para formularios;
- Workbox para manifest, precache y recuperación offline de la interfaz;
- Vitest, Testing Library y MSW para pruebas del proyecto, más Playwright para
  sus recorridos de navegador;
- Docker multi-stage y Nginx sin privilegios para su imagen desplegable.

Compras añade `decimal.js` para dinero exacto. Cada proyecto puede evolucionar
sus versiones sin desplegar los otros dos; la compatibilidad se mantiene mediante
los contratos HTTP, JWT, cookies y coordinación entre pestañas, no mediante una
dependencia npm compartida.

## Lo que ya lo permite

- **Gateway por prefijo.** `/api/auth/*`, `/api/inventory/*` y `/api/purchases/*`
  sirven a cualquier cliente. No hace falta cambiar rutas ni límites.
- **Login por sistema.** `POST /api/auth/login` acepta `system` y exige que el
  usuario lo tenga asignado.
- **Roles verificados en el servidor.** Inventory y Purchases validan rol, sistema
  y usuario activo, y rechazan un token `ADMIN` si el rol proyectado bajó.
- **Errores uniformes.** El Gateway y los servicios responden con `code`; CORS
  expone `X-Request-Id` y `Retry-After`.
- **Módulos aislados.** Los módulos actuales sirven como referencia funcional
  para implementar las apps separadas, pero los proyectos nuevos no los importan
  directamente ni dependen del árbol de fuentes de la consola.
- **Supervisor.** [tools/project.mjs](../../tools/project.mjs) detecta cualquier
  carpeta dentro de `apps/frontend` con `package.json`.

## Decisiones de arquitectura

### 1. Un solo origen, una subruta por app

La cookie `td_refresh` es del host (sin atributo de dominio), usa
`path=/api/auth` y `SameSite=Strict`, así que la comparten todas las apps
servidas desde el mismo host. La renovación se serializa con Web Locks, pero los
locks son por origen y el origen incluye el puerto. Dos apps en `localhost:5173`
y `localhost:5174` comparten la cookie sin compartir el lock: dos refresh
simultáneos llegarían a Auth con el mismo token, Auth lo trataría como
reutilización y revocaría la sesión en todas las apps.

Por eso las tres apps se sirven bajo un solo origen, también en desarrollo:

- **Edge y producción.** Nginx enruta `/inventario/` y `/compras/` a sus
  contenedores, y `/` a la consola.
- **Desarrollo.** El navegador abre solo `http://localhost:5173`. El proyecto
  `admin-console` hace proxy de `/inventario` hacia `5174` y de `/compras` hacia
  `5175`, con WebSocket para HMR. Cada proyecto conserva su propio Vite y usa
  `base: '/inventario/'` o `base: '/compras/'` y
  `server.hmr.clientPort: 5173`.

Descartados:

- **Subdominios.** Cada app tendría su propio login y su propia sesión, y
  requeriría CORS con credenciales.
- **Puertos distintos abiertos en el navegador.** Reproduce el riesgo de
  revocación descrito arriba.

### 2. Sesión compartida

- **Un login sirve para las tres.** Iniciar sesión en cualquier app crea la
  sesión para todas. Al cargar, cada app intenta `POST /api/auth/refresh` si
  existe `td_csrf`, y solo muestra su login si no hay sesión.
- **Login propio por app.** Cada app tiene `/login` y envía su `system`. Un
  usuario sin ese sistema recibe el 401 genérico de Auth.
- **Sin acceso.** Si la sesión existe pero `tokens[]` no trae el sistema de la
  app, la app muestra "No tienes acceso a Inventario" (o Compras) y permite
  iniciar sesión con otra cuenta, sin ofrecer navegación hacia otros sistemas.
- **Mismo lock en todas.** Las tres implementaciones usan por contrato el nombre
  `techdistribution-auth-refresh`. Cambiarlo en una sola app reabre el riesgo de
  revocación, por lo que una prueba de contrato verifica ese valor en cada
  proyecto.
- **Cerrar sesión cierra las tres.** Logout revoca la familia completa. Para que
  las otras apps lo sepan de inmediato, cada proyecto publica `logout` en un
  `BroadcastChannel` con el nombre contractual `techdistribution-session` y
  limpia su estado al recibirlo. Ya está implementado en `admin-console` y
  `purchases-app` e `inventory-app`, con los mismos nombres contractuales.
- **Acceso explícito por aplicación.** La consola puede presentar los accesos
  iniciales según los sistemas de `tokens[]`, pero Inventario y Compras no
  incluyen un selector para saltar entre sistemas. Compartir la sesión evita
  pedir credenciales otra vez cuando el usuario abre explícitamente otra app;
  no convierte las aplicaciones operativas en módulos de un mismo portal.

### 3. Service worker por subruta

- **Un worker por proyecto.** Cada app publica su `sw.js` bajo su base, con alcance
  igual a la base, y su propio `manifest.webmanifest` (`id`, `scope`,
  `start_url`, nombre e íconos). Así se instalan por separado.
- **Exclusión en la consola.** El worker de la consola
  ([worker.js](../../apps/frontend/admin-console/scripts/worker.js)) controla todo `/`
  y excluye `inventario`, `compras`, `api`, `docs` y `health`. Cada app operativa
  conserva su recuperación offline, scope y prefijo de caché independientes.
- **Sin escrituras offline.** Ninguna app encola escrituras sin red: todas
  dependen de `expectedVersion` o `Idempotency-Key` contra el estado actual del
  servidor.

### 4. Tres proyectos independientes

`apps/frontend` agrupa tres proyectos, pero no contiene un `package.json` raíz ni
configura npm workspaces:

```text
apps/frontend/
├── admin-console/
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.ts
│   ├── Dockerfile
│   ├── public/
│   └── src/
├── inventory-app/
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.ts
│   ├── Dockerfile
│   ├── public/
│   └── src/
└── purchases-app/
    ├── package.json
    ├── package-lock.json
    ├── vite.config.ts
    ├── Dockerfile
    ├── public/
    └── src/
```

- **Dependencias propias.** Cada proyecto ejecuta `npm ci` con su lockfile y
  mantiene su propio `node_modules`. Puede actualizar React, Vite o una librería
  de UI sin obligar a desplegar los otros dos, siempre que conserve los contratos
  HTTP y de sesión.
- **Configuración propia.** TypeScript, Vite, ESLint, Prettier, variables de
  entorno, pruebas, manifest, service worker y Docker pertenecen al proyecto que
  los ejecuta.
- **Sin imports cruzados.** Ningún frontend importa archivos mediante rutas hacia
  otro frontend. La consola actual es una referencia de comportamiento, no una
  dependencia de compilación.
- **Contratos, no código fuente compartido.** Los tres implementan el mismo
  contrato de sesión, respuestas, errores y trazabilidad documentado en este
  repositorio. Las constantes críticas de cookies, Web Lock y BroadcastChannel
  se comprueban con pruebas de contrato en cada proyecto.
- **Reutilización futura opcional.** Si se necesita una librería común, se publica
  como paquete interno versionado en un registry. Cada frontend fija una versión
  y decide cuándo actualizarla; no se consume como workspace ni desde una ruta
  relativa del monorepo.

Cambios que esto exige en las herramientas:

- La SPA actual ya fue movida completa a `apps/frontend/admin-console` mediante
  `git mv`, incluido su lockfile, Dockerfile, configuración y pruebas.
- [tools/project.mjs](../../tools/project.mjs) ya descubre proyectos con
  `package.json` en los subdirectorios inmediatos. Después de la migración no
  habrá `package.json` en `apps/frontend`, así que detectará solamente los tres
  proyectos hijos.
- [tools/setup.mjs](../../tools/setup.mjs) ejecuta `npm ci` por separado en cada
  frontend. Ningún proyecto presupone que otro haya instalado dependencias.
- Cada proyecto posee sus propias reglas de ESLint/Prettier y su
  `.dockerignore`; no se excluyen entre sí porque sus contextos de build son
  independientes.
- El selector de productos de Compras deja de importar el de Inventario y usa el
  catálogo de Purchases ([E1](new-endpoints.md#e1-get-apipurchasesproducts)).

### 5. Infraestructura

| Pieza | Cambio |
| --- | --- |
| [Nginx edge](../../infrastructure/nginx/default.conf.template) | Upstreams `FRONTEND_INVENTORY_UPSTREAM` y `FRONTEND_PURCHASES_UPSTREAM`; `location /inventario/` y `location /compras/` antes de `location /` |
| Nginx de cada contenedor | Configuración propia en cada proyecto; `admin-console` conserva la [configuración actual](../../apps/frontend/admin-console/nginx.frontend.conf), e Inventario/Compras usan su subruta y `sw.js` sin caché |
| [environments/development/compose.edge.yml](../../environments/development/compose.edge.yml) | Servicios `frontend-inventory` y `frontend-purchases` en el perfil `frontend` |
| Vite | Puertos fijos `5174` y `5175` con `strictPort`; proxy desde `5173` |
| CI ([GitHub Actions y futuro Jenkins](../infrastructure/jenkins-github.md)) | Job, instalación, formato, lint, tipos, Vitest, Playwright e imagen independientes por proyecto |
| `CORS_ORIGINS` del Gateway | Sin cambio: todo es mismo origen |

## Qué conserva la consola

La consola mantiene Panel, Administración y sus vistas actuales de Inventario y
Compras, y puede funcionar como punto de entrada hacia las aplicaciones
independientes según las asignaciones de la sesión. Inventario y Compras no
enlazan entre sí ni muestran un selector de sistemas: cada una conserva una
navegación limitada a su propio dominio. Las rutas existentes se conservan para
mantener la transición compatible.

## Fases

| Fase | Entrega | Criterio de salida |
| --- | --- | --- |
| 0 — COMPLETADA | Mover la SPA actual a `admin-console` y ajustar supervisor, CI, Compose y enlaces | La consola conserva comportamiento y pasa sus suites usando únicamente su `package.json` y lockfile |
| 1A — COMPLETADA | Endpoint de catálogo para Compras ([E1](new-endpoints.md#e1-get-apipurchasesproducts)) | `GET /api/purchases/products` publicado en OpenAPI, documentado y cubierto por pruebas |
| 1B — COMPLETADA | Historial de existencias de Inventory ([E3](new-endpoints.md#e3-get-apiinventoryproductsidstock-adjustments)) | Pruebas de servicio y contrato documentado |
| 2A — COMPLETADA PARA COMPRAS | Base independiente de Compras, mismo origen, Nginx, proxy de Vite y exclusión en el worker de la consola | `purchases-app` instala y compila aislada, se publica bajo `/compras/` y prueba manifest, scope y recuperación offline |
| 2B — COMPLETADA PARA COMPRAS | Login, sesión en memoria, refresh con Web Lock, guards y coordinación de logout con `BroadcastChannel` | Pruebas de contrato en consola y Compras; E2E con dos ventanas, refresh serializado y logout propagado |
| 2C — COMPLETADA | Base independiente equivalente para Inventario | `inventory-app` instala, compila y se publica aisladamente bajo `/inventario/` |
| 3A — COMPLETADA | Layout operativo, resumen de estadísticas y listado paginado/filtrado de órdenes | Consultas reales con TanStack Query/Table; filtro de solicitante exclusivo de ADMIN y pruebas unitarias/E2E |
| 3B — COMPLETADA | Captura y edición de órdenes | Selector E1, dinero exacto, validación, idempotencia y `expectedVersion`; pruebas unitarias/E2E |
| 3C — COMPLETADA | Detalle, historial, envío y cancelación | Ciclo de vida completo, confirmaciones y conflictos controlados |
| 3D — COMPLETADA | Resiliencia y cierre de la App de Compras | Reintentos de proyecciones, accesibilidad, E2E integral y documentación final |
| 4 — COMPLETADA | App de Inventario | [Criterios de Inventario](inventory-app/README.md#criterios-de-aceptación) |
| 5 — COMPLETADA | La consola publica accesos iniciales a las apps; documentación final | Las apps operativas mantienen navegación propia y este plan documenta el límite |

Compras se implementó primero y usa E1 para buscar productos sin asignación de
Inventario. La consola conserva por compatibilidad su selector anterior y su
alternativa de captura manual cuando falta ese sistema.

## Riesgos y cómo probarlos

| Riesgo | Prueba |
| --- | --- |
| Revocación por refresh simultáneo entre apps | Playwright con dos páginas del mismo contexto (consola y una app) que renuevan a la vez; Auth recibe un refresh por rotación y la sesión sigue viva |
| Worker de la consola interceptando otras apps | Con la consola instalada y sin red, navegar a `/inventario/` no muestra la página offline de la consola |
| Logout que no se propaga | Cerrar sesión en una app deja a la otra en su login sin esperar al siguiente refresh |
| Deriva del contrato de sesión entre proyectos | Pruebas en los tres proyectos verifican cookies, Web Lock, BroadcastChannel, refresh y logout; Playwright abre varias apps a la vez |
| Una actualización rompe solo una app | Cada job ejecuta `npm ci` con el lockfile del proyecto y construye su propia imagen; el despliegue permite rollback individual |
| Rol que cambia con la app abierta | Un 403 por rol cambiado lleva al login, igual que en la consola |

## Fuera de alcance

- **Apps nativas.** No pueden usar cookies `HttpOnly`; el
  [estándar de sesiones](../standards/jwt-and-sessions.md) pide un mecanismo de
  renovación propio para esos clientes, que sería trabajo nuevo en Auth y en el
  Gateway. Las PWA cubren la instalación en teléfono y escritorio.
- **Microfrontends** (Module Federation o similares). Son tres aplicaciones
  completas con builds y despliegues propios, no fragmentos cargados en tiempo de
  ejecución ni workspaces con código fuente compartido.
- **Proveedores, recepción y movimientos automáticos de stock.** Siguen fuera
  del modelo MVP ([modelo de datos](../architecture/data-model.md#fuera-del-modelo-mvp)).

## Decisiones materializadas y mejoras posteriores

1. **Rutas públicas:** `/inventario/` y `/compras/`, bajo el mismo origen.
2. **Consola:** conserva sus módulos y agrega enlaces a las aplicaciones operativas.
3. **Login:** propio por aplicación, con la sesión compartida y retorno seguro.
4. **Orden:** se implementó Compras primero e Inventario después.
5. **Endpoints:** E1 a E7 están implementados; las mejoras opcionales ya se usan en las interfaces. La validación con servicios reales se describe en [Integración global](../integration/README.md).
