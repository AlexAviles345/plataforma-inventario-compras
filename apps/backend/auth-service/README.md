# Auth Service

Servicio de autenticación de TechDistribution. Usa NestJS 11, Node 24, npm 11, PostgreSQL y TypeORM 1.x e implementa usuarios, sistemas, access tokens JWT, sesiones renovables y publicación Kafka.

## Requisitos

- Node.js 24.11 o posterior dentro de la rama 24.x (mínimo exigido por TypeORM 1.x). Es obligatorio para el publicador de Kafka: `@confluentinc/kafka-javascript` solo publica binarios precompilados para versiones LTS de Node, y en otras versiones no carga.
- npm 11.x.
- Acceso al mirror npm configurado en `.npmrc`.
- PostgreSQL de Auth en ejecución (`postgres-auth` del Compose de ejemplo, puerto local 5432).

## Inicialización

```bat
cd apps\backend\auth-service
set npm_config_offline=
set HTTP_PROXY=
set HTTPS_PROXY=
npm ci
copy .env.example .env
```

| Variable                              | Por defecto fuera de producción              | Uso                                                               |
| ------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------- |
| `PORT`                                | 3001                                         | Puerto HTTP                                                       |
| `NODE_ENV`                            | development                                  | `development`, `test` o `production`                              |
| `DOCS_ENABLED`                        | true (false en producción)                   | Swagger y OpenAPI; prohibido en producción                        |
| `DB_HOST` / `DB_PORT`                 | 127.0.0.1 / 5432                             | Servidor PostgreSQL                                               |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | auth_db / auth_user / auth_password          | Credenciales de demostración del Compose                          |
| `DB_POOL_MAX`                         | 10                                           | Conexiones máximas del pool (1–100)                               |
| `DB_TEST_NAME`                        | auth_db_test                                 | Base de las pruebas e2e; debe terminar en `_test`                 |
| `JWT_SECRET`                          | **ninguno, obligatorio**                     | Secreto HS256 de al menos 32 bytes; compartido con los servicios  |
| `JWT_ISSUER` / `JWT_AUDIENCE`         | techdistribution-auth / techdistribution-api | Deben coincidir en Auth, Inventario y Compras                     |
| `JWT_MAX_TTL_SECONDS`                 | 900                                          | Vigencia máxima del access token (1–3600)                         |
| `REFRESH_TOKEN_TTL_SECONDS`           | 604800                                       | Vigencia absoluta de la sesión renovable (1–2592000)              |
| `REFRESH_COOKIE_SECURE`               | false (true y obligatorio en producción)     | Envía cookies únicamente por HTTPS fuera de desarrollo local      |
| `KAFKA_BOOTSTRAP_SERVERS`             | 127.0.0.1:9092 (obligatorio en producción)   | Brokers `host:puerto` separados por comas                         |
| `OUTBOX_PUBLISHER_ENABLED`            | true                                         | `false` deja los eventos acumulados en el outbox                  |
| `OUTBOX_POLL_INTERVAL_MS`             | 1000                                         | Pausa entre rondas del publicador cuando no hay trabajo (1–60000) |

En producción `DB_HOST`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` son obligatorios y no tienen valores por defecto. `JWT_SECRET` es obligatorio en todos los entornos y rechaza los valores de ejemplo: configura en `.env` el mismo valor que utilizan Inventario y Compras para validar tokens. `migrate.js` solo valida las variables de PostgreSQL.

## Estructura del código

El código se organiza por módulos de Nest en `src/modules`. Cada módulo reúne su controlador, sus servicios y, cuando los tiene, sus `dto/` y `entities/`. Las pruebas unitarias (`*.spec.ts`) están junto al archivo que prueban; las e2e, en `test/`.

```text
src/
  main.ts, bootstrap.ts, app.module.ts, health.controller.ts
  config/      variables de entorno validadas
  common/      piezas compartidas por todos los módulos:
    errors/      ErrorCode, AuthDomainError y el filtro que los convierte en respuesta HTTP
    responses/   formato estándar, paginación, su interceptor y su documentación OpenAPI
    access-matrix.ts, request-context.ts, validation.ts
  database/    conexión, migraciones y migrate.ts
  cli/         bootstrap del primer administrador
  modules/
    auth/           login, tokens y sesiones: services/, utils/, guards/, dto/, entities/
    account/        «Mi cuenta» y preferencias de la consola
    notifications/  avisos de la consola y su flujo SSE
    users/          usuarios y asignaciones: services/, rules/, dto/, entities/
    logbook/        consulta de la bitácora y contexto para sus triggers
    outbox/         publicación en Kafka: transports/, events/ (con sus schemas), entities/
    admin/          une los controladores protegidos por AdminGuard
```

`database/` y `cli/` quedan fuera de `modules` porque Docker, la CI y los scripts de producción ejecutan `dist/database/migrate.js` y `dist/cli/bootstrap-admin.js`. Las migraciones siguen juntas porque son la historia de toda la base.

## Base de datos y migraciones

Desde la raíz del repositorio, levantar PostgreSQL:

```bash
docker compose -f environments/development/compose.yml up -d --wait postgres-auth
```

Las migraciones están en `src/database/migrations` y se escriben a mano en SQL; `synchronize` está deshabilitado. `npm run dev` en la raíz las aplica automáticamente.

```bat
npm run migration:run     :: aplica las pendientes
npm run migration:show    :: termina con código 1 si hay pendientes
npm run migration:revert  :: revierte la última
```

En la imagen Docker se ejecutan con `node dist/database/migrate.js run`. Cada constraint, índice y llave tiene nombre explícito y coincide con las entidades de la carpeta `entities/` de cada módulo; una prueba e2e verifica que no haya diferencias.

## Primer administrador (bootstrap)

No existe contraseña ni usuario por defecto. El primer ADMIN se crea con un comando local, fuera del HTTP público. Email, nombre(s) y apellidos se pasan como variables **solo para esa ejecución**, no las guardes en `.env`. La contraseña se pide dos veces y no se muestra mientras se escribe:

```bash
BOOTSTRAP_ADMIN_EMAIL=admin@techdistribution.com BOOTSTRAP_ADMIN_GIVEN_NAMES="Ana" BOOTSTRAP_ADMIN_FIRST_SURNAME="Administradora" npm run bootstrap:admin
```

```powershell
$env:BOOTSTRAP_ADMIN_EMAIL='admin@techdistribution.com'; $env:BOOTSTRAP_ADMIN_GIVEN_NAMES='Ana'; $env:BOOTSTRAP_ADMIN_FIRST_SURNAME='Administradora'; npm run bootstrap:admin; Remove-Item Env:BOOTSTRAP_ADMIN_*
```

- `BOOTSTRAP_ADMIN_SECOND_SURNAME` es opcional. Teléfono, puesto y número de empleado se capturan después desde la consola.
- Crea un usuario con rol ADMIN en INVENTORY y PURCHASES, queda en la bitácora como `BOOTSTRAP_ADMIN` con origen `JOB` (sin credenciales) y deja `UserCreated` en el outbox.
- Es idempotente: si ya hay un ADMIN activo, termina con código 0 sin pedir la contraseña ni cambiar nada. Nunca reactiva, promueve ni sobrescribe un usuario existente; un email ya registrado termina con código 1.
- Para automatizar, la contraseña se puede enviar por tubería en una sola línea: `printf '%s\n' "$CLAVE" | npm run bootstrap:admin`. Nunca se acepta como variable de entorno ni como argumento.
- En la imagen Docker: `docker run --rm -it -e DB_HOST=... -e BOOTSTRAP_ADMIN_EMAIL=... -e BOOTSTRAP_ADMIN_GIVEN_NAMES=... -e BOOTSTRAP_ADMIN_FIRST_SURNAME=... <imagen> node dist/cli/bootstrap-admin.js`.
- En la ventana independiente de Git Bash (mintty), Node no detecta una terminal y la contraseña se vería al escribirla. Usa la terminal integrada de VS Code, PowerShell, `winpty npm run bootstrap:admin` o la tubería.

## Login y tokens

```bash
curl -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"admin@techdistribution.com","password":"<contraseña>","system":"INVENTORY"}'
```

- Responde `{accessToken, tokenType: "Bearer", expiresIn}` con `Cache-Control: no-store`. Con `system` crea una familia independiente y entrega `td_refresh_inventory`/`td_csrf_inventory` o `td_refresh_purchases`/`td_csrf_purchases`. Sin `system`, la consola usa el sufijo `console` y recibe el bundle de sus sistemas. Todo refresh permanece en cookie `HttpOnly` y nunca aparece en JSON.
- `POST /api/auth/refresh` y `POST /api/auth/logout` reciben el mismo `system` en las apps operativas; sin `system` operan la sesión de consola. Refresh rota ambos secretos sin extender la expiración y logout revoca sólo esa familia.
- `expiresIn` es el TTL del sistema (`systems.access_token_ttl_seconds`), limitado por `JWT_MAX_TTL_SECONDS`.
- Contraseña incorrecta, usuario inexistente o inactivo, y usuario sin asignación al sistema responden el mismo `401 INVALID_CREDENTIALS`. Siempre se hace una verificación Argon2, aunque el usuario no exista, para no revelar la causa por tiempo de respuesta.
- Logout, cambio de contraseña, desactivación o cambio de asignación revocan las familias afectadas e impiden nuevas renovaciones. Un access token ya emitido sigue siendo válido para los servicios hasta `exp` (como máximo 15 minutos con la configuración por defecto).
- Una tarea horaria elimina las familias cuya expiración absoluta venció hace más de 24 horas. Antes de esa fecha conservan la evidencia necesaria para detectar reutilización.
- Las rutas de sesión son exactas: `/api/auth/login/`, `/api/auth/LOGIN` o cualquier ruta de Auth con barra final responden `404 RESOURCE_NOT_FOUND`, para que no sirvan como alias que eludan el limitador de Nginx.

## Usuarios y eventos

`UsersService` (`src/modules/users`) crea y actualiza usuarios. Cada cambio se guarda en una sola transacción junto con sus asignaciones, el incremento de `version` y, si cambia el snapshot público, el evento `UserCreated`/`UserUpdated` en `outbox_events`. El evento se valida con `ajv` contra `src/modules/outbox/events/schemas/`, copia de `contracts/events/`; una prueba unitaria falla si las copias dejan de coincidir con el original, así que al cambiar un contrato hay que copiar de nuevo ambos archivos.

Las contraseñas se guardan con Argon2id y nunca aparecen en respuestas, eventos, bitácora ni logs.

### Bitácora (`logbook`)

Cada alta, cambio o baja en `users`, `user_systems` y `systems` la registra un trigger de PostgreSQL, venga de la aplicación o de un cliente SQL. Al iniciar cada transacción, `LogbookSubscriber` (`src/modules/logbook`) pasa a la base el contexto de la petición con `set_config('logbook.*', ..., true)`: persona, rol (`SISTEMA:ROL`), IP (que el Gateway reenvía en `X-Client-Ip`), user agent y `request_id`. `describeTransaction` nombra la operación de negocio (`USER_CREATED`, `USER_UPDATED`, `PASSWORD_CHANGED`, `BOOTSTRAP_ADMIN`) y su descripción.

El trigger decide el origen (`source`):

- `SYSTEM`: usuario de base de la aplicación y petición HTTP.
- `JOB`: usuario de la aplicación sin persona (migraciones, bootstrap, tareas).
- `DATABASE`: cualquier otro caso. Un cambio directo se registra con el usuario de base, la IP de la conexión y el `application_name`, e ignora el contexto que declare.

`logbook_app_user()` guarda el usuario de base de la aplicación: el que ejecutó la migración. Para que `DATABASE` distinga a las personas, conéctate a la base con un usuario propio, no con el de la aplicación.

La aplicación inserta directamente los eventos que no son cambios de filas: `LOGIN_SUCCEEDED`, `LOGIN_FAILED` (con la causa real, aunque la respuesta siempre es el mismo 401), `LOGOUT`, `PASSWORD_CHANGE_FAILED` y `REFRESH_TOKEN_REUSE`. Los intentos fallidos se guardan fuera de la transacción que se deshace.

La tabla solo admite inserciones. Solo se guardan las columnas que cambiaron, y `password_hash` aparece como `[protegido]`. `GET /api/auth/logbook` la consulta con filtros (fechas, origen, acción, persona, tabla, registro, petición, operación, éxito y texto); `operationOf` recibe el id de una entrada y la devuelve con las demás filas de su transacción. Es solo para ADMIN con acceso a la consola.

## Publicación en Kafka

El servicio publica `outbox_events` en `auth.users.events` (`src/modules/outbox/`). La key es el UUID del usuario y el valor es el evento JSON completo.

- **Orden:** cada ronda reclama solo el evento no publicado de menor versión de cada usuario. Hay como máximo un envío en curso por usuario, y la versión siguiente espera a que la anterior quede `PUBLISHED`. Varias réplicas pueden convivir: el reclamo es un `UPDATE` condicional con lease de 60 s.
- **Entrega:** el productor es idempotente con `acks=all`. Un evento queda `PUBLISHED` solo tras el acknowledgement. Si el proceso cae antes de marcarlo, el lease vence y se reenvía el mismo `eventId`; los consumidores lo deduplican.
- **Fallos:**
  - Un envío fallido vuelve a `PENDING` con backoff exponencial y jitter (1 s, 2 s, 4 s… hasta 5 min), sin límite de intentos y con un `last_error` saneado.
  - Con Kafka caído, el HTTP funciona igual. El productor reintenta conectar en segundo plano y los eventos esperan sin gastar intentos.
- **Retención:** las filas publicadas se borran a los 30 días.
- **Binario nativo:** `npm ci --ignore-scripts` no descarga el binario de librdkafka. Tras instalar, ejecuta una vez `npm rebuild @confluentinc/kafka-javascript`, como hacen el Dockerfile y CI. Si tu Node no es 24.x, arranca con `OUTBOX_PUBLISHER_ENABLED=false`.
- **Pruebas contra un broker real:** se activan con `KAFKA_E2E=true`. Requieren Kafka con los tópicos creados (`docker compose -f environments/development/compose.yml up -d --wait kafka` y luego `run --rm kafka-init`) y el binario nativo.

## Ejecución

```bat
npm run start:dev
```

Endpoints disponibles:

- `GET http://localhost:3001/health/live`
- `GET http://localhost:3001/health/ready` (503 si PostgreSQL no responde)
- `GET http://localhost:3001/api/auth/openapi.json` en desarrollo
- `GET http://localhost:3001/docs` en desarrollo

Rutas de negocio bajo `/api/auth`:

| Ruta                      | Acceso  | Respuesta                                                                   |
| ------------------------- | ------- | --------------------------------------------------------------------------- |
| `POST /login`             | Público | 200 token; 401 `INVALID_CREDENTIALS`                                        |
| `POST /refresh`           | Cookie + CSRF | Rota la sesión; 401 `INVALID_REFRESH_TOKEN` o 403 `CSRF_VALIDATION_FAILED` |
| `POST /logout`            | Cookie + CSRF | Revoca y limpia cookies; idempotente                                        |
| `GET /me` | JWT y asignación vigente | Perfil propio con nombre y asignaciones; sin datos internos |
| `PUT /me/password` | JWT y contraseña actual | Cambia la contraseña central y revoca todas las familias; 200 con `data: null` |
| `GET /me/preferences` | JWT y acceso a la consola | Tema de la consola (`light`, `dark` o `system`); `system` y `updatedAt: null` si no hay preferencia; 403 sin acceso a la consola |
| `PUT /me/preferences` | JWT y acceso a la consola | `{theme}`; crea o reemplaza la preferencia; 400 `VALIDATION_ERROR` si el tema no existe |
| `GET /me/notifications?cursor=&limit=` | JWT y acceso a la consola | Avisos propios por cursor (`items`, `nextCursor`, `unreadCount`); 400 `INVALID_CURSOR` si el cursor no es un aviso propio |
| `POST /me/notifications/{id}/read` | JWT y acceso a la consola | Marca un aviso como leído; 404 si no es propio |
| `POST /me/notifications/read-all` | JWT y acceso a la consola | Marca todos como leídos |
| `GET /me/notifications/stream` | JWT y acceso a la consola | SSE con `{unreadCount, latest}`; latido cada 9 s y cierre a los 5 min |
| `POST /users`             | ADMIN   | 201 + `Location`; 409 `EMAIL_ALREADY_EXISTS`                                |
| `GET /users?page=&limit=` | ADMIN   | Lista paginada ordenada por email (`limit` ≤ 100)                           |
| `GET /users/stats`        | ADMIN   | Estadísticas agregadas de usuarios activos, inactivos y asignaciones        |
| `GET /users/{id}`         | ADMIN   | 200; 404 si no existe                                                       |
| `PUT /users/{id}`         | ADMIN   | Parcial con `expectedVersion`; 409 `VERSION_CONFLICT` o `LAST_ACTIVE_ADMIN` |

Las rutas ADMIN aceptan un token ADMIN de cualquiera de los dos sistemas, pero la escritura queda limitada a los sistemas que el actor administra: solo puede crear o cambiar asignaciones de esos sistemas (`403 FORBIDDEN` con detalle `SYSTEM_NOT_ADMINISTERED`) y solo cambia email, nombre, contraseña o estado de usuarios cuyas asignaciones estén todas en su alcance (`USER_OUTSIDE_ADMIN_SCOPE`).

El acceso a la consola de administración es un permiso explícito (`users.console_access`): el login y la renovación sin `system` lo exigen, y solo quien lo tiene lo otorga, lo retira (`CONSOLE_NOT_ADMINISTERED`) o cambia la cuenta de otro usuario de consola. La migración `AddUserConsoleAccess` lo concede a los usuarios activos que ya eran ADMIN en todos los sistemas y el bootstrap lo otorga al primer ADMIN. Sin acceso a la consola, `GET /api/auth/users` lista solo a los usuarios del sistema del token (los módulos Usuarios de Inventario y Compras) y `?email=` busca una cuenta exacta para darle acceso; con él, `?system=` filtra opcionalmente. Swagger documenta la envoltura completa y un ejemplo por cada código de error; se rechaza en producción cuando `NODE_ENV=production`.

## Validación

```bat
npm run format:check
npm run lint
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run audit:production
```

Las pruebas e2e requieren PostgreSQL: crean la base `auth_db_test` si no existe, la vacían y aplican todas las migraciones antes de cada ejecución. Nunca usan `auth_db`.

`audit-ci.jsonc` mantiene una excepción temporal y con vencimiento el 18 de diciembre de 2026 para `GHSA-fc5q-39xc-vjpf`. TypeORM todavía depende de `tinyglobby` y una rama vulnerable de `picomatch`, pero Auth registra entidades y migraciones mediante listas explícitas de clases, sin patrones glob configurables ni entrada de clientes en esa resolución. Cualquier otra vulnerabilidad alta o crítica continúa rompiendo CI. La excepción debe retirarse cuando exista una versión corregida; no ejecutar `npm audit fix --force`, porque propone una degradación incompatible de TypeORM.

También mantiene, hasta el 15 de enero de 2027, excepciones para los avisos de `tar` que solo corrige tar 8. `tar` llega a producción únicamente mediante `@confluentinc/kafka-javascript` y `@mapbox/node-pre-gyp`, que lo usan al construir la imagen (`npm rebuild`) para desempaquetar el binario oficial de librdkafka; Auth no extrae archivos en ejecución. tar 8 rompe `node-pre-gyp` (`extract needs input or file`), así que `overrides` fija `tar` en 7.5.24, la última de la serie 7. `audit:production` ejecuta antes `scripts/audit-tar-scope.mjs`, que falla si `tar` entra por cualquier otra dependencia de producción. Retirar estas excepciones cuando `node-pre-gyp` admita tar 8.

Para recorrer a mano cada funcionalidad (login, permisos, desactivación, expiración, outbox y Kafka caído) sigue la [guía de pruebas manuales](../../../docs/services/auth-service/auth-manual-testing.md).

## Siguientes fases

El contrato está en [`docs/services/auth-service/auth-service.md`](../../../docs/services/auth-service/auth-service.md) y el avance por fases en [`auth-implementation-plan.md`](../../../docs/services/auth-service/auth-implementation-plan.md). Cada dependencia de dominio se agrega con la fase que realmente la utiliza.
