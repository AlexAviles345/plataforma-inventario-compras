# Plan: tres proyectos frontend independientes

Estado: **MVP de los tres proyectos implementado**. Consola, Inventario y Compras
tienen dependencias, lockfile, build, PWA e imagen propios. Los endpoints E1 a E7
están implementados y las mejoras opcionales ya se usan en las interfaces.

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
16 recorridos de navegador, incluidos los dos de aislamiento de sesión/PWA), builds,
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

### 1. Orígenes locales y subrutas de producción

- **Desarrollo.** Cada Vite responde desde la raíz de su propio origen: consola
  en `http://localhost:5173/`, Inventario en `http://localhost:5174/` y Compras
  en `http://localhost:5175/`. Sus logins son `/login`; ninguna aplicación hace
  proxy de las rutas de interfaz de otra.
- **Edge y producción.** Nginx enruta `/inventario/` y `/compras/` a sus
  contenedores, y `/` a la consola. Los builds de producción conservan esas bases
  para assets, React Router, manifest y service worker.
- **API común.** Cada servidor Vite reenvía solamente `/api` al Gateway. En
  producción Nginx realiza el mismo enrutamiento desde el origen público.

La base de Vite depende del modo: `/` durante `vite dev`, `/inventario/` o
`/compras/` durante `vite build`. Nginx decide la URL pública; no convierte las
dos aplicaciones en una sola SPA.

### 2. Sesiones independientes por aplicación

- **Cada app exige su propio login.** Inventario envía `system: "INVENTORY"` y
  Compras envía `system: "PURCHASES"`. Abrir la URL de la otra aplicación no
  reutiliza la sesión ya iniciada, aunque las credenciales se validen contra el
  mismo Auth.
- **Cookies separadas.** Auth usa `td_refresh_inventory`/
  `td_csrf_inventory`, `td_refresh_purchases`/`td_csrf_purchases` y una pareja
  `*_console` para la consola. Son host-only, pero sus nombres impiden que una
  app renueve la familia de otra.
- **Un token operativo.** El login y refresh que indican `system` sólo emiten el
  access token de ese sistema. La consola omite `system` y conserva su bundle de
  tokens para sus vistas administrativas transversales.
- **Coordinación por app.** Cada sesión tiene Web Lock y BroadcastChannel propios:
  sufijos `-inventory`, `-purchases` y `-console`. Las pestañas de una misma app
  coordinan rotaciones y logout sin cerrar las otras aplicaciones.
- **Logout local.** Cerrar sesión revoca sólo la familia seleccionada. Cambiar la
  contraseña central o desactivar al usuario continúa revocando todas las
  familias del usuario.
- **Nginx no autentica.** El edge decide qué frontend recibe cada subruta; Auth,
  el Gateway y los guards de cada aplicación siguen validando la sesión y RBAC.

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
| Vite | Puertos fijos `5173`, `5174` y `5175` con `strictPort`; cada app responde desde `/` en desarrollo |
| CI ([GitHub Actions y futuro Jenkins](../infrastructure/jenkins-github.md)) | Job, instalación, formato, lint, tipos, Vitest, Playwright e imagen independientes por proyecto |
| `CORS_ORIGINS` del Gateway | Sin cambio: todo es mismo origen |

### 6. Filtros fuera de la URL

Los filtros, búsquedas y la paginación de los listados se guardan en el estado
del historial (`history.state`) con el hook `useHistoryParams` de cada proyecto,
que se usa igual que `useSearchParams`.

- **Por qué.** Algunos filtros llevan datos personales (el nombre o correo de una
  persona en la bitácora, el texto buscado). En la URL quedarían en el historial
  y el autocompletado del navegador.
- **Qué se conserva.** Recargar y atrás/adelante en la misma pestaña mantienen
  los filtros. Al vencer la sesión, viajan en el estado hacia el inicio de
  sesión y regresan con `returnTo`.
- **Qué se pierde.** Abrir el listado filtrado en otra pestaña o compartirlo.
- **Enlaces internos.** Abren una pantalla ya filtrada con `state` (por ejemplo,
  `logbookLink` o `filtersState`), nunca con `?filtro=`. Una URL anterior que
  todavía traiga filtros se respeta y la barra se limpia al cargar.
- **Identificadores de detalle.** Siguen en la ruta (`/ordenes/<id>`): no dan
  acceso por sí mismos, el backend valida token y rol, y lo requieren las
  notificaciones, abrir en otra pestaña y el regreso tras iniciar sesión.

### 7. Estructura interna común

Los tres proyectos organizan `src/app` igual que la consola:

```text
src/app/
  auth/login/        page.tsx y, en la consola, sus components, hooks, schemas…
  router/            AppRouter, guardas y arranque de sesión
  modules/
    layout.tsx       layout operativo
    <funcionalidad>/ page.tsx, <ruta>/page.tsx (detail, form, operation…)
                     components/ hooks/ services/ types/ schemas/ utils/
    administration/  users y logbook, exclusivos del ADMIN
  shared/
    components/      data-display/, layout/, ui/
    config/          api-endpoints.ts, query-client.config.ts…
    hooks/  notifications/  services/  stores/  types/  utils/
```

- **Una pantalla por `page.tsx`** en la carpeta de su ruta, con su `.spec` al lado.
- **Una consulta de React Query por archivo** en `hooks/`, más un archivo de claves.
- **Solo los servicios hablan con el Gateway.** Las rutas propias de un módulo
  son constantes de su servicio; las compartidas (sesión, «mi cuenta»,
  preferencias, avisos) están en `shared/config/api-endpoints.ts`.
- **Alias:** `@shared`, `@modules`, `@auth` y `@/` (raíz de `src`).
- **Copias por proyecto.** `logbook`, `users`, `notifications` y `shared` de
  Inventario y Compras tienen la misma estructura y los mismos archivos; difieren
  en su configuración (`*.config.ts`), en textos y estilos propios de cada
  sistema y en los datos de sus pruebas.

### 8. Movimiento común

Las tres aplicaciones animan igual cada tipo de elemento. La identidad propia de
cada una está en su color, iconografía y textos, no en el movimiento: quien pasa
de una a otra encuentra los mismos patrones.

| Tipo (`data-motion`) | Efecto | Entrada | Salida |
| --- | --- | --- | --- |
| `dialog`: diálogo centrado | desvanecido con acercamiento | 200 ms | 150 ms |
| `panel`: panel lateral y menú móvil | deslizamiento desde su lado | 250 ms | 200 ms |
| `popover`: menú, popover, lista desplegable y aviso | desvanecido con acercamiento leve | 150 ms | 100 ms |
| `collapse`: sección desplegable | desvanecido con desplazamiento corto | 200 ms | 150 ms |
| Fondo oscuro | desvanecido | igual que su diálogo | igual que su diálogo |

- **Una sola curva**, `--motion-ease: cubic-bezier(0.2, 0, 0, 1)`: arranca
  rápido y termina suave.
- **Tokens en `globals.css`.** Cada proyecto define `--motion-ease` y
  `--motion-<tipo>-enter|exit` con los mismos valores, y las clases
  `motion-fade`, `motion-zoom`, `motion-pop`, `motion-slide-left|right`,
  `motion-collapse` y `motion-view`. Cambiar un tiempo es editar su variable en
  los tres proyectos.
- **Consola.** Sus componentes shadcn leen los mismos tokens con utilidades de
  Tailwind (`duration-(--motion-dialog-enter)`, `ease-(--motion-ease)`).
- **Inventario y Compras.** `AccessibleDialog` anima siempre: centrado con
  acercamiento y `placement` izquierdo o derecho con deslizamiento.
  `usePresence` mantiene montado el elemento hasta que termina su salida
  (`animationend`), así que los tiempos no se repiten en JavaScript. Mientras
  sale queda `inert` y `aria-hidden`.
- **Movimiento reducido.** Con `prefers-reduced-motion: reduce` las
  animaciones se anulan y los elementos se cierran al instante. Las pruebas
  con jsdom se comportan igual.
- **Diálogos montados por su padre** (por ejemplo, Editar acceso u Otorgar
  acceso) animan su entrada; al cerrarse, el padre los desmonta sin salida.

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
| 2A — COMPLETADA PARA COMPRAS | Base independiente de Compras, Nginx, Vite propio y exclusión en el worker de la consola | `purchases-app` instala y compila aislada, se desarrolla desde `/`, se publica bajo `/compras/` y prueba manifest, scope y recuperación offline |
| 2B — COMPLETADA PARA COMPRAS | Login, sesión en memoria, refresh con Web Lock, guards y coordinación de logout con `BroadcastChannel` | Pruebas de contrato y E2E con sesiones, locks y logout independientes por aplicación |
| 2C — COMPLETADA | Base independiente equivalente para Inventario | `inventory-app` instala, compila y se publica aisladamente bajo `/inventario/` |
| 3A — COMPLETADA | Layout operativo, resumen de estadísticas y listado paginado/filtrado de órdenes | Consultas reales con TanStack Query/Table; filtro de solicitante exclusivo de ADMIN y pruebas unitarias/E2E |
| 3B — COMPLETADA | Captura y edición de órdenes | Selector E1, dinero exacto, validación, idempotencia y `expectedVersion`; pruebas unitarias/E2E |
| 3C — COMPLETADA | Detalle, historial, envío y cancelación | Ciclo de vida completo, confirmaciones y conflictos controlados |
| 3D — COMPLETADA | Resiliencia y cierre de la App de Compras | Reintentos de proyecciones, accesibilidad, E2E integral y documentación final |
| 4 — COMPLETADA | App de Inventario | [Criterios de Inventario](inventory-app/README.md#criterios-de-aceptación) |
| 5 — COMPLETADA | Delimitar la consola y las apps operativas; documentación final | Cada proyecto mantiene navegación y login propios, sin enlaces de cambio de sistema en sus cabeceras |

Compras se implementó primero y usa E1 para buscar productos sin asignación de
Inventario. La consola conserva por compatibilidad su selector anterior y su
alternativa de captura manual cuando falta ese sistema.

## Riesgos y cómo probarlos

| Riesgo | Prueba |
| --- | --- |
| Confundir cookies entre aplicaciones | Pruebas HTTP comprueban nombres por sistema; Playwright renueva las tres sesiones y verifica que cada request use su CSRF y body |
| Worker de la consola interceptando otras apps | Con la consola instalada y sin red, navegar a `/inventario/` no muestra la página offline de la consola |
| Logout con alcance incorrecto | Cerrar Inventario lleva sus pestañas al login y mantiene activas Compras y consola |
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

1. **Rutas públicas:** `/inventario/` y `/compras/` bajo el origen de Nginx;
   en desarrollo cada app usa `/` en su puerto propio.
2. **Consola:** conserva sus módulos administrativos y no ofrece accesos para
   saltar a las aplicaciones operativas; cada sistema se abre e inicia por
   separado.
3. **Login:** propio por aplicación, con familia renovable independiente y
   retorno seguro.
4. **Orden:** se implementó Compras primero e Inventario después.
5. **Endpoints:** E1 a E7 están implementados; las mejoras opcionales ya se usan en las interfaces. La validación con servicios reales se describe en [Integración global](../integration/README.md).
