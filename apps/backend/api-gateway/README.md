# API Gateway

NestJS 11; Node 24.9+ de la rama 24.x y npm 11.x (versiones verificadas por engines y `.nvmrc`). Proxy HTTP para Auth, Inventory y Purchases. [Contrato de rutas y seguridad](../../../docs/services/api-gateway/api-gateway.md).

## Inicialización

```powershell
cd apps/backend/api-gateway
npm ci --ignore-scripts
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Coloca el valor generado en JWT_SECRET de `.env` y compártelo por un canal seguro con Auth y validadores. El placeholder se rechaza al iniciar. En Bash usa `cp .env.example .env`. Las URLs son orígenes sin path: Auth 3001, Inventory 8081, Purchases 8000. Configura emisor, audiencia y TTL máximo iguales en todos los servicios. CORS_ORIGINS acepta orígenes separados por comas.

```bash
npm run start:dev
# Producción
npm run build
npm run start:prod
```

En producción define NODE_ENV=production y DOCS_ENABLED=false; un ingress termina TLS y solo publica el Gateway. El repositorio incluye Dockerfile; su ejecución requiere las mismas variables y URLs accesibles desde la red del contenedor (localhost apunta al propio contenedor).

## Rutas y límites

- `POST /api/auth/login`: anónimo; 10 intentos/minuto/IP en esta instancia, contando también variantes de mayúsculas o barra final.
- `POST /api/auth/refresh`: cookie + CSRF; 30 intentos/minuto/IP.
- `POST /api/auth/logout`: cookie + CSRF; idempotente.
- `/api/auth/*` restante: JWT; Auth autoriza operaciones.
- `/api/inventory/*`, `/api/purchases/*`: JWT del sistema correspondiente; los destinos verifican JWT y permisos también.
- `GET /health/live`, `GET /health/ready`: salud del propio Gateway.
- Desarrollo: [Swagger](http://localhost:3000/docs), con esquemas `GET /api/{auth,inventory,purchases}/openapi.json`, públicos solo cuando DOCS_ENABLED=true.

El Gateway conserva `Cookie`, `X-CSRF-Token` y `Set-Cookie` sin interpretar el refresh token. CORS admite credenciales exclusivamente para `CORS_ORIGINS`; nunca combina cookies con un origen comodín. Se conserva el cuerpo en streaming y se limita a MAX_BODY_BYTES (1 MiB por defecto), incluido chunked. PROXY_TIMEOUT_MS limita la operación completa (10 s), salvo en las respuestas `text/event-stream` (avisos en tiempo real): ahí solo cubre la espera de la respuesta, el flujo queda abierto y el Gateway agrega `X-Accel-Buffering: no` y `Cache-Control: no-store`. Errores propios en JSON: 401 token, 403 sistema, 413 tamaño, 429 rate limit, 502 upstream inaccesible y 504 plazo agotado.

No se confía en cabeceras de identidad ni IP enviadas por clientes. Por defecto
`TRUSTED_PROXY_IPS` está vacío. Detrás de Nginx puede contener exclusivamente sus
IPs literales, separadas por comas; no acepta `true`, nombres ni subredes amplias.
Nginx debe reemplazar los headers reenviados. El Gateway calcula la IP para el
limitador y retira los headers antes de reenviar al dominio. El Compose de
producción configura la IP fija de Nginx. El limitador usa memoria; antes de
múltiples instancias hace falta un store compartido.

## Validación

```bash
npm run lint
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run audit:production
```

Las pruebas HTTP levantan upstreams simulados y prueban cuerpos/rutas, JWT/claims/sistema, identidad falsificada, Swagger, fallos/timeout, tamaño, rate limit y estabilidad de listeners. No requieren bases ni Kafka. CI usa Node 24, ejecuta esos controles, construye la imagen y prueba infraestructura/Kafka por separado. La integración con los servicios de dominio queda pendiente de sus implementaciones.

Jest se ejecuta con `--experimental-vm-modules` para cargar el proxy ESM; requiere Node 24.9+ y puede emitir la advertencia experimental de Node. Los overrides de multer/glob/minimatch fijan versiones corregidas y se verifican con build, lint y pruebas; revisarlos al actualizar sus dependencias padre.

La auditoría actual deja ocho entradas de severidad baja exclusivamente de desarrollo, todas por `deepmerge` 4.3.1 en Jest/CLI ([advisory](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)). El paquete todavía no publica una versión corregida. No pasar configuración no confiable a esas herramientas; revisar la alerta al actualizar.

`audit-ci.jsonc` mantiene una excepción temporal y con vencimiento el 18 de diciembre de 2026 para `GHSA-fc5q-39xc-vjpf`. `http-proxy-middleware` todavía depende de la rama vulnerable de `picomatch`, pero el Gateway no configura `pathFilter` ni patrones glob controlados por clientes, que son el vector del ReDoS. Cualquier otra vulnerabilidad alta o crítica continúa rompiendo CI. La excepción debe retirarse al publicarse una versión corregida; no ejecutar `npm audit fix --force`, porque propone degradar el proxy a una versión incompatible.
