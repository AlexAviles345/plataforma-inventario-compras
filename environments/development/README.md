# Desarrollo y datos de demostración

Desde la raíz, con Docker Desktop iniciado y las herramientas del proyecto:

```powershell
npm run dev
```

Este comando usa `compose.yml` para las bases persistentes y Kafka; ejecuta
Gateway, Auth, Inventario, Compras, consumidores y tres frontends en el equipo.
`npm run dev:edge`, en otra terminal, sirve las tres interfaces compiladas bajo
`http://localhost:8088/front-1/`, `/front-2/` y `/front-3/` mediante
`compose.edge.yml`; las APIs quedan en `/api-1/`, `/api-2/` y `/api-3/`.

## Poblar datos

Con los servicios activos, en otra terminal:

```powershell
npm run seed:dev
```

Si no existe un ADMIN activo, crea `admin.demo@example.com`, con contraseña de
desarrollo `Desarrollo-Seguro-2026`. El bootstrap no cambia ni reemplaza al
administrador existente. Si ya creaste otro, usa sus credenciales:

```powershell
$env:SEED_ADMIN_EMAIL = 'tu-admin@example.com'
$env:SEED_ADMIN_PASSWORD = 'tu-contraseña-de-desarrollo'
npm run seed:dev
Remove-Item Env:SEED_ADMIN_EMAIL, Env:SEED_ADMIN_PASSWORD
```

El administrador necesita ADMIN en ambos sistemas. El destino por defecto es
`http://127.0.0.1:3000`; `SEED_BASE_URL` permite otro origen HTTP de loopback, por
ejemplo el edge en `http://127.0.0.1:8088`. No acepta destinos externos ni HTTPS.
Antes del bootstrap comprueba que el OpenAPI de Auth esté habilitado; Auth
prohíbe habilitarlo en producción. Con `NODE_ENV=production` también se rechaza.
El bootstrap nativo solo permite una base de Auth en loopback.

El seed produce datos coherentes mediante las APIs:

| Datos | Cantidad y escenarios |
| --- | --- |
| Usuarios operativos | Cuatro: Inventario, Compras, ambos sistemas y un usuario inactivo |
| Productos | Ocho con SKU `DEMO-`, existencias altas, bajas, agotadas y un producto inactivo |
| Órdenes | Seis, repartidas entre dos solicitantes: dos borradores, dos enviadas y dos canceladas |
| Registros derivados | Auditoría, outboxes, inboxes, proyecciones, ajustes iniciales de stock, snapshots e historial de órdenes |

Las cuentas operativas son `inventario.demo@example.com`,
`compras.demo@example.com` y `operaciones.demo@example.com`, con contraseña
`Demo-Segura-2026`. `inactivo.demo@example.com` está deshabilitada.
Estas credenciales son públicas y exclusivas de demostración local.

Auth es propietario de usuarios y credenciales; Inventario, de productos y
stock; Compras, de órdenes. Las proyecciones se generan mediante Kafka, no por
inserciones cruzadas entre bases. El comando espera a que usuarios y catálogo
estén disponibles antes de crear las órdenes. Crear o enviar órdenes no cambia
el stock del MVP.

Se puede repetir: reconoce usuarios por email, productos por SKU y órdenes por
su proveedor reservado `Demo NN`; también usa claves de idempotencia estables.
No restablece contraseñas, nombres ni existencias editadas. Las transiciones
pendientes de órdenes de demostración se completan si siguen en borrador. No
borra datos existentes. Logins, auditoría y sesiones pueden añadir registros al
repetirlo aunque los datos de negocio no se dupliquen.

## Datos dentro de las pruebas de integración

```powershell
npm run test:integration -- --keep
npm run seed:test
```

`seed:test` usa exclusivamente el proyecto `inventory-integration`, puerto 18088
y administrador de la suite (`integration-admin@example.com` /
`Integration-Segura-2026`). Sin `--keep`, la suite retira el entorno al terminar.
Los datos de este proyecto son desechables y están separados del desarrollo.
