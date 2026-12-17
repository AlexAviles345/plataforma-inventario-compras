# Auth: contrato de implementación

Las respuestas JSON de negocio siguen el [estándar común](../../standards/api-responses.md) y las credenciales siguen el [contrato de tokens y sesiones](../../standards/jwt-and-sessions.md).

Estado: implementados PostgreSQL con migraciones, dominio de usuarios con outbox transaccional, bootstrap del primer ADMIN, access tokens JWT, sesiones renovables, endpoints administrativos y publicador del outbox hacia Kafka (`auth.users.events`). No consulta a otros dominios por HTTP.

## Datos y seguridad

`Users`: UUID, email normalizado único, nombre(s), primer y segundo apellido, teléfono o extensión, puesto, número de empleado (único cuando existe), hash de contraseña Argon2id, active, version y timestamps UTC. `Systems`: código INVENTORY/PURCHASES único y duración de token positiva <=900 segundos por defecto, limitada por `JWT_MAX_TTL_SECONDS`. `UserSystems`: asignaciones únicas usuario/sistema/rol conforme a la matriz común. Contraseñas y hashes nunca se incluyen en respuestas, eventos ni logs.

El esquema lógico completo de `users`, `systems`, `user_systems`, auditoría,
outbox y `refresh_sessions` está en el
[modelo de datos](../../architecture/data-model.md#auth-postgresql).

Bootstrap: comando administrativo local idempotente, fuera del HTTP público, crea el primer ADMIN desde variables temporales/secreto interactivo. No usar contraseña por defecto y no recrear/reactivar administradores existentes automáticamente. Registrar auditoría del bootstrap sin credenciales. Solo administradores gestionan usuarios/asignaciones; impedir desactivar al último administrador activo.

Login recibe `{email,password}` y `system` en Inventario o Compras. Verifica usuario activo, contraseña y asignación explícita, crea una familia en `refresh_sessions` persistiendo sólo hashes SHA-256 y devuelve únicamente el access token de ese sistema. La consola omite `system`, usa su propia pareja de cookies y recibe en `tokens` el conjunto completo de access tokens autorizados. Credenciales incorrectas, usuario desconocido/inactivo y falta de asignación devuelven un mensaje genérico 401. Auth emite HS256 con todos los claims del [contrato de access token](../../standards/jwt-and-sessions.md) y TTL por sistema. Refresh rota token y CSRF de forma transaccional sin extender la expiración absoluta; el body selecciona la sesión operativa y su cookie. Contraseña, desactivación y cambios de asignación revocan las familias correspondientes; los JWT ya emitidos conservan su vigencia corta hasta `exp`. Una tarea horaria purga las familias vencidas hace más de 24 horas. Las rutas de sesión son exactas: variantes con mayúsculas o barra final responden 404.

## HTTP

| Endpoint | Permiso | Comportamiento |
| --- | --- | --- |
| `POST /api/auth/login` | Público | `{email, password, system}` para app operativa → token y cookies de ese sistema; sin `system` → bundle y cookies de consola |
| `POST /api/auth/refresh` | Cookie + CSRF | Body `system` para app operativa (omitido en consola); rota sólo esa familia y sus cookies |
| `POST /api/auth/logout` | Cookie + CSRF | Misma selección de sesión; revoca esa familia y limpia sus cookies; idempotente |
| `GET /api/auth/me` | Usuario autenticado, cualquier sistema/rol | Perfil actual (`id`, `email`, `givenNames`, `firstSurname`, `secondSurname`, `fullName`, `assignments`), sin campos internos; usuario inactivo o asignación revocada: 401; `Cache-Control: no-store` |
| `PUT /api/auth/me/password` | Usuario autenticado, cualquier sistema/rol | `{currentPassword,newPassword}`; política de 8–128 caracteres y rechazo de contraseñas comunes; revoca todas las familias, limpia cookies, audita sin credenciales y devuelve `data: null` |
| `GET /api/auth/me/preferences` | Usuario con acceso a la consola | Preferencias de la consola (`theme`: `light`, `dark` o `system`; `updatedAt`); sin preferencias guardadas responde `system` y `null`; sin acceso a la consola: 403 |
| `PUT /api/auth/me/preferences` | Usuario con acceso a la consola | `{theme}`; crea o reemplaza la preferencia del usuario (tabla `console_preferences`); tema desconocido: 400 |
| `GET /api/auth/me/notifications?cursor=&limit=` | Usuario con acceso a la consola | Avisos propios, más recientes primero (`items`, `nextCursor`, `unreadCount`); `limit` 1–50, 20 por defecto; la página siguiente se pide con `cursor = nextCursor`; cursor ajeno o inexistente: 400 `INVALID_CURSOR` |
| `POST /api/auth/me/notifications/{id}/read` | Usuario con acceso a la consola | Marca un aviso propio como leído y devuelve `{unreadCount}`; aviso ajeno o inexistente: 404 |
| `POST /api/auth/me/notifications/read-all` | Usuario con acceso a la consola | Marca todos los avisos propios como leídos; `{unreadCount: 0}` |
| `GET /api/auth/me/notifications/stream` | Usuario con acceso a la consola | Server-Sent Events: `event: notifications` con `{unreadCount, latest}` al conectar y cada vez que cambian (revisión cada 3 s), latido cada 9 s y cierre a los 5 min para que el cliente reconecte con su token vigente |
| `POST /api/auth/users` | ADMIN | Crear usuario/asignaciones; 201; email duplicado 409 |
| `GET /api/auth/users` | ADMIN | Listado paginado de usuarios con sus asignaciones, sin hash de contraseña |
| `GET /api/auth/users/stats` | ADMIN | Estadísticas agregadas de usuarios (`totalUsers`, `activeUsers`, `inactiveUsers`, `inventoryUsers`, `purchasesUsers`, `adminUsers`) |
| `GET /api/auth/users/{id}` | ADMIN | Consultar un usuario; inexistente 404 |
| `PUT /api/auth/users/{id}` | ADMIN | Actualizar con expectedVersion; conflicto 409; desactivar con active:false |
| `GET /api/auth/openapi.json` | Desarrollo | Schema con paths completos y servidor `/` |

Códigos propios de Auth, además del [catálogo común](../../standards/api-responses.md): `401 INVALID_CREDENTIALS`, `401 INVALID_REFRESH_TOKEN`, `403 CSRF_VALIDATION_FAILED`, `409 EMAIL_ALREADY_EXISTS`, `409 EMPLOYEE_NUMBER_ALREADY_EXISTS` y `409 LAST_ACTIVE_ADMIN`. Login y refresh no revelan la causa específica del rechazo. Las rutas ADMIN aceptan un token ADMIN de cualquiera de los dos sistemas y además comprueban en la base que el usuario siga activo y conserve ese rol. La administración es por sistema: un ADMIN solo crea o cambia asignaciones de los sistemas donde es ADMIN (`403 FORBIDDEN`, detalle `SYSTEM_NOT_ADMINISTERED`) y solo cambia email, datos de la persona, contraseña o estado de usuarios que no tengan acceso a otros sistemas (`USER_OUTSIDE_ADMIN_SCOPE`); así nadie toma una cuenta con acceso a un sistema que no administra. Entrar a la consola requiere el permiso explícito `consoleAccess`, que solo otorga o retira quien ya lo tiene (`CONSOLE_NOT_ADMINISTERED`); un ADMIN sin él administra desde la app de su sistema, donde el catálogo se limita a ese sistema más la búsqueda por email exacto. `PUT /api/auth/users/{id}` es parcial: conserva los campos omitidos, `null` o una cadena vacía borran los datos opcionales de la persona y `assignments` reemplaza la lista completa. Las respuestas de usuario incluyen `fullName`, armado con nombre(s) y apellidos; no se guarda ni se acepta en la entrada.

Avisos de la consola: Auth guarda solo los suyos (tabla `console_notifications`); Inventory y Purchases guardan los de sus apps. Cuando un usuario activo con acceso a la consola cambia de asignaciones o recibe `consoleAccess`, se inserta un aviso `ACCESS_CHANGED` en la misma transacción del cambio. Cambiar solo nombre, email o contraseña no genera aviso.

Usar migraciones. Guardar Users/asignaciones, versión y outbox en una transacción. Producir `UserCreated`/`UserUpdated` con snapshot público según [schema](../../../contracts/events/user-event.schema.json). Cambios de email, nombre, active o asignaciones generan evento; nunca distribuir el hash. Implementar publicador con orden por agregado y reintentos según [protocolo Kafka](../../architecture/event-driven-communication.md).

Aceptación: probar login por sistema/rol, expiración, aislamiento de permisos, desactivación, bootstrap idempotente, concurrencia, secretos ausentes en eventos y recuperación del outbox con Kafka caído. README propio debe indicar instalación, migraciones, bootstrap, variables, ejecución y pruebas.
