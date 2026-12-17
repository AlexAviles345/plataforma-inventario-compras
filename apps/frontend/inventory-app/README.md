# TechDistribution Inventario

Aplicación independiente de almacén. En producción Nginx la publica bajo
`/inventario/`; en desarrollo Vite la sirve desde la raíz de su propio origen.
Requiere Node 24 y npm 11.

Desarrollo: `npm ci`, `npm run dev`. Desde la raíz, `npm run dev` inicia también
los servicios. Abrir `http://localhost:5174/`; el login local responde en
`http://localhost:5174/login`. Vite no depende de la consola ni de su puerto.

La sesión usa exclusivamente JWT de INVENTORY en memoria, las cookies
`td_refresh_inventory` (HttpOnly) y `td_csrf_inventory`, el Web Lock
`techdistribution-auth-refresh-inventory` y el BroadcastChannel
`techdistribution-session-inventory`. No se almacenan tokens en Web Storage ni
se reutiliza la sesión de Compras o de la consola.

Validación: `npm run format:check`, `npm run lint`, `npm run typecheck`,
`npm test`, `npm run test:e2e`. Cada proyecto instala sus propias dependencias
y genera su propia imagen; no importa fuentes de otros frontends.

## Funcionalidad

La identidad visual está orientada al almacén: fondo cálido claro, verde bosque
(`#245b43`), acentos ámbar y controles táctiles amplios. La navegación superior
agrupa tareas y deja la búsqueda por SKU a mano. Catálogo, formularios, ajustes,
historial, login e instalación PWA mantienen esa identidad.

Los colores semánticos se declaran en `src/app/globals.css` dentro del proyecto.

- Resumen, catálogo paginado con búsqueda por SKU/nombre y filtros guardados en el estado del historial, fuera de la URL.
- Alta, detalle, edición, desactivación y reactivación con confirmación.
- Ajustes por conteo, entrada o salida, con existencia final, motivo y versión.
- Historial paginado con actor, stock anterior/nuevo, diferencia y requestId.
- Reabastecimiento: catálogo paginado por umbral de stock, SKU exacto y orden configurable.
- Mi cuenta: nombre, asignaciones y cambio de la contraseña central con cierre de las sesiones.
- Usuarios (solo ADMIN de Inventario): lista quién tiene acceso a Inventario, da acceso a una cuenta existente buscándola por correo o crea una nueva, cambia su rol o le retira el acceso. Nombre, contraseña y estado solo se editan en cuentas que usan únicamente Inventario; las demás se administran desde la consola.
- Bitácora (solo ADMIN de Inventario): operaciones de Inventario con filtros por periodo, resultado, origen, acción y texto, guardados fuera de la URL. El detalle muestra los cambios, el estado completo del registro reconstruido a esa fecha y su historial; cada operación tiene una vista dedicada en `/bitacora/<id>`. El detalle de un producto ofrece «Ver en bitácora» solo a ese rol.
- Errores de SKU y versión accionables; sin escrituras ni tokens persistidos offline.

La PWA usa manifest y worker bajo `/inventario/` en producción y bajo `/` en
desarrollo, con caché `td-inventory`.
Para instalarla, abrir la app y usar la opción de instalación del navegador. Sin
conexión se muestra recuperación offline; los ajustes requieren conexión.

## Pruebas entre aplicaciones

Construir por separado consola, Compras e Inventario con sus respectivos
`npm run build`. Desde Inventario:

```powershell
npx playwright test --config playwright.shared.config.ts
```

El servidor de pruebas sirve los tres builds bajo `http://127.0.0.1:4176`.
Playwright simula el API y verifica que cada app use su cookie, Web Lock y canal,
y que cerrar Inventario no cierre Compras ni la consola.
La CI ejecuta esta suite además de las pruebas independientes de cada app.

## Evidencia de cierre — 5 de diciembre de 2026

- Backend de Inventario: 100 pruebas aprobadas, con MySQL y Kafka reales.
- Frontend: 23 pruebas Vitest, 6 recorridos Playwright y 2 pruebas entre apps.
- Formato, ESLint, TypeScript y builds de los tres frontends aprobados.
- Imágenes de Inventario y Nginx Edge construidas; HTTP, rutas internas,
  manifest y worker comprobados a través de ambos contenedores.
- Runtime con UID 101, manifest y caché propios y contenedores de prueba retirados.

Los recorridos de navegador simulan el API; las pruebas del backend usan sus
dependencias reales. El recorrido integral de todos los microservicios continúa
siendo responsabilidad del pipeline de integración de la plataforma.
