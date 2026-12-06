# Integración global con servicios reales

En esta rama experimental, `npm run test:integration` levanta los tres backends, los tres frontends,
Nginx, un PostgreSQL compartido con dos bases, MySQL y Kafka mediante
`environments/testing/compose.yml`. Las solicitudes de negocio y el navegador entran
por Nginx directamente a cada backend. No sustituye respuestas HTTP, bases ni mensajes de Kafka con
mocks. Los comandos administrativos de prueba se ejecutan dentro de los
contenedores del entorno aislado.

## Ejecución

Requiere Docker con contenedores Linux, Node 24 y npm compatibles con el proyecto.
Playwright se instala en Inventario, manteniendo las dependencias independientes:

```powershell
npm ci --ignore-scripts --prefix apps/frontend/inventory-app
npm exec --prefix apps/frontend/inventory-app -- playwright install chromium
npm run test:integration
```

El origen local de la suite es `http://127.0.0.1:18088`; `INTEGRATION_PORT` permite
cambiar el puerto. Las imágenes se construyen secuencialmente y los contenedores
tienen límites de memoria. En Windows puede usarse Chrome instalado definiendo
`PLAYWRIGHT_CHANNEL=chrome` en el proceso de prueba.

El broker dispone de un máximo de 512 MiB de heap dentro de un contenedor de
1 GiB. Las herramientas de tópicos y la sonda usan 64 MiB de heap, para reducir
la presión de memoria durante el arranque y la recuperación.

Los consumidores continuos de Compras se ejecutan con `run_consumer.py`. Si el
cliente pasa 60 segundos sin membresía de grupo, termina entre ingestas con código
75 y el supervisor crea un proceso nuevo. Los offsets y el inbox conservan la
deduplicación. Un miembro válido sin mensajes o sin particiones no se reinicia.
La suite comprueba la recuperación sin reinicios manuales de los consumidores.

En Windows, los perfiles temporales de Playwright se crean en
`.integration-browser-tmp/`, dentro del área escribible del repositorio y
excluida de Git. La suite retira sus perfiles al cerrar el navegador.
La suite administra un perfil único por navegador y realiza una sola pasada de
limpieza; si Windows mantiene bloqueado un archivo de caché, informa el nombre
del perfil conservado y permite terminar las verificaciones. El perfil nunca
se reutiliza en otra ejecución.

El proyecto Docker se llama `inventory-integration`. Si ya existe, la suite se
detiene antes de modificarlo. `--reuse` autoriza reutilizar exclusivamente ese
entorno de pruebas; `--skip-build` usa imágenes ya construidas y `--keep` conserva
los contenedores para diagnóstico. Por defecto se guardan evidencias y se ejecuta
`down --volumes --remove-orphans` tanto en éxito como en error.

Este entorno es **desechable**: las pruebas eliminan proyecciones y registros de
Kafka para demostrar recuperación. Sus credenciales son públicas de prueba, las
bases usan almacenamiento temporal y sus puertos auxiliares solo se publican en
loopback. No debe usarse para datos de desarrollo ni para producción.

## Casos cubiertos

| Caso del plan global | Evidencia exigida por la suite |
| --- | --- |
| Bootstrap, usuarios y tokens por sistema | Administrador por CLI, usuario operativo por HTTP, login real y rechazo cruzado de tokens |
| Proyecciones de usuario y producto | Ambos dominios aceptan al usuario proyectado y Compras obtiene el producto desde su PostgreSQL |
| Idempotencia y concurrencia | Dos creaciones y dos envíos simultáneos conservan una sola orden y respuesta |
| Historia y stock | Cambiar el catálogo no modifica los snapshots de la orden; el stock solo cambia por el ajuste explícito |
| Caída de Kafka | Las escrituras se confirman con eventos pendientes y ambas proyecciones se recuperan al volver el broker |
| Commit SQL antes del offset | Un consumidor de prueba termina con código 73 después de confirmar inbox/proyección; se demuestra que no confirmó el offset y que la reentrega no duplica efectos |
| DLQ y proyección ausente | Evento inválido retenido en DLQ, incidente persistido, readiness degradada y `409 PROJECTION_NOT_READY` con `Retry-After: 2` |
| Retención vencida | Snapshot exportado por Inventory detenido, eliminación real de registros previos del tópico, vaciado de la proyección, importación y comparación completa de datos/versiones y offsets tras watermarks |
| Desactivaciones | Usuario y producto inactivos impiden nuevas operaciones tras propagarse a la proyección local |
| Interfaz y mejoras opcionales | Navegador sobre las tres aplicaciones reales, perfil, filtros, catálogo local y creación de una orden desde Compras |
| Contraseña central | Se revocan todas las familias de sesión, queda auditoría sin credenciales y solo la nueva contraseña permite login |
| Seeds de desarrollo/pruebas | Se crean cuatro usuarios, ocho productos y seis órdenes mediante las APIs; se comprueban las proyecciones en ambas bases y una segunda ejecución conserva cantidades, estados e historial sin restablecer un ajuste de stock |

El fallo entre commit y offset se inyecta únicamente con
`tools/integration/crash-before-offset.py`, montado en el contenedor de pruebas.
El código de los servicios no incluye una puerta de fallo activable en producción.
La eliminación de registros de Kafka reproduce la indisponibilidad del historial
anterior al watermark sin esperar siete días de retención.

## Evidencias y aceptación

`.integration-artifacts/result.json` identifica los casos completados. Los logs de
Compose y las capturas del navegador quedan en la misma carpeta, excluida de Git.
El workflow `Real platform integration` conserva estos archivos como artefactos.
La existencia del workflow no significa que una ejecución remota haya pasado:
hay que revisar el resultado de la ejecución correspondiente.

Esta validación cierra la integración funcional local. Jenkins, entrega a staging,
TLS, secretos externos, respaldos, alertas y alta disponibilidad conservan sus
criterios propios en [planning.md](../planning.md) y no se aceptan por ejecutar
esta suite.
