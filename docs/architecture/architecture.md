# Arquitectura del Sistema: TechDistribution

## Visión General
La plataforma de TechDistribution está diseñada utilizando microservicios heterogéneos, integrados mediante un API Gateway y eventos Kafka. [Nginx es la capa edge](../infrastructure/nginx-edge.md) delante del frontend y del Gateway (perfil `npm run dev:edge` en local; TLS e ingress de producción siguen pendientes). Auth emite tokens; Gateway y cada servicio los validan independientemente y cada dominio autoriza sus operaciones. La independencia depende de entrega recuperable de eventos y de la vigencia de las proyecciones, no implica consistencia inmediata.

Estado: Gateway, infraestructura local, Nginx edge, frontend web y los dominios de Auth, Inventory y Purchases están implementados, con su persistencia, outbox/inbox, proyecciones y pruebas. [Secuencia y aceptación del MVP](../planning.md), [contrato JWT y RBAC](../standards/guidelines.md), [outbox, inbox y recuperación](event-driven-communication.md). Compras registra órdenes y conserva snapshots históricos; recepción y actualización automática de stock quedan fuera del MVP.

La entrega futura combinará GitHub Actions para checks rápidos y [Jenkins conectado con GitHub](../infrastructure/jenkins-github.md) para integración completa, publicación de imágenes y despliegues. Jenkins es infraestructura administrativa y no participa en el tráfico runtime.

## Componentes Principales
1. **Nginx edge**: Punto de entrada HTTP, sirve el frontend y hace de proxy hacia el Gateway; la terminación TLS de producción está pendiente. No aplica reglas de negocio.
2. **Frontends web**: existen [tres proyectos independientes](../frontends/README.md)
   servidos por Nginx y que consumen exclusivamente el Gateway: consola
   administrativa, Inventario y Compras, cada uno con build, dependencias, PWA,
   pruebas e imagen propios. Nginx los publica bajo un origen en producción;
   Vite usa un puerto y origen por aplicación durante el desarrollo.
3. **API Gateway**: Único punto de entrada lógico de la API. Centraliza seguridad transversal y enruta hacia los microservicios; no se expone directamente cuando Nginx está habilitado.
4. **Microservicio de Autenticación (Auth)**: Desarrollado en NestJS. Centraliza la administración de usuarios, permisos, emisión de tokens JWT y expiraciones por sistema.
5. **Microservicio de Inventario (Inventory)**: Desarrollado en Spring Boot. Gestiona el catálogo de productos y sus existencias.
6. **Microservicio de Compras (Purchases)**: Desarrollado en Django Rest Framework. Administra las órdenes de compra.
7. **Apache Kafka**: Bus de mensajes para la comunicación asíncrona, encargado de distribuir eventos de dominio para mantener la sincronización de las proyecciones locales (consistencia eventual).

## Bitácora, avisos y preferencias
Son capacidades transversales, pero cada servicio las implementa sobre su propia base; no hay un servicio central que concentre esos datos.

- **Bitácora:** cada servicio tiene una tabla `logbook` de solo inserción. Los triggers de la base registran toda alta, cambio o baja de sus tablas de negocio, incluso las hechas desde un cliente SQL (origen `DATABASE`). Antes de escribir, la aplicación pasa a la transacción el contexto de la petición: persona, rol, IP, `X-Request-Id` y acción. La IP llega en `X-Client-Ip`, que fija el Gateway y que nunca se toma del cliente. Solo se guardan las columnas que cambiaron y los hashes de contraseña quedan como `[protegido]`. Cada aplicación consulta la bitácora de su servicio y la consola reúne las tres.
- **Avisos:** cada servicio expone `/me/notifications` y un flujo Server-Sent Events (`/me/notifications/stream`) con un latido cada 9 s, por debajo del tiempo de lectura de Nginx. El Gateway no aplica su plazo a estos flujos y desactiva el buffering.
- **Preferencias:** el tema claro, oscuro o del sistema se guarda por usuario en el servicio de cada aplicación (la consola, en Auth); nunca viaja en el token.

## Bases de Datos Independientes
Cada microservicio opera como un sistema autónomo con su propia base de datos (utilizando **PostgreSQL** o **MySQL**), garantizando que no exista dependencia directa de datos en tiempo de consulta.

Motores de base de datos asignados:
- **Auth (NestJS)**: PostgreSQL
- **Inventory (Spring Boot)**: MySQL
- **Purchases (Django)**: PostgreSQL

El [modelo de datos](data-model.md) detalla tablas, atributos,
restricciones, índices y las copias locales mantenidas mediante eventos. Una
proyección pertenece a la base que la consume y nunca crea una relación SQL con la
base propietaria.

## Características Técnicas
Esta arquitectura demuestra los siguientes conceptos clave:
- API Gateway.
- Nginx como capa edge y terminación TLS.
- CI en GitHub Actions y futura entrega continua mediante Jenkins.
- Microservicios heterogéneos (NestJS, Spring Boot y Django).
- JWT centralizado con expiraciones por sistema.
- Comunicación asíncrona mediante Kafka.
- Consistencia eventual.
- Proyecciones locales.
- Bases de datos independientes.
