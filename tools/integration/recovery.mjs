import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function verifyRecovery({
  compose,
  purchasesSql,
  inventorySql,
  http,
  eventually,
  passed,
  context,
  updateProduct,
}) {
  const { user, operator, admin, suffix } = context;
  let product = context.product;
  const python = (code) =>
    compose(["exec", "-T", "purchases", "python", "-c", code]);
  const projectionVersion = () =>
    purchasesSql(
      `SELECT entity_version FROM product_projections WHERE product_id = '${product.id}'`,
    );
  const inboxCount = () =>
    purchasesSql(
      `SELECT count(*) FROM inbox_events WHERE aggregate_id = '${product.id}'`,
    );
  const committed = () =>
    JSON.parse(
      python(`import json
from confluent_kafka import Consumer, TopicPartition
c=Consumer({'bootstrap.servers':'kafka:29092','group.id':'purchases.inventory-products.v1','enable.auto.commit':False})
print(json.dumps({p.partition:p.offset for p in c.committed([TopicPartition('inventory.products.events',i) for i in range(3)],timeout=15)}))
c.close()`),
    );

  await eventually(
    "Último producto proyectado y offset confirmado antes del fallo",
    () => {
      if (projectionVersion() !== String(product.version)) return false;
      const latest = purchasesSql(
        `SELECT partition_number || ':' || offset_value FROM inbox_events WHERE aggregate_id = '${product.id}' ORDER BY entity_version DESC LIMIT 1`,
      )
        .split(":")
        .map(Number);
      return latest.length === 2 && committed()[latest[0]] > latest[1];
    },
  );
  compose(["stop", "purchases-product"]);
  const before = Number(inboxCount());
  product = await updateProduct({ name: "Confirmado antes de offset" });
  let crashed = false;
  try {
    compose([
      "run",
      "--rm",
      "--no-deps",
      "purchases-product",
      "python",
      "/checks/crash-before-offset.py",
    ]);
  } catch (error) {
    assert.match(error.message, /\(73\)/);
    crashed = true;
  }
  assert.ok(
    crashed,
    "El consumidor debe terminar antes de confirmar el offset",
  );
  assert.equal(projectionVersion(), String(product.version));
  assert.equal(Number(inboxCount()), before + 1);
  const position = purchasesSql(
    `SELECT partition_number || ':' || offset_value FROM inbox_events WHERE aggregate_id = '${product.id}' ORDER BY entity_version DESC LIMIT 1`,
  )
    .split(":")
    .map(Number);
  assert.ok(
    committed()[position[0]] <= position[1],
    "El offset no debe haberse confirmado",
  );
  compose(["up", "-d", "--no-deps", "purchases-product"]);
  await eventually(
    "Reentrega y commit del offset después del crash",
    () => committed()[position[0]] > position[1],
  );
  assert.equal(Number(inboxCount()), before + 1);
  assert.equal(projectionVersion(), String(product.version));
  passed(
    "Crash después del commit SQL y antes del offset: reentrega sin duplicar efectos",
  );

  const missing = await http("/api/purchases/orders", {
    method: "POST",
    expected: 409,
    token: operator.PURCHASES,
    key: randomUUID(),
    data: {
      supplierName: "Proyección pendiente",
      lines: [{ productId: randomUUID(), quantity: 1, unitPrice: "1.00" }],
    },
  });
  assert.equal(missing.code, "PROJECTION_NOT_READY");
  python(`from confluent_kafka import Producer
p=Producer({'bootstrap.servers':'kafka:29092'})
p.produce('inventory.products.events',key='${product.id}',value='{"invalid":true}')
assert p.flush(20)==0`);
  await eventually(
    "Incidente DLQ persistido",
    () =>
      Number(
        purchasesSql(
          "SELECT count(*) FROM dlq_incidents WHERE resolved_at IS NULL",
        ),
      ) > 0,
  );
  // Comprobar el mensaje retenido, además del registro SQL del incidente.
  python(`from confluent_kafka import Consumer, TopicPartition
c=Consumer({'bootstrap.servers':'kafka:29092','group.id':'integration-dlq-check','enable.auto.commit':False})
assert sum(c.get_watermark_offsets(TopicPartition('purchases.inventory-products.dlq',i),timeout=15)[1] for i in range(3))>0
c.close()`);
  const health = JSON.parse(
    python(`import urllib.request
print(urllib.request.urlopen('http://127.0.0.1:8000/health/ready').read().decode())`),
  );
  assert.equal(health.status, "degraded");
  passed(
    "Evento inválido llega a DLQ, degrada readiness y referencia pendiente responde 409",
  );

  // Exportar con el escritor detenido. El snapshot contiene los datos del
  // propietario y los watermarks del broker, no una copia de la proyección.
  compose(["stop", "inventory", "purchases-product"]);
  compose([
    "run",
    "--rm",
    "--no-deps",
    "inventory",
    "export-product-snapshot",
    "--file=/recovery/products.json",
  ]);
  const snapshot = JSON.parse(
    python("print(open('/recovery/products.json').read())"),
  );
  assert.equal(
    snapshot.items.find((item) => item.productId === product.id).entityVersion,
    product.version,
  );
  const beforeRestore = purchasesSql(
    "SELECT json_agg(row_to_json(p) ORDER BY product_id)::text FROM (SELECT product_id,sku,name,unit,stock_on_hand,active,created_by,updated_by,entity_version FROM product_projections) p",
  );
  // Emular retención vencida eliminando realmente los registros anteriores a
  // los watermarks en este tópico exclusivo del proyecto desechable.
  python(`import json
from confluent_kafka import TopicPartition
from confluent_kafka.admin import AdminClient
s=json.load(open('/recovery/products.json'))
a=AdminClient({'bootstrap.servers':'kafka:29092'})
for future in a.delete_records([TopicPartition('inventory.products.events',int(p),o+1) for p,o in s['watermarks'].items()]).values(): future.result()`);
  await eventually(
    "Grupo de productos sin miembros antes de mover offsets",
    () =>
      python(`from confluent_kafka.admin import AdminClient
a=AdminClient({'bootstrap.servers':'kafka:29092'})
g='purchases.inventory-products.v1'
print(len(a.describe_consumer_groups([g])[g].result(timeout=15).members))`).trim() ===
      "0",
  );
  purchasesSql("TRUNCATE product_projections");
  assert.equal(purchasesSql("SELECT count(*) FROM product_projections"), "0");
  compose([
    "exec",
    "-T",
    "purchases",
    "python",
    "manage.py",
    "import_projection_snapshot",
    "--domain",
    "product",
    "--file",
    "/recovery/products.json",
  ]);
  const afterRestore = purchasesSql(
    "SELECT json_agg(row_to_json(p) ORDER BY product_id)::text FROM (SELECT product_id,sku,name,unit,stock_on_hand,active,created_by,updated_by,entity_version FROM product_projections) p",
  );
  assert.deepEqual(JSON.parse(afterRestore), JSON.parse(beforeRestore));
  for (const [partition, offset] of Object.entries(snapshot.watermarks))
    assert.equal(committed()[partition], offset + 1);
  compose([
    "exec",
    "-T",
    "purchases",
    "python",
    "manage.py",
    "resolve_dlq_incidents",
    "--all",
    "--note",
    "Reconstrucción verificada mediante snapshot de Inventory",
  ]);
  compose(["up", "-d", "--no-deps", "inventory", "purchases-product"]);
  passed(
    "Retención vencida: reconstrucción desde snapshot del propietario y offsets tras watermarks",
  );

  product = await eventually(
    "Inventory disponible después de exportar el snapshot",
    async () =>
      (
        await http(`/api/inventory/products/${product.id}`, {
          token: operator.INVENTORY,
        })
      ).data,
  );
  product = await updateProduct({ active: false });
  await eventually("Producto inactivo en Purchases", async () =>
    (
      await http(`/api/purchases/products?search=INT-${suffix}&active=false`, {
        token: operator.PURCHASES,
      })
    ).data.some((row) => row.productId === product.id),
  );
  const inactive = await http("/api/purchases/orders", {
    method: "POST",
    token: operator.PURCHASES,
    expected: 409,
    key: randomUUID(),
    data: {
      supplierName: "Producto inactivo",
      lines: [{ productId: product.id, quantity: 1, unitPrice: "1.00" }],
    },
  });
  assert.equal(inactive.code, "PRODUCT_INACTIVE");
  // Otra cuenta permite comprobar la desactivación sin invalidar al usuario
  // que aún debe completar el cambio de contraseña central.
  const disabled = (
    await http("/api/auth/users", {
      method: "POST",
      token: admin.INVENTORY,
      expected: 201,
      data: {
        email: `disabled-${suffix}@example.com`,
        givenNames: "Desactivar",
        firstSurname: "Integración",
        password: "Disabled-Segura-2026",
        assignments: [{ system: "PURCHASES", role: "PURCHASES_AGENT" }],
      },
    })
  ).data;
  const login = await http("/api/auth/login", {
    method: "POST",
    data: {
      email: disabled.email,
      password: "Disabled-Segura-2026",
      system: "PURCHASES",
    },
  });
  await http(`/api/auth/users/${disabled.id}`, {
    method: "PUT",
    token: admin.INVENTORY,
    data: { expectedVersion: disabled.version, active: false },
  });
  await eventually(
    "Desactivación de usuario proyectada",
    () =>
      purchasesSql(
        `SELECT active FROM user_projections WHERE user_id='${disabled.id}'`,
      ) === "f",
  );
  await http("/api/purchases/orders", {
    token: login.data.accessToken,
    expected: 403,
  });
  await http("/api/auth/login", {
    method: "POST",
    data: {
      email: disabled.email,
      password: "Disabled-Segura-2026",
      system: "PURCHASES",
    },
    expected: 401,
  });
  assert.equal(
    inventorySql(
      `SELECT stock_on_hand FROM products WHERE id=UUID_TO_BIN('${product.id}')`,
    ),
    String(product.stockOnHand),
  );
  assert.ok(user.id);
  passed(
    "Desactivaciones bloquean nuevas operaciones según la proyección local",
  );
}
