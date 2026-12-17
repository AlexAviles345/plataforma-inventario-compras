> En esta rama temporal el API Gateway no se ejecuta. Nginx comunica directamente
> con Auth, Inventario y Compras. La red de frontends se llama `web-access` y Nginx
> también pertenece a `api`; la IP fija de proxy ya no es necesaria. Las menciones
> históricas al Gateway en esta guía corresponden a `develop`.

# Plataforma completa en producción

Este Compose ejecuta Gateway, Auth, Inventario, Compras y sus consumidores,
los tres frontends, Nginx, un PostgreSQL compartido, MySQL y Kafka en un servidor Docker.
Es una base de despliegue de una sola instancia con un Jenkinsfile de despliegue;
no aprovisiona el servidor Jenkins, DNS,
renovación de certificados, backups, alertas ni alta disponibilidad.

## Preparación

Desde la raíz del repositorio, con Docker y Node 24:

```powershell
npm run prod:setup -- --domain inventario.example.com
```

Crea `environments/production/.env` con ocho credenciales aleatorias
sin sobrescribir archivos existentes. El archivo `.env` y la carpeta TLS están
excluidos de Git. Revisa `.env`: dominio, origen HTTPS, puertos, correo y nombre
del administrador, prefijo y versión de imágenes. Si se cambian los puertos,
`PUBLIC_ORIGIN` debe incluir el puerto HTTPS público correspondiente.

Proporciona un certificado válido para el dominio y su clave privada en
`tls/fullchain.pem` y `tls/privkey.pem`, o cambia sus rutas en `.env`. No se
genera un certificado autofirmado para el despliegue real. El DNS y el firewall
del servidor deben dirigir los puertos públicos a Nginx.

Compose recibe el archivo mediante `--env-file` e interpola las referencias
`${JWT_SECRET}`, `${AUTH_DB_PASSWORD}`, etc. Cada servicio recibe únicamente
las variables declaradas en su bloque `environment`; las credenciales no se
entregan a los frontends ni a la construcción de imágenes. Los certificados
TLS permanecen como archivos montados en Nginx mediante `secrets`.

`prod:setup` crea el `.env` con modo 0600 en Linux; conserva esos permisos o una
ACL equivalente en Windows. Las credenciales quedan en el entorno de los
contenedores: usuarios con acceso al daemon Docker pueden consultarlas.
No imprimas `docker compose config` sin `--quiet`, ni publiques el `.env` como
artefacto. Encierra valores que contengan `$` o `#` entre comillas simples.

```powershell
npm run prod:config
npm run prod:up
```

Construye las ocho imágenes secuencialmente y levanta la plataforma esperando
sus sondas. En una entrega con imágenes ya disponibles puede usarse
`npm run prod:up -- --no-build`. Usa una versión nueva en `IMAGE_TAG` por entrega;
para publicación inmutable, el pipeline debe publicar y fijar los digests.

## Desplegar con Jenkins Credentials

El [Jenkinsfile](../../Jenkinsfile) de la raíz implementa validación,
construcción secuencial con caché y arranque con espera de healthchecks.
No ejecuta las suites de integración ni elimina imágenes o volúmenes.

1. Crea un agente Linux dedicado con etiqueta `inventory-production`, Node 24,
   Git y Docker Compose v2. Debe usar el daemon Docker del servidor de destino.
   Mantén el workspace en una ruta estable: Compose monta desde él los scripts
   y la plantilla de Nginx. No borres el workspace mientras el despliegue exista.
2. En el `.env`, configura `TLS_CERT_FILE` y `TLS_KEY_FILE` con rutas absolutas
   persistentes del servidor Docker; proporciona allí el certificado y su clave,
   legibles por Nginx. Esos archivos no los genera Jenkins ni `prod:setup`.
3. En Jenkins Credentials agrega el `.env` completo como **Secret file**, con ID
   **`inventory-production-env`**. Debe contener valores reales para las ocho
   credenciales, además de dominio, correo, imágenes y rutas TLS del ejemplo.
   No lo registres como Secret text: `--env-file` necesita la ruta de un archivo.
4. Crea un job **Pipeline from SCM** que use `Jenkinsfile` y una rama/revisión
   confiable. Este archivo es un job de despliegue dedicado: no lo habilites
   para descubrir y ejecutar pull requests. Jenkins, sus plugins, credenciales
   de checkout y acceso al servidor se configuran fuera del repositorio.

El pipeline declara `ENV_FILE = credentials('inventory-production-env')`.
Jenkins materializa un archivo temporal y coloca su ruta en `ENV_FILE`;
`tools/production.mjs` pasa esa misma ruta a `docker compose --env-file`.
No copia el archivo al repositorio ni necesita un `.env` local para desplegar.
No configura triggers de despliegue: estos se definen en el job.

Fuera de Jenkins, los mismos comandos aceptan `ENV_FILE` como ruta alternativa
y, si no se proporciona, usan `environments/production/.env`. Las variables del
proceso tienen precedencia sobre el archivo, igual que en Docker Compose.

### Migrar una configuración anterior con secretos separados

Si ya tenías `.env` y archivos en `secrets/`, conserva sus valores:

| Archivo anterior | Variable en el nuevo `.env` |
| --- | --- |
| `jwt_secret` | `JWT_SECRET` |
| `auth_db_password` | `AUTH_DB_PASSWORD` |
| `purchases_db_password` | `PURCHASES_DB_PASSWORD` |
| `inventory_db_password` | `INVENTORY_DB_PASSWORD` |
| `mysql_root_password` | `MYSQL_ROOT_PASSWORD` |
| `django_secret_key` | `DJANGO_SECRET_KEY` |
| `admin_password` | `BOOTSTRAP_ADMIN_PASSWORD` |

Copia privadamente el contenido de cada archivo al campo correspondiente, retira
sus siete referencias `*_FILE` antiguas y sube el `.env` actualizado a Jenkins.
Las rutas TLS siguen usando `TLS_CERT_FILE` y `TLS_KEY_FILE`. No regeneres las
contraseñas de bases existentes: cambiar una variable no cambia la contraseña
persistida en sus volúmenes. `prod:setup` no sobrescribe ni migra un `.env` previo.

El primer arranque debe crear los archivos durables de las bases y puede tardar
varios minutos en discos lentos. `STARTUP_TIMEOUT_SECONDS` configura la espera
del comando (1200 segundos por defecto); `DATABASE_START_PERIOD` y
`DATABASE_HEALTH_RETRIES` controlan las sondas iniciales. PostgreSQL solo se
considera listo cuando una consulta autenticada por TCP responde, no durante
su servidor temporal de inicialización. No se desactiva la persistencia para
acelerar las comprobaciones.

## Administrador inicial y datos

`auth-init` aplica las migraciones y ejecuta el bootstrap antes del servidor
Auth. El email, nombre y `BOOTSTRAP_ADMIN_PASSWORD` vienen del archivo `.env` de
Jenkins. Solo `auth-init` recibe la contraseña inicial y la pasa al CLI por stdin.
No hay contraseña pública predeterminada ni se imprime en logs. Consulta el
`.env` de forma privada para el primer ingreso y cambia la contraseña desde
«Mi cuenta».

Si ya existe un ADMIN activo, el bootstrap no crea otro ni cambia su contraseña.
Reiniciar o volver a desplegar no restablece credenciales. Cambiar el archivo
inicial después no cambia la contraseña de un usuario existente. Si no queda
ningún ADMIN activo y el email ya existe, el bootstrap falla; no reactiva ni
promueve usuarios automáticamente.

No se cargan usuarios operativos, productos ni órdenes de demostración. Auth
solo incorpora el catálogo técnico `INVENTORY` y `PURCHASES`, el administrador
y sus registros de auditoría/outbox. Inventario y Compras reciben su proyección
por Kafka. Los seeds de desarrollo no forman parte del arranque de producción.
`generate_dev_token` de Compras queda bloqueado por `DJANGO_DEBUG=false`.

## Redes, persistencia y operación

Solo Nginx publica puertos: 80 para redirección y 443 para HTTPS. La red
`web-access` conecta Nginx y los tres frontends. Nginx también pertenece a `api`
para llamar directamente a Auth, Inventario y Compras. Las redes `api`,
`messaging`, `postgres-data` e `inventory-data` son internas; ninguna base,
broker o API publica puertos. PostgreSQL conserva `auth_db` y `purchases_db`
en un volumen compartido; MySQL y Kafka tienen otros volúmenes propios.
El administrador también persiste al recrear los contenedores.

`postgres-init` crea las dos bases y roles de aplicación con permisos separados,
antes de ejecutar migraciones y bootstrap. `POSTGRES_ADMIN_PASSWORD` solo llega
al servidor y ese trabajo; Auth recibe `AUTH_DB_PASSWORD` y Compras recibe
`PURCHASES_DB_PASSWORD`. El aprovisionamiento conserva contraseñas existentes.
Para cambiar desde el modelo anterior, respaldar y restaurar las dos bases en
el volumen nuevo `postgres_shared_data`; este cambio no migra ni borra los
volúmenes anteriores automáticamente. No desplegar sobre datos reales sin
completar esa restauración. Desarrollo conserva sus bases locales independientes.

Cookies de sesión `Secure`, documentación deshabilitada, configuración
`NODE_ENV=production` / `DJANGO_DEBUG=false`, reinicios automáticos y límites de
memoria forman parte del Compose. Los servicios internos usan la red privada
del host; para varios hosts o requisitos de cifrado interno se necesitan TLS y
autenticación en datos/mensajería y una configuración específica.

```powershell
npm run prod:status
npm run prod:logs
npm run prod:down
```

`prod:down` conserva los volúmenes. No uses `down --volumes` sobre datos reales.

MySQL arranca con `--log-bin-trust-function-creators=1` porque la migración `V9`
de Inventory crea los triggers de la bitácora con `inventory_user`, sin `SUPER`.
En un servidor ya desplegado, el siguiente despliegue recrea `mysql-inventory`
con esa opción antes de que Inventory migre. Si prefieres no reiniciar MySQL,
ejecuta una vez como root `SET PERSIST log_bin_trust_function_creators = 1;`.
Antes de una actualización, respalda y prueba la restauración de las tres bases
y revisa la compatibilidad de las migraciones con un rollback. No basta con
volver a una imagen anterior si una migración cambió los datos o el esquema.

## Verificar el Compose sin desplegarlo públicamente

```powershell
npm run test:production
```

Usa el mismo Compose en el proyecto desechable `inventory-production-smoke`,
con puertos loopback 18089/18443, secretos nuevos y un certificado autofirmado
exclusivo de la sonda. Comprueba arranque, HTTPS, interfaces, cookies seguras,
documentación oculta, ausencia de datos demo, rechazo de seeds, bootstrap
idempotente y persistencia del administrador al recrear PostgreSQL.
Por defecto retira sus contenedores y volúmenes; `--keep`, `--reuse` y
`--skip-build` son opciones de diagnóstico para este proyecto de prueba.
El resultado y logs quedan en `.production-artifacts/`. Nunca publiques los
archivos `.env`, `credential-state.json` ni claves TLS de esa carpeta
como artefactos de CI. El estado privado de credenciales permite repetir una
sonda conservada con `--keep` si la respuesta de un cambio se perdió tras el
commit. La sonda mantiene la exigencia de respuesta HTTP correcta para aceptar
la prueba.
