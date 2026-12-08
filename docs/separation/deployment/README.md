# Runbook de despliegue en AWS EC2

Esta guía describe la preparación y el despliegue de los tres sistemas separados
de TechDistribution en una instancia de Amazon EC2:

- Administración: frontend administrativo, Auth, el único PostgreSQL (test y
  prod), Kafka, Nginx y Certbot.
- Inventario: frontend de inventario, API Spring Boot y el único MySQL (test y
  prod).
- Compras: frontend de compras, API Django y consumidores de eventos.

El objetivo es que los tres repositorios tengan pipelines independientes de
`test` y `prod`, pero compartan una sola entrada HTTPS. Nginx recibe las
peticiones públicas y las enruta por la red Docker; las APIs, bases, Kafka y
frontends no publican puertos de aplicación directamente en Internet.

Este runbook complementa el [plan de separación](../README.md). Los nombres de
dominio, correos, repositorios y secretos mostrados son ejemplos o marcadores:
deben sustituirse antes de ejecutar los comandos.

## 1. Resultado esperado

```text
Internet
   |
   | 80/443 (dominio de prod y dominio de test)
   v
IP elástica de EC2
   |
   v
Único Nginx (Administración prod), un server por dominio
   |-- /                    -> redirección 308 a /front-1/
   |-- /front-1/            -> td-<amb>-frontend-admin:8080      (Administración)
   |-- /front-2/            -> td-<amb>-frontend-inventory:8080  (Inventario)
   |-- /front-3/            -> td-<amb>-frontend-purchases:8080  (Compras)
   |-- /api-1/              -> td-<amb>-auth:3001/api/auth/
   |-- /api-2/              -> td-<amb>-inventory:8081/api/inventory/
   `-- /api-3/              -> td-<amb>-purchases:8000/api/purchases/

   <amb> = prod para [DOMINIO-PROD] y test para [DOMINIO-TEST], por la red td-ingress

Un servidor de base por motor, compartido por test y prod
   |-- PostgreSQL (td-postgres): auth_db_test, purchases_db_test,
   |                             auth_db_prod, purchases_db_prod
   `-- MySQL (td-mysql):         inventory_db_test, inventory_db_prod

Redes privadas Docker
   |-- Kafka: usuarios y productos
   `-- APIs, consumidores y clientes

Jenkins :8080
   |-- Administración test / prod
   |-- Inventario test / prod
   `-- Compras test / prod
```

Nginx traduce cada prefijo público a la ruta interna del servicio, así que las
APIs conservan `/api/auth`, `/api/inventory` y `/api/purchases`. La cookie de
renovación se reescribe de `/api/auth` a `/api-1` para que el navegador la envíe a
`/api-1/refresh` y `/api-1/logout`. Las rutas internas `/api/...` responden 404
desde fuera.

Los dos ambientes se abren por `443` y sin puerto en la URL, a través de un
**único Nginx**, que vive en el despliegue de Administración prod
(`compose.prod.yml`). Tiene un `server` por dominio con las mismas rutas: el de
prod envía a los servicios de prod y el de test a los de test. Los alcanza por la
red Docker compartida `td-ingress`, donde cada API y cada cliente de los tres
repos tiene un alias por ambiente (`td-prod-auth`, `td-test-auth`,
`td-test-frontend-inventory`, etc.). Test no tiene Nginx propio ni publica
puertos; sus bases, secretos y redes privadas siguen separados de prod. Si un
servicio de test no está desplegado, su dominio responde 503 sin afectar a prod.

Las bases siguen el mismo criterio: hay **un solo contenedor PostgreSQL** y **un
solo contenedor MySQL** para los dos ambientes. Cada uno vive en su propio
proyecto de Compose (`td-postgres`, que despliega Administración, y `td-mysql`,
que despliega Inventario), aparte de los proyectos de las aplicaciones. Dentro,
cada ambiente tiene su base y su usuario (`auth_db_test`/`auth_user_test`,
`auth_db_prod`/`auth_user_prod`, etc.); el nombre sale de `DEPLOY_ENV` y un usuario
no puede conectarse a la base del otro ambiente ni a la de otro servicio.

- Los datos viven en los volúmenes `td-postgres_postgres_data` y
  `td-mysql_mysql_data`, no en el contenedor: un build, un redespliegue o un
  `down` de cualquier aplicación no los borra ni detiene la base.
- Test solo crea el servidor si todavía no existe (`--no-recreate`); nunca lo
  reinicia. Prod aplica los cambios de `compose.postgres.yml` o
  `compose.mysql.yml` (imagen, memoria, parámetros); recrear el contenedor corta
  unos segundos a los dos ambientes, pero conserva el volumen.
- Contrapartida: el superusuario es el mismo en los dos ambientes, la carga de
  test comparte memoria y CPU con prod y un solo volumen guarda los datos de
  ambos. Nunca ejecutar `down --volumes` sobre `td-postgres` ni `td-mysql`.

Consecuencia: un cambio de rutas o cabeceras de Nginx llega a los dos ambientes
cuando se despliega Administración prod; no puede probarse antes solo en test.

Los servicios internos se comunican por HTTP y nombres DNS de Docker. Eso no
representa una exposición pública: desde Internet solo entra tráfico a Nginx por
HTTP/HTTPS y, para la operación académica, a Jenkins por `8080`.

## 2. Datos que el equipo debe acordar

Completar esta tabla antes de crear credenciales o jobs:

| Dato | Valor del equipo |
| --- | --- |
| Región AWS | `[REGIÓN]` |
| Nombre de la instancia | `techdistribution-deploy` |
| IP elástica | `[IP_ELÁSTICA]` |
| Dominio de producción | `[DOMINIO-PROD].duckdns.org` |
| Dominio de test | `[DOMINIO-TEST].duckdns.org` |
| Correo de Let's Encrypt | `[CORREO]` |
| Repositorio Administración | `[URL-REPO-ADMINISTRACIÓN]` |
| Repositorio Inventario | `[URL-REPO-INVENTARIO]` |
| Repositorio Compras | `[URL-REPO-COMPRAS]` |
| Responsable Administración | `[NOMBRE]` |
| Responsable Inventario | `[NOMBRE]` |
| Responsable Compras | `[NOMBRE]` |

No usar valores reales de secretos en esta tabla ni en capturas.

## 3. Correspondencia con los requisitos de entrega

### Generales

| Requisito | Implementación o evidencia |
| --- | --- |
| Objetivo alcanzable | Operación centralizada de identidades, catálogo, existencias y compras. |
| Backend, frontend y base de datos | Cada repositorio conserva `client/`, `server/` y su base lógica. |
| Proyecto montado en AWS EC2 | Los tres Compose se ejecutan en la misma EC2. |
| Contexto de seguridad | Login, tokens, cookies HttpOnly, roles, permisos y validación local en cada API. |
| Módulos por rol | `ADMIN`, `INVENTORY_MANAGER` y `PURCHASES_AGENT`. |
| Administrador con CRUD | El bootstrap crea el primer `ADMIN`; los CRUD se prueban desde las interfaces. |
| Mínimo de dos roles | Se demuestran accesos permitidos y denegados con roles distintos. |
| Interfaz funcional | Se prueban los tres clientes en escritorio y vista adaptable. |

### En materia

| Requisito | Implementación o evidencia |
| --- | --- |
| EC2 con Jenkins, Docker y Git | Se instalan en las secciones 6 a 8. |
| Tres proyectos desplegados con Docker | Cada repositorio aporta Dockerfiles y Compose; `docker ps` muestra los contenedores. |
| Pipelines `test` y `prod` | Hay dos Jenkinsfiles por repositorio y seis jobs en total. |
| Pipelines y webhooks funcionales | Cada push a `test` o `prod` dispara exclusivamente el job correspondiente. |
| IaC versionada | Dockerfiles, Compose, Jenkinsfiles, plantillas `.env`, scripts y configuración de Nginx están en Git. |
| HTTP interno sin publicación al host | Las aplicaciones usan redes Docker; solo Nginx publica la entrada web. |
| DuckDNS hacia EC2 | Los dominios resuelven a la IP elástica. |
| Certbot y renovación SSL | Certificado SAN compartido, webroot persistente y comprobación periódica. |
| Proxy inverso HTTPS | Nginx termina TLS y enruta los seis prefijos públicos. |
| Acceso externo | `/front-1/`, `/front-2/` y `/front-3/` responden por el dominio HTTPS. |

### No funcionales

1. Todas las interfaces y APIs públicas funcionan bajo HTTPS.
2. El código y el historial corresponden al proyecto actual; no se incorporan
   entregas anteriores como si fueran funcionalidad nueva.
3. El historial conserva commits reales, revisables y asociados a PR. No se
   fabrican autores, fechas, ejecuciones ni evidencias.
4. El flujo protegido es `main` inicial → `develop` → PR a `test` → PR a `prod`.
5. Variables y credenciales se administran como Jenkins Credentials, nunca en
   Git, imágenes, logs, URLs con token ni capturas.

### Cláusulas

- Seguridad: login, validación de entrada, roles, permisos y tokens se prueban
  con casos permitidos y rechazados.
- UI/UX: cada operación principal debe completarse sin cambiar manualmente de
  sistema ni escribir URLs internas.
- IaC: los tres repositorios deben conservar Dockerfile, Jenkinsfiles, Compose y
  ejemplos de entorno actualizados.
- Exposición: no abrir `3001`, `8000`, `8081`, `5173`, `5174`, `5175`, `5432`,
  `5433` ni `9092` en el grupo de seguridad.
- HTTPS único: el proxy de Administración es el único punto público de las apps.
- Flujo Git: no desplegar commits directos a ramas protegidas.

### Opcional: PWA

Los tres clientes son instalables. La evidencia debe mostrar:

- manifest y service worker activos bajo HTTPS;
- opción de instalación ofrecida por un navegador compatible;
- indicador visible al perder la conexión;
- aviso breve al recuperar conectividad;
- shell de navegación disponible sin red, sin afirmar que existe escritura
  offline cuando esa sincronización no está implementada.

## 4. Recursos y decisiones de infraestructura

### Instancia recomendada

Para Jenkins, seis pipelines, compilaciones Java/Node/Python, Kafka y tres bases,
una instancia de 2 GiB suele ser insuficiente. Como punto de partida para una
entrega de equipo:

- Ubuntu Server LTS de 64 bits;
- 2 vCPU como mínimo;
- 8 GiB de RAM recomendados;
- 40–60 GiB `gp3`, cifrados;
- un solo ejecutor Jenkins;
- test y producción no se ejecutan completos al mismo tiempo si la memoria es
  limitada.

El tamaño final depende de la carga y tiene costo. Revisar el estimador de AWS y
detener recursos que ya no se utilicen, sin borrar volúmenes que deban conservarse.

### Puertos del Security Group

| Puerto | Origen recomendado | Uso |
| --- | --- | --- |
| `22/tcp` | IP pública del responsable (`MI_IP/32`) | SSH |
| `80/tcp` | `0.0.0.0/0` y, si aplica, `::/0` | Redirección HTTP y desafío ACME |
| `443/tcp` | `0.0.0.0/0` y, si aplica, `::/0` | Aplicaciones HTTPS |
| `8080/tcp` | IPs del equipo/docente y rangos de entrega de GitHub; en laboratorio, público solo si es indispensable | Jenkins y webhook |
| `3306/tcp` | Cerrado por defecto | MySQL permanece privado |

La rúbrica permite un único `3306`, pero no obliga a publicarlo. Mantenerlo
cerrado es más seguro y la aplicación no lo necesita. Si el evaluador exige una
prueba externa de MySQL, acordar una excepción temporal, restringida a una IP,
para el único MySQL de Inventario; documentarla y retirarla al terminar.

Las reglas de salida pueden conservar el valor predeterminado para que el host
descargue paquetes, imágenes y repositorios. No confundir las reglas del Security
Group con los puertos publicados por Compose: ambas capas deben ser restrictivas.

## 5. Crear y conectar la instancia EC2

1. En AWS, abrir **EC2 → Instancias → Lanzar instancia**.
2. Asignar el nombre `techdistribution-deploy`.
3. Seleccionar una AMI Ubuntu Server LTS x86_64.
4. Elegir el tamaño definido por el equipo.
5. Crear o seleccionar un par de claves RSA en formato `.pem`.
6. Usar una subred pública con asignación de IPv4 pública para la preparación.
7. Crear el Security Group de la sección anterior.
8. Asignar el almacenamiento `gp3` cifrado.
9. Lanzar la instancia y esperar las dos comprobaciones de estado.

Guardar la llave en un lugar privado. En Linux, macOS, Git Bash o CloudShell:

```bash
chmod 400 techdistribution-deploy.pem
ssh -i techdistribution-deploy.pem ubuntu@DNS_PUBLICO_EC2
```

No subir la llave al repositorio, Jenkins ni un chat. En Windows también puede
usarse el cliente OpenSSH indicando la ruta local del `.pem`.

## 6. Reservar una IP elástica

1. En la misma región, abrir **EC2 → Direcciones IP elásticas**.
2. Asignar una dirección del grupo IPv4 de Amazon.
3. Seleccionarla y usar **Acciones → Asociar dirección IP elástica**.
4. Elegir la instancia y su interfaz privada principal.
5. Confirmar que EC2 muestre esa IP como dirección pública.
6. Volver a conectarse por SSH usando la IP o el nuevo DNS.

La IP elástica evita que DuckDNS y el webhook cambien al reiniciar EC2. Registrar
la dirección asignada, pero no valores históricos de otras instancias.

## 7. Preparar Ubuntu, Git, Docker y Node.js

Ejecutar dentro de EC2:

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y ca-certificates curl git gnupg jq unzip wget
```

### Docker Engine y Compose v2

Instalar Docker desde su repositorio oficial:

```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu
```

Cerrar SSH y volver a entrar para aplicar el grupo. Después verificar:

```bash
docker version
docker compose version
docker run --rm hello-world
```

Pertenecer al grupo `docker` equivale prácticamente a privilegios de root. Solo
agregar usuarios de confianza y no permitir que jobs de forks ejecuten despliegues.

### Node.js 24

Los scripts de despliegue requieren Node.js 24 disponible para el usuario de
Jenkins. Instalarlo como paquete del sistema. Una opción para Ubuntu es preparar
el repositorio NodeSource después de descargar y revisar su instalador:

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup_24.sh
less /tmp/nodesource_setup_24.sh
sudo -E bash /tmp/nodesource_setup_24.sh
sudo apt install -y nodejs
rm /tmp/nodesource_setup_24.sh
```

Comprobar:

```bash
node --version
npm --version
```

`node --version` debe comenzar con `v24.`. Confirmar también
`sudo -u jenkins node --version` después de instalar Jenkins. No instalar Node
únicamente dentro del perfil interactivo de `ubuntu`, porque Jenkins no cargaría
ese perfil.

## 8. Instalar y preparar Jenkins

### Java 21 y Jenkins LTS

```bash
sudo apt update
sudo apt install -y fontconfig openjdk-21-jre
java -version

sudo wget -O /etc/apt/keyrings/jenkins-keyring.asc \
  https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc]" \
  https://pkg.jenkins.io/debian-stable binary/ | sudo tee \
  /etc/apt/sources.list.d/jenkins.list > /dev/null

sudo apt update
sudo apt install -y jenkins
sudo systemctl enable --now jenkins
sudo systemctl status jenkins --no-pager
```

Dar acceso al daemon Docker y reiniciar Jenkins:

```bash
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
id jenkins
sudo -u jenkins docker version
```

La última comprobación debe funcionar sin `sudo`. Si no, confirmar la pertenencia
al grupo y reiniciar el servicio.

### Configuración inicial

1. Abrir `http://IP_ELÁSTICA:8080/` desde una IP permitida.
2. Consultar la contraseña inicial:

   ```bash
   sudo cat /var/lib/jenkins/secrets/initialAdminPassword
   ```

3. Instalar los plugins sugeridos.
4. Crear un administrador distinto del usuario de las aplicaciones.
5. Instalar o confirmar los plugins Pipeline, Git, GitHub y Credentials Binding.
6. En **Administrar Jenkins → Nodes/Clouds**, comprobar que `Built-In Node` esté
   conectado. No necesita una etiqueta personalizada: los Jenkinsfiles usan
   `agent any` y Jenkins seleccionará el nodo disponible.
7. Configurar un solo ejecutor si la instancia tiene recursos limitados.
8. En **System → Jenkins Location**, registrar la URL estable terminada en `/`.

El host debe tener hora correcta; comprobar `timedatectl status`. Certificados,
cookies y firmas JWT pueden fallar si existe una desviación importante.

## 9. Configurar DuckDNS

Crear dos nombres en DuckDNS:

- producción: `[DOMINIO-PROD].duckdns.org`;
- test: `[DOMINIO-TEST].duckdns.org`.

En ambos, actualizar **current ip** con la IP elástica. Comprobar desde otra red:

```bash
nslookup [DOMINIO-PROD].duckdns.org
nslookup [DOMINIO-TEST].duckdns.org
```

Ambos deben resolver a la misma IP elástica. Los dos se abren por `443` a través
del único Nginx, que recibe ambos dominios. No se abre ningún puerto adicional en
AWS.

## 10. Preparar Certbot y TLS

Crear directorios persistentes en EC2:

```bash
sudo install -d -m 0755 /opt/techdistribution/certbot/conf
sudo install -d -m 0755 /opt/techdistribution/certbot/www
```

Antes del primer despliegue, confirmar que nadie ocupa el puerto 80:

```bash
sudo ss -lntp | grep ':80 ' || true
```

Emitir un certificado SAN para los dos dominios:

```bash
docker run --rm -p 80:80 \
  -v /opt/techdistribution/certbot/conf:/etc/letsencrypt \
  certbot/certbot:latest certonly --standalone \
  --cert-name plataforma \
  -d [DOMINIO-PROD].duckdns.org \
  -d [DOMINIO-TEST].duckdns.org \
  --email [CORREO] --agree-tos --no-eff-email
```

La emisión requiere DNS correcto y acceso público al puerto 80. Después, el
Compose de Administración sirve `/.well-known/acme-challenge/` y el perfil de
Certbot comprueba renovaciones mediante webroot. No copiar `privkey.pem` a Git,
Jenkins Credentials ni artefactos.

Comprobar lo emitido:

```bash
sudo openssl x509 \
  -in /opt/techdistribution/certbot/conf/live/plataforma/fullchain.pem \
  -noout -subject -issuer -dates -ext subjectAltName
```

## 11. Preparar ramas y protecciones en GitHub

Cada uno de los tres repositorios debe tener:

```text
main       referencia inicial; no recibe el trabajo cotidiano
develop    integración de feature/* y fix/* mediante PR
test       entrega validada por Jenkins de test
prod       entrega promovida y desplegada en producción
```

Flujo obligatorio:

```text
feature/* o fix/* -> PR a develop -> PR develop a test -> PR test a prod
```

Configurar reglas para `develop`, `test` y `prod`:

- requerir pull request;
- requerir el check de GitHub Actions `application-ci`;
- impedir push forzado y eliminación;
- mantener historial de PR y commits reales;
- no fusionar `prod` hacia `main` para continuar el desarrollo.

Los PR se validan con GitHub Actions sin secretos de despliegue. Jenkins solo
despliega pushes ya fusionados en `test` o `prod`.

## 12. Preparar los seis archivos de entorno

En cada repositorio independiente existen:

```text
environments/deployment/.env.test.example
environments/deployment/.env.prod.example
```

Copiar cada plantilla a un archivo privado fuera del repositorio. Deben existir
seis archivos reales, uno por aplicación y ambiente. No usar el mismo archivo
para todos porque Administración posee variables adicionales de PostgreSQL,
Nginx y TLS. Los nombres de base y usuario no se configuran: salen de
`DEPLOY_ENV` (`auth_db_test`, `inventory_db_prod`, etc.).

### Reglas compartidas

| Variable | Test | Producción |
| --- | --- | --- |
| `DEPLOY_ENV` | `test` | `prod` |
| `STACK_PREFIX` | `td-test` | `td-prod` |
| `PUBLIC_HOST` | dominio test | dominio prod |
| `PUBLIC_ORIGIN` | `https://dominio-test` | `https://dominio-prod` |
| `TEST_PUBLIC_HOST` | no aplica | dominio test; solo en `administration-prod-env` |
| `HTTP_*`, `AUTH_SESSION_RATE`, `TLS_*` | no aplica | solo en `administration-prod-env`: pertenecen al único Nginx y a Certbot |
| `JWT_SECRET` | mismo valor en los tres archivos de test | otro mismo valor en los tres de prod |
| `POSTGRES_ADMIN_PASSWORD` | solo en Administración | **el mismo valor que en test**: es el superusuario del único PostgreSQL |
| `MYSQL_ROOT_PASSWORD` | solo en Inventario | **el mismo valor que en test**: es el root del único MySQL |
| `AUTH_DB_PASSWORD`, `PURCHASES_DB_PASSWORD`, `INVENTORY_DB_PASSWORD` | valores de test | valores distintos a los de test: cada ambiente tiene su usuario |
| `SEED_ALLOW_INTERNAL` | `true` | `false` |
| Datos demo | permitidos | prohibidos |

Usar secretos diferentes entre test y producción, salvo las dos contraseñas de
superusuario de las bases, que pertenecen al servidor compartido. Para generar
valores de una línea puede utilizarse:

```bash
openssl rand -base64 48
```

No cambiar contraseñas de bases ya inicializadas esperando que Docker actualice
el volumen: se requiere una rotación coordinada dentro del motor. Esto incluye
las de superusuario: el valor que use el primer despliegue (test) queda grabado y
prod debe usar el mismo.

### Credenciales Secret file de Jenkins

En **Administrar Jenkins → Credentials → Global → Add Credentials**, registrar
cada `.env` como **Secret file** con el ID exacto:

| Repositorio | Test | Producción |
| --- | --- | --- |
| Administración | `administration-test-env` | `administration-prod-env` |
| Inventario | `inventory-test-env` | `inventory-prod-env` |
| Compras | `purchases-test-env` | `purchases-prod-env` |

El Jenkinsfile usa `credentials('ID')`, recibe una ruta temporal y se la entrega
a `docker compose --env-file`. No imprimir el contenido en consola.

### Credencial de GitHub

Preferir una GitHub App o una credencial de alcance mínimo para lectura del
repositorio. Si se usa token, guardarlo como Jenkins Credential y seleccionarlo
en el SCM; nunca incorporarlo a la URL Git ni al `.env`.

## 13. Crear los seis jobs de Jenkins

Crear dos jobs **Pipeline script from SCM** por repositorio:

| Job sugerido | Rama | Script Path | Secret file |
| --- | --- | --- | --- |
| `techdistribution-administration-test` | `*/test` | `Jenkinsfile.test` | `administration-test-env` |
| `techdistribution-administration-prod` | `*/prod` | `Jenkinsfile.prod` | `administration-prod-env` |
| `techdistribution-inventory-test` | `*/test` | `Jenkinsfile.test` | `inventory-test-env` |
| `techdistribution-inventory-prod` | `*/prod` | `Jenkinsfile.prod` | `inventory-prod-env` |
| `techdistribution-purchases-test` | `*/test` | `Jenkinsfile.test` | `purchases-test-env` |
| `techdistribution-purchases-prod` | `*/prod` | `Jenkinsfile.prod` | `purchases-prod-env` |

En cada job:

1. Elegir **Pipeline script from SCM → Git**.
2. Registrar la URL del repositorio correspondiente.
3. Seleccionar la credencial GitHub.
4. Configurar la rama y Script Path de la tabla.
5. Activar **GitHub hook trigger for GITScm polling**.
6. Confirmar que `Built-In Node` esté conectado y tenga un ejecutor disponible.
7. No activar construcción de PR o forks con credenciales de despliegue.
8. No agregar `cleanWs()`; Compose monta archivos desde el workspace persistente.

Los Jenkinsfiles ya deshabilitan ejecuciones concurrentes por job y generan un
tag de imagen que incluye ambiente y SHA.

## 14. Configurar los webhooks

En cada repositorio de GitHub abrir **Settings → Webhooks → Add webhook**:

| Campo | Valor |
| --- | --- |
| Payload URL | `http://IP_ELÁSTICA:8080/github-webhook/` |
| Content type | `application/json` |
| Events | Solo `push` |
| Active | Sí |

Usar un secreto aleatorio si el plugin/configuración elegida valida firmas. No
incluir credenciales en la Payload URL. Para una instalación de larga duración,
poner también Jenkins detrás de HTTPS; para la entrega descrita, `8080` es el
puerto administrativo permitido y debe restringirse tanto como sea posible.

Probar un push controlado a una rama configurada y revisar:

- **Recent deliveries** en GitHub;
- código `2xx` en la entrega;
- **GitHub Hook Log** en Jenkins;
- SHA y rama construidos por el job correcto.

Una entrega de webhook exitosa no prueba por sí sola que el pipeline terminó:
guardar también la URL y resultado del build.

## 15. Primer despliegue de test

Promover mediante PR en cada repositorio:

```bash
gh pr create --base test --head develop \
  --title "Integrar aplicación en test" \
  --body "Alcance, validaciones y dependencias de la entrega."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge
```

Ejecutar o confirmar los jobs en este orden:

1. **Administración test**: crea redes compartidas, el único PostgreSQL si aún
   no existe (proyecto `td-postgres`), `auth_db_test`, `purchases_db_test`,
   Kafka, Auth, frontend administrativo y la red `td-ingress`. Test no tiene
   Nginx propio.
2. **Inventario test**: consume las redes creadas, crea el único MySQL si aún no
   existe (proyecto `td-mysql`), `inventory_db_test`, API y frontend.
3. **Compras test**: usa `purchases_db_test`, inicia API, consumidores y frontend.

Si los webhooks disparan Inventario o Compras antes de terminar Administración,
dejar que fallen y repetirlos en orden. No apuntar temporalmente a producción ni
crear tablas/proyecciones a mano para hacer pasar el pipeline.

Cada pipeline de test realiza:

```text
identificar SHA -> validar configuración -> construir -> desplegar/healthchecks
-> seed del dominio -> registrar estado
```

Los seeds son idempotentes y se ejecutan por API. No se ejecutan en producción.

## 16. Validar test

Con Administración prod desplegada, test se abre desde cualquier computadora por
`443`, igual que producción:

```bash
curl -sSI https://[DOMINIO-TEST].duckdns.org/front-1/
curl -sSI https://[DOMINIO-TEST].duckdns.org/front-2/
curl -sSI https://[DOMINIO-TEST].duckdns.org/front-3/
```

En navegador: `https://[DOMINIO-TEST].duckdns.org/front-1/`, `/front-2/` y
`/front-3/`. Test queda público: usar solo datos de demostración y credenciales
exclusivas de ese ambiente.

En el primer despliegue, test existe antes que Administración prod: su dominio no
responde hasta que el único Nginx esté desplegado. Mientras tanto, o para
descartar Nginx al diagnosticar, comprobar un servicio de test desde la EC2 por
la red `td-ingress` (debe responder `200`):

```bash
docker run --rm --network td-ingress curlimages/curl:latest \
  -sS -o /dev/null -w '%{http_code}\n' http://td-test-frontend-admin:8080/front-1/
```

Validar al menos:

- login y renovación de sesión en cada aplicación;
- permisos `ADMIN`, `INVENTORY_MANAGER` y `PURCHASES_AGENT`;
- usuario rechazado o sin asignación;
- CRUD de usuarios, productos/stock y órdenes;
- eventos de usuarios y productos reflejados en sus proyecciones;
- repetición del seed sin duplicados;
- instalación PWA e indicador offline.

## 17. Promover a producción

Solo después de conservar la evidencia de test, en cada repositorio:

```bash
gh pr create --base prod --head test \
  --title "Promover aplicación a producción" \
  --body "SHA probado, resultados y consideraciones de despliegue."
gh pr checks NUMERO_PR --watch
gh pr merge NUMERO_PR --merge
```

Desplegar nuevamente en orden:

1. Administración prod: reutiliza el PostgreSQL de `td-postgres` y crea
   `auth_db_prod` y `purchases_db_prod`.
2. Inventario prod: reutiliza el MySQL de `td-mysql` y crea `inventory_db_prod`.
3. Compras prod.

Producción crea migraciones y el administrador inicial, pero no usuarios,
productos ni órdenes de demostración.

## 18. Validar Nginx, HTTPS y exposición

### Configuración de Nginx

Localizar el contenedor del proxy y validar:

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
docker exec NOMBRE_CONTENEDOR_NGINX nginx -t
```

La configuración correcta conserva:

- HTTP `/.well-known/acme-challenge/` para Certbot;
- redirección del resto de HTTP a HTTPS;
- `/` redirigido a `/front-1/`;
- `/front-1/`, `/front-2/` y `/front-3/` hacia sus clientes;
- `/api-1/`, `/api-2/` y `/api-3/` hacia sus APIs, traducidos a la ruta interna;
- la ruta de la cookie de renovación reescrita de `/api/auth` a `/api-1`;
- cookies y cabeceras de proxy necesarias;
- un `server` por dominio en el único Nginx: prod con los alias `td-prod-*` y
  test con los alias `td-test-*` de la red `td-ingress`;
- ningún API Gateway intermedio.

### Pruebas externas

Desde una computadora fuera de EC2:

```bash
curl -sSI http://[DOMINIO-PROD].duckdns.org/
curl -sSI https://[DOMINIO-PROD].duckdns.org/
curl -sSI https://[DOMINIO-PROD].duckdns.org/front-1/
curl -sSI https://[DOMINIO-PROD].duckdns.org/front-2/
curl -sSI https://[DOMINIO-PROD].duckdns.org/front-3/
curl -sSI http://[DOMINIO-TEST].duckdns.org/
curl -sSI https://[DOMINIO-TEST].duckdns.org/front-1/
```

La primera respuesta debe redirigir a HTTPS y la segunda a `/front-1/`. Las
otras deben presentar un certificado válido y cargar la aplicación
correspondiente. El HTTP de test debe redirigir a `https://[DOMINIO-TEST]...`,
sin puerto, y `/front-1/` de test debe cargar la aplicación de test.

### Comprobar puertos

En EC2:

```bash
sudo ss -lntp
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Esperado:

- públicos: `80`, `443` y el `8080` administrativo;
- `22` restringido por Security Group;
- un solo contenedor Nginx (el de Administración prod) publica puertos; test
  no publica ninguno;
- APIs, frontends, PostgreSQL, MySQL y Kafka sin publicación pública.

Comprobar también desde otra red con un escáner de puertos autorizado. No probar
IPs ajenas ni interpretar un puerto filtrado como servicio funcional.

## 19. Renovación de certificados

El servicio Certbot de Administración comprueba renovaciones periódicamente.
Para comprobar el recorrido sin forzar una emisión innecesaria:

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}'
docker logs --tail 100 NOMBRE_CONTENEDOR_CERTBOT
```

Para una prueba controlada puede ejecutarse `certbot renew --dry-run` usando los
mismos volúmenes y webroot de producción. Después de una renovación real, Nginx
debe recargarse para abrir el certificado nuevo. Mantener el dominio apuntando a
EC2 y el puerto 80 accesible para HTTP-01.

## 20. Evidencia que debe conservar cada integrante

| Evidencia | Qué debe verse |
| --- | --- |
| Repositorio | `client/`, `server/`, Dockerfile, Compose, dos Jenkinsfiles y ejemplos `.env` sin secretos. |
| Historial | Commits y PR reales del flujo feature/fix → develop → test → prod. |
| GitHub Actions | Check `application-ci` verde en los PR. |
| Jenkins test | Job, SHA, etapas, seed y resultado exitoso. |
| Jenkins prod | Job, mismo cambio promovido y resultado exitoso, sin seed. |
| Webhook | Entrega `2xx`, evento push y build asociado. |
| EC2 | Instancia, IP elástica y contenedores activos. |
| Puertos | Solo entradas autorizadas; sin APIs/bases/Kafka públicos. |
| DuckDNS | Resolución de ambos dominios a la IP elástica. |
| HTTPS | Certificado válido, redirección y tres rutas externas. |
| Seguridad | Login, roles, rechazo de permiso y validación de entrada. |
| Persistencia | CRUD real consultado después de recargar/reiniciar. |
| Eventos | Proyecciones de usuarios/productos coherentes entre servicios. |
| PWA | Instalación e indicador offline/online. |

Ocultar tokens, contraseñas, cookies, llaves, `.env` y datos privados antes de
guardar capturas o videos.

## 21. Operación, respaldos y recuperación

Antes de cambios de esquema o una promoción importante:

- crear snapshot del volumen EBS;
- respaldar las seis bases (`auth_db_*`, `purchases_db_*` e `inventory_db_*` de
  test y prod) con herramientas de sus motores; los volúmenes
  `td-postgres_postgres_data` y `td-mysql_mysql_data` guardan los dos ambientes;
- respaldar `/var/lib/jenkins` de forma protegida;
- conservar `/opt/techdistribution/certbot` y verificar sus permisos;
- registrar los tags/SHA actualmente desplegados.

Un rollback de imagen no revierte una migración. No borrar volúmenes, tópicos u
offsets para corregir autenticación o proyecciones. Investigar primero secretos
compartidos, issuer/audience, outbox, consumidores y conectividad de red.

Para liberar recursos de test, detener en orden Compras → Inventario →
Administración desde el workspace de cada job, sin eliminar volúmenes:

```bash
TARGET_ENV=test ENV_FILE=/RUTA/PRIVADA/APLICACION.test.env \
  node tools/deploy.mjs down
```

`down` no detiene `td-postgres` ni `td-mysql`, porque prod los sigue usando. No
ejecutar `docker compose down --volumes` sobre información que deba conservarse,
y nunca sobre esos dos proyectos: borraría las bases de test y de prod a la vez.

## 22. Diagnóstico rápido

| Síntoma | Revisión |
| --- | --- |
| Jenkins no usa Docker | `id jenkins`, grupo `docker`, reinicio del servicio y socket. |
| Webhook entrega pero no construye | URL con `/github-webhook/`, trigger, repo y Branch Specifier. |
| Job no encuentra credencial | ID exacto del Secret file y alcance disponible para el job. |
| Inventario/Compras no despliegan | Ejecutar Administración primero y revisar redes externas. |
| Auth o Compras no conectan a PostgreSQL | `postgres-shared:5432` en la red `td-postgres`, base/usuario del ambiente (`auth_db_test`, `purchases_db_prod`, etc.) y contraseñas coordinadas. |
| Falla `postgres-init` o `mysql-init` | `POSTGRES_ADMIN_PASSWORD` o `MYSQL_ROOT_PASSWORD` distinta entre test y prod, o contraseña de un usuario ya creado cambiada sin rotarla dentro del motor. |
| Test no toma un cambio de `compose.postgres.yml` o `compose.mysql.yml` | Es intencional: test no recrea la base compartida; lo aplica el job de prod. |
| JWT rechazado por otro servicio | Mismo secreto/issuer/audience dentro del ambiente, no entre ambientes. |
| Certbot falla | DNS, puerto 80, nombre SAN, webroot y ausencia de otro proceso ocupando 80. |
| Nginx no inicia | `nginx -t`, rutas de certificados, permisos y upstreams de Docker. |
| Dominio de test responde 503 | Servicio de test detenido o fuera de `td-ingress`: `docker network inspect td-ingress` debe listar los contenedores de test; probar con el comando de la sección 16. |
| Dominio de test muestra prod | Falta el `server` de test en el Nginx de prod: revisar `TEST_PUBLIC_HOST` en `administration-prod-env` y redesplegar prod. |
| PWA no instala | HTTPS válido, manifest, service worker, scope/base y navegador compatible. |
| EC2 se queda sin memoria | Un ejecutor, detener test, ampliar instancia y revisar límites de contenedores. |
| Disco lleno | `df -h`, imágenes/build cache, logs, workspaces y snapshots antes de limpiar. |

Para Jenkins:

```bash
sudo systemctl status jenkins --no-pager
sudo journalctl -u jenkins --since '30 minutes ago' --no-pager
```

Para Docker:

```bash
docker ps -a
docker network ls
docker volume ls
docker system df
```

No usar `docker system prune --volumes` como solución genérica.

## 23. Lista final de aceptación

- [ ] EC2 está activa, cifrada y asociada a una IP elástica.
- [ ] SSH está restringido; `80/443` están públicos y `8080` limitado.
- [ ] Git, Docker, Compose v2, Node 24, Java 21 y Jenkins funcionan.
- [ ] Jenkins puede ejecutar Docker y usa un ejecutor controlado.
- [ ] Los tres repositorios tienen ramas y protecciones correctas.
- [ ] Existen seis Secret files y una credencial GitHub de alcance mínimo.
- [ ] Existen seis jobs Pipeline from SCM y tres webhooks activos.
- [ ] Administración crea redes, el único PostgreSQL, Kafka, Nginx y Certbot.
- [ ] Inventario crea el único MySQL; test y prod tienen bases y usuarios propios.
- [ ] Inventario y Compras consumen las redes correctas sin publicar APIs.
- [ ] Test fue desplegado Administración → Inventario → Compras y validado.
- [ ] Prod fue promovido por PR y desplegado en el mismo orden, sin seeds demo.
- [ ] DuckDNS resuelve a la IP elástica.
- [ ] HTTP redirige a HTTPS y el certificado cubre ambos dominios.
- [ ] `/front-1/`, `/front-2/` y `/front-3/` funcionan externamente en ambos
  dominios, por `443` y sin puerto en la URL.
- [ ] Login, roles, CRUD, persistencia y eventos fueron comprobados.
- [ ] No hay secretos en Git, logs, imágenes ni evidencias.
- [ ] Las PWA se instalan y muestran el estado offline.
- [ ] Se guardaron URLs de PR, checks, builds, SHAs y pruebas reales.

## 24. Archivos que gobiernan el despliegue

En cada repositorio separado:

```text
client/Dockerfile
server/Dockerfile
.github/workflows/ci.yml
Jenkinsfile.test
Jenkinsfile.prod
deployment.json
environments/deployment/compose.yml
environments/deployment/.env.test.example
environments/deployment/.env.prod.example
tools/deploy.mjs
tools/project.mjs
```

Solo Administración incluye además la infraestructura compartida:

```text
infrastructure/nginx/
infrastructure/kafka/
environments/deployment/nginx.conf.template
environments/deployment/compose.prod.yml          # solo prod: único Nginx y Certbot
environments/deployment/edge-server.conf          # cuerpo común de los server HTTPS
environments/deployment/compose.postgres.yml      # único PostgreSQL de test y prod
environments/deployment/runtime/postgres-init.sh
environments/deployment/runtime/postgres-init.sql
```

Inventario incluye además el único MySQL:

```text
environments/deployment/compose.mysql.yml
environments/deployment/runtime/mysql-init.sh
```

La fuente de verdad es la configuración versionada. No mantener una segunda
configuración manual de Nginx o Compose en EC2 que Jenkins desconozca.

## 25. Referencias oficiales

- [Lanzamiento de instancias EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/LaunchingAndUsingInstances.html)
- [Security Groups de EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/creating-security-group.html)
- [Direcciones IP elásticas](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/working-with-eips.html)
- [Docker Engine en Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
- [Docker Compose](https://docs.docker.com/compose/install/)
- [Jenkins LTS en Linux](https://www.jenkins.io/doc/book/installing/linux/)
- [Buenas prácticas de webhooks de GitHub](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks)
- [Certbot con webroot](https://eff-certbot.readthedocs.io/en/stable/using.html#webroot)
- [Proxy HTTP de Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

