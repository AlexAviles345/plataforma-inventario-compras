> **Rama experimental `experiment/split-apps-without-gateway`.** No fusionar con
> `develop`; se eliminará después de la separación. Los lanzadores y Compose de
> esta rama omiten el API Gateway. Nginx y los proxies Vite envían las rutas
> `/api/auth`, `/api/inventory` y `/api/purchases` al backend correspondiente.
> Guía y plantillas para los compañeros: [plan de separación](docs/separation/README.md).
> La documentación histórica que sigue describe también la arquitectura original.

# TechDistribution — Inventario y Compras

Plataforma interna con Auth (NestJS/PostgreSQL), Inventory (Spring Boot/MySQL), Purchases (Django/PostgreSQL), Gateway NestJS, capa edge Nginx para desarrollo integrado, CI en GitHub Actions, futura entrega con Jenkins y sincronización de proyecciones por Kafka.

**Estado actual:** la plataforma está implementada y se prueba de punta a punta con `node tools/integration/run.mjs` (HTTP real, navegadores, bases, Kafka y recuperación ante fallos).

- **Auth** (NestJS/PostgreSQL): usuarios con asignaciones por sistema, login con JWT y sesiones renovables independientes por aplicación, acceso explícito a la consola, avisos y preferencias de la consola, y publicación de usuarios hacia Kafka mediante outbox.
- **Inventory** (Spring Boot/MySQL con Flyway): productos y existencias con historial de ajustes, estadísticas, eventos de producto por outbox, proyección local de usuarios y comandos de snapshot para reconstruir proyecciones después de la retención de Kafka.
- **Purchases** (Django/PostgreSQL): órdenes con snapshots históricos de productos y precios, idempotencia, historial de versiones y proyecciones de usuarios y productos alimentadas por Kafka.
- **Gateway** (NestJS): único punto de entrada de la API; valida JWT, limita los intentos de autenticación, fija la IP del cliente para la bitácora y mantiene abiertos los flujos de avisos.
- **Bitácora:** cada servicio registra con triggers de su propia base toda alta, cambio o baja, venga de la aplicación o de un cliente SQL, con persona, rol, IP y petición. Cada aplicación tiene su módulo de consulta para administradores y la consola reúne las tres.
- **Avisos y preferencias:** cada aplicación recibe avisos en tiempo real (Server-Sent Events) y guarda por usuario el tema claro, oscuro o del sistema.
- **Frontends:** la consola administrativa (`apps/frontend/admin-console`) y las [aplicaciones independientes](docs/frontends/README.md) de Inventario y Compras, publicadas bajo `/inventario/` y `/compras/`, cada una con dependencias, PWA, pruebas e imagen propias y una [especificación común de movimiento](docs/frontends/README.md#8-movimiento-común).
- **Entrega:** CI en GitHub Actions; la integración y el despliegue con [Jenkins](docs/infrastructure/jenkins-github.md) están documentados.

Documentación: [plan y criterios de aceptación](docs/planning.md), [arquitectura](docs/architecture/architecture.md), [modelo de datos](docs/architecture/data-model.md), [Nginx edge](docs/infrastructure/nginx-edge.md), [Jenkins y GitHub](docs/infrastructure/jenkins-github.md), [reglas comunes](docs/standards/guidelines.md), [respuestas HTTP](docs/standards/api-responses.md), [tokens y sesiones](docs/standards/jwt-and-sessions.md), [contrato de la consola](docs/services/frontend-web/frontend-web.md) y su [plan histórico de implementación](docs/services/frontend-web/frontend-implementation-plan.md).

## Estructura del repositorio

```text
apps/
  backend/       Gateway y microservicios desplegables
  frontend/      admin-console, inventory-app y purchases-app independientes
contracts/       Contratos neutrales compartidos entre tecnologías
docs/            Arquitectura, estándares, planificación y documentación de servicios
infrastructure/  Recursos de infraestructura y aprovisionamiento local
```

Cada servicio o frontend nuevo vive dentro de `apps/` con su configuración, dependencias, pruebas y README propios. Los contratos compartidos no dependen de un lenguaje o framework concreto.

`apps/frontend` ya no tiene un `package.json` raíz. `admin-console` conserva la
SPA vigente; `inventory-app` y `purchases-app` ya tienen sus propios
`package.json` y `package-lock.json`.

## Entorno local

Requisitos actuales: Docker con Compose, Node 24.x/npm 11.x, JDK 21 o posterior compatible y Python 3.14. Inventory usa Maven Wrapper, por lo que no requiere Maven global.

Todo el proyecto se enciende con un solo comando desde la raíz, con Docker Desktop iniciado:

```bash
npm run dev
```

`npm run dev` sigue estos pasos y se detiene en el primero que falle, explicando cómo corregirlo:

1. **Preparación** (`tools/setup.mjs`): instala solo lo que falte.
   - dependencias de la raíz, del Gateway y de Auth, y el binario de Kafka de Auth;
   - el `.venv` de Purchases y los frontends;
   - los `.env` ausentes, generados desde `.env.example` con un único `JWT_SECRET` compartido por Gateway, Auth, Inventory y Purchases.

   Nunca modifica un `.env` existente.

2. **Diagnóstico** (`tools/doctor.mjs`): comprueba Node 24, npm 11, JDK 21+, Python 3.14, Docker Engine y Compose v2. Revisa también las dependencias, los `.env` y que el secreto, issuer y audience coincidan en los tres servicios. Por último revisa los puertos:
   - los de las aplicaciones deben estar libres;
   - los de PostgreSQL, MySQL y Kafka, libres o en uso por sus propios contenedores. Si otro contenedor o programa los ocupa, dice cuál.
3. **Infraestructura:** levanta PostgreSQL de Auth y de Purchases, MySQL y Kafka, y crea los tópicos.
4. **Migraciones:** aplica las de Auth y Purchases.
5. **Aplicaciones:** levanta Gateway, Auth, Inventory, Purchases, los consumidores de proyecciones de Purchases y los frontends en paralelo, con logs identificados.

Comandos disponibles:

| Comando                 | Acción                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| `npm run dev`           | Prepara, verifica, inicia bases y Kafka, aplica migraciones y levanta todas las aplicaciones    |
| `npm run dev:check`     | Solo diagnóstico, sin instalar ni iniciar nada (`npm run dev:check -- --no-infra` omite Docker) |
| `npm run setup`         | Solo preparación: dependencias y `.env` faltantes                                               |
| `npm run dev:apps`      | Prepara y levanta aplicaciones y consumidores sin iniciar Docker                                |
| `npm run dev:infra`     | Inicia únicamente PostgreSQL, MySQL y Kafka                                                     |
| `npm run dev:status`    | Muestra el estado de la infraestructura                                                         |
| `npm run dev:logs`      | Sigue los últimos logs de infraestructura                                                       |
| `npm run dev:down`      | Detiene contenedores sin borrar volúmenes                                                       |
| `npm run dev:edge`      | Construye frontend y Nginx Edge sobre el Gateway local                                          |
| `npm run dev:edge:down` | Detiene el frontend y Nginx Edge locales                                                        |
| `npm run test:integration` | Construye y verifica la plataforma completa en un entorno Docker desechable; [requisitos y evidencias](docs/integration/README.md) |
| `npm run seed:dev` | Carga usuarios, productos y órdenes de demostración mediante las APIs; [credenciales y repetición](environments/development/README.md) |
| `npm run seed:test` | Carga los mismos ejemplos en el entorno de integración conservado con `--keep` |
| `npm run prod:setup -- --domain inventario.example.com` | Prepara configuración y secretos de producción sin sobrescribir archivos existentes |
| `npm run prod:build` | Construye secuencialmente las imágenes usando el archivo indicado en `ENV_FILE` o el `.env` local |
| `npm run prod:up` | Construye y levanta toda la plataforma con HTTPS y el administrador inicial |
| `npm run prod:down` | Detiene producción conservando los volúmenes |
| `npm run test:production` | Verifica el Compose de producción en un proyecto desechable con HTTPS local |

`Ctrl+C` detiene conjuntamente Gateway, Auth, Inventory, Purchases, consumidores y frontends. La
infraestructura iniciada en segundo plano permanece activa hasta ejecutar
`npm run dev:down`.

Las dependencias de npm exigen Node 24 (`engine-strict`). En la primera ejecución,
Auth no tiene usuarios: crea el primer administrador con el
[bootstrap](apps/backend/auth-service/README.md#primer-administrador-bootstrap).
Para un entorno con datos de ejemplo, `npm run seed:dev` realiza ese bootstrap
si aún no existe un ADMIN. Los Compose están organizados en
[`environments/`](environments/README.md). El [entorno de producción](environments/production/README.md)
levanta todos los componentes en Docker e inicializa únicamente el administrador,
con una contraseña privada suministrada desde el archivo `.env`. El
[`Jenkinsfile`](Jenkinsfile) toma ese archivo de Jenkins Credentials con el ID
`inventory-production-env` y lo entrega a Compose mediante `--env-file`;
[configuración del agente, credencial y migración](environments/production/README.md#desplegar-con-jenkins-credentials).

Cuando los healthchecks responden, el supervisor muestra una tabla con el estado,
puerto y enlaces de cada backend. Swagger está disponible en desarrollo en:

| Servicio                             | Puerto | Swagger                      |
| ------------------------------------ | -----: | ---------------------------- |
| API Gateway (documentación agregada) |   3000 | <http://localhost:3000/docs> |
| Auth                                 |   3001 | <http://localhost:3001/docs> |
| Inventory                            |   8081 | <http://localhost:8081/docs> |
| Purchases                            |   8000 | <http://localhost:8000/docs> |

El supervisor detecta un frontend si existe `apps/frontend/package.json` o un
`package.json` dentro de un subdirectorio inmediato de `apps/frontend`, con script
`dev` o `start:dev`. `npm run dev` instala sus dependencias si faltan.
El recorrido con Nginx está disponible mediante `npm run dev:edge`, publica
<http://localhost:8088> únicamente en loopback y espera que el Gateway ya responda
en `localhost:3000`. Consulta el [perfil edge](docs/infrastructure/nginx-edge.md).

Para levantar solo la infraestructura a mano:

```bash
docker compose -f environments/development/compose.yml up -d --wait postgres-auth postgres-purchases mysql-inventory kafka
docker compose -f environments/development/compose.yml run --rm kafka-init
```

El ejemplo versionado es un entorno local reproducible con credenciales de demostración y puertos publicados solo en loopback. No contiene secretos de producción. [Puertos, pruebas Kafka y persistencia](docs/infrastructure/docker-setup.md).

Después sigue el [README del Gateway](apps/backend/api-gateway/README.md) para instalar, generar el secreto, configurar `.env` y arrancar. Health del Gateway no comprueba que Auth/Inventory/Purchases estén implementados ni disponibles; hasta levantarlos, sus rutas devolverán 502.

## Desarrollo y validación

### Aplicación web instalable

La consola se puede instalar en escritorio y móvil. Ante una pérdida de red muestra una pantalla de recuperación. Las consultas y operaciones de negocio requieren conexión al Gateway. Consulta la [guía de instalación y uso de la PWA](apps/frontend/admin-console/README.md#instalación-y-uso-de-la-pwa).

```bash
cd apps/backend/api-gateway
npm ci --ignore-scripts
npm run lint
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run audit:production
```

Los workflows de GitHub Actions validan cada backend, los tres frontends, sus
imágenes y la infraestructura. Las pruebas aisladas con contratos simulados se
complementan con la suite global contra servicios reales y con la sonda del
Compose de producción. Los resultados locales quedan en `.integration-artifacts/`
y `.production-artifacts/`; una ejecución remota se acepta por sus propios
artefactos. [Jenkins conectado con GitHub](docs/infrastructure/jenkins-github.md),
publicación inmutable, staging y operación de producción mantienen sus requisitos
independientes de estas verificaciones locales.
