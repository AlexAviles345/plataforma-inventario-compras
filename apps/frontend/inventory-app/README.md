# TechDistribution Inventario

Aplicación independiente de almacén, bajo `/inventario/`. Requiere Node 24 y npm 11.

Desarrollo: `npm ci`, `npm run dev`. Desde la raíz, `npm run dev` inicia también
los servicios. Abrir siempre `http://localhost:5173/inventario/` para compartir el
origen, las cookies y el Web Lock con las otras aplicaciones. Vite escucha en 5174.

La sesión usa JWT de INVENTORY en memoria, cookie HttpOnly de Auth, CSRF,
Web Lock `techdistribution-auth-refresh` y BroadcastChannel
`techdistribution-session`. No se almacenan tokens en Web Storage.

Validación: `npm run format:check`, `npm run lint`, `npm run typecheck`,
`npm test`, `npm run test:e2e`. Cada proyecto instala sus propias dependencias
y genera su propia imagen; no importa fuentes de otros frontends.
