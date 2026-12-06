# Plan de separación: Administración, Inventario y Compras

**Completar antes de copiar código. Cada integrante conserva una copia de esta guía en su repositorio.**

| Dato | Valor que debe escribir el integrante |
| --- | --- |
| Responsable y aplicación | `[NOMBRE] — [administration / inventory / purchases]` |
| Ruta absoluta del repositorio original en SU computadora | `[POR EJEMPLO: D:\Git\plataforma-inventario-compras]` |
| Rama original que debe consultar | `experiment/split-apps-without-gateway` |
| Commit original utilizado | `[RESULTADO DE git rev-parse HEAD EN EL ORIGINAL]` |
| Ruta absoluta de SU repositorio nuevo | `[POR EJEMPLO: D:\Git\inventario-equipo]` |
| URL de SU repositorio GitHub | `[https://github.com/USUARIO/REPOSITORIO]` |
| Carpeta temporal de revisión/exportación | `[CARPETA VACÍA, DISTINTA DEL REPOSITORIO NUEVO]` |
| Dominio de producción / dominio de test | `[DOMINIO.duckdns.org] / [TEST-DOMINIO.duckdns.org]` |
| Job Jenkins test / job Jenkins prod | `[APLICACION-test] / [APLICACION-prod]` |

La rama original es un experimento desechable: **no se fusionará con `develop`**.
Se elimina únicamente después de que los tres repositorios estén completos y
se conserve una referencia del origen. Esta guía describe la separación y
adaptación de código existente del equipo; no debe presentarse como código
escrito desde cero en cada repositorio.

El periodo mencionado para la entrega es del **1 al 6 de diciembre de 2026**.
Al registrar los commits utilizas como ejemplo "GIT_COMMITTER_DATE="2026-12-06 07:50:00" para ir modificando las fecha del commit e ir simulando un desarrollo natural, en orden y con los limites de las fechas anteriormente propuestos. El historial debe mostrar cambios revisables y su procedencia.

## 1. Resultado y responsabilidad de cada repositorio

| Repositorio | Frontend original | Backend original | Base propia | Infraestructura adicional |
| --- | --- | --- | --- | --- |
| Administración, responsable del equipo | `apps/frontend/admin-console` | `apps/backend/auth-service` | PostgreSQL Auth | Kafka, creación de tópicos, Nginx de entrada y Certbot |
| Inventario | `apps/frontend/inventory-app` | `apps/backend/inventory-service` | MySQL Inventario | Consumidor de usuarios y publicador de productos dentro de su backend |
| Compras | `apps/frontend/purchases-app` | `apps/backend/purchases-service` | PostgreSQL Compras | Dos procesos del mismo backend: consumidores de usuarios y productos |

Los consumidores de Compras son contenedores adicionales de la **misma imagen
backend**, no otras aplicaciones ni otras bases. Cada frontend usa un Nginx
pequeño dentro de su imagen para servir archivos estáticos; el proxy HTTPS
compartido pertenece exclusivamente al repositorio de Administración.

No copiar `apps/backend/api-gateway`. Los tres backends ya validan JWT, roles,
datos de entrada y permisos locales. El navegador conserva estas rutas:

```mermaid
flowchart LR
    Browser[Navegador HTTPS] --> Proxy[Nginx de Administración]
    Proxy --> AdminUI[Frontend Administración]
    Proxy --> InventoryUI[Frontend Inventario]
    Proxy --> PurchasesUI[Frontend Compras]
    Proxy --> Auth[Backend Auth]
    Proxy --> Inventory[Backend Inventario]
    Proxy --> Purchases[Backend Compras]
    Auth --> AuthDB[(PostgreSQL Auth)]
    Inventory --> InventoryDB[(MySQL Inventario)]
    Purchases --> PurchasesDB[(PostgreSQL Compras)]
    Auth --> Kafka
    Kafka --> Inventory
    Inventory --> Kafka
    Kafka --> Purchases
```

| Ruta | Destino directo desde Nginx | Responsable |
| --- | --- | --- |
| `/` | `frontend-admin:8080` | Administración |
| `/inventario/` | `frontend-inventory:8080` | Inventario |
| `/compras/` | `frontend-purchases:8080` | Compras |
| `/api/auth/` | `auth:3001` | Administración |
| `/api/inventory/` | `inventory:8081` | Inventario |
| `/api/purchases/` | `purchases:8000` | Compras |

No recortar el prefijo `/api/...`: los controladores ya lo incluyen. El
`Authorization`, las cookies de refresh/CSRF y `Idempotency-Key` deben llegar al
backend. Nginx sustituye las cabeceras de proxy y limita las rutas de sesión.
Todos los accesos públicos usan el mismo origen HTTPS, por lo que no hay que
añadir CORS abierto ni direcciones privadas Docker en el JavaScript del navegador.

La autenticación es **centralizada**, aunque los repositorios sean separados.
Inventario y Compras requieren Auth para iniciar sesión y Kafka para recibir
usuarios. Cada dominio valida el token sin hacer una consulta HTTP por petición
a Auth. No crear copias independientes de usuarios, contraseñas o tokens en las
bases de dominio; las proyecciones no contienen contraseñas.

Roles existentes: `ADMIN`, `INVENTORY_MANAGER` y `PURCHASES_AGENT`. El rol `ADMIN`
cumple el papel del administrador principal; no inventar un rol `SUPERADMIN`
que el backend no reconoce. Cada frontend ofrece login, cuenta/cambio de
contraseña y las operaciones autorizadas para su sistema.

La consola administrativa conserva módulos históricos de consulta de los otros
dominios. Si se exige una interfaz exclusivamente administrativa, retirar esos
accesos/paneles en un cambio propio del repositorio de Administración, conservando
usuarios, asignaciones y cuenta. No copiar los backends de los otros integrantes.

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

La salida mantiene las rutas originales para no romper Docker, imports y
contratos. Los archivos exportados se deben **revisar e incorporar por hitos**
al repositorio nuevo. No copiar todo en cada commit ni crear commits vacíos para
aparentar progreso. Cada integrante debe entender y poder explicar lo que incorpora.

```text
apps/backend/<solo-su-backend>/
apps/frontend/<solo-su-frontend>/
contracts/                         # contratos comunes, misma versión en los tres
environments/deployment/
  compose.yml                      # un Compose; ambiente definido por su env-file
  .env.test.example
  .env.prod.example
  runtime/                         # scripts de migración/bootstrap
infrastructure/                    # Kafka y proxy: únicamente Administración
tools/
  deploy.mjs
  project.mjs
  seeds/{data,run,deploy}.mjs
deployment.json                    # identifica aplicación y sus carpetas
package.json                       # comandos de despliegue, sin deps de otro sistema
Jenkinsfile.test
Jenkinsfile.prod
.github/workflows/ci.yml
README.md
```

No hay `package-lock.json` raíz porque esas herramientas solo utilizan Node
estándar. Sí conservar el lockfile de cada frontend y de Auth, el Maven Wrapper,
las migraciones y los requirements de Python de sus respectivos backends.

### Estructura y contenido que deben quedar al finalizar

**El resultado final de cada repo debe corresponder a la exportación de SU
aplicación desde esta rama y al alcance de esta planificación.** La referencia
es la carpeta generada con `--app administration`, `inventory` o `purchases`,
utilizando el commit original registrado al principio de esta guía. No es una
copia completa del monorepo ni una estructura inventada durante la separación.

| Archivo o conjunto original | Ubicación final en el repo del integrante |
| --- | --- |
| `apps/backend/<su-backend>/` | Misma ruta y estructura interna |
| `apps/frontend/<su-frontend>/` | Misma ruta y estructura interna |
| `contracts/` | Misma ruta; contratos compatibles entre los tres |
| `environments/separated/<aplicación>/compose.yml` | `environments/deployment/compose.yml` |
| `.env.test.example` y `.env.prod.example` de esa plantilla | `environments/deployment/`, conservando sus nombres |
| `Jenkinsfile.test` y `Jenkinsfile.prod` de esa plantilla | Raíz del repo nuevo |
| `environments/production/runtime/` | `environments/deployment/runtime/` para los scripts exportados |
| `tools/separated/deploy.mjs` | `tools/deploy.mjs` |
| `tools/separated/ci.yml` | `.github/workflows/ci.yml` |
| Herramientas de seeds y `tools/project.mjs` | Las mismas rutas exportadas bajo `tools/` |
| Infraestructura de Kafka/Nginx | Solo Administración, en las rutas de su exportación |

El exportador genera además `deployment.json`, los comandos del `package.json`
raíz y la adaptación de Nginx para Administración (DNS dinámico y certificados
de Certbot). **Esas adaptaciones generadas también forman parte del resultado
esperado**; no reemplazarlas por las versiones del monorepo que esperan otra
estructura o un Gateway.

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
| B. Backend y persistencia | Incorporar Auth y sus migraciones PostgreSQL | Incorporar Spring, Maven Wrapper y Flyway/MySQL | Incorporar Django, requirements y migraciones PostgreSQL | Revisar configuración y compilación de su backend |
| C. Seguridad y contratos | Login, refresh, CSRF, usuarios/asignaciones, bootstrap idempotente | JWT/rol, validaciones SKU/stock, errores de proyección | JWT/rol, propiedad de órdenes, idempotencia/versiones | Revisar un caso permitido y un rechazo por permisos |
| D. Comunicación | Publicador outbox de usuarios y tópicos Kafka | Proyección de usuarios y outbox de productos | Proyecciones de usuarios/productos y consumidores | Mismos contratos, issuer/audience y tópicos |
| E. Interfaz | Login, cuentas, usuarios y asignaciones | Productos, correcciones de stock e indicadores | Órdenes, líneas, transiciones y consulta histórica | Flujo principal usando su frontend |
| F. PWA y estilo | Conservar su estilo y estado de conexión | Conservar diseño propio y PWA | Conservar diseño propio y PWA | Instalar; desconectar/reconectar sin fingir escrituras offline |
| G. Docker y ambientes | Incorporar Compose propio, redes comunes, Kafka, Nginx y certificados | Incorporar solo su Compose y redes de dominio | Incorporar su Compose y ambos consumidores | `docker compose config --quiet` con ambos ejemplos |
| H. Seeds de test | Incorporar datos de usuarios y alcance administration | Incorporar catálogo y alcance inventory | Incorporar órdenes y alcance purchases | El seed solo muta su propio dominio |
| I. CI y Jenkins | Incorporar CI, dos Jenkinsfiles y guía de credenciales | Igual, usando IDs propios | Igual, usando IDs propios | Revisar que prod no invoque seeds |
| J. Entrega y evidencia | PR a test, validar equipo, PR a prod | Lo mismo con sus dependencias disponibles | Lo mismo después de semillas de Inventario | Conservar URLs/SHAs de PR, builds y capturas reales |

Los hitos no obligan a inventar una cronología del código importado. Si se
incorpora un backend ya terminado, describirlo como importación/adaptación y
continuar con cambios reales de separación, configuración o validación.

Antes de confirmar un hito no ejecutar toda la plataforma por costumbre. Primero
validar sintaxis/configuración; compilar solo el componente modificado. Reservar
una prueba del recorrido completo para la entrega de test, en EC2. Docker build
se ejecuta secuencialmente, aprovechando caché, sin `--no-cache` ni borrado masivo.

## 5. Redes Docker y aislamiento

El prefijo del ambiente es obligatorio y lo valida `tools/deploy.mjs`:

| Recurso | Test | Producción |
| --- | --- | --- |
| Proyecto Admin | `td-test-administration` | `td-prod-administration` |
| Proyecto Inventario | `td-test-inventory` | `td-prod-inventory` |
| Proyecto Compras | `td-test-purchases` | `td-prod-purchases` |
| Red compartida de acceso web | `td-test-web-access` | `td-prod-web-access` |
| Red compartida de Kafka | `td-test-kafka-events` | `td-prod-kafka-events` |
| Redes privadas | `administration-private`, `inventory-private`, `purchases-private`, con prefijo de proyecto Docker | Las mismas claves, bajo sus proyectos `td-prod-*` |
| Bases, Kafka, volúmenes y offsets | Propios de test | Propios de producción |

Administración **crea** las dos redes compartidas de su ambiente. Los otros
repositorios las declaran `external: true`, con exactamente el mismo nombre.
Cada repo crea además su red privada con `internal: true`; su base se conecta
solo a esa red. Los frontends y backends que reciben HTTP se conectan a la red
web, y los productores/consumidores a la de Kafka. No publicar puertos de APIs,
frontends, PostgreSQL, MySQL o Kafka en el host.

No definir `container_name` compartidos entre ambientes ni nombres fijos de
volúmenes. No cambiar los aliases de servicios `auth`, `inventory`, `purchases`,
`kafka` y `frontend-*`: son los nombres DNS que usan los archivos exportados.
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
al frontend, a los argumentos de build ni a las imágenes.

Variables que debe coordinar el equipo:

| Variable | Regla |
| --- | --- |
| `DEPLOY_ENV` | `test` o `prod`, coincidente con el pipeline |
| `STACK_PREFIX` | `td-test` o `td-prod`, igual en los tres repos del ambiente |
| `JWT_SECRET` | Al menos 32 bytes; mismo valor en los tres de test, otro valor en los tres de prod |
| Issuer/audience | Se conservan los defaults comunes `techdistribution-auth` y `techdistribution-api` |
| `AUTH_NODE_ENV`, `DOCS_ENABLED`, `DJANGO_DEBUG` | Test: `development`, `true`, `true`; prod: `production`, `false`, `false` |
| Contraseñas de las bases | Propias de cada repo/ambiente; no regenerarlas después de crear volúmenes |
| `BOOTSTRAP_ADMIN_EMAIL/PASSWORD` | Solo Administración: administrador de ese ambiente |
| `SEED_ADMIN_EMAIL/PASSWORD` | Solo test: copiar los valores del ADMIN de test en las tres credenciales |
| `SEED_ALLOW_INTERNAL` | `true` en test; `false` en prod |
| `IMAGE_PREFIX`, `IMAGE_TAG` | Imágenes del equipo; Jenkins asigna tag con ambiente y SHA del commit |
| `PUBLIC_HOST`, `PUBLIC_ORIGIN` | Dominio y origen HTTPS del ambiente; test incluye el puerto `18443` |

Los tres env-files de un ambiente **no son idénticos**. Cada uno incluye solo sus
contraseñas y variables necesarias. Mantener las comillas simples de los ejemplos
para valores que contienen `$` o `#`; generar secretos de una línea. No versionar
el `.env` real ni compartirlo como archivo público o captura.

Las credenciales GitHub del checkout se configuran también en **Jenkins
Credentials** y se seleccionan en el SCM del job. Usar GitHub App o una credencial
de alcance limitado al repo; no insertar tokens en URLs del Jenkinsfile, `.env`
del frontend, comandos de `git remote` o capturas.

## 7. Seeds: orden, propiedad e idempotencia

Fuentes de verdad: `tools/seeds/data.mjs`, `run.mjs` y `deploy.mjs`. Conservar el
mismo dataset/versión en los tres repos. No extraer INSERT de una base ni usar
fixtures que creen proyecciones manualmente: se perderían eventos/outbox,
versiones, hashes y referencias entre bases.

El perfil `seed` es un contenedor Node temporal que llama a las APIs **por la
red privada de ese ambiente**, usando nombres DNS Docker. No necesita publicar
APIs en EC2. Sus escrituras siguen el mismo contrato que las del frontend.

Orden obligatorio de la primera carga:

1. **Administración test:** migrar PostgreSQL y crear el ADMIN mediante
   `auth-init`. Después el seed `administration` crea cuatro usuarios demo,
   incluyendo un inactivo, sus roles y asignaciones. Las cuentas nuevas generan
   eventos `auth.users.events` a través del outbox. Total inicial esperado:
   un ADMIN más cuatro usuarios de demostración.
2. **Inventario test:** arrancar MySQL/backend y su consumidor. El seed
   `inventory` inicia sesión en Auth y espera la proyección del usuario antes de
   crear ocho productos `DEMO-*`, incluido uno inactivo. Los IDs los genera su
   propia API; el outbox emite `inventory.products.events`.
3. **Compras test:** arrancar PostgreSQL, API y los dos consumidores. El seed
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
Si el ADMIN ya existe, el bootstrap no cambia su contraseña. Para alimentar
producción después de la entrega se usan los CRUD reales, con cuentas autorizadas.

Si una nueva base se conecta después de vencer la retención de Kafka, no basta
con reiniciar el seed. Utilizar los comandos de snapshot/replay documentados en
los backends originales para reconstruir proyecciones, conservando los datos de
negocio y el orden de eventos. Evitar SQL directo como atajo.

## 8. HTTPS, DuckDNS y certificados compartidos

El responsable de Administración configura dos nombres DuckDNS apuntando a la
EC2: producción y test. El proxy de producción publica `80/443`. El de test
publica **solo en loopback** `18080/18443`; no abrir esos puertos en el security
group. Así los dos ambientes tienen certificados, bases y redes separados sin
competir por `80/443`.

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
el Compose de Administración prod inicia el perfil `certificates`: Certbot
comprueba renovaciones cada 12 horas mediante webroot. El Nginx de prod sirve
`/.well-known/acme-challenge/` por HTTP y recarga su configuración cada seis
horas para abrir los certificados renovados. Ambos dominios deben seguir
resolviendo a esa EC2 y el puerto 80 debe ser accesible para el desafío.

Las rutas de `TLS_CONFIG_DIR` y `TLS_WEBROOT_DIR` son absolutas y persistentes en
el host; no son archivos temporales de Jenkins. Ambos ambientes pueden montar
la misma carpeta de certificados: el certificado cubre los dos dominios, pero
sus datos y secretos de aplicación siguen separados. El Nginx exportado usa
master root y workers nginx para poder leer la clave privada de Certbot sin
publicarla ni cambiar su contenido. No exponer esos archivos como artefactos.

Para comprobar HTTPS de test desde EC2 sin abrir puertos externos:

```bash
curl --resolve test-inventario-equipo.duckdns.org:18443:127.0.0.1 \
  https://test-inventario-equipo.duckdns.org:18443/inventario/
```

Para verlo en navegador: túnel SSH `-L 18443:127.0.0.1:18443` y resolución local
del dominio de test a `127.0.0.1` mientras se usa el túnel. Abrir
`https://test-inventario-equipo.duckdns.org:18443/`. El nombre debe coincidir con
el certificado; no deshabilitar la verificación TLS para la entrega.

El criterio de puertos permite 8080 para Jenkins, 80/443 y menciona 3306. Esto
no obliga a publicar MySQL: este diseño mantiene todas las bases privadas.
Conservar SSH restringido para administración y los accesos a Jenkins que el
laboratorio requiera. No abrir rangos completos ni puertos 3001/8000/8081/517x.

## 9. Configurar los seis jobs y realizar la promoción

Preparación externa a los repositorios, a cargo del responsable de EC2:

1. Agente Linux etiquetado **`techdistribution-deploy`**, con Git, Node 24 y
   Docker Compose v2, apuntando al daemon de la EC2 de destino. Jenkins debe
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
después Inventario y finalmente Compras. Si los webhooks disparan los otros
antes de que existan sus dependencias, deben fallar y repetirse después de
completarlas; no sembrar SQL ni apuntar temporalmente a prod para hacerlos pasar.

Después de validar las tres apps en test, en cada repo:

```bash
gh pr create --base prod --head test --title "Promover aplicación a producción" --body "SHA probado, resultado y consideraciones de despliegue."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge
```

La promoción también se despliega en orden Administración → Inventario → Compras.
No usar `--delete-branch` sobre estas ramas. No fusionar `prod` hacia `main`.
Ante un arreglo, crear `fix/*` desde `develop`, implementar y verificar, PR a
`develop`, PR de `develop` a `test` y PR de `test` a `prod`.

No levantar test y prod completos simultáneamente en una EC2 sin memoria
suficiente: se duplican bases, Kafka y procesos. Para liberar recursos, detener
test en orden Compras → Inventario → Administración, conservando sus volúmenes.
Los comandos son `TARGET_ENV=test ENV_FILE=/RUTA/ENV node tools/deploy.mjs down`
desde cada repo (sintaxis Bash). Nunca añadir `--volumes` sobre datos a conservar.

## 10. Evidencia y aceptación por integrante

| Criterio de la entrega | Qué debe mostrar el integrante |
| --- | --- |
| Objetivo, módulos y datos | README propio y demostración del flujo principal de su app |
| Frontend/backend/base propios | Su árbol del repo, Dockerfiles y Compose sin código de los otros dominios |
| Login, roles, validación y seguridad | Acceso autorizado, rechazo de permiso y entrada inválida; sin contraseñas en capturas |
| Administrador y catálogos | Cuenta ADMIN inicial y CRUD del dominio; roles operativos diferenciados |
| Tres apps en EC2 con Docker | Contenedores de los tres proyectos; procesos internos sin puertos publicados |
| Un acceso HTTPS compartido | Dominio DuckDNS, certificado válido y las tres rutas de frontend |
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

Un rollback de imagen no revierte automáticamente una migración. Respaldar y
probar restauración antes de cambios incompatibles. Esta entrega usa un solo
host y un broker por ambiente; no ofrece alta disponibilidad. Las plantillas
se validan localmente sin desplegar la EC2: la verificación final de DNS, HTTPS,
webhooks, permisos de Jenkins y comportamiento real pertenece a esa instalación.

## 12. Comprobaciones realizadas en la rama original

- Ocho pruebas ligeras de herramientas: configuración, rechazo de producción y
  seeds por dominio contra APIs simuladas, incluida repetición sin duplicados.
- Validación de los Compose originales sin Gateway, sin iniciar servicios.
- Exportación de los tres repositorios a carpetas de revisión ignoradas por Git.
- Validación de las seis configuraciones exportadas (tres aplicaciones por dos
  ambientes), también a través del comando que invocan los Jenkinsfiles.
- Comprobación de las seis referencias de credenciales y del rechazo de seeds
  de producción en las tres aplicaciones.

Estas comprobaciones no constituyen un despliegue real: no se iniciaron bases,
Kafka o navegadores, ni se ejecutaron jobs de Jenkins. Falta verificar en EC2 el
arranque real, `nginx -t`, los certificados, la renovación, webhooks y el recorrido
completo. Conservar esa distinción al presentar la evidencia de cada integrante.
