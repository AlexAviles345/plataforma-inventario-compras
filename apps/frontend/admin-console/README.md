# TechDistribution — Consola administrativa

Este directorio contiene la SPA unificada original después de completar la Fase
0 del [plan de tres frontends](../../../docs/frontends/README.md). Ya es un
proyecto independiente con su propio `package.json`, lockfile, pruebas, PWA e
imagen Docker. `inventory-app` y `purchases-app` también están implementadas como
aplicaciones independientes.

Aplicación web empresarial unificada (SPA monolítica modular) sobre **React 19, TypeScript 5, Vite 6, Tailwind CSS v4 y `shadcn/ui`**, diseñada para consultar los dominios de **Administración (`auth`)**, **Inventario (`inventory`)** y **Compras (`purchases`)**. En desarrollo Vite usa proxies directos por servicio; en despliegue Nginx publica las rutas bajo el mismo origen HTTPS.

**Estado:** Fases 1 a 6 completadas. La aplicación incluye Compras, Inventario, Administración, sesión renovable, pruebas Vitest/MSW y Playwright, imagen Docker multi-stage, Nginx Edge y validación en GitHub Actions. Auth implementa login, refresh/logout y usuarios, e Inventory sus rutas de productos y estadísticas, por lo que los tres módulos funcionan extremo a extremo.

## Inicio local

Requisitos: Node.js 24.x y npm 11.x. Desde esta carpeta:

```bash
npm ci
npm run dev
```

La aplicación queda disponible en <http://localhost:5173>; el build de producción se publica bajo `/front-1/`. En desarrollo, Vite reenvía `/api-1/**` (Auth), `/api-2/**` (Inventario) y `/api-3/**` (Compras) a los servicios configurados mediante `AUTH_PROXY_TARGET`, `INVENTORY_PROXY_TARGET` y `PURCHASES_PROXY_TARGET`, traduciendo cada prefijo a la ruta interna del servicio (`/api/auth`, `/api/inventory` y `/api/purchases`).

El login por correo y contraseña es el flujo normal y solo admite cuentas con el permiso explícito «Acceso a la consola», que se otorga desde Administración. Quien no lo tiene trabaja desde la app de su sistema; los ADMIN de Inventario o Compras administran ahí los accesos de ese sistema. El acceso manual mediante un JWT está oculto por defecto y se reserva para diagnosticar módulos aislados sin Auth. Para habilitarlo temporalmente, define `VITE_ENABLE_DEV_TOKEN_ACCESS=true` en `.env`; nunca se muestra en builds de producción.

Los access tokens viven únicamente en memoria. Auth entrega el refresh opaco de la consola en `td_refresh_console` (`HttpOnly`); al recargar, la SPA usa `td_csrf_console` para rotarlo y reconstruir el bundle sin guardar tokens en `localStorage` o `sessionStorage`. Cerrar sesión revoca sólo la familia de la consola antes de limpiar el estado local. Una renovación fallida por falta de red, 5xx o 429 conserva la sesión y se reintenta al reconectar; las renovaciones se serializan entre sus pestañas con `techdistribution-auth-refresh-console`.

También puede iniciarse junto con todos los backends mediante `npm run dev` desde la raíz del repositorio.

«Mi cuenta» muestra el perfil central y las asignaciones vigentes. El cambio de
contraseña solicita la contraseña actual y revoca todas las familias de sesión
en Auth. Cada app detectará la revocación en su siguiente renovación; los JWT ya
emitidos conservan su vigencia máxima de 15 minutos en los servicios que los
validan localmente.

| Comando                 | Acción                                                     |
| ----------------------- | ---------------------------------------------------------- |
| `npm run dev`           | Inicia Vite en modo desarrollo y conserva el puerto `5173` |
| `npm run build`         | Ejecuta TypeScript y genera el bundle de producción        |
| `npm run typecheck`     | Valida tipos sin generar el bundle                         |
| `npm run lint`          | Ejecuta ESLint sin admitir advertencias                    |
| `npm run format:check`  | Comprueba el formato con Prettier                          |
| `npm run format`        | Aplica el formato de Prettier                              |
| `npm run preview`       | Sirve localmente el bundle generado                        |
| `npm test`              | Ejecuta pruebas unitarias y de integración con Vitest/MSW  |
| `npm run test:coverage` | Genera cobertura V8 en `coverage/`                         |
| `npm run test:e2e`      | Compila y ejecuta los recorridos Playwright en Chromium    |

Antes de la primera ejecución E2E instala Chromium con `npx playwright install chromium`. En CI se instala también el conjunto de dependencias del sistema.

## Docker y Nginx Edge

`apps/frontend/admin-console/Dockerfile` genera el bundle con Node 24 y lo sirve desde Nginx sin privilegios en el puerto interno `8080`. Desde la raíz, con Auth, Inventario y Compras disponibles:

```bash
npm run dev:edge
```

El edge queda en <http://localhost:8088>: `/` redirige a `/front-1/`, entrega los frontends en `/front-1/`, `/front-2/` y `/front-3/`, y reenvía `/api-1/**`, `/api-2/**` y `/api-3/**` al servicio correspondiente. `npm run dev:edge:down` detiene el perfil.

## Base compartida implementada

- `src/app/shared/components/ui/`: primitivas reutilizables de `shadcn/ui`.
- `src/app/shared/types/`: envolturas HTTP, detalles de validación, metadatos de paginación y códigos de error.
- `src/app/shared/utils/`: clases CSS, dinero decimal exacto `(18, 2)` y fechas ISO 8601 UTC.
- `src/app/globals.css`: tokens semánticos para los temas claro y oscuro.

## Documentación y Planificación

### Instalación y uso de la PWA

Desde `apps/frontend/admin-console`, ejecuta `npm run build` y después `npm run preview`. Abre la URL de localhost, entra una vez con conexión y espera a que se active el service worker. El registro se habilita en el build de producción. Para usar un teléfono, sirve la app bajo HTTPS. Instala la aplicación mediante el control o el menú nativo del navegador. En Safari para iPhone usa Compartir → Añadir a pantalla de inicio.

Workbox precarga en Cache Storage los JS y CSS del build, los iconos y la página pública de recuperación. Las navegaciones consultan la red primero. Si falla la conexión, «Reintentar» vuelve a solicitar la ruta original. Las solicitudes a las APIs, las mutaciones y las peticiones con Authorization pasan directamente a la red. Los datos de negocio requieren sesión vigente y conexión. La PWA no guarda tokens ni datos de negocio en IndexedDB ni solicita permisos de notificaciones o ubicación.

El indicador permanece visible mientras el navegador está sin conexión. Al recuperar la red muestra «Conexión restablecida. Ya puedes continuar.» durante cuatro segundos y luego desaparece. Si vuelve a perderse la conexión en ese intervalo, el aviso sin conexión permanece visible. Este indicador refleja el estado de red del navegador, no la disponibilidad de los servicios.

Las actualizaciones se descargan en segundo plano. Guarda el formulario, cierra las demás ventanas de la aplicación y pulsa «Actualizar». Para revertir una entrega, vuelve a desplegar la imagen completa anterior en el mismo origen, incluido `/sw.js`, con revalidación HTTP. Verifica que el navegador encuentre el worker anterior como actualización y vuelva a abrir la app después de aceptarla.

`npm run test:e2e` compila la aplicación y ejecuta Playwright sobre el build, incluida la prueba de desconexión. Antes del despliegue comprueba también la instalación standalone en dispositivos Android e iOS y que el proxy HTTPS entregue `/sw.js` y `/manifest.webmanifest` con sus tipos correctos.

- **Contrato general del servicio:** [`docs/services/frontend-web/frontend-web.md`](../../../docs/services/frontend-web/frontend-web.md)
- **Plan de implementación por fases y arquitectura modular:** [`docs/services/frontend-web/frontend-implementation-plan.md`](../../../docs/services/frontend-web/frontend-implementation-plan.md)
- **Estándar de respuestas HTTP:** [`docs/standards/api-responses.md`](../../../docs/standards/api-responses.md)
- **Estándar de access tokens y sesiones:** [`docs/standards/jwt-and-sessions.md`](../../../docs/standards/jwt-and-sessions.md)

## Resumen de fases de implementación

1. **Fase 1 — completada:** Scaffold React + TypeScript + Vite, Tailwind CSS v4, primitivas `shadcn/ui`, tipos de envoltura HTTP y utilidades de dinero exacto (`decimal.js`) en `src/app/shared/`.
2. **Fase 2 — completada y ampliada:** Cliente HTTP con interceptores (`Authorization`, cookies, `Idempotency-Key`, `X-Request-Id` y reintentos ante `409 PROJECTION_NOT_READY`), store de sesión multi-permiso (`Zustand`), restauración/rotación con refresh `HttpOnly`, login unificado con emisión automática por sistemas asignados, barra lateral dinámica basada en permisos, logout revocable y shell `modules/layout.tsx`.
3. **Fase 3 — completada:** Módulo de Compras (`modules/purchases/orders`) — listado paginado, alta/edición maestro-detalle de hasta 100 líneas, snapshots históricos, transiciones `submit`/`cancel` e historial auditable.
4. **Fase 4 — completada:** Módulo de Inventario (`modules/inventory/products`) — catálogo paginado, creación de productos, ajustes de stock con motivo saneado, desactivación lógica con `expectedVersion` y selector buscable para las líneas de Compras. Los endpoints de Inventory están implementados.
5. **Fase 5 — completada en frontend:** Módulo de Administración (`modules/administration`) — catálogo paginado, alta y actualización de usuarios, matriz de asignaciones `{ system, role }`, desactivación protegida y control optimista. La pantalla de TTL por sistema se retiró junto con los endpoints `/api-1/systems`.
6. **Fase 6 — completada:** Suite Vitest/Testing Library/MSW, recorridos Playwright de autenticación, RBAC y flujo Inventario → Compras, `Dockerfile` multi-stage sin root, Nginx Edge, perfiles Compose y job frontend en GitHub Actions.
