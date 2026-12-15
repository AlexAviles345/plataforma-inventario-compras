# Plan de Implementación por Fases — Frontend Web (SPA Modular)

> Este documento conserva el historial de implementación de la SPA unificada
> actual. La siguiente evolución se planifica por separado como
> [tres proyectos frontend independientes](../../frontends/README.md), sin npm
> workspaces, lockfile común ni imports de código fuente entre aplicaciones.

Este documento detalla la arquitectura modular mejorada, las decisiones tecnológicas y el plan técnico secuencial por fases que implementó el frontend unificado de **TechDistribution**, ahora ubicado en `apps/frontend/admin-console`, en **React 19 + TypeScript 5 + Vite 6 + Tailwind CSS v4 + shadcn/ui**, alineado con los contratos oficiales del repositorio:

- [Contrato de Frontend Web](./frontend-web.md)
- [Contrato del API Gateway](../api-gateway/api-gateway.md)
- [Contrato de Auth Service](../auth-service/auth-service.md)
- [Contrato de Inventory Service](../inventory-service/inventory-service.md)
- [Contrato de Purchases Service](../purchases-service/purchases-service.md)
- [Estándar de respuestas HTTP](../../standards/api-responses.md)
- [Estándar de access tokens y sesiones](../../standards/jwt-and-sessions.md)
- [Capa Edge con Nginx](../../infrastructure/nginx-edge.md)

---

## 1. Decisiones Tecnológicas (Los 6 Pilares del Frontend)

### 1.1 Core y Bundler (SPA Modular con React + TypeScript + Vite)

- **React 19 + TypeScript 5 (modo `strict: true`) + Vite 6** sobre **Node 24**.
- Sin servidor SSR intermedio: en desarrollo Vite enruta `/api` hacia `http://localhost:3000` (API Gateway) y en producción genera artefactos estáticos inmutables (`dist/`) servidos directamente por Nginx en `/`.
- **Enrutamiento declarativo:** **React Router v7** (o TanStack Router) con carga diferida (`React.lazy` + `Suspense`) por módulo y _guards_ de seguridad por `system` (`INVENTORY`, `PURCHASES`) y `role` (`ADMIN`, `INVENTORY_MANAGER`, `PURCHASES_AGENT`).

### 1.2 Sistema de Diseño e Interfaz (`shadcn/ui` + Tailwind CSS)

- **Tailwind CSS v4** con variables CSS semánticas (soporte nativo para tema claro/oscuro y paleta empresarial sobria estilo _Linear / Vercel_).
- **`shadcn/ui` (basado en Radix UI + Lucide Icons):** componentes accesibles alojados en `src/app/shared/components/ui/` (`Button`, `Input`, `Dialog`, `Sheet`, `Table`, `Badge`, `Command`, `Popover`, `Select`, `Tabs`, `Tooltip`, `DropdownMenu`, `Skeleton`).
- **Notificaciones (`Sonner`):** toasts estructurados que muestran mensajes de negocio, el código de error (`code`), detalles por campo (`details[]`) y el `X-Request-Id` copiable para auditoría.

### 1.3 Estado de Servidor, Caché y Comunicación con el API Gateway

- **TanStack Query v5 (React Query):** gestión de caché, estados de carga, paginación guardada en el estado del historial (`page`, `limit`), invalidación selectiva tras mutaciones y política automática de reintentos ante `409 PROJECTION_NOT_READY` respetando el header `Retry-After` (`2s`).
- **Cliente HTTP (`Axios` o `ky` tipado) con Interceptores:**
  1. **Interceptor de Autenticación:** inyecta `Authorization: Bearer <accessToken>` seleccionando el token del sistema requerido por el módulo (`INVENTORY` o `PURCHASES`).
  2. **Interceptor de Idempotencia:** adjunta `Idempotency-Key: <uuid>` en `POST /api/purchases/orders`, `submit` y `cancel`, reutilizando la misma clave si se reintenta la misma operación por fallo de red.
  3. **Interceptor de Desempaquetado y Errores:** valida la envoltura `{ error, statusCode, message, data, meta }`, extrae `X-Request-Id` del header de respuesta y transforma errores HTTP (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `502`, `504`) en una clase tipada `GatewayApiError`.
- **Estado de Sesión en Memoria (`Zustand`):** store ligero (`useAuthSessionStore`) que mantiene los tokens por sistema (`INVENTORY` y `PURCHASES`), los claims decodificados (`sub`, `email`, `role`, `system`, `exp`) y el sistema activo en la interfaz.

### 1.4 Formularios Dinámicos, Dinero Exacto y Tablas de Datos

- **React Hook Form + Zod:** validación declarativa en cliente antes de enviar al Gateway y mapeo automático de errores `400 VALIDATION_ERROR` (`details[].field`, como `lines[0].unitPrice`) hacia el input exacto.
- **`decimal.js` para Dinero Exacto (`MXN`):** cálculo sin pérdida de precisión de `lineTotal = quantity * unitPrice` y `totalAmount` en el formulario maestro-detalle de órdenes (hasta 100 líneas), serializando `unitPrice` siempre como `string` con dos decimales (`"1250.50"`).
- **TanStack Table v8:** tablas empresariales reutilizables (`DataTable.tsx`) conectadas al objeto `meta: { page, limit, total, totalPages }` del estándar HTTP.

### 1.5 Arquitectura Modular por Grupos de Dominio para Vite SPA

La estructura usa carpetas ordinarias de React/Vite (`src/app/auth`, `src/app/modules` y `src/app/shared`), sin los grupos de rutas entre paréntesis propios de Next App Router. Los submódulos conservan `components/`, `config/`, `hooks/`, `services/`, `types/`, `index.ts` y `page.tsx` como organización interna sin semántica especial del framework:

1. **Unificación de la capa compartida en `src/app/shared/`:** se elimina la duplicación de carpetas `components/`, `services/` y `types/` en la raíz de `src/`. Todo código transversal vive en `src/app/shared/` y se importa mediante el alias `@shared/*`.
2. **Aislamiento estricto entre módulos (`@modules/*`):** cada módulo de dominio (`administration`, `inventory`, `purchases`, `dashboard`) contiene sus propios `components/`, `config/`, `hooks/`, `schemas/`, `services/`, `types/`, `index.ts` y `page.tsx`. Un módulo nunca importa archivos internos de otro módulo: consume `@shared/*` y, cuando necesita algo de otro dominio (por ejemplo, el panel con las estadísticas de cada módulo), solo lo que ese módulo exporta en su `index.ts` público.
3. **Almacenamiento temporal de borradores (`draftStorage`):** al igual que el patrón `registrationDraftStorage.ts`, el formulario de creación de órdenes incluye persistencia local opcional de borrador en sesión junto con su `Idempotency-Key` activa hasta que el servidor confirma el `201 Created`.

### 1.6 Calidad, Pruebas y Despliegue (CI/CD y Nginx Edge)

- **ESLint 9 + Prettier + TypeScript typecheck (`tsc --noEmit`)**.
- **Vitest + React Testing Library + MSW (Mock Service Worker)** para pruebas unitarias y de integración de módulos sin depender de backends encendidos.
- **Playwright** para pruebas E2E del flujo completo en el Hito 6 (_Login → Usuario → Producto → Proyección → Orden_).
- **Dockerfile multi-stage** (Node 24 build → runtime sin privilegios) listo para integrarse detrás de Nginx.

---

## 2. Árbol Completo de Arquitectura de la Consola (`apps/frontend/admin-console`)

```text
apps/frontend/admin-console/
├── public/
│   └── favicon.svg
├── src/
│   ├── app/
│   │   ├── auth/                                       # Rutas públicas de autenticación
│   │   │   ├── login/
│   │   │   │   ├── components/
│   │   │   │   │   ├── DevelopmentTokenAccess.tsx    # Entrada manual opcional en desarrollo
│   │   │   │   │   └── LoginFormCard.tsx               # Formulario unificado { email, password }
│   │   │   │   ├── hooks/
│   │   │   │   │   └── useLoginForm.ts
│   │   │   │   ├── schemas/
│   │   │   │   │   └── login.schema.ts                 # Validación Zod de { email, password }
│   │   │   │   ├── services/
│   │   │   │   │   └── auth-login.service.ts           # POST /api/auth/login
│   │   │   │   ├── types/
│   │   │   │   │   └── auth-login.types.ts
│   │   │   │   ├── index.ts
│   │   │   │   └── page.tsx
│   │   │   └── layout.tsx                              # Layout limpio centrado para pantallas de acceso
│   │   │
│   │   ├── modules/                                    # Rutas protegidas del ERP / Backoffice
│   │   │   ├── dashboard/                              # Resumen operativo con estadísticas de cada módulo
│   │   │   │   ├── components/
│   │   │   │   │   └── OperationalOverviewSection.tsx  # Consume solo el index.ts público de cada módulo
│   │   │   │   └── page.tsx
│   │   │   │
│   │   │   ├── administration/                         # Dominio Auth (exclusivo rol ADMIN)
│   │   │   │   ├── users/                              # Gestión de usuarios y asignaciones { system, role }
│   │   │   │   │   ├── components/
│   │   │   │   │   │   ├── UserAccountFields.tsx       # Correo, nombre y contraseña (alta y edición)
│   │   │   │   │   │   ├── UserEditForm.tsx            # Edición con expectedVersion y active toggle
│   │   │   │   │   │   ├── UserEditConfirmDialog.tsx   # Resumen de cambios antes de guardar
│   │   │   │   │   │   ├── UserFormLayout.tsx          # Encabezado, secciones y barra de acciones
│   │   │   │   │   │   ├── UserSystemAssignmentsField.tsx
│   │   │   │   │   │   └── UsersTable.tsx
│   │   │   │   │   ├── config/
│   │   │   │   │   │   └── user-roles.config.ts
│   │   │   │   │   ├── hooks/
│   │   │   │   │   │   ├── useCreateUser.ts
│   │   │   │   │   │   └── useUpdateUser.ts
│   │   │   │   │   ├── schemas/
│   │   │   │   │   │   └── user-form.schema.ts
│   │   │   │   │   ├── services/
│   │   │   │   │   │   └── users-admin.service.ts      # POST /api/auth/users, PUT /api/auth/users/{id}
│   │   │   │   │   ├── types/
│   │   │   │   │   │   └── users-admin.types.ts
│   │   │   │   │   ├── index.ts
│   │   │   │   │   └── page.tsx
│   │   │   │
│   │   │   ├── inventory/                              # Dominio Inventory (token INVENTORY: ADMIN | INVENTORY_MANAGER)
│   │   │   │   └── products/
│   │   │   │       ├── components/
│   │   │   │       │   ├── ProductCreateDialog.tsx
│   │   │   │       │   ├── ProductDetailPanel.tsx
│   │   │   │       │   ├── ProductEditSheet.tsx        # Edición y ajuste de stock con expectedVersion y reason
│   │   │   │       │   ├── ProductsFilterBar.tsx
│   │   │   │       │   └── ProductsTable.tsx
│   │   │   │       ├── config/
│   │   │   │       │   └── products-columns.config.ts
│   │   │   │       ├── hooks/
│   │   │   │       │   ├── useCreateProduct.ts
│   │   │   │       │   ├── useProductsList.ts
│   │   │   │       │   └── useUpdateProduct.ts
│   │   │   │       ├── schemas/
│   │   │   │       │   └── product-form.schema.ts
│   │   │   │       ├── services/
│   │   │   │       │   └── products.service.ts         # GET/POST /api/inventory/products, PUT .../{id}
│   │   │   │       ├── types/
│   │   │   │       │   └── products.types.ts
│   │   │   │       ├── index.ts
│   │   │   │       └── page.tsx
│   │   │   │
│   │   │   ├── purchases/                              # Dominio Purchases (token PURCHASES: ADMIN | PURCHASES_AGENT)
│   │   │   │   └── orders/
│   │   │   │       ├── components/
│   │   │   │       │   ├── OrderCancelDialog.tsx       # POST .../cancel con Idempotency-Key, expectedVersion y reason
│   │   │   │       │   ├── OrderDetailPanel.tsx        # Detalle con snapshots históricos vs currentCatalog
│   │   │   │       │   ├── OrderHistorySheet.tsx       # Drawer lateral con timeline de purchase_order_history
│   │   │   │       │   ├── OrderLinesFieldArray.tsx    # Editor dinámico 1..100 líneas con cálculo decimal.js
│   │   │   │       │   ├── OrderSubmitConfirmDialog.tsx# POST .../submit con Idempotency-Key y expectedVersion
│   │   │   │       │   ├── OrdersSummaryCards.tsx
│   │   │   │       │   └── OrdersTable.tsx
│   │   │   │       ├── config/
│   │   │   │       │   └── orders-filters.config.ts
│   │   │   │       ├── hooks/
│   │   │   │       │   ├── orderDraftStorage.ts        # Persistencia local de borrador e Idempotency-Key activa
│   │   │   │       │   ├── useOrderDetail.ts
│   │   │   │       │   ├── useOrderForm.ts
│   │   │   │       │   ├── useOrderHistory.ts
│   │   │   │       │   ├── useOrderMutations.ts        # create, update (PUT), submit y cancel
│   │   │   │       │   └── useOrdersList.ts
│   │   │   │       ├── new/
│   │   │   │       │   └── page.tsx                    # Vista dedicada de alta / edición maestro-detalle
│   │   │   │       ├── schemas/
│   │   │   │       │   └── order-form.schema.ts        # Validación Zod de 1..100 líneas, sin duplicados y escala <= 2
│   │   │   │       ├── services/
│   │   │   │       │   └── purchase-orders.service.ts  # Endpoints /api/purchases/orders/**
│   │   │   │       ├── types/
│   │   │   │       │   └── purchase-orders.types.ts
│   │   │   │       ├── index.ts
│   │   │   │       └── page.tsx
│   │   │   │
│   │   │   └── layout.tsx                              # Shell autenticado con DynamicSidebar, Header y Breadcrumb
│   │   │
│   │   ├── shared/                                     # Capa transversal única (@shared/*)
│   │   │   ├── components/
│   │   │   │   ├── cards/
│   │   │   │   │   └── SummaryStatCard.tsx
│   │   │   │   ├── data-display/
│   │   │   │   │   ├── ConfirmActionDialog.tsx
│   │   │   │   │   ├── DataTable.tsx                   # TanStack Table + paginación conectada a meta
│   │   │   │   │   ├── ProjectionSyncBanner.tsx        # Aviso en vivo ante 409 PROJECTION_NOT_READY (Retry-After)
│   │   │   │   │   ├── StatusBadge.tsx
│   │   │   │   │   └── VersionConflictAlert.tsx        # Banner de resolución ante 409 VERSION_CONFLICT
│   │   │   │   ├── inputs/
│   │   │   │   │   ├── DecimalMoneyInput.tsx           # Input controlado para montos exactos (18,2)
│   │   │   │   │   └── SearchableSelect.tsx
│   │   │   │   ├── layout/
│   │   │   │   │   ├── AccessDeniedPage.tsx
│   │   │   │   │   ├── BreadcrumbNav.tsx
│   │   │   │   │   ├── DynamicSidebar.tsx              # Menú filtrado dinámicamente por permisos y roles en sesión
│   │   │   │   │   ├── Header.tsx                      # Barra superior con breadcrumb y cambio de tema
│   │   │   │   │   └── SignOutConfirmationDialog.tsx
│   │   │   │   ├── ui/                                 # Primitivas oficiales de shadcn/ui
│   │   │   │   └── index.ts
│   │   │   ├── config/
│   │   │   │   ├── env.config.ts
│   │   │   │   ├── navigation.config.ts
│   │   │   │   └── query-client.config.ts              # Configuración global de TanStack Query y retry 409
│   │   │   ├── contexts/
│   │   │   │   └── ThemeProvider.tsx
│   │   │   ├── hooks/
│   │   │   │   ├── useDebounce.ts
│   │   │   │   ├── useIdempotencyKey.ts
│   │   │   │   ├── usePaginationParams.ts
│   │   │   │   └── useSystemGuard.ts
│   │   │   ├── services/
│   │   │   │   ├── api-error.normalizer.ts
│   │   │   │   └── http-client.ts                      # Instancia HTTP con interceptores de JWT, X-Request-Id y sobre
│   │   │   ├── stores/
│   │   │   │   └── auth-session.store.ts               # Store Zustand con tokens por sistema y decodificación segura
│   │   │   ├── types/
│   │   │   │   ├── api-envelope.types.ts               # ApiSuccessEnvelope<T>, ApiErrorEnvelope, PaginationMeta
│   │   │   │   ├── auth-claims.types.ts
│   │   │   │   └── error-codes.types.ts
│   │   │   ├── utils/
│   │   │   │   ├── cn.ts
│   │   │   │   ├── date-utc.util.ts
│   │   │   │   └── decimal-money.util.ts               # Helpers exactos con decimal.js
│   │   │   └── index.ts
│   │   │
│   │   ├── router/
│   │   │   ├── AppRouter.tsx
│   │   │   ├── ProtectedRouteGuard.tsx
│   │   │   └── SystemTokenGuard.tsx
│   │   ├── error.tsx                                   # ErrorBoundary global de la aplicación
│   │   ├── globals.css                                 # Directivas Tailwind CSS v4 y variables de tema shadcn/ui
│   │   └── not-found.tsx
│   └── main.tsx
├── .env.example
├── components.json                                     # Configuración CLI de shadcn/ui
├── Dockerfile
├── eslint.config.js
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 3. Planificación Detallada por Fases

### Fase 1: Scaffold Vite + TypeScript, Tailwind CSS v4, `shadcn/ui` y Arquitectura Base (`shared`) — COMPLETADA

**Estado:** completada el 17 de noviembre de 2026. La implementación está disponible en `apps/frontend/admin-console` y fue validada mediante formato, lint, comprobación de tipos y build de producción.

**Objetivo:** Inicializar la aplicación, hoy ubicada en `apps/frontend/admin-console`, como paquete compatible con el supervisor de la raíz (`npm run dev`), configurar los alias de importación (`@shared/*`, `@modules/*`, `@auth/*`), instalar Tailwind CSS v4 + primitivas base de `shadcn/ui` y construir los tipos y utilidades transversales.

- **Entregables:**
  1. `package.json`, `tsconfig.json`, `vite.config.ts` (con proxy `/api` $\rightarrow$ `http://localhost:3000` en desarrollo y puerto local `5173`), `.env.example` y configuración de ESLint/Prettier.
  2. Inicialización de `shadcn/ui` en `src/app/shared/components/ui/` (`button`, `input`, `label`, `card`, `badge`, `dialog`, `sheet`, `table`, `select`, `command`, `popover`, `sonner`, `skeleton`, `separator`, `dropdown-menu`, `tooltip`).
  3. Utilidades transversales en `src/app/shared/utils/`:
     - `decimal-money.util.ts` con `decimal.js` para cálculo exacto de importes `(18, 2)`, validación de escala máxima de 2 decimales y formateo en `MXN`.
     - `date-utc.util.ts` para formatear timestamps ISO 8601 UTC provenientes de los tres microservicios.
  4. Contratos TypeScript en `src/app/shared/types/` para el sobre estándar (`ApiSuccessResponse<T>`, `ApiErrorResponse`, `FieldErrorDetail`, `PaginationMeta`) y catálogo completo de códigos de error (`VALIDATION_ERROR`, `VERSION_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `PROJECTION_NOT_READY`, `PRODUCT_INACTIVE`, `ORDER_STATE_CONFLICT`).

- **Evidencia de cierre:**
  - Scaffold de React/Vite con puerto fijo `5173`, alias de TypeScript/Vite y proxy `/api` configurable mediante `API_PROXY_TARGET`.
  - Dieciséis primitivas `shadcn/ui`, tema claro/oscuro y tokens semánticos compartidos.
  - El tema de la consola (Claro, Oscuro o Según el sistema) se elige en "Mi cuenta", se guarda en la cuenta (`GET`/`PUT /api/auth/me/preferences`) y se aplica al iniciar sesión en cualquier equipo; durante la sesión se recuerda con la clave `techdistribution.console.theme`, distinta de las de Inventario y Compras, y se borra al cerrarla. El inicio de sesión siempre se ve en claro.
  - La campana del encabezado muestra los avisos de la consola (`/api/auth/me/notifications`, E9) con carga progresiva, marcar como leído y conteo en vivo por SSE; un aviso nuevo aparece como toast.
  - Contratos de éxito/error/paginación y catálogo transversal de códigos de error.
  - Utilidades de dinero exacto con `decimal.js`, validación `numeric(18,2)` y fechas ISO 8601 UTC.
  - Scripts reproducibles `dev`, `build`, `typecheck`, `lint`, `format` y `format:check`.

---

### Fase 2: Cliente HTTP, Interceptores, Store de Sesión Multi-Sistema y Shell de Navegación (`auth` + Layouts) — COMPLETADA

**Estado:** completada el 17 de noviembre de 2026 y ampliada el 18 de noviembre de 2026 con sesión renovable. El access token permanece exclusivamente en memoria, valida sus claims estructurales y deja la validación criptográfica al Gateway y al servicio destino. El refresh token opaco sólo viaja en cookie `HttpOnly`.

**Objetivo:** Implementar la capa de red conectada al API Gateway, el manejo de tokens JWT por sistema (`INVENTORY` y `PURCHASES`), la política global de reintentos ante proyecciones en vuelo y el flujo de Login + Layout protegido.

- **Entregables:**
  1. `src/app/shared/stores/auth-session.store.ts` (Zustand):
     - Almacena en memoria los access tokens emitidos para `INVENTORY` y `PURCHASES`, decodifica sus claims (`sub`, `email`, `role`, `system`, `iat`, `exp`), detecta expiración y expone selectores de permisos (`isAdmin`, `canAccessInventory`, `canAccessPurchases`).
  2. `src/app/shared/services/http-client.ts` y `query-client.config.ts`:
     - Adjunta el `Bearer` token del sistema requerido por cada prefijo (`/api/inventory/*` usa el token `INVENTORY`; `/api/purchases/*` usa el token `PURCHASES`; `/api/auth/*` usa el token administrativo activo).
     - Desempaqueta automáticamente la respuesta exitosa y adjunta `requestId` (`X-Request-Id`).
     - Configura en **TanStack Query** el reintento automático cuando una consulta o mutación segura recibe `409 PROJECTION_NOT_READY`, esperando el número de segundos indicado en el header `Retry-After` (por defecto `2s`, hasta 4 intentos) y activando el componente `ProjectionSyncBanner.tsx`.
     - Envía cookies con credenciales y usa `auth-session.service.ts` para refresh/logout con double-submit CSRF, sin exponer el refresh token al JavaScript.
  3. Módulo `auth/login/`:
     - Pantalla unificada de inicio de sesión (`{ email, password }`), conectada a `POST /api/auth/login`, que recibe e instala automáticamente todos los access tokens asignados al usuario en `tokens`.
     - Modo de asistencia para desarrollo local (solo con `import.meta.env.DEV` y `VITE_ENABLE_DEV_TOKEN_ACCESS=true`): permite pegar un token generado con `python manage.py generate_dev_token` para diagnosticar módulos individuales aunque `auth-service` esté apagado. Permanece oculto por defecto y nunca aparece en producción.
  4. Shell principal `modules/layout.tsx`:
     - `DynamicSidebar.tsx` (filtra dinámicamente las secciones de Inventario, Compras y Administración según los permisos presentes en sesión), `Header.tsx`, `BreadcrumbNav.tsx` y `ProtectedRouteGuard.tsx`.
     - El cierre de sesión solicita confirmación con lenguaje orientado al usuario antes de abandonar la sesión y volver al login.
     - `SessionBootstrap.tsx` restaura los tokens vigentes al recargar y `ProtectedRouteGuard.tsx` rota el access token antes de expirar; ambos conservan los JWT sólo en Zustand.

- **Evidencia de cierre:**
  - Cliente Axios tipado con envoltura validada, `X-Request-Id`, `Authorization`, `Idempotency-Key`, timeout y errores `GatewayApiError`.
  - TanStack Query con reintentos limitados para `409 PROJECTION_NOT_READY`, soporte de `Retry-After` y banner de sincronización.
  - Store Zustand para tokens independientes de `INVENTORY` y `PURCHASES`, bloqueo de mezcla entre usuarios, expiración automática y selectores RBAC.
  - Login unificado con validación Zod, conexión a `POST /api/auth/login` con emisión automática por permisos y entrada manual de JWT limitada a desarrollo.
  - React Router con carga diferida, guards por sesión/sistema/rol (`403` vía `/forbidden` si falta permiso de sistema), dashboard multi-permiso, barra lateral dinámica y cambio de tema.

---

### Fase 3: Módulo de Compras (`modules/purchases/orders`) — Órdenes, Líneas, Snapshots, Concurrencia e Idempotencia — COMPLETADA

**Estado:** completada el 17 de noviembre de 2026 contra los serializers, rutas y reglas vigentes de `purchases-service`.

**Objetivo:** Construir el módulo completo de órdenes de compra aprovechando que `purchases-service` ya tiene sus 5 fases implementadas en el backend.

- **Entregables:**
  1. **Listado y Filtros (`OrdersTable.tsx`, `useOrdersList.ts`):**
     - Consume `GET /api/purchases/orders` con paginación `page`/`limit`, filtro por `status` (`DRAFT`, `SUBMITTED`, `CANCELLED`) y filtro por `requesterId` (visible para `ADMIN`).
     - Tarjetas de resumen (`OrdersSummaryCards.tsx`) y badges de estado semánticos.
  2. **Formulario Maestro-Detalle de Creación y Edición (`orders/new/page.tsx`, `OrderLinesFieldArray.tsx`, `useOrderForm.ts`):**
     - Validación con **React Hook Form + Zod**: `supplierName` (1–200 caracteres), entre 1 y 100 líneas, bloqueo de `productId` repetidos en la misma orden (`DUPLICATE_PRODUCT_LINE`), `quantity` entero positivo y `unitPrice` decimal exacto con máximo 2 decimales.
     - Cálculo en tiempo real de `lineTotal` y `totalAmount` usando `decimal.js`.
     - Generación y persistencia de `Idempotency-Key` (`orderDraftStorage.ts` + `useIdempotencyKey.ts`) para `POST /api/purchases/orders`: si ocurre un timeout de red, el reintento usa la misma key; si el servidor responde `400 VALIDATION_ERROR` o `409 PRODUCT_INACTIVE`, permite corregir sin bloquear la key.
     - Edición de órdenes `DRAFT` mediante `PUT /api/purchases/orders/{id}` enviando `expectedVersion`.
  3. **Detalle, Snapshots Históricos y Acciones de Transición (`OrderDetailPanel.tsx`, `OrderSubmitConfirmDialog.tsx`, `OrderCancelDialog.tsx`):**
     - Muestra los valores históricos de cada línea (`skuSnapshot`, `nameSnapshot`, `unit`, `unitPrice`, `lineTotal`) y, cuando `currentCatalog` reporta que el producto cambió de nombre/SKU o fue desactivado en Inventario, despliega un indicador comparativo sin alterar los datos históricos de la orden.
     - Acción **Enviar y congelar (`POST /api/purchases/orders/{id}/submit`)** y acción **Cancelar (`POST /api/purchases/orders/{id}/cancel`)** con `Idempotency-Key` UUID, `expectedVersion` y motivo de cancelación opcional (`reason`).
     - Manejo visual de `409 VERSION_CONFLICT` (`VersionConflictAlert.tsx`) y `409 ORDER_STATE_CONFLICT`.
  4. **Historial Auditable (`OrderHistorySheet.tsx`, `useOrderHistory.ts`):**
     - Panel deslizable (`Sheet`) que consulta `GET /api/purchases/orders/{id}/history` y representa en una línea de tiempo cada versión confirmada (`CREATED`, `UPDATED`, `SUBMITTED`, `CANCELLED`), actor, `requestId` y resumen de cambios.

- **Evidencia de cierre:**
  - Listado TanStack Table paginado con filtros en el estado del historial (no en la URL), filtro administrativo por solicitante y tarjetas de resumen.
  - Alta y edición maestro-detalle de 1 a 100 líneas con Zod, UUID únicos, cantidades enteras y cálculo monetario exacto con `decimal.js`.
  - Borrador recuperable en `sessionStorage`, clave idempotente conservada ante resultados inciertos y rotación ante conflicto.
  - Detalle que preserva snapshots históricos y compara separadamente nombre, SKU, unidad, estado y stock del catálogo actual.
  - Transiciones `submit` y `cancel` con `expectedVersion`, `Idempotency-Key`, motivo opcional y resolución explícita de conflictos concurrentes.
  - Historial auditable con versión, transición, actor, `requestId`, fecha y resumen estructurado de cambios.

La captura manual por UUID fue sustituida en la Fase 4 por un selector buscable cuando existe una sesión de Inventario. La captura manual se conserva como degradación segura cuando el usuario no cuenta con ese token o el catálogo no está disponible.

---

### Fase 4: Módulo de Inventario (`modules/inventory/products`) — Catálogo, Stock y Control Optimista — COMPLETADA EN FRONTEND

**Estado:** completada en el frontend el 17 de noviembre de 2026 contra el contrato de `inventory-service`, que después implementó estas rutas; el recorrido funciona extremo a extremo.

**Objetivo:** Implementar la interfaz de gestión del catálogo de productos y correcciones explícitas de existencias conectada a `/api/inventory/products`.

- **Entregables:**
  1. **Catálogo Paginado (`ProductsTable.tsx`, `ProductsFilterBar.tsx`, `useProductsList.ts`):**
     - Consume `GET /api/inventory/products` con token `INVENTORY`, mostrando `sku`, `name`, `unit` (`UNIT`), `stockOnHand`, estado `active`, `version` y metadatos de autoría (`createdBy`, `updatedBy`).
  2. **Alta de Producto (`ProductCreateDialog.tsx`, `useCreateProduct.ts`):**
     - Consume `POST /api/inventory/products` validando unicidad de SKU (`409` en caso de duplicado), nombre (1–200 caracteres tras trim) y stock inicial (`>= 0`).
  3. **Edición, Desactivación Lógica y Ajuste de Stock (`ProductEditSheet.tsx`, `useUpdateProduct.ts`):**
     - Consume `PUT /api/inventory/products/{id}` enviando `expectedVersion`, motivo administrativo saneado (`reason` de 1 a 500 caracteres cuando cambia el stock) y switch de desactivación lógica (`active: false`, recordando al usuario que los productos referenciados por compras nunca se eliminan físicamente).
  4. **Integración con el Selector de Productos de Compras:**
     - Provee un selector buscable de productos activos para facilitar la captura de líneas en órdenes cuando el usuario cuenta con acceso al catálogo o caché local.

- **Evidencia de cierre:**
  - Catálogo TanStack Table paginado con búsqueda, filtro de estado, tarjetas de resumen y parámetros en el estado del historial (no en la URL).
  - Alta validada con React Hook Form + Zod, normalización de SKU y mapeo de errores de campo emitidos por el Gateway.
  - Edición con `expectedVersion`, conflicto concurrente explícito, motivo obligatorio para ajustes de stock y advertencia de desactivación lógica.
  - Consumo encapsulado en `products.service.ts` de las rutas `GET`, `POST` y `PUT` del catálogo usando exclusivamente el token `INVENTORY` y el Gateway.
  - Selector buscable de productos activos exportado por la API pública del módulo de Inventario e integrado en las líneas de Compras; cae a UUID manual sin sesión de Inventario o ante indisponibilidad del catálogo.

`inventory-service` ya expone los endpoints documentados, por lo que el módulo funciona extremo a extremo; la tabla muestra también el autor de la última edición (`updatedByName`).

---

### Fase 5: Módulo de Administración (`modules/administration`) — Usuarios, Asignaciones y Sistemas — COMPLETADA EN FRONTEND

**Estado:** completada en el frontend el 18 de noviembre de 2026. `auth-service` y el frontend implementan las operaciones de usuarios y sistemas, incluida la consulta paginada `GET /api/auth/users`.

**Objetivo:** Implementar las pantallas exclusivas para el rol `ADMIN` conectadas a `/api/auth/users` y `/api/auth/systems`.

- **Entregables:**
  1. **Gestión de Usuarios y Asignaciones (`users/page.tsx`, `users/new/page.tsx`, `users/edit/page.tsx`):**
     - Creación de usuarios (`POST /api/auth/users`) con `email`, nombre(s) y apellidos, teléfono, puesto y número de empleado opcionales, contraseña inicial y matriz de asignaciones `{ system, role }` (máximo una por sistema: `INVENTORY` con `ADMIN | INVENTORY_MANAGER` y `PURCHASES` con `ADMIN | PURCHASES_AGENT`).
     - Actualización (`PUT /api/auth/users/{id}`) con `expectedVersion`, edición de asignaciones y desactivación (`active: false`), mostrando el error de protección si se intenta desactivar al último administrador activo.
     - Alta y edición en páginas completas (`/administration/users/new` y `/administration/users/:userId/edit`); la edición carga el usuario con `GET /api/auth/users/{id}` y pide confirmación con el resumen de cambios antes de guardar.
  2. **Configuración de Sistemas y Vigencia JWT — retirada:** la pantalla y los endpoints `/api/auth/systems` se eliminaron después de la fase. La vigencia de cada sistema queda en el valor sembrado por migración, acotado por `JWT_MAX_TTL_SECONDS`.

- **Evidencia de cierre:**
  - Rutas `/administration/users`, `/administration/users/new` y `/administration/users/:userId/edit` protegidas por rol `ADMIN` y cargadas de forma diferida.
  - Formularios React Hook Form + Zod para creación y actualización de usuarios, normalización de correo, contraseña inicial no persistida y matriz válida de un rol por sistema.
  - Actualización de usuario con `expectedVersion`, desactivación lógica, aviso de protección del último administrador y manejo normalizado de errores del Gateway.
  - Catálogo paginado de usuarios con metadatos del servidor, parámetros de página en el estado del historial (no en la URL) y refresco automático tras crear o actualizar.

Las operaciones de catálogo, alta y actualización pueden validarse extremo a extremo contra Auth.

---

### Fase 6: Pruebas Automatizadas (Vitest + MSW + Playwright), Dockerización e Integración con Nginx Edge — COMPLETADA

**Estado:** completada el 17 de noviembre de 2026. Las pruebas de contratos usan MSW y rutas Playwright simuladas para aislar el frontend. Auth e Inventory están implementados. Los dobles se conservan para aislar las pruebas del frontend; la [suite global](../../integration/README.md) valida los servicios reales.

**Objetivo:** Asegurar la calidad del frontend en CI/CD, empaquetarlo en Docker y validar el recorrido completo a través de Nginx y el API Gateway.

- **Entregables:**
  1. **Suite de Pruebas con Vitest + Testing Library + MSW:**
     - Pruebas de cálculo monetario exacto con `decimal.js` y validación de formularios de hasta 100 líneas.
     - Pruebas de interceptores HTTP: inyección de `Idempotency-Key`, manejo de `409 VERSION_CONFLICT` y reintento automático ante `409 PROJECTION_NOT_READY` (`Retry-After: 2`).
     - Pruebas de aislamiento RBAC en rutas y menús para `ADMIN`, `INVENTORY_MANAGER` y `PURCHASES_AGENT`.
  2. **Pruebas End-to-End con Playwright:**
     - Flujo automatizado: login por sistema, alta de producto, espera de sincronización de proyección en Compras, creación de orden `DRAFT`, edición `PUT`, envío `submit`, verificación de inmutabilidad de snapshot histórico tras editar producto y cancelación `cancel`.
  3. **Empaquetado Docker y CI:**
     - `apps/frontend/admin-console/Dockerfile` multi-stage y job `admin-console` en `.github/workflows/ci.yml` (`npm ci`, `npm run format:check`, `npm run lint`, `npm run build`, `npm test`).
     - Integración con el perfil `frontend` y `edge` (Nginx) descrito en [`docs/infrastructure/nginx-edge.md`](../../infrastructure/nginx-edge.md).

- **Evidencia de cierre:**
  - 14 pruebas Vitest en cinco archivos para dinero exacto, esquemas de órdenes, reintentos de proyección, headers/idempotencia HTTP y guards RBAC.
  - Tres pruebas Playwright en Chromium: navegación administrativa, denegación por rol y recorrido producto → orden → envío → cambio de catálogo → snapshot histórico → cancelación.
  - Build Vite de producción integrado en `npm run test:e2e` y refresco obligatorio del detalle de orden al reabrirlo para consultar el catálogo actual.
  - Imagen frontend multi-stage con runtime `nginx-unprivileged`, fallback SPA, caché inmutable de assets, headers de seguridad y health check.
  - Imagen Nginx Edge parametrizable, Compose local en `environments/development/compose.edge.yml` y comandos raíz `dev:edge`/`dev:edge:down`.
  - Job `admin-console` en GitHub Actions con formato, lint, tipos, Vitest, Playwright y construcción de las imágenes de consola/edge.

La configuración Compose fue validada localmente. La construcción Docker queda validada por CI; en la sesión de cierre local Docker Desktop no tenía el daemon iniciado.
