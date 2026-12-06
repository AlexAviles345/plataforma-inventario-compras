# Plan de implementación del MVP

## Alcance acordado para desarrollo

Integración de tres stacks con bases propias, autenticación centralizada, autorización local, Gateway HTTP y proyecciones Kafka. Compras registra órdenes de proveedor con líneas y datos históricos; el MVP no incluye recepción, reservas, pagos ni movimientos automáticos de stock derivados de órdenes. Inventario administra catálogo y correcciones explícitas de existencias. Una ampliación a recepción exige un nuevo contrato de eventos e idempotencia antes de implementarla.

Actualmente están implementados Gateway, entorno local, Nginx edge, los tres frontends y los dominios de Auth, Inventory y Purchases con su persistencia, eventos, proyecciones y pruebas. Las mejoras E1–E7 están integradas. La parte funcional del hito 6 cuenta con una suite global de trece verificaciones reales, incluida la repetición de seeds; entrega con Jenkins y operación de producción conservan los pendientes indicados abajo. No asignar porcentajes de avance ni fechas sin estimaciones del equipo. Esta secuencia ordena dependencias; cada etapa se acepta por evidencia, no solo por existir sus carpetas.

| Hito | Entregables | Depende de | Aceptación |
| --- | --- | --- | --- |
| 1. Contratos | Rutas, JWT/roles, eventos v1, reglas de órdenes/stock y [modelo lógico de datos](architecture/data-model.md) | Ninguno | Los documentos de servicios usan los mismos campos, puertos y políticas; schemas y atributos de tablas disponibles |
| 2. Gateway e infraestructura | Proxy seguro, límites, Swagger dev, health, Docker/CI y persistencia Kafka | 1 | Build/lint/tests pasan; HTTP conserva cuerpos; 401/403/413/429/502/504; listeners estables; mensaje sobrevive recreación Kafka en CI |
| 3. Auth | Migraciones, bootstrap ADMIN, login por sistema, usuarios/asignaciones, outbox/publicador | 1–2 | JWT válido por sistema; permisos; sin secretos en eventos; caída de Kafka no pierde cambios |
| 4. Inventory | Migraciones, productos/stock, RBAC, inbox/proyección usuarios, outbox productos | 3 | Concurrencia y stock válidos; duplicados no cambian resultado; dos consumidores de usuarios reciben todos los eventos |
| 5. Purchases | Órdenes/líneas, permisos de propiedad, snapshots, idempotencia, dos proyecciones | 3–4 | Precio histórico estable; estados/versión correctos; duplicados de POST no crean órdenes adicionales; no usa HTTP hacia dominios |
| 6. Integración, entrega y recuperación | Compose de aplicaciones, frontend, Nginx edge, Jenkins conectado con GitHub, pruebas de recorrido completo, snapshots/replay/DLQ y observabilidad | 3–5 | Login→usuario→producto→proyección→orden a través de Nginx/Gateway; Jenkins publica checks e imágenes inmutables y despliega staging; recuperación tras caídas, duplicados y retención; puertos internos privados; métricas/logs y runbook verificables |

Cada servicio incluye README ejecutable, archivo de configuración de ejemplo, migraciones y pruebas de permisos/datos/eventos. CI de cada stack se añade con su implementación. Los contratos no son implementaciones de outbox, consumidores ni modelos ORM.

## Casos obligatorios de integración final

1. Bootstrap de administrador, creación de usuario INVENTORY y PURCHASES, login y rechazo cruzado de tokens.
2. Crear producto con autor tomado del JWT; usuario/producto aparecen en ambas proyecciones correspondientes.
3. Crear/enviar orden con líneas y key de idempotencia; repetir simultáneamente devuelve una sola orden.
4. Cambiar catálogo después de enviar una orden no altera sus snapshots históricos.
5. Detener Kafka, confirmar una escritura y reiniciar: outbox entrega el evento; repetir no duplica efectos.
6. Detener un consumidor después del commit de proyección y antes del offset: recuperación consistente.
7. Eventos inválidos terminan en DLQ sin pérdida; proyección pendiente tiene respuesta recuperable, no un falso 404.
8. Restaurar una proyección tras vencer retención mediante snapshot consistente y watermark; comparar versiones y datos.
9. Desactivar usuario/producto: nuevas emisiones/operaciones se rechazan según proyección; documentar ventana máxima del JWT vigente.

### Ejecución y alcance de la aceptación

Los nueve casos se ejecutan mediante `npm run test:integration`, con servicios,
bases, Kafka, Nginx y los tres frontends reales en un proyecto Docker desechable.
La [guía de integración global](integration/README.md) describe los requisitos,
las pruebas de navegador, la inyección del fallo antes del offset y la
reconstrucción tras eliminar el historial anterior al watermark. El resultado
auditable queda en `.integration-artifacts/result.json`, junto con logs y
capturas; el workflow `Real platform integration` conserva estas evidencias.

La suite exige trece verificaciones: los nueve casos obligatorios, la navegación
real de las tres apps, el cambio de contraseña con cierre propagado y la creación
y repetición de seeds sin duplicados ni restablecer existencias. El archivo de resultado registra
la fecha y los casos de cada ejecución; la ejecución remota de CI se evalúa por
sus propios artefactos.

Las mejoras [E1–E7](frontends/new-endpoints.md) están implementadas: catálogo e
historial, filtros de existencias/SKU/orden, proveedor y fechas, sugerencias,
perfil y contraseña central en las tres interfaces. El cambio de contraseña
revoca todas las familias de sesión incluso con login o refresh concurrentes;
los JWT existentes conservan su vigencia máxima de 900 segundos en los servicios
que los validan localmente.

El hito 6 conserva pendientes de entrega y operación: Jenkins conectado a GitHub,
publicación inmutable, despliegue a staging y los requisitos de producción de la
sección siguiente. Una ejecución funcional local o un workflow versionado no
certifican estos puntos ni prueban que el CI remoto haya pasado.

El [Compose de producción](../environments/production/README.md) ya reúne toda
la plataforma en un servidor, con redes internas, credenciales inyectadas desde
un archivo `.env` de Jenkins Credentials, HTTPS en Nginx, cuotas por cliente,
volúmenes persistentes y bootstrap
idempotente del primer ADMIN. `npm run test:production` lo verifica en un
proyecto desechable. Los [seeds](../environments/development/README.md) son
exclusivos de desarrollo/pruebas y no se ejecutan al desplegar producción.
La operación real sigue requiriendo dominio y certificados válidos, renovación,
backups restaurables, alertas y los demás criterios de la sección siguiente.

## Operación antes de exponer el sistema

Secretos externos, TLS en Nginx/ingress, aislamiento de servicios, backups restaurables, store compartido para rate limiting si hay réplicas, configuración explícita de Nginx como proxy confiable y rotación de claves. Solo Nginx publica 80/443; frontend, Gateway, dominios y datos permanecen privados. [Jenkins](infrastructure/jenkins-github.md) usa agentes separados, GitHub App con permisos mínimos, artefactos por digest, ambientes aislados y rollback probado. Alertas por outbox pendiente, lag, DLQ y tasa 5xx. El broker local único con réplica 1 no aporta alta disponibilidad; un despliegue con tolerancia a fallos necesita capacidad y replicación revisadas.
