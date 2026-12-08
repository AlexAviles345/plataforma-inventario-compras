# Plan de separación: Administración, Inventario y Compras

**Completar antes de copiar código. Cada integrante conserva una copia de esta guía en su repositorio.**

La preparación de AWS, EC2, Docker, Jenkins, DuckDNS, Certbot, Nginx y los seis
pipelines de despliegue se describe en el [runbook de despliegue](deployment/README.md).
Este documento conserva el diseño y las responsabilidades de la separación; el
runbook indica el orden concreto para llevar los tres repositorios a test y
producción.

| Dato | Valor que debe escribir el integrante |
| --- | --- |
| Responsable y aplicación | `[NOMBRE Y USUARIO] — [administration / inventory / purchases]` |
| Ruta absoluta del repositorio original en SU computadora | `[RUTA ABSOLUTA DEL MONOREPO]` |
| Rama original que debe consultar | `[RAMA ORIGEN]` |
| Commit original utilizado | `[SHA DEL COMMIT ORIGEN]` |
| Ruta absoluta de SU repositorio nuevo | `[RUTA ABSOLUTA DEL REPOSITORIO NUEVO]` |
| URL de SU repositorio GitHub | `[URL DEL REPOSITORIO NUEVO]` |
| Carpeta temporal de revisión/exportación | `[RUTA DE UNA CARPETA VACÍA]` |
| Dominio de producción / dominio de test | `[DOMINIO PROD] / [DOMINIO TEST]` |
| Job Jenkins test / job Jenkins prod | `[JOB TEST] / [JOB PROD]` |

La rama original es un experimento desechable: **no se fusionará con `develop`**.
Se elimina únicamente después de que los tres repositorios estén completos y
se conserve una referencia del origen. Esta guía describe la separación y
adaptación de código existente del equipo; no debe presentarse como código
escrito desde cero en cada repositorio.

El periodo mencionado para la entrega es del **1 al 6 de diciembre de 2026**.
Al registrar los commits utilizas como ejemplo "GIT_COMMITTER_DATE="2026-12-06 07:50:00" para ir modificando las fecha del commit e ir simulando un desarrollo natural, en orden y con los limites de las fechas anteriormente propuestos. El historial debe mostrar cambios revisables y su procedencia.

## 1. Resultado y responsabilidad de cada repositorio

| Repositorio | Cliente original en el monorepo | Servidor original en el monorepo | Ubicación final | Base propia | Infraestructura adicional |
| --- | --- | --- | --- | --- | --- |
| Administración, responsable del equipo | `apps/frontend/admin-console` | `apps/backend/auth-service` | `client/` y `server/` | `auth_db_<amb>` en PostgreSQL | Crea el único PostgreSQL de test y prod y también `purchases_db_<amb>`; Kafka, tópicos, Nginx y Certbot |
| Inventario | `apps/frontend/inventory-app` | `apps/backend/inventory-service` | `client/` y `server/` | `inventory_db_<amb>` en MySQL | Crea el único MySQL de test y prod; consumidor de usuarios y publicador de productos dentro de su servidor |
| Compras | `apps/frontend/purchases-app` | `apps/backend/purchases-service` | `client/` y `server/` | `purchases_db_<amb>` en PostgreSQL | En test/prod consume el PostgreSQL de Administración; en desarrollo crea su contenedor local. Conserva sus dos consumidores |

### Regla de estructura de los repositorios separados

Las rutas `apps/frontend/...` y `apps/backend/...` sirven solo para identificar
la procedencia dentro del monorepo. **No se conservan en los repositorios
separados.** Cada repositorio representa un sistema independiente y deja su
aplicación web en `client/` y su API, consumidores y migraciones en `server/`,
ambas carpetas directamente en la raíz.

No crear `apps/`, `apps/frontend/`, `apps/backend/`, `frontend/<nombre>` ni
`backend/<nombre>` en el resultado final. La separación cambia las raíces de
los archivos, no inventa una implementación nueva: el historial y el README
deben indicar qué carpetas originales se importaron y qué adaptaciones de
rutas se realizaron.

Todos los contextos Docker, rutas de `COPY`, imports relativos que crucen la
raíz, Compose, CI, Jenkins, herramientas y documentación deben usar `client/`
y `server/`. Una exportación no está terminada mientras una referencia operativa
siga esperando `apps/frontend` o `apps/backend`.

### Propiedad de PostgreSQL según el ambiente

**Test y producción:** hay **un solo contenedor PostgreSQL y un solo contenedor
MySQL para los dos ambientes**. Administración crea y conserva `postgres-shared`
en el proyecto Compose `td-postgres` (`compose.postgres.yml`); Inventario crea
`mysql-inventory` en el proyecto `td-mysql` (`compose.mysql.yml`). Ambos proyectos
están aparte de los de las aplicaciones, así que desplegar, reconstruir o detener
una aplicación no recrea ni detiene la base, y los datos viven en volúmenes con
nombre. El PostgreSQL aloja `auth_db_test`, `purchases_db_test`, `auth_db_prod` y
`purchases_db_prod`; el MySQL, `inventory_db_test` e `inventory_db_prod`. Cada base
tiene su usuario (`auth_user_test`, `inventory_user_prod`, etc.), derivado de
`DEPLOY_ENV`. Compras no declara ni inicia otro servicio PostgreSQL en su Compose
de test/prod; se conecta al existente. Son **dos contenedores de bases y seis
bases lógicas** en total.

Test solo crea cada servidor si aún no existe (`--no-recreate`) y nunca lo
reinicia; prod aplica los cambios de su definición. Por eso las contraseñas de
superusuario (`POSTGRES_ADMIN_PASSWORD`, `MYSQL_ROOT_PASSWORD`) deben ser iguales
en los env-files de test y prod. Contrapartida aceptada: el superusuario es
común, la carga de test comparte memoria con prod y un mismo volumen guarda los
dos ambientes.

**Desarrollo local:** cada repositorio sí administra su propio contenedor de
base. Administración inicia PostgreSQL para Auth, Compras inicia otro PostgreSQL
para su desarrollo e Inventario inicia MySQL. Pueden coexistir los tres en la
misma computadora usando puertos loopback distintos: Auth `127.0.0.1:5432`,
Compras `127.0.0.1:5433` e Inventario `127.0.0.1:3306`. Los `.env` locales de
los servidores usan esos puertos; esta excepción no publica bases en EC2.

Compartir servidor PostgreSQL no significa compartir tablas, permisos ni
migraciones. Auth usa `auth_user_<amb>` solo sobre `auth_db_<amb>`; Compras usa
`purchases_user_<amb>` solo sobre `purchases_db_<amb>`, y ningún rol alcanza las
bases del otro ambiente. Todos los roles deben carecer de
superusuario, creación de bases y creación de roles. Revocar los permisos de
conexión por defecto de `PUBLIC` y conceder acceso al rol correspondiente.
El usuario administrador del servidor solo lo recibe el trabajo de
aprovisionamiento de Administración, nunca los procesos de las aplicaciones.

Los consumidores de Compras son contenedores adicionales de la **misma imagen
de `server/`**, no otras aplicaciones ni otras bases. Cada `client/` usa un Nginx
pequeño dentro de su imagen para servir archivos estáticos; el proxy HTTPS
compartido pertenece exclusivamente al repositorio de Administración.

No exportar `apps/backend/api-gateway` ni crear `server/api-gateway`. Los tres
servidores ya validan JWT, roles,
datos de entrada y permisos locales. El navegador conserva estas rutas:

```mermaid
flowchart LR
    Browser[Navegador HTTPS] --> Proxy[Nginx de Administración]
    Proxy --> AdminUI[Cliente Administración]
    Proxy --> InventoryUI[Cliente Inventario]
    Proxy --> PurchasesUI[Cliente Compras]
    Proxy --> Auth[Servidor Auth]
    Proxy --> Inventory[Servidor Inventario]
    Proxy --> Purchases[Servidor Compras]
    subgraph SharedPostgres[Único PostgreSQL de test y prod - creado por Administración]
        AuthDB[(auth_db_amb)]
        PurchasesDB[(purchases_db_amb)]
    end
    Auth --> AuthDB
    Inventory --> InventoryDB[(inventory_db_amb en el único MySQL)]
    Purchases --> PurchasesDB
    Auth --> Kafka
    Kafka --> Inventory
    Inventory --> Kafka
    Kafka --> Purchases
```

| Ruta pública | Destino directo desde Nginx | Responsable |
| --- | --- | --- |
| `/` | Redirección 308 a `/front-1/` | Administración |
| `/front-1/` | `frontend-admin:8080` | Administración |
| `/front-2/` | `frontend-inventory:8080` | Inventario |
| `/front-3/` | `frontend-purchases:8080` | Compras |
| `/api-1/` | `auth:3001`, reescrito a `/api/auth/` | Administración |
| `/api-2/` | `inventory:8081`, reescrito a `/api/inventory/` | Inventario |
| `/api-3/` | `purchases:8000`, reescrito a `/api/purchases/` | Compras |

Nginx traduce el prefijo público a la ruta interna (`rewrite ... break`), porque
los controladores siguen publicando `/api/auth`, `/api/inventory` y
`/api/purchases`; esas rutas internas responden 404 desde fuera. También reescribe
la ruta de la cookie de renovación de `/api/auth` a `/api-1`
(`proxy_cookie_path`); sin eso el navegador no la enviaría a `/api-1/refresh`. El
`Authorization`, las cookies de refresh/CSRF y `Idempotency-Key` deben llegar al
servidor. Nginx sustituye las cabeceras de proxy y limita las rutas de sesión.
Todos los accesos públicos usan el mismo origen HTTPS, por lo que no hay que
añadir CORS abierto ni direcciones privadas Docker en el JavaScript del navegador.

La autenticación es **centralizada**, aunque los repositorios sean separados.
Inventario y Compras requieren Auth para iniciar sesión y Kafka para recibir
usuarios. Cada dominio valida el token sin hacer una consulta HTTP por petición
a Auth. No crear copias independientes de usuarios, contraseñas o tokens en las
bases de dominio; las proyecciones no contienen contraseñas.

Roles existentes: `ADMIN`, `INVENTORY_MANAGER` y `PURCHASES_AGENT`. El rol `ADMIN`
cumple el papel del administrador principal; no inventar un rol `SUPERADMIN`
que el servidor no reconoce. Cada cliente ofrece login, cuenta/cambio de
contraseña y las operaciones autorizadas para su sistema.

La consola administrativa conserva módulos históricos de consulta de los otros
dominios. Si se exige una interfaz exclusivamente administrativa, retirar esos
accesos/paneles en un cambio propio del repositorio de Administración, conservando
usuarios, asignaciones y cuenta. No copiar los servidores de los otros integrantes.

## 2. Obtener una copia de revisión sin dependencias ni secretos

En PowerShell, dentro del repositorio original:

El responsable debe compartir primero esta rama y sus commits. Si la publica en
el remoto original, los compañeros pueden ejecutar `git fetch origin` y
`git switch experiment/split-apps-without-gateway` desde su clon limpio. Si aún
no está publicada, no asumir que GitHub ya contiene las herramientas de esta guía.

```powershell
$Origen = 'D:\Git\plataforma-inventario-compras' # completar
$Destino = 'D:\Git\mi-repositorio-nuevo'       # completar
$Revision = 'D:\Git\revision-inventario'       # completar: debe estar vacía
Set-Location $Origen
git branch --show-current
git rev-parse HEAD
node tools/separated/export.mjs --app inventory --destination $Revision
```

Cambiar `inventory` por `administration` o `purchases`. El exportador prepara una
carpeta de revisión, **no crea commits ni repositorios**. Rechaza destinos no
vacíos, por lo que no debe apuntarse a un repo ya inicializado. Copia únicamente
fuentes seleccionadas por Git, lockfiles, Dockerfiles, contratos y herramientas
necesarias. No copia `.git`, `node_modules`, `.venv`, `.env` reales ni artefactos
de compilación. No usar `Copy-Item` sobre todo el monorepo.

La salida cambia de forma deliberada las raíces del monorepo: copia el cliente
seleccionado como `client/` y el servidor seleccionado como `server/`. El
exportador también debe adaptar las rutas que dependan de la ubicación anterior;
no basta con mover carpetas y dejar Compose, Docker o CI apuntando a `apps/`.
Los archivos exportados se deben **revisar e incorporar por hitos** al
repositorio nuevo. No copiar todo en cada commit ni crear commits vacíos para
aparentar progreso. Cada integrante debe entender y poder explicar lo que incorpora.

```text
server/                           # solo el servidor de este dominio
client/                           # solo el cliente web de este dominio
contracts/                         # contratos comunes, misma versión en los tres
environments/deployment/
  compose.yml                      # un Compose; ambiente definido por su env-file
  compose.prod.yml                 # solo Administración prod: único Nginx y Certbot
  nginx.conf.template              # solo Administración: un server por dominio
  edge-server.conf                 # solo Administración: cuerpo común de cada server HTTPS
  .env.test.example
  .env.prod.example
  runtime/                         # scripts de migración/bootstrap
infrastructure/                    # Kafka y proxy: únicamente Administración
tools/
  deploy.mjs
  project.mjs
  seeds/{data,run,deploy}.mjs
deployment.json                    # identifica aplicación; client y server son rutas raíz
package.json                       # comandos de despliegue, sin deps de otro sistema
Jenkinsfile.test
Jenkinsfile.prod
.github/workflows/ci.yml
README.md
```

No hay `package-lock.json` raíz porque esas herramientas solo utilizan Node
estándar. Sí conservar el lockfile del `client/` y, cuando corresponda, de
`server/`; también el Maven Wrapper, las migraciones y los requirements de
Python de cada servidor.

La exportación ya incluye `environments/development/compose.yml` en cada repo
para su base local, a partir de `compose.development.yml` de su plantilla.
Los comandos `npm run dev:infra` y `npm run dev:infra:down` administran solo esa
infraestructura local. Administración incluye además el Kafka local y sus
tópicos; los demás repos no copian sus bases ni su broker. Si necesita Kafka/Auth para probar
la integración local, coordinar esos servicios con Administración; tener una
base local no elimina las dependencias de autenticación y eventos.

**Estado de las plantillas:** los Compose de test/prod y las exportaciones ya
utilizan `postgres-shared`. Administración incluye `compose.postgres.yml` y
`postgres-init` con los scripts `postgres-init.sh` y `postgres-init.sql`;
Inventario incluye `compose.mysql.yml` y `mysql-init` con `mysql-init.sh`; Compras
consume la red externa `td-postgres` sin crear otro servidor. Los Compose de desarrollo permanecen separados.
Cada integrante incorpora esos archivos en sus ramas de funcionalidad siguiendo
los hitos de esta guía; aún debe configurar y comprobar el despliegue real en EC2.

### Estructura y contenido que deben quedar al finalizar

**El resultado final de cada repo parte de la exportación de SU aplicación y
debe incorporar el PostgreSQL compartido de test/prod y su base local de
desarrollo, según esta planificación.** La referencia
es la carpeta generada con `--app administration`, `inventory` o `purchases`,
utilizando el commit original registrado al principio de esta guía. No es una
copia completa del monorepo ni una estructura inventada durante la separación.

La carpeta de revisión y el repositorio final deben mostrar desde el inicio la
estructura independiente `client/` + `server/`. Si una exportación anterior
todavía genera `apps/backend` y `apps/frontend`, se considera obsoleta: se
actualiza el exportador y se regenera una carpeta vacía; no se incorpora esa
estructura para renombrarla mediante commits que aparenten desarrollo funcional.

| Archivo o conjunto original | Ubicación final en el repo del integrante |
| --- | --- |
| `apps/backend/<su-backend>/` | `server/`, conservando la estructura interna del servicio |
| `apps/frontend/<su-frontend>/` | `client/`, conservando la estructura interna de la aplicación web |
| `contracts/` | Misma ruta; contratos compatibles entre los tres |
| `environments/separated/<aplicación>/compose.yml` | `environments/deployment/compose.yml` |
| `compose.prod.yml`, `nginx.conf.template` y `edge-server.conf` de Administración | `environments/deployment/`, conservando sus nombres |
| `.env.test.example` y `.env.prod.example` de esa plantilla | `environments/deployment/`, conservando sus nombres |
| `Jenkinsfile.test` y `Jenkinsfile.prod` de esa plantilla | Raíz del repo nuevo |
| `environments/production/runtime/` | `environments/deployment/runtime/` para los scripts exportados |
| `tools/separated/deploy.mjs` | `tools/deploy.mjs` |
| `tools/separated/ci.yml` | `.github/workflows/ci.yml` |
| Herramientas de seeds y `tools/project.mjs` | Las mismas rutas exportadas bajo `tools/`, configuradas para `client/` y `server/` |
| Infraestructura de Kafka/Nginx | Solo Administración, en las rutas de su exportación |
| `environments/separated/<aplicación>/compose.development.yml` | `environments/development/compose.yml`, con contenedor y volumen locales propios |

La exportación incorpora el servicio compartido, su aprovisionamiento y red en
Administración. Compras conserva `postgres-purchases` únicamente en su Compose
de desarrollo, y usa `postgres-shared` en el de despliegue test/prod.

El exportador genera además `deployment.json`, los comandos del `package.json`
raíz y la adaptación de las rutas de API de Nginx para Administración (destinos
con DNS dinámico). `deployment.json` identifica `client` y `server` con esas rutas
raíz, y los Dockerfiles/Compose usan los mismos nombres. **Esas adaptaciones
generadas también forman parte del resultado esperado**; no reemplazarlas por
las versiones del monorepo que esperan otra estructura o un Gateway.

Cada integrante completa su README, URLs, dominios, responsables e IDs de sus
credenciales. Los secretos reales y datos de ejecución no tienen que coincidir
con ejemplos públicos ni se versionan. Cualquier cambio funcional adicional se
realiza mediante su rama y PR, y se documenta; cambios a rutas, contratos o
seeds compartidos deben coordinarse con los otros dos repositorios.

Antes de promover a `test`, comparar la estructura con la exportación de
referencia y confirmar que no falten migraciones, lockfiles, consumidores,
assets/PWA, Dockerfiles, Jenkinsfiles o archivos de configuración. Los hitos
describen cómo llegar progresivamente a ese resultado; no son permiso para
entregar versiones incompletas ni para copiar carpetas de otra aplicación.
Confirmar también que no exista `apps/` y que una búsqueda de
`apps/frontend|apps/backend` solo encuentre explicaciones de procedencia, nunca
rutas ejecutables.

## 3. Crear ramas y proteger el flujo

Crear cada repo en GitHub con su README inicial. Ese será el único commit de
`main`; después no se vuelve a subir ni fusionar nada en `main`.

```bash
git clone https://github.com/USUARIO/REPOSITORIO.git
cd REPOSITORIO
git switch -c develop main
git push -u origin develop
git switch -c test main
git push -u origin test
git switch -c prod main
git push -u origin prod
git switch develop
```

Flujo obligatorio: **`develop` → rama `feature/*` o `fix/*` → PR a `develop`
→ PR de `develop` a `test` → PR de `test` a `prod`**.

`develop` integra el trabajo: **no se desarrolla directamente sobre ella**.
Por cada funcionalidad importante o corrección, crear una rama desde `develop`
actualizada, trabajar y hacer commits en esa rama, y abrir su PR hacia `develop`.
Ejemplos: `feature/login-roles`, `feature/catalogo-productos`,
`feature/ordenes-compra`, `feature/pipelines-jenkins` o `fix/validacion-stock`.
Elegir el nombre que corresponda a un cambio real y acotado.

No hacer cambios directamente en `develop`, `test` o `prod`, no hacer squash de
toda la entrega y no borrar estas tres ramas al fusionar un PR. Proteger `main`
contra cambios y proteger `develop`/`test`/`prod` con PR y el check
`application-ci`; no activar bypass automático de checks.

### Incorporar una funcionalidad a develop

```bash
git switch develop
git pull --ff-only origin develop
git switch -c feature/login-roles

# Implementar el cambio, revisar git diff y comprobar solo lo necesario.
git add RUTA_DE_ARCHIVOS_DEL_CAMBIO
git commit -m "Implementar login y permisos"
git push -u origin feature/login-roles

gh pr create --base develop --head feature/login-roles --title "Integrar login y permisos" --body "Cambio real, alcance y validación realizada."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge

git switch develop
git pull --ff-only origin develop
```

Solo las ramas `feature/*` o `fix/*` ya fusionadas se pueden borrar. Para el
siguiente cambio, volver a crear otra rama desde `develop` actualizada. Si el
PR tiene conflictos, resolverlos en la rama de la funcionalidad y volver a
validar antes de fusionar; no hacer un commit de arreglo directo en `develop`.

### Preparar una entrega a test y prod

Después de integrar por PR las funcionalidades previstas para una entrega,
revisar que `develop` sea coherente y abrir **un PR de `develop` a `test`**.
No promover automáticamente cada funcionalidad aislada ni por haber transcurrido
cierta cantidad de días: promover cuando el conjunto esté listo para validarse.
Después de comprobar ese conjunto en test, abrir **un PR de `test` a `prod`**.
La sección 9 detalla esos dos PR y el orden de ejecución de Jenkins.

Como cada repositorio pertenece a una persona, esa persona puede fusionar su
propio PR después de que pasen los checks. GitHub no permite aprobar la propia
revisión como si fuera de otra persona; no exigir una revisión externa imposible
de cumplir si el docente ha autorizado el trabajo individual por repositorio.

## 4. Hitos para construir e integrar cada aplicación

En todos los hitos: crear una rama `feature/*` o `fix/*` desde `develop`, revisar
`git diff`, seleccionar archivos concretos con `git add RUTA`, crear commits del
cambio real y subir **esa rama**. Integrarla mediante PR a `develop` antes de
iniciar el siguiente cambio dependiente. La nomenclatura de commits es libre;
lo necesario es que el contenido corresponda al título.

| Hito | Administración | Inventario | Compras | Comprobación breve |
| --- | --- | --- | --- | --- |
| A. Alcance y procedencia | Documentar usuarios, roles y dueño de Kafka/proxy | Documentar productos, stock y auditoría | Documentar órdenes, estados, proveedores e históricos | README identifica origen, responsable y alcance |
| B. Servidor y persistencia | Incorporar Auth en `server/` con sus migraciones; aprovisionar `auth_db` y `purchases_db` con roles separados en test/prod | Incorporar Spring, Maven Wrapper y Flyway/MySQL en `server/` | Incorporar Django y sus migraciones en `server/` sobre `purchases_db`; contenedor PostgreSQL propio solo en desarrollo | Revisar aislamiento de usuarios, bases y ambientes |
| C. Seguridad y contratos | Login, refresh, CSRF, usuarios/asignaciones, bootstrap idempotente | JWT/rol, validaciones SKU/stock, errores de proyección | JWT/rol, propiedad de órdenes, idempotencia/versiones | Revisar un caso permitido y un rechazo por permisos |
| D. Comunicación | Publicador outbox de usuarios y tópicos Kafka | Proyección de usuarios y outbox de productos | Proyecciones de usuarios/productos y consumidores | Mismos contratos, issuer/audience y tópicos |
| E. Cliente | Incorporar en `client/` login, cuentas, usuarios y asignaciones | Incorporar en `client/` productos, correcciones de stock e indicadores | Incorporar en `client/` órdenes, líneas, transiciones y consulta histórica | Flujo principal usando su cliente web |
| F. PWA y estilo | Conservar su estilo y estado de conexión | Conservar diseño propio y PWA | Conservar diseño propio y PWA | Instalar; desconectar/reconectar sin fingir escrituras offline |
| G. Docker y ambientes | Compose `td-postgres` dueño del único `postgres-shared` (test y prod), red, volumen y aprovisionamiento por ambiente; Compose local de Auth; Kafka/Nginx/TLS | Compose `td-mysql` con el único MySQL (test y prod) y `mysql-init` por ambiente | Compose test/prod sin PostgreSQL, unido a la red compartida; Compose local con PostgreSQL propio; ambos consumidores | Validar los Compose de desarrollo, test y prod sin arrancar servicios |
| H. Seeds de test | Incorporar datos de usuarios y alcance administration | Incorporar catálogo y alcance inventory | Incorporar órdenes y alcance purchases | El seed solo muta su propio dominio |
| I. CI y Jenkins | Incorporar CI, dos Jenkinsfiles y guía de credenciales | Igual, usando IDs propios | Igual, usando IDs propios | Revisar que prod no invoque seeds |
| J. Entrega y evidencia | PR a test, validar equipo, PR a prod | Lo mismo con sus dependencias disponibles | Lo mismo después de semillas de Inventario | Conservar URLs/SHAs de PR, builds y capturas reales |

Los hitos no obligan a inventar una cronología del código importado. Si se
incorpora un servidor ya terminado, describirlo como importación/adaptación y
continuar con cambios reales de separación, configuración o validación.

Antes de confirmar un hito no ejecutar toda la plataforma por costumbre. Primero
validar sintaxis/configuración; compilar solo el componente modificado. Reservar
una prueba del recorrido completo para la entrega de test, en EC2. Docker build
se ejecuta secuencialmente, aprovechando caché, sin `--no-cache` ni borrado masivo.

### Funcionalidad coordinada: PostgreSQL compartido en test/prod

Administración incorpora estos cambios en `feature/postgres-compartido` y Compras en
`feature/conexion-postgres-administracion`, ambas desde sus respectivos
`develop`. Cada integrante abre su PR a `develop` y coordina las promociones.

Entregables de Administración:

1. Un servicio `postgres-shared`, un volumen persistente del servidor y la red
   `td-postgres`, en el proyecto aparte `td-postgres` común a test y prod. No
   crear un servidor por base lógica ni por ambiente.
2. Un trabajo idempotente de aprovisionamiento, por ejemplo `postgres-init`, que
   cree los roles y las dos bases de su ambiente cuando falten. Usa la credencial administrativa
   del servidor; las aplicaciones no la reciben. Los scripts de
   `/docker-entrypoint-initdb.d` solo corren con un volumen vacío, por lo que no
   bastan para incorporar una base nueva a un volumen existente.
3. El healthcheck del servidor comprueba una conexión administrativa a la base
   técnica `postgres`. Después, el trabajo de aprovisionamiento garantiza las
   bases/roles; finalmente `auth-init` migra exclusivamente `auth_db_<amb>` y crea el
   ADMIN cuando corresponda. No usar un healthcheck que dependa de una base
   todavía no aprovisionada.
4. El aprovisionamiento conserva roles y contraseñas existentes al repetirse.
   No borra bases, tablas o datos ni ejecuta `CREATE DATABASE` dentro de una
   transacción. Las contraseñas deben pasarse al cliente SQL como datos,
   sin construir SQL mediante concatenación sin escapar ni imprimirlas.

Entregables de Compras:

1. Retirar `postgres-purchases`, su volumen y el `depends_on` hacia ese servicio
   **solo del despliegue test/prod**. Mantener un PostgreSQL propio en el Compose
   de desarrollo local.
2. Conectar API, migraciones y ambos consumidores a la red PostgreSQL compartida,
   usando `DB_HOST=postgres-shared`, `DB_PORT=5432`,
   `DB_NAME=purchases_db_<amb>` y `DB_USER=purchases_user_<amb>`. Mantener sus propias migraciones Django.
3. Comprobar con reintentos acotados que su base admite conexión antes de migrar;
   si no está preparada, el pipeline debe fallar con un mensaje claro.
   `depends_on` no puede referenciar un servicio perteneciente a otro Compose.
   No sustituir la conexión fallida por otra base o ambiente.

Validación de esta funcionalidad en EC2: ambos servidores acceden a sus respectivas
bases, cada rol no puede conectarse a la otra base y Compras no crea contenedores
PostgreSQL en test/prod. En local, su contenedor sí debe crearse y funcionar sin
reutilizar el PostgreSQL de test/prod. La carga de seeds sigue haciéndose por API.

## 5. Redes Docker y aislamiento

El prefijo del ambiente es obligatorio y lo valida `tools/deploy.mjs`:

| Recurso | Test | Producción |
| --- | --- | --- |
| Proyecto Admin | `td-test-administration` | `td-prod-administration` |
| Proyecto Inventario | `td-test-inventory` | `td-prod-inventory` |
| Proyecto Compras | `td-test-purchases` | `td-prod-purchases` |
| Red compartida de acceso web | `td-test-web-access` | `td-prod-web-access` |
| Red compartida de Kafka | `td-test-kafka-events` | `td-prod-kafka-events` |
| Red de PostgreSQL | `td-postgres`, común | `td-postgres`, común |
| Servidor PostgreSQL | proyecto `td-postgres`, servicio `postgres-shared`, común | el mismo |
| Bases dentro de PostgreSQL | `auth_db_test` y `purchases_db_test` | `auth_db_prod` y `purchases_db_prod` |
| Red y servidor MySQL | `td-mysql`, proyecto `td-mysql`, servicio `mysql-inventory`, común | el mismo |
| Base dentro de MySQL | `inventory_db_test` | `inventory_db_prod` |
| Redes privadas | `administration-private`, `inventory-private`, `purchases-private`, con prefijo de proyecto Docker | Las mismas claves, bajo sus proyectos `td-prod-*` |
| Bases lógicas, usuarios, Kafka, volúmenes de Kafka y offsets | Propios de test | Propios de producción |

Administración **crea** las redes web y Kafka de su ambiente y la red común
`td-postgres`. Inventario y Compras consumen las redes web/Kafka como externas;
**solo Compras** consume además `td-postgres` como externa. Inventario crea la red
común `td-mysql`, que solo él usa. Ambas redes de datos se crean como internas
(`docker network create --internal`); los aliases `postgres-shared` y
`mysql-inventory` identifican a cada servidor dentro de ellas.

Cada repo conserva su red privada con `internal: true`. El PostgreSQL compartido
pertenece a la red de datos común;
Auth y los procesos de Compras se conectan a ella además de sus otras redes.
Ni los clientes ni Nginx ni los seed jobs acceden a la red PostgreSQL.
Los clientes y servidores que reciben HTTP usan la red web y los
productores/consumidores usan Kafka. No publicar puertos de APIs, clientes,
PostgreSQL, MySQL o Kafka en el host de EC2. Los puertos loopback para desarrollo
son una configuración local independiente.

No definir `container_name` compartidos entre ambientes ni nombres fijos de
volúmenes. No cambiar los aliases de servicios `auth`, `inventory`, `purchases`,
`kafka` y `frontend-*`: son los nombres DNS que usan los archivos exportados.
Los aliases `postgres-shared` y `mysql-inventory` son los mismos para test y
prod porque apuntan al mismo servidor; lo que cambia es la base y el usuario.
No utilizar la IP pública de EC2 como `DB_HOST` de los contenedores.
Nginx resuelve dinámicamente esos nombres, de modo que Administración puede
arrancar antes que los otros repositorios; una app aún apagada devuelve error
de proxy hasta que esté disponible, sin impedir las demás rutas.

## 6. Env-files y credenciales de Jenkins

Cada repositorio tiene dos ejemplos en `environments/deployment/`. Completar las
copias reales fuera de Git y subirlas como **Secret file**, no Secret text:

| Repositorio | Credencial test | Credencial prod |
| --- | --- | --- |
| Administración | `administration-test-env` | `administration-prod-env` |
| Inventario | `inventory-test-env` | `inventory-prod-env` |
| Compras | `purchases-test-env` | `purchases-prod-env` |

Los Jenkinsfiles ya declaran `ENV_FILE = credentials('ID-correspondiente')` y
`TARGET_ENV = 'test'` o `'prod'`. Jenkins entrega una ruta temporal; Node la pasa
a `docker compose --env-file`, sin copiar ni imprimir el archivo. Cada bloque
`environment` determina qué recibe el contenedor; las contraseñas no se envían
al cliente, a los argumentos de build ni a las imágenes.

Variables que debe coordinar el equipo:

| Variable | Regla |
| --- | --- |
| `DEPLOY_ENV` | `test` o `prod`, coincidente con el pipeline |
| `STACK_PREFIX` | `td-test` o `td-prod`, igual en los tres repos del ambiente |
| `JWT_SECRET` | Al menos 32 bytes; mismo valor en los tres de test, otro valor en los tres de prod |
| Issuer/audience | Se conservan los defaults comunes `techdistribution-auth` y `techdistribution-api` |
| `AUTH_NODE_ENV`, `DOCS_ENABLED`, `DJANGO_DEBUG` | Test: `development`, `true`, `true`; prod: `production`, `false`, `false` |
| Contraseñas de las bases | Distintas para Auth, Compras e Inventario y para cada ambiente; no regenerarlas después de crear volúmenes |
| `POSTGRES_ADMIN_PASSWORD` | Variable del env-file de Administración para servidor/aprovisionamiento; no se entrega a Auth ni a Compras. **Mismo valor en test y prod**, porque el servidor es único |
| `MYSQL_ROOT_PASSWORD` | Variable del env-file de Inventario para el servidor y `mysql-init`; no se entrega a la API. **Mismo valor en test y prod** |
| Nombres de base y usuario | No se configuran: salen de `DEPLOY_ENV` (`auth_db_test`, `purchases_user_prod`, `inventory_db_test`, etc.) |
| `AUTH_DB_PASSWORD` | Administración la usa al aprovisionar `auth_user_<amb>` y su servidor la usa con `auth_db_<amb>` |
| `PURCHASES_DB_PASSWORD` | Misma clave en el aprovisionamiento de Administración y en el env-file de Compras, dentro del mismo ambiente; distinta de la de Auth |
| `DB_HOST/DB_PORT` en test/prod | Los procesos de Auth y Compras reciben `postgres-shared:5432`; cada uno conserva su `DB_NAME` y `DB_USER` |
| `DB_HOST/DB_PORT` en desarrollo nativo | Auth usa `127.0.0.1:5432`; Compras usa `127.0.0.1:5433`, apuntando a su contenedor local |
| `BOOTSTRAP_ADMIN_EMAIL/PASSWORD` | Solo Administración: administrador de ese ambiente |
| `SEED_ADMIN_EMAIL/PASSWORD` | Solo test: copiar los valores del ADMIN de test en las tres credenciales |
| `SEED_ALLOW_INTERNAL` | `true` en test; `false` en prod |
| `IMAGE_PREFIX`, `IMAGE_TAG` | Imágenes del equipo; Jenkins asigna tag con ambiente y SHA del commit |
| `PUBLIC_HOST`, `PUBLIC_ORIGIN` | Dominio y origen HTTPS del ambiente, sin puerto: ambos entran por `443` |
| `TEST_PUBLIC_HOST` | Solo Administración prod: dominio de test que atiende el único Nginx |

Los tres env-files de un ambiente **no son idénticos**. Administración contiene
además las credenciales de aprovisionamiento del servidor compartido y la clave
de `purchases_user`, porque crea esa base y ese rol. **Solo el trabajo de
aprovisionamiento** recibe esas credenciales adicionales: el contenedor Auth
recibe únicamente su contraseña de aplicación. Compras recibe su propia clave,
nunca `POSTGRES_ADMIN_PASSWORD` ni `AUTH_DB_PASSWORD`.
Los ejemplos y `tools/deploy.mjs` ya exigen estas variables en el repo
correspondiente. Mantener las comillas simples de los ejemplos
para valores que contienen `$` o `#`; generar secretos de una línea. No versionar
el `.env` real ni compartirlo como archivo público o captura.

Las credenciales GitHub del checkout se configuran también en **Jenkins
Credentials** y se seleccionan en el SCM del job. Usar GitHub App o una credencial
de alcance limitado al repo; no insertar tokens en URLs del Jenkinsfile, `.env`
del cliente, comandos de `git remote` o capturas.

## 7. Seeds: orden, propiedad e idempotencia

Fuentes de verdad: `tools/seeds/data.mjs`, `run.mjs` y `deploy.mjs`. Conservar el
mismo dataset/versión en los tres repos. No extraer INSERT de una base ni usar
fixtures que creen proyecciones manualmente: se perderían eventos/outbox,
versiones, hashes y referencias entre bases.

El perfil `seed` es un contenedor Node temporal que llama a las APIs **por la
red privada de ese ambiente**, usando nombres DNS Docker. No necesita publicar
APIs en EC2. Sus escrituras siguen el mismo contrato que las del cliente.

Orden obligatorio de la primera carga:

1. **Administración test:** iniciar `postgres-shared` si aún no existe,
   aprovisionar `auth_db_test` y `purchases_db_test` con sus roles, migrar solo
   Auth y crear el ADMIN mediante `auth-init`. Aprovisionar `purchases_db_test` la
   deja vacía; sus tablas las creará
   Django desde el repo de Compras. Después el seed `administration` crea cuatro usuarios demo,
   incluyendo un inactivo, sus roles y asignaciones. Las cuentas nuevas generan
   eventos `auth.users.events` a través del outbox. Total inicial esperado:
   un ADMIN más cuatro usuarios de demostración.
2. **Inventario test:** arrancar el único MySQL si aún no existe, aprovisionar
   `inventory_db_test` con `mysql-init` y arrancar `server/` y su consumidor. El seed
   `inventory` inicia sesión en Auth y espera la proyección del usuario antes de
   crear ocho productos `DEMO-*`, incluido uno inactivo. Los IDs los genera su
   propia API; el outbox emite `inventory.products.events`.
3. **Compras test:** comprobar la conexión a `purchases_db_test` en el PostgreSQL ya
   creado por Administración, aplicar sus migraciones y arrancar API y ambos
   consumidores. No iniciar otro PostgreSQL. El seed
   `purchases` espera que los productos y usuarios estén proyectados, busca los
   productos por SKU en **su propia API de Compras** y usa los `productId`
   recibidos. Crea seis órdenes demo: borradores, enviadas y canceladas.

No hardcodear UUID entre bases. Los nombres de proveedor demo y claves de
idempotencia deterministas permiten reconocer órdenes ya creadas; SKU y email
reconocen productos/usuarios. Repetir seeds no debe duplicar ni restablecer stock
ya modificado por una prueba. No borrar offsets Kafka al redesplegar.

Todos los seeds verifican primero que Auth exponga su OpenAPI de desarrollo.
El wrapper exige `DEPLOY_ENV=test` y autorización explícita, y el pipeline de
producción carece de etapa seed. Los usuarios demo usan la contraseña de ejemplo
definida en `data.mjs`; nunca utilizarla como credencial real de producción.

**Producción:** solamente migraciones, catálogo técnico y bootstrap idempotente
del primer ADMIN en Auth. Las bases de Inventario/Compras reciben su proyección
por Kafka; no crean administradores independientes ni productos/órdenes demo.
El aprovisionamiento crea las dos bases y roles técnicos sin cargar datos de
negocio. En desarrollo local, los datos de Compras se guardan en su PostgreSQL
local y no se copian automáticamente a test ni a prod.
Si el ADMIN ya existe, el bootstrap no cambia su contraseña. Para alimentar
producción después de la entrega se usan los CRUD reales, con cuentas autorizadas.

Si una nueva base se conecta después de vencer la retención de Kafka, no basta
con reiniciar el seed. Utilizar los comandos de snapshot/replay documentados en
los servidores originales para reconstruir proyecciones, conservando los datos de
negocio y el orden de eventos. Evitar SQL directo como atajo.

## 8. HTTPS, DuckDNS y certificados compartidos

El responsable de Administración configura dos nombres DuckDNS apuntando a la
EC2: producción y test. Hay **un único Nginx**, en Administración prod
(`compose.prod.yml`, que `tools/deploy.mjs` agrega solo ahí), que publica
`80/443` y tiene un `server` por dominio con las mismas rutas. Llega a los
servicios de cada ambiente por la red Docker compartida `td-ingress`: cada API y
cliente de los tres repos se une a ella con un alias `td-prod-*` o `td-test-*`.
Test no tiene Nginx ni publica puertos; sus bases, secretos y redes privadas
siguen separados. Un cambio de Nginx llega a ambos ambientes al desplegar
Administración prod.

Antes del primer despliegue, con el puerto 80 libre, crear un certificado SAN
para ambos nombres. Ejemplo para ejecutar manualmente en EC2, sustituyendo los
dominios y el correo:

```bash
sudo mkdir -p /opt/techdistribution/certbot/conf /opt/techdistribution/certbot/www
docker run --rm -p 80:80 \
  -v /opt/techdistribution/certbot/conf:/etc/letsencrypt \
  certbot/certbot:latest certonly --standalone --cert-name plataforma \
  -d inventario-equipo.duckdns.org -d test-inventario-equipo.duckdns.org \
  --email CORREO_REAL --agree-tos --no-eff-email
```

No ejecutar ese comando cuando otro Nginx ya ocupa 80. Para renovar después,
`compose.prod.yml` de Administración incluye Certbot, que
comprueba renovaciones cada 12 horas mediante webroot. El Nginx de prod sirve
`/.well-known/acme-challenge/` por HTTP y recarga su configuración cada seis
horas para abrir los certificados renovados. Ambos dominios deben seguir
resolviendo a esa EC2 y el puerto 80 debe ser accesible para el desafío.

Las rutas de `TLS_CONFIG_DIR` y `TLS_WEBROOT_DIR` son absolutas y persistentes en
el host; no son archivos temporales de Jenkins. Solo el env-file de
Administración prod las usa: el único Nginx sirve el certificado, que cubre los
dos dominios. El Nginx exportado usa
master root y workers nginx para poder leer la clave privada de Certbot sin
publicarla ni cambiar su contenido. No exponer esos archivos como artefactos.

Con Administración prod desplegada, test se abre como producción, sin puerto:
`https://test-inventario-equipo.duckdns.org/front-2/`. Si Administración prod aún
no existe, el dominio de test no responde; comprobar sus servicios desde EC2 por
la red `td-ingress`:

```bash
docker run --rm --network td-ingress curlimages/curl:latest \
  -sS -o /dev/null -w '%{http_code}\n' http://td-test-frontend-inventory:8080/front-2/
```

El criterio de puertos permite 8080 para Jenkins, 80/443 y menciona 3306. Esto
no obliga a publicar MySQL: este diseño mantiene todas las bases privadas.
Conservar SSH restringido para administración y los accesos a Jenkins que el
laboratorio requiera. No abrir rangos completos ni puertos 3001/8000/8081/517x.

## 9. Configurar los seis jobs y realizar la promoción

Preparación externa a los repositorios, a cargo del responsable de EC2:

1. Nodo Linux predeterminado de Jenkins (`Built-In Node`), con Git, Node 24 y
   Docker Compose v2, ejecutándose en la EC2 de destino. Los Jenkinsfiles usan
   `agent any`, por lo que no requieren una etiqueta personalizada. Jenkins debe
   tener permiso para ejecutar Docker. Configurar **un ejecutor** si los recursos
   son limitados, para evitar builds simultáneos entre los seis jobs.
   No se instala Jenkins dentro de cada app.
2. Seis credenciales Secret file de la tabla anterior y credenciales GitHub para
   checkout. Definir los certificados y las carpetas persistentes.
3. Dos jobs **Pipeline from SCM** por repo: rama `*/test`, Script Path
   `Jenkinsfile.test`; y rama `*/prod`, Script Path `Jenkinsfile.prod`.
4. Activar el webhook/trigger GitHub del job y comprobar una entrega firmada.
   No configurar estos pipelines de despliegue para ejecutar código de PRs o
   forks con credenciales. Los PR se validan con GitHub Actions.
5. Conservar workspace estable para cada job: Compose monta scripts/configuración
   desde esa ruta. No ejecutar `cleanWs()` ni borrarla después del despliegue.

Ambos pipelines hacen: identificar SHA, validar configuración sin imprimirla,
construir una imagen a la vez, desplegar con healthchecks y registrar estado.
Solo test ejecuta el seed de su dominio. El tag identifica ambiente y SHA;
esta plantilla reconstruye por ambiente y no pretende implementar todavía un
registry con promoción por digest.

Primera entrega de test, respetando dependencias:

```bash
# En CADA repositorio, después de subir los cambios reales a develop:
gh pr create --base test --head develop --title "Integrar aplicación en test" --body "Alcance, cambios y validación realizada."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge
```

Jenkins recibe el push a test. Ejecutar primero el job de Administración,
que debe esperar el aprovisionamiento de ambas bases antes de finalizar;
después Inventario y finalmente Compras. El job de Compras verifica la red
`td-postgres` además de las redes web/Kafka y la conexión a
`purchases_db_<amb>` antes de migrar. Si los webhooks disparan los otros
antes de que existan sus dependencias, deben fallar y repetirse después de
completarlas; no sembrar SQL ni apuntar temporalmente a prod para hacerlos pasar.

Después de validar las tres apps en test, en cada repo:

```bash
gh pr create --base prod --head test --title "Promover aplicación a producción" --body "SHA probado, resultado y consideraciones de despliegue."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge
```

La promoción también se despliega en orden Administración → Inventario → Compras.
El servidor y el volumen de PostgreSQL pertenecen al proyecto `td-postgres` que
despliega Administración, y los de MySQL al proyecto `td-mysql` que despliega
Inventario; desplegar, reconstruir o detener cualquier aplicación no debe
recrearlos, borrarlos ni restablecer sus contraseñas. Los scripts comprueban las
redes necesarias y las migraciones reintentan conexiones fallidas de forma
acotada. Lo único común entre test y prod son esos dos servidores (y el Nginx de
la entrada); bases, usuarios, Kafka y redes de aplicación son de cada ambiente.
No usar `--delete-branch` sobre estas ramas. No fusionar `prod` hacia `main`.
Ante un arreglo, crear `fix/*` desde `develop`, implementar y verificar, PR a
`develop`, PR de `develop` a `test` y PR de `test` a `prod`.

No levantar test y prod completos simultáneamente en una EC2 sin memoria
suficiente: se duplican Kafka y procesos, y las bases de los dos ambientes
comparten la memoria de un solo servidor. Para liberar recursos, detener test en
orden Compras → Inventario → Administración; `down` no detiene `td-postgres` ni
`td-mysql`, porque prod los sigue usando.
Los comandos son `TARGET_ENV=test ENV_FILE=/RUTA/ENV node tools/deploy.mjs down`
desde cada repo (sintaxis Bash). Nunca añadir `--volumes` sobre datos a conservar.

## 10. Evidencia y aceptación por integrante

| Criterio de la entrega | Qué debe mostrar el integrante |
| --- | --- |
| Objetivo, módulos y datos | README propio y demostración del flujo principal de su app |
| Cliente/servidor/base propios | `client/` y `server/` en la raíz, sin `apps/`; código propio por dominio y base lógica propia; PostgreSQL compartido solo en test/prod, contenedor local propio por aplicación |
| Propiedad de las bases | Administración crea el único PostgreSQL y sus dos bases por ambiente; Inventario crea el único MySQL; Compras consume solo `purchases_db_<amb>`; usuarios separados por base y ambiente |
| Login, roles, validación y seguridad | Acceso autorizado, rechazo de permiso y entrada inválida; sin contraseñas en capturas |
| Administrador y catálogos | Cuenta ADMIN inicial y CRUD del dominio; roles operativos diferenciados |
| Tres apps en EC2 con Docker | Contenedores de los tres proyectos; procesos internos sin puertos publicados |
| Un acceso HTTPS compartido | Dominio DuckDNS, certificado válido y las tres rutas de cliente |
| Renovación SSL | Certbot/webroot configurados y recarga del proxy documentada |
| Dos pipelines por repo | Jobs test/prod, credenciales seleccionadas y resultado real de cada build |
| CI y flujo DevOps | Check `application-ci`, PR feature/fix→develop, PR develop→test y PR test→prod con SHAs verificables |
| Historial de desarrollo | Commits de cambios reales, procedencia y explicación de cada hito |
| Test con datos | 5 cuentas iniciales en Auth, 8 productos, 6 órdenes y proyecciones coherentes |
| Prod sin demostración | ADMIN inicial y catálogos técnicos; sin usuarios operativos ni productos/órdenes demo |
| PWA y offline | Instalación, indicador solo al desconectarse y aviso breve al recuperar conexión |

Las capturas no sustituyen probar guardar/consultar datos. Las PWA informan el
estado de conexión; no prometen CRUD offline ni sincronización de escrituras
que no están implementadas. HTTPS y manifest válidos son necesarios para la
instalación real en dispositivos compatibles.

Conservar en el README propio los enlaces de los PR, SHA de entrega, URLs de CI,
builds Jenkins, dominio y pruebas realizadas. No afirmar que una prueba se
ejecutó si solo se validó el Compose. Confirmar con el docente que la separación
del proyecto actual cumple el requisito de no reciclar proyectos de entregas pasadas.

## 11. Límites y recuperación

No borrar bases ni tópicos para resolver un fallo de autenticación: primero
revisar JWT compartido, asignaciones del usuario, outbox, consumidores y ambiente.
No cambiar contraseñas en el env esperando que PostgreSQL/MySQL modifiquen las
ya persistidas. Las migraciones se ejecutan antes del servidor correspondiente.

Una caída del PostgreSQL compartido afecta a Auth y Compras de **los dos
ambientes**; una del MySQL, a Inventario de ambos. El volumen de PostgreSQL se
administra y respalda desde Administración y el de MySQL desde Inventario; cada
volumen guarda test y prod, así que nunca se ejecuta `down --volumes` sobre
`td-postgres` ni `td-mysql`. Las restauraciones de `auth_db_<amb>` y
`purchases_db_<amb>` deben coordinarse con los dueños de sus migraciones.
Si ya había dos servidores con datos, respaldar ambas bases y restaurarlas con
sus roles en el servidor compartido antes de cambiar las conexiones. Conservar
IDs, versiones y referencias de eventos; no sustituir esa migración por seeds
ni borrar los volúmenes anteriores hasta verificar el resultado.

Un rollback de imagen no revierte automáticamente una migración. Respaldar y
probar restauración antes de cambios incompatibles. Esta entrega usa un solo
host y un broker por ambiente; no ofrece alta disponibilidad. Las plantillas
se validan localmente sin desplegar la EC2: la verificación final de DNS, HTTPS,
webhooks, permisos de Jenkins y comportamiento real pertenece a esa instalación.

## 12. Comprobaciones realizadas en la rama original

Los Compose y herramientas ya reflejan PostgreSQL compartido. Las comprobaciones
de esta rama se registran por alcance; validar sintaxis o aprovisionamiento no
equivale a haber desplegado las tres aplicaciones en EC2.

- Ocho pruebas ligeras de herramientas: configuración, rechazo de producción y
  seeds por dominio contra APIs simuladas, incluida repetición sin duplicados.
- Validación de los Compose originales sin Gateway, sin iniciar servicios.
- Exportación de los tres repositorios a carpetas de revisión ignoradas por Git.
- Validación de las seis configuraciones exportadas (tres aplicaciones por dos
  ambientes), también a través del comando que invocan los Jenkinsfiles.
- Comprobación de las seis referencias de credenciales y del rechazo de seeds
  de producción en las tres aplicaciones.

Para el modelo de PostgreSQL compartido se verificaron además:

- Dos pruebas ligeras de preparación/validación del env de producción con la
  nueva credencial administrativa.
- Tres exportaciones nuevas y once configuraciones Compose: seis despliegues
  test/prod, tres desarrollos locales y los dos Compose integrados del original.
- Un PostgreSQL temporal aislado, sin red ni puertos publicados y limitado a
  256 MiB: creación de ambas bases, permisos separados, uso de `pgcrypto`,
  contraseñas con caracteres especiales y repetición del aprovisionamiento sin
  borrar datos ni cambiar contraseñas. La autenticación TCP utilizó SCRAM.
- Conservación del comentario existente del integrante y del Compose de
  desarrollo original. La prueba temporal se eliminó al terminar.

Para el servidor único de bases (test y prod en un mismo PostgreSQL y un mismo
MySQL) se verificaron con `postgres:15-alpine` y `mysql:8.0` temporales:
aprovisionamiento de ambos ambientes en el mismo servidor, repetición sin cambios,
contraseñas con `/`, `'` y `\`, rechazo de conexiones entre ambientes y entre
servicios, rechazo de una contraseña cambiada, recreación del contenedor sin
pérdida de datos, `--no-recreate` sin tocar el contenedor existente, los valores
por defecto del Compose integrado y las seis configuraciones exportadas.

Las comprobaciones iniciales anteriores no iniciaron bases, Kafka o navegadores
ni ejecutaron jobs de Jenkins. La validación puntual del PostgreSQL compartido
se documenta por separado y no sustituye el arranque de las aplicaciones.
Falta verificar en EC2 el
arranque real, `nginx -t`, los certificados, la renovación, webhooks y el recorrido
completo. Conservar esa distinción al presentar la evidencia de cada integrante.
