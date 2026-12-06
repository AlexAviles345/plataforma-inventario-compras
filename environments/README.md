# Entornos de ejecución

Los comandos se ejecutan desde la raíz del repositorio. Compose resuelve los
contextos y montajes relativos a la carpeta de su archivo, no a la terminal.

| Entorno | Archivo | Uso |
| --- | --- | --- |
| Desarrollo | `development/compose.yml` | Bases persistentes y Kafka; `npm run dev` inicia las aplicaciones en el equipo |
| Desarrollo con Nginx | `development/compose.edge.yml` | Tres frontends compilados y Nginx sobre el Gateway local; `npm run dev:edge` |
| Pruebas | `testing/compose.yml` | Toda la plataforma y datos desechables; `npm run test:integration` |

El proyecto de desarrollo conserva el nombre `plataforma-inventario-compras`,
incluidos sus volúmenes existentes. Los dos archivos de desarrollo mantienen ese
proyecto; `dev:down` también retira los contenedores edge si están activos.
Las pruebas usan `inventory-integration`, con redes y volúmenes independientes.

No combines los archivos de entornos distintos con varios argumentos `-f`.
Cada uno describe una ejecución independiente. Consulta la
[guía de Docker](../docs/infrastructure/docker-setup.md) y la
[suite de integración](../docs/integration/README.md).
