# Nginx como capa edge

Estado: implementación base disponible en `infrastructure/nginx`,
`apps/frontend/admin-console/nginx.frontend.conf` y `environments/development/compose.edge.yml`. El perfil local
publica HTTP en loopback; TLS, dominio público y confianza restringida del proxy
siguen siendo requisitos previos al despliegue accesible. Nginx permanece delante
del frontend y del API Gateway, sin sustituir al Gateway ni comunicarse directamente
con Auth, Inventory o Purchases.

```text
Cliente
  |
  v
Nginx :80/:443
  |-- /                     --> redirección 308 a /front-1/
  |-- /front-1/             --> admin-console (Administración)
  |-- /front-2/             --> inventory-app (Inventario)
  |-- /front-3/             --> purchases-app (Compras)
  |-- /api-1/               --> Auth, reescrito a /api/auth/
  |-- /api-2/               --> Inventory, reescrito a /api/inventory/
  |-- /api-3/               --> Purchases, reescrito a /api/purchases/
  `-- /health/**            --> Auth
```

Las rutas públicas están en
[api-routes.conf](../../infrastructure/nginx/api-routes.conf),
[default.conf.template](../../infrastructure/nginx/default.conf.template) (edge
local) y
[nginx.conf.template](../../environments/production/nginx.conf.template)
(producción y repositorio separado de Administración). Nginx traduce cada
prefijo con `rewrite ... break` y `proxy_pass` sin URI, que también funciona
cuando el repositorio separado usa variables en `proxy_pass`. Las rutas internas
`/api/auth`, `/api/inventory` y `/api/purchases` responden 404 desde fuera.

## Responsabilidades

Nginx se encarga de:

- terminar TLS y redirigir HTTP a HTTPS;
- servir assets estáticos o enrutar al servidor del frontend;
- comprimir y cachear únicamente contenido estático seguro;
- aplicar headers de seguridad del borde;
- enrutar `/api/**`, salud y documentación hacia el Gateway;
- mantener ocultos los puertos internos;
- soportar WebSocket/upgrade cuando una funcionalidad futura lo necesite.

El API Gateway continúa encargado de:

- validar access tokens y sistema destino;
- eliminar identidad falsificada y construir contexto confiable;
- aplicar CORS, límites de body, timeout y rate limiting de autenticación;
- generar `X-Request-Id` y respuestas de error normalizadas;
- enrutar hacia Auth, Inventory y Purchases.

Nginx nunca interpreta JWT, refresh tokens, roles ni reglas de dominio. Tampoco
vuelve a envolver respuestas JSON. CORS se configura en un solo lugar: el Gateway.

## Red y exposición

- Solo Nginx publica 80/443 en producción.
- Frontend, Gateway y microservicios viven en redes privadas de Compose u otra
  plataforma de despliegue.
- Auth, Inventory, Purchases, bases de datos y Kafka no se exponen a Internet.
- En desarrollo sin Nginx, los puertos pueden publicarse únicamente en loopback.
- `/docs` y esquemas OpenAPI permanecen deshabilitados en producción.
- Nginx escucha en puertos internos del contenedor (8080 y 8443) que no coinciden
  con los publicados. Por eso todos los servidores, incluidos los de cada
  frontend, usan `absolute_redirect off`: redirecciones como `/front-2` →
  `/front-2/` se envían relativas. Una redirección absoluta incluiría el
  puerto interno y el navegador no podría seguirla.

## Headers y proxies confiables

Nginx reemplaza, no concatena ciegamente, los headers recibidos del cliente y
envía al Gateway al menos `Host`, `X-Real-IP`, `X-Forwarded-For` y
`X-Forwarded-Proto` con valores derivados de la conexión real.

El Gateway usa `trust proxy: false` por defecto. `TRUSTED_PROXY_IPS` permite
autorizar únicamente IPs literales concretas. El Compose de producción fija la
IP de Nginx y configura esa dirección en el Gateway. Este resuelve la IP del
cliente antes de retirar los headers Forwarded, por lo que conserva cuotas por
cliente sin reenviar esos headers a los dominios. Nunca se usa `trust proxy: true`
ni una subred amplia. El proxy debe reemplazar los valores aportados por el cliente.

`X-Request-Id` sigue siendo generado por el Gateway. Nginx lo devuelve sin
reemplazarlo cuando recibe la respuesta. Los logs de Nginx incluyen ese valor para
correlacionarse con Gateway y servicios.

## TLS, cookies y sesiones

- TLS termina en Nginx con protocolos y suites mantenidos por la plataforma.
- Certificados y claves son secretos externos; no se versionan en el repositorio.
- `X-Forwarded-Proto: https` debe llegar de manera confiable al Gateway.
- Nginx conserva `Set-Cookie` para las parejas `td_refresh_*` y `td_csrf_*`
  (`console`, `inventory`, `purchases`) sin eliminar flags.
- Cookies `Secure` solo viajan por HTTPS; el perfil local debe documentar cualquier
  excepción para localhost.
- La única cookie reescrita es la ruta de `td_refresh_*`: Auth la emite para
  `/api/auth` y Nginx la publica como `/api-1` (`proxy_cookie_path`), porque el
  navegador llama a `/api-1/refresh` y `/api-1/logout`. Dominio, flags y SameSite
  no cambian. Cualquier otro cambio requiere revisar el
  [contrato de sesiones](../standards/jwt-and-sessions.md).

## Límites y timeouts

Los límites del borde se coordinan con el Gateway:

- El timeout de lectura de Nginx debe ser ligeramente mayor que
  `PROXY_TIMEOUT_MS`, para que el Gateway produzca primero su error 504 estándar.
- El límite de body de Nginx debe permitir que el Gateway aplique
  `MAX_BODY_BYTES`, o Nginx debe tener una respuesta JSON compatible para su 413.
- Nginx no reintenta automáticamente operaciones de escritura.
- Caching está deshabilitado para `/api/**`, respuestas autenticadas y cookies.
- Rate limiting de borde complementa, pero no reemplaza, el control de login y
  refresh del Gateway/Auth.

## Desarrollo y Compose

En Edge y producción, los tres frontends comparten origen bajo `/front-1/`,
`/front-2/` y `/front-3/`; cada contenedor sirve su build en esa misma subruta y
el proxy la conserva completa. En desarrollo con Vite, cada app usa su propio
puerto (5173, 5174 y 5175) servida desde `/`, y su proxy traduce `/api-1`,
`/api-2` y `/api-3` a las rutas internas de cada servicio, con la misma
reescritura de la cookie de renovación. Cada worker tiene un scope y un prefijo
de caché propios, y ninguno intercepta `/api-N`.

Se mantienen dos recorridos:

1. `npm run dev`: infraestructura en contenedores y aplicaciones locales con hot
   reload; Nginx opcional para el ciclo rápido.
2. `npm run dev:edge`: construye el frontend y Nginx, publica el edge en
   `http://localhost:8088` y reenvía el API al Gateway local en `localhost:3000`.

El archivo `environments/development/compose.edge.yml` implementa los perfiles `frontend` y `edge`.
Los perfiles de aplicaciones backend y herramientas continúan reservados para una
ampliación posterior:

- `apps`: Gateway y microservicios.
- `frontend`: aplicación web.
- `edge`: Nginx; depende de Gateway y frontend.
- `tools`: utilidades administrativas opcionales.

Comandos disponibles:

```bash
npm run dev:edge
npm run dev:edge:down
```

Los servicios de datos esenciales no deben quedar detrás de perfiles opcionales.
`environments/development/compose.yml` conserva las bases y Kafka de desarrollo;
`environments/development/compose.edge.yml` publica las tres interfaces y conecta al Gateway local.
Los dominios ya tienen persistencia. La [suite global](../integration/README.md)
usa `environments/testing/compose.yml` para ejecutar también los backends en
contenedores, con datos desechables y recuperación verificable.

## Jenkins administrativo

La futura integración de [Jenkins con GitHub](jenkins-github.md) no comparte el
virtual host de la aplicación. Si Nginx publica Jenkins, usa un dominio y una red
administrativa separados; la UI queda restringida y solo el endpoint de webhook
necesario es accesible desde GitHub. Jenkins no atraviesa el API Gateway ni forma
parte del Compose runtime de la plataforma.

## Aceptación antes de producción

1. Solo 80/443 son accesibles desde fuera de la red privada.
2. `/` redirige a `/front-1/`, cada `/front-N/` entrega su frontend y cada `/api-N/` llega a su servicio con la ruta interna.
3. Status, body, headers y cookies de los servicios sobreviven ambos proxies.
4. IP y protocolo reales solo pueden provenir del Nginx confiable.
5. CORS no se duplica y nunca combina credenciales con origen comodín.
6. 401/403/413/429/502/504 conservan el contrato JSON acordado.
7. `X-Request-Id` aparece en Nginx, Gateway y servicio destino.
8. Refresh y logout funcionan con cookies Secure y CSRF a través de Nginx.
9. Timeouts no provocan que Nginx oculte prematuramente el error del Gateway.
10. Assets estáticos se cachean; `/api/**` y respuestas autenticadas no.
