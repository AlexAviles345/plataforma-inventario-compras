# Plataforma completa en producción

Este Compose ejecuta Gateway, Auth, Inventario, Compras y sus consumidores,
los tres frontends, Nginx, dos PostgreSQL, MySQL y Kafka en un servidor Docker.
Es una base de despliegue de una sola instancia; no configura Jenkins, DNS,
renovación de certificados, backups, alertas ni alta disponibilidad.

## Preparación

Desde la raíz del repositorio, con Docker y Node 24:

```powershell
npm run prod:setup -- --domain inventario.example.com
```

Crea `.env` y siete secretos aleatorios en `environments/production/secrets/`
sin sobrescribir archivos existentes. Las carpetas de secretos y TLS están
excluidas de Git. Revisa `.env`: dominio, origen HTTPS, puertos, correo y nombre
del administrador, prefijo y versión de imágenes. Si se cambian los puertos,
`PUBLIC_ORIGIN` debe incluir el puerto HTTPS público correspondiente.

Proporciona un certificado válido para el dominio y su clave privada en
`tls/fullchain.pem` y `tls/privkey.pem`, o cambia sus rutas en `.env`. No se
genera un certificado autofirmado para el despliegue real. El DNS y el firewall
del servidor deben dirigir los puertos públicos a Nginx.

Los secretos se montan como archivos individuales de
[Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/).
Los archivos deben ser legibles por los procesos de los contenedores, que usan
distintos UID sin root. `prod:setup` crea los archivos con modo 0444 dentro de
un directorio 0700 en Linux; preserva esos permisos o una ACL equivalente en
Windows. Protege también los archivos TLS. Compose local no es una bóveda ni
cifra por sí mismo los archivos del host; puede apuntarse a archivos entregados
por un gestor externo de secretos. No copies estos archivos a las imágenes.

```powershell
npm run prod:config
npm run prod:up
```

Construye las ocho imágenes secuencialmente y levanta la plataforma esperando
sus sondas. En una entrega con imágenes ya disponibles puede usarse
`npm run prod:up -- --no-build`. Usa una versión nueva en `IMAGE_TAG` por entrega;
para publicación inmutable, el pipeline debe publicar y fijar los digests.

El primer arranque debe crear los archivos durables de las bases y puede tardar
varios minutos en discos lentos. `STARTUP_TIMEOUT_SECONDS` configura la espera
del comando (1200 segundos por defecto); `DATABASE_START_PERIOD` y
`DATABASE_HEALTH_RETRIES` controlan las sondas iniciales. PostgreSQL solo se
considera listo cuando una consulta autenticada por TCP responde, no durante
su servidor temporal de inicialización. No se desactiva la persistencia para
acelerar las comprobaciones.

## Administrador inicial y datos

`auth-init` aplica las migraciones y ejecuta el bootstrap antes del servidor
Auth. El email y nombre vienen de `.env`; la contraseña aleatoria está en el
archivo `secrets/admin_password`, que el CLI recibe por stdin. No hay contraseña
pública predeterminada ni se imprime en logs. Accede a ese archivo de forma
privada para el primer ingreso y cambia la contraseña desde «Mi cuenta».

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

Solo Nginx publica puertos: 80 para redirección y 443 para HTTPS. La red `edge`
conecta Nginx, frontends y Gateway. Las redes `api`, `messaging` y las tres redes
de datos tienen `internal: true`; ninguna base, broker o API publica puertos.
Cada base tiene su propio volumen, y Kafka conserva sus datos en otro volumen.
El administrador también persiste al recrear los contenedores.

Nginx tiene una IP fija configurable. El Gateway confía exclusivamente en esa
dirección mediante `TRUSTED_PROXY_IPS`, conservando las cuotas por cliente.
Si hay conflictos de subred, cambia `EDGE_SUBNET` y `EDGE_PROXY_IP` juntos.
No autorices una red amplia ni publiques el Gateway por separado.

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
archivos `.env`, `credential-state.json`, secretos ni claves TLS de esa carpeta
como artefactos de CI. El estado privado de credenciales permite repetir una
sonda conservada con `--keep` si la respuesta de un cambio se perdió tras el
commit. La sonda mantiene la exigencia de respuesta HTTP correcta para aceptar
la prueba.
