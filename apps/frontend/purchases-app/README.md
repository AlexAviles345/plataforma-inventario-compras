# TechDistribution Purchases App

Frontend independiente para agentes y administradores del sistema de Compras.
Nginx lo publica bajo `/compras/` en producción; Vite lo sirve desde `/` en el
puerto `5175` durante el desarrollo. Mantiene sus propias dependencias, pruebas,
PWA e imagen Docker.

## Identidad visual

Compras usa una presentación de documentos: barra lateral azul tinta (`#202741`),
acciones violetas (`#6250a3`), superficies claras y títulos en Georgia. Las tablas
y los importes conservan tipografía de lectura y números monoespaciados. La
identidad también se aplica al login, los formularios, diálogos, estados offline,
manifest e iconos de la PWA.

Los colores semánticos pertenecen a `src/app/globals.css`. La consola
administrativa conserva su diseño y sus temas existentes.

La sesión usa exclusivamente el access token de PURCHASES en memoria. El refresh
permanece en `td_refresh_purchases` (`HttpOnly`), el CSRF en
`td_csrf_purchases`, se serializa con el Web Lock
`techdistribution-auth-refresh-purchases` y el logout se propaga sólo entre
pestañas de Compras mediante `techdistribution-session-purchases`.

La Fase 3A incluye el layout operativo, el resumen de estadísticas y el listado
de órdenes con paginación y filtros guardados en el estado del historial, fuera de la URL. El filtro por
solicitante únicamente se muestra y se envía para sesiones `ADMIN`.

El módulo Usuarios (solo ADMIN de Compras) lista quién tiene acceso a Compras,
da acceso a una cuenta existente buscándola por correo o crea una nueva, cambia
su rol o le retira el acceso. Nombre, contraseña y estado solo se editan en
cuentas que usan únicamente Compras; las demás se administran desde la consola.

El módulo Bitácora (solo ADMIN de Compras) lista las operaciones de Compras
con filtros por periodo, resultado, origen, acción y texto, guardados fuera de
la URL. El detalle muestra los cambios, el estado completo del registro
reconstruido a esa fecha y su historial; cada operación tiene una vista
dedicada en `/bitacora/<id>`. El detalle de una orden ofrece «Ver en bitácora»
solo a ese rol.

La Fase 3B incorpora la creación y edición de borradores, el selector de la
proyección `GET /api/purchases/products`, importes exactos con `decimal.js`,
validación de líneas, claves de idempotencia estables durante los reintentos y
control optimista mediante `expectedVersion`.

La Fase 3C completa el detalle de la orden y sus snapshots históricos, el
historial de cambios y las transiciones de envío y cancelación. Las acciones
se limitan por estado, solicitan confirmación y conservan la misma clave de
idempotencia al reintentar; un conflicto de versión permite recargar el estado
vigente antes de volver a operar.

La Fase 3D cierra el MVP con reintentos de proyecciones que respetan
`Retry-After`, errores por línea, estados offline y de reconexión, navegación
por teclado, diálogos con gestión de foco, soporte para movimiento reducido y
un recorrido E2E integral del agente. La aplicación no encola escrituras sin
conexión.

```powershell
npm install
npm run dev
```

En desarrollo se abre directamente en `http://localhost:5175/`; su login responde
en `http://localhost:5175/login`. La consola no reenvía sus rutas.

Validación local:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:e2e
```
