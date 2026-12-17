import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const root = fileURLToPath(new URL("../../", import.meta.url));
const artifacts = path.join(root, ".integration-artifacts");
mkdirSync(artifacts, { recursive: true });
const project = "inventory-integration";
const prefix = [
  "compose",
  "-p",
  project,
  "-f",
  "environments/testing/compose.yml",
];
const base = `http://127.0.0.1:${process.env.INTEGRATION_PORT ?? 18088}`;
const checks = [];
const password = "Integration-Segura-2026";
let started = false;
let failure;

function compose(args, options = {}) {
  const result = spawnSync("docker", [...prefix, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 1_200_000,
    maxBuffer: 30 * 1024 * 1024,
    windowsHide: true,
    env: { ...process.env, COMPOSE_PARALLEL_LIMIT: "1" },
    ...options,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Docker ${args[0]} falló (${result.status}): ${result.error?.message ?? (result.stderr || result.stdout)}`,
    );
  }
  return result.stdout;
}
function pg(service, database, user, sql) {
  return compose([
    "exec",
    "-T",
    service,
    "psql",
    "-U",
    user,
    "-d",
    database,
    "-At",
    "-c",
    sql,
  ]).trim();
}
const purchasesSql = (sql) =>
  pg("postgres-purchases", "purchases_db", "purchases_user", sql);
const authSql = (sql) => pg("postgres-auth", "auth_db", "auth_user", sql);
function inventorySql(sql) {
  return compose([
    "exec",
    "-T",
    "-e",
    "MYSQL_PWD=inventory_password",
    "mysql-inventory",
    "mysql",
    "-u",
    "inventory_user",
    "-N",
    "-B",
    "-D",
    "inventory_db",
    "-e",
    sql,
  ]).trim();
}
async function http(
  route,
  { method = "GET", token, data, key, expected = 200 } = {},
) {
  const response = await fetch(base + route, {
    method,
    signal: AbortSignal.timeout(20000),
    headers: {
      Accept: "application/json",
      // Docker se ejecuta sincrónicamente; durante esa espera no se procesan
      // cierres de sockets keep-alive. Cada petición usa una conexión nueva.
      Connection: "close",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const body = await response.json();
  assert.equal(
    response.status,
    expected,
    `${method} ${route}: ${JSON.stringify(body)}`,
  );
  assert.equal(body.statusCode, expected);
  assert.ok(
    response.headers.get("x-request-id"),
    "Falta requestId a través del edge",
  );
  if (body.code === "PROJECTION_NOT_READY")
    assert.equal(response.headers.get("retry-after"), "2");
  return body;
}
async function eventually(label, task, timeout = 150000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await task();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Tiempo agotado: ${label}. ${last?.message ?? ""}`);
}
function passed(name) {
  checks.push(name);
  console.log(`OK ${name}`);
}

async function waitInternal(label, url) {
  await eventually(
    label,
    () => {
      compose([
        "exec",
        "-T",
        "gateway",
        "node",
        "-e",
        `fetch('${url}', {signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.ok?0:1)).catch(e=>{console.error(e.message);process.exit(1)})`,
      ]);
      return true;
    },
    600000,
  );
}
const systemTokens = (response) =>
  Object.fromEntries(
    [response.data, ...(response.data.tokens ?? [])].map((entry) => [
      JSON.parse(Buffer.from(entry.accessToken.split(".")[1], "base64url"))
        .system,
      entry.accessToken,
    ]),
  );

try {
  const existing = compose(["ps", "-aq"]).trim();
  if (existing && !process.argv.includes("--reuse"))
    throw new Error(
      "El proyecto de integración ya existe. Usa --reuse únicamente para este entorno desechable o elimínalo antes.",
    );
  started = true;
  console.log("Preparando el entorno aislado de integración...");
  if (!process.argv.includes("--skip-build")) {
    for (const service of [
      "auth",
      "inventory",
      "purchases",
      "gateway",
      "frontend-admin",
      "frontend-inventory",
      "frontend-purchases",
      "edge",
    ]) {
      console.log(`Construyendo ${service}...`);
      compose(["build", service]);
    }
  }
  compose([
    "up",
    "-d",
    "--no-build",
    "--wait",
    "--wait-timeout",
    "600",
    "postgres-auth",
    "postgres-purchases",
    "mysql-inventory",
    "kafka",
  ]);
  // Ejecutar los trabajos de preparación una vez evita repetir la creación
  // de tópicos y las migraciones al iniciar cada servicio dependiente.
  compose(["run", "--rm", "--no-deps", "kafka-init"]);
  compose(["run", "--rm", "--no-deps", "recovery-init"]);
  console.log("Arrancando Gateway...");
  compose(["up", "-d", "--no-build", "--no-deps", "gateway"]);
  await waitInternal("Gateway disponible", "http://127.0.0.1:3000/health/live");
  for (const [service, url] of [
    ["auth", "http://auth:3001/health/live"],
    ["inventory", "http://inventory:8081/health/live"],
    ["purchases", "http://purchases:8000/health/live"],
  ]) {
    console.log(`Arrancando ${service}...`);
    if (service === "purchases")
      compose(["run", "--rm", "--no-deps", "purchases-migrate"]);
    compose(["up", "-d", "--no-build", "--no-deps", service]);
    await waitInternal(`${service} disponible`, url);
  }
  compose([
    "up",
    "-d",
    "--no-build",
    "--no-deps",
    "purchases-user",
    "purchases-product",
    "frontend-admin",
    "frontend-inventory",
    "frontend-purchases",
  ]);
  compose(["up", "-d", "--no-build", "--no-deps", "edge"]);
  await eventually(
    "OpenAPI de Compras a través de Nginx y Gateway",
    async () => {
      const response = await fetch(base + "/api/purchases/openapi.json", {
        headers: { Connection: "close" },
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await response.arrayBuffer();
      return true;
    },
    120000,
  );
  for (const route of ["/", "/inventario/", "/compras/"]) {
    const response = await fetch(base + route, {
      headers: { Connection: "close" },
      signal: AbortSignal.timeout(20000),
    });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<html/);
  }
  compose(
    [
      "exec",
      "-T",
      "-e",
      "BOOTSTRAP_ADMIN_EMAIL=integration-admin@example.com",
      "-e",
      "BOOTSTRAP_ADMIN_GIVEN_NAMES=Integration",
      "-e",
      "BOOTSTRAP_ADMIN_FIRST_SURNAME=Admin",
      "-e",
      "OUTBOX_PUBLISHER_ENABLED=false",
      "auth",
      "node",
      "dist/cli/bootstrap-admin.js",
    ],
    { input: `${password}\n${password}\n` },
  );
  const admin = systemTokens(
    await http("/api/auth/login", {
      method: "POST",
      data: { email: "integration-admin@example.com", password },
    }),
  );
  const adminId = (await http("/api/auth/me", { token: admin.INVENTORY })).data
    .id;
  const suffix = randomUUID().slice(0, 8);
  const email = `integration-${suffix}@example.com`;
  const user = (
    await http("/api/auth/users", {
      method: "POST",
      token: admin.INVENTORY,
      expected: 201,
      data: {
        email,
        givenNames: "Integration",
        firstSurname: "Operator",
        password,
        assignments: [
          { system: "INVENTORY", role: "INVENTORY_MANAGER" },
          { system: "PURCHASES", role: "PURCHASES_AGENT" },
        ],
        // El login sin sistema (consola) entrega los tokens de ambos sistemas.
        consoleAccess: true,
      },
    })
  ).data;
  const operator = systemTokens(
    await http("/api/auth/login", {
      method: "POST",
      data: { email, password },
    }),
  );
  await http("/api/inventory/products", {
    token: operator.PURCHASES,
    expected: 403,
  });
  await http("/api/purchases/orders", {
    token: operator.INVENTORY,
    expected: 403,
  });
  assert.equal(
    (await http("/api/auth/me", { token: operator.PURCHASES })).data
      .fullName,
    "Integration Operator",
  );
  passed("Bootstrap, login, perfil operativo y aislamiento de tokens");

  let product = await eventually(
    "Usuario en Inventory y producto creado",
    async () =>
      (
        await http("/api/inventory/products", {
          method: "POST",
          token: operator.INVENTORY,
          expected: 201,
          data: {
            sku: `INT-${suffix}`,
            name: "Producto integración",
            stockOnHand: 12,
          },
        })
      ).data,
  );
  assert.equal(product.createdBy, user.id);
  await eventually("Usuario en Purchases y proyección del producto", async () =>
    (
      await http(`/api/purchases/products?search=INT-${suffix}`, {
        token: operator.PURCHASES,
      })
    ).data.some((row) => row.productId === product.id),
  );
  assert.equal(
    (
      await http(
        `/api/inventory/products?sku=INT-${suffix}&stockAtMost=12&sort=stockOnHand`,
        { token: operator.INVENTORY },
      )
    ).meta.total,
    1,
  );
  passed("Kafka distribuye usuarios a ambos dominios y productos a Compras");

  const orderInput = {
    supplierName: `Proveedor ${suffix}`,
    lines: [{ productId: product.id, quantity: 2, unitPrice: "10.25" }],
  };
  const key = randomUUID();
  const orders = await Promise.all(
    [0, 1].map(() =>
      http("/api/purchases/orders", {
        method: "POST",
        token: operator.PURCHASES,
        expected: 201,
        key,
        data: orderInput,
      }),
    ),
  );
  assert.equal(orders[0].data.id, orders[1].data.id);
  let order = orders[0].data;
  assert.equal(order.totalAmount, "20.50");
  const submitKey = randomUUID();
  const submitted = await Promise.all(
    [0, 1].map(() =>
      http(`/api/purchases/orders/${order.id}/submit`, {
        method: "POST",
        token: operator.PURCHASES,
        key: submitKey,
        data: { expectedVersion: order.version },
      }),
    ),
  );
  assert.deepEqual(submitted[0].data, submitted[1].data);
  order = submitted[0].data;
  assert.equal(order.status, "SUBMITTED");
  assert.equal(
    purchasesSql(
      `SELECT count(*) FROM purchase_orders WHERE id = '${order.id}'`,
    ),
    "1",
  );
  passed("Crear y enviar simultáneamente mantiene una sola orden idempotente");

  const updateProduct = async (changes) => {
    product = (
      await http(`/api/inventory/products/${product.id}`, {
        method: "PUT",
        token: operator.INVENTORY,
        data: {
          expectedVersion: product.version,
          sku: product.sku,
          name: product.name,
          stockOnHand: product.stockOnHand,
          active: product.active,
          ...changes,
        },
      })
    ).data;
    return product;
  };
  const frozenLines = structuredClone(order.lines);
  await updateProduct({
    name: "Producto actualizado",
    stockOnHand: 8,
    reason: "Conteo de integración",
  });
  await eventually(
    "Producto actualizado en Purchases",
    async () =>
      (
        await http(`/api/purchases/products?search=INT-${suffix}`, {
          token: operator.PURCHASES,
        })
      ).data[0]?.entityVersion === product.version,
  );
  const historical = (
    await http(`/api/purchases/orders/${order.id}`, {
      token: operator.PURCHASES,
    })
  ).data;
  for (const [index, line] of frozenLines.entries()) {
    for (const field of [
      "nameSnapshot",
      "skuSnapshot",
      "unit",
      "unitPrice",
      "quantity",
      "lineTotal",
    ])
      assert.deepEqual(historical.lines[index][field], line[field]);
  }
  assert.equal(
    (
      await http(`/api/inventory/products/${product.id}`, {
        token: operator.INVENTORY,
      })
    ).data.stockOnHand,
    8,
  );
  assert.equal(
    (
      await http(`/api/inventory/products/${product.id}/stock-adjustments`, {
        token: operator.INVENTORY,
      })
    ).meta.total,
    2,
  );
  assert.equal(
    (
      await http(
        `/api/purchases/orders?search=${suffix}&createdFrom=2020-01-01T00:00:00Z&createdTo=2100-01-01T00:00:00Z`,
        { token: operator.PURCHASES },
      )
    ).meta.total,
    1,
  );
  assert.equal(
    (
      await http(`/api/purchases/suppliers?search=${suffix}`, {
        token: operator.PURCHASES,
      })
    ).data[0].orderCount,
    1,
  );
  passed("Snapshots históricos, dinero exacto, ajustes y consultas opcionales");

  const { verifyBrowser } = await import("./browser.mjs");
  await verifyBrowser({
    base,
    email,
    password,
    product,
    suffix,
    artifacts,
    passed,
  });

  compose(["stop", "kafka"]);
  await updateProduct({ name: "Guardado durante caída Kafka" });
  const changedUser = (
    await http(`/api/auth/users/${user.id}`, {
      method: "PUT",
      token: admin.INVENTORY,
      data: {
        expectedVersion: user.version,
        givenNames: "Usuario actualizado sin Kafka",
      },
    })
  ).data;
  assert.ok(
    Number(
      authSql(
        `SELECT count(*) FROM outbox_events WHERE aggregate_id = '${user.id}' AND status <> 'PUBLISHED'`,
      ),
    ) > 0,
  );
  assert.ok(
    Number(
      inventorySql(
        `SELECT count(*) FROM outbox_events WHERE aggregate_id = UUID_TO_BIN('${product.id}') AND status <> 'PUBLISHED'`,
      ),
    ) > 0,
  );
  compose(["start", "kafka"]);
  await eventually(
    "Outboxes y proyecciones tras reiniciar Kafka",
    async () => {
      const catalog = await http(
        `/api/purchases/products?search=INT-${suffix}`,
        {
          token: operator.PURCHASES,
        },
      );
      return (
        catalog.data[0]?.entityVersion === product.version &&
        purchasesSql(
          `SELECT entity_version FROM user_projections WHERE user_id = '${user.id}'`,
        ) === String(changedUser.version)
      );
    },
    600000,
  );
  passed("Escrituras durante caída Kafka se recuperan sin pérdida");

  // La recuperación del broker puede tardar varios minutos. Renovar por login
  // mantiene la ventana real de 900 s sin relajar la validación de JWT.
  for (const [tokens, accountEmail] of [
    [operator, email],
    [admin, "integration-admin@example.com"],
  ]) {
    Object.assign(
      tokens,
      systemTokens(
        await http("/api/auth/login", {
          method: "POST",
          data: { email: accountEmail, password },
        }),
      ),
    );
  }

  // Las verificaciones de crash, DLQ y reconstrucción se ejecutan dentro de la
  // misma red y las mismas bases; nunca sobre el entorno de desarrollo.
  const context = {
    product,
    order,
    user: changedUser,
    operator,
    admin,
    adminId,
    suffix,
  };
  const { verifyRecovery } = await import("./recovery.mjs");
  await verifyRecovery({
    compose,
    purchasesSql,
    inventorySql,
    http,
    eventually,
    passed,
    context,
    updateProduct,
  });

  const { verifyPasswordInBrowser } = await import("./browser.mjs");
  await verifyPasswordInBrowser({ base, email, password, passed });
  assert.equal(
    authSql(
      `SELECT count(*) FROM refresh_sessions WHERE user_id = '${user.id}' AND revoked_at IS NULL`,
    ),
    "0",
  );
  assert.equal(
    authSql(
      // Cambio propio: el registro afectado y quien lo hizo son el mismo usuario.
      `SELECT count(*) FROM logbook WHERE action = 'PASSWORD_CHANGED' AND affected_table = 'users' AND record_id = '${user.id}' AND user_application = '${user.id}'`,
    ),
    "1",
  );
  await http("/api/auth/login", {
    method: "POST",
    data: { email, password },
    expected: 401,
  });
  await http("/api/auth/login", {
    method: "POST",
    data: { email, password: "Integration-Nueva-2026" },
  });
  passed(
    "Contraseña central revoca todas las familias y exige las nuevas credenciales",
  );
  const { verifyDevelopmentSeeds } = await import("./seeds.mjs");
  await verifyDevelopmentSeeds({
    base,
    http,
    authSql,
    inventorySql,
    purchasesSql,
    eventually,
    admin,
    passed,
  });
  console.log(
    `Integración completada: ${checks.length} verificaciones reales.`,
  );
} catch (error) {
  failure = [error.message, error.cause?.message].filter(Boolean).join(": ");
  console.error(failure);
  process.exitCode = 1;
} finally {
  if (started) {
    try {
      writeFileSync(
        path.join(artifacts, "services.jsonl"),
        compose(["ps", "-a", "--format", "json"]),
      );
    } catch {
      /* conservar el diagnóstico principal */
    }
    try {
      writeFileSync(
        path.join(artifacts, "compose.log"),
        compose(["logs", "--no-color"]),
      );
    } catch {
      /* conservar el error original */
    }
    if (!process.argv.includes("--keep")) {
      try {
        compose(["down", "--volumes", "--remove-orphans"]);
      } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
      }
    }
  }
  writeFileSync(
    path.join(artifacts, "result.json"),
    JSON.stringify(
      {
        completedAt: new Date().toISOString(),
        status: process.exitCode ? "failed" : "passed",
        base,
        checks,
        ...(failure ? { failure } : {}),
      },
      null,
      2,
    ),
  );
}
