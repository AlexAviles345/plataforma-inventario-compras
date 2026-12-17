import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  readEnvFile,
  servicePaths,
  repositoryRoot,
  npmCommand,
} from "../project.mjs";
import * as integrationData from "./data.mjs";
import * as showcaseData from "./showcase.mjs";

class ApiError extends Error {
  constructor(method, route, response, body) {
    super(
      `${method} ${route}: HTTP ${response.status}, ${body.code ?? ""} ${body.message ?? ""}`,
    );
    this.status = response.status;
    this.code = body.code;
    const retryAfter = Number(response.headers?.get?.("retry-after"));
    this.retryAfter = Number.isFinite(retryAfter) ? retryAfter : null;
  }
}

export function seedOrigin(
  environment,
  configured,
  { allowInternal = false } = {},
) {
  if (
    !["development", "testing"].includes(environment) ||
    process.env.NODE_ENV === "production"
  )
    throw new Error(
      "Los seeds solo están permitidos en development o testing.",
    );
  const url = new URL(
    configured ??
      (environment === "testing"
        ? "http://127.0.0.1:18088"
        : "http://127.0.0.1:5173"),
  );
  if (
    url.protocol !== "http:" ||
    ![
      "127.0.0.1",
      "localhost",
      "[::1]",
      ...(allowInternal ? ["auth", "inventory", "purchases"] : []),
    ].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "SEED_BASE_URL debe ser un origen HTTP de loopback sin credenciales ni rutas.",
    );
  return url.origin;
}

// Nginx y Vite publican las APIs como /api-1 (Auth), /api-2 (Inventory) y
// /api-3 (Purchases). Los seeds escriben la ruta interna del servicio y la
// traducen solo cuando pasan por ese origen público.
const PUBLIC_API_PREFIX = {
  auth: "/api-1",
  inventory: "/api-2",
  purchases: "/api-3",
};

export function publicRoute(route) {
  return route.replace(
    /^\/api\/(auth|inventory|purchases)(?=\/|$)/,
    (_, domain) => PUBLIC_API_PREFIX[domain],
  );
}

export async function requireDevelopmentAuth(
  origin,
  { internal = false } = {},
) {
  // Auth prohíbe DOCS_ENABLED=true en NODE_ENV=production. Comprobar antes de
  // ejecutar el bootstrap o cualquier escritura; no seguir redirecciones HTTPS.
  let schema;
  try {
    const route = "/api/auth/openapi.json";
    const response = await fetch(
      origin + (internal ? route : publicRoute(route)),
      {
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { Connection: "close" },
      },
    );
    if (!response.ok) throw new Error();
    schema = await response.json();
  } catch {
    throw new Error(
      "Se rechazó el seed: Auth debe estar activo en desarrollo con su OpenAPI habilitado.",
    );
  }
  if (schema.info?.title !== "TechDistribution Auth Service")
    throw new Error(
      "Se rechazó el seed: no es el Auth de desarrollo esperado.",
    );
}

function bootstrap(environment, email, password, names) {
  let command,
    args,
    cwd,
    env = { ...process.env, OUTBOX_PUBLISHER_ENABLED: "false" };
  if (environment === "testing") {
    command = "docker";
    args = [
      "compose",
      "-p",
      "inventory-integration",
      "-f",
      "environments/testing/compose.yml",
      "exec",
      "-T",
      "-e",
      `BOOTSTRAP_ADMIN_EMAIL=${email}`,
      "-e",
      `BOOTSTRAP_ADMIN_GIVEN_NAMES=${names.givenNames}`,
      "-e",
      `BOOTSTRAP_ADMIN_FIRST_SURNAME=${names.firstSurname}`,
      "-e",
      `BOOTSTRAP_ADMIN_SECOND_SURNAME=${names.secondSurname}`,
      "-e",
      "OUTBOX_PUBLISHER_ENABLED=false",
      "auth",
      "node",
      "dist/cli/bootstrap-admin.js",
    ];
    cwd = repositoryRoot;
  } else {
    cwd = servicePaths.auth;
    const local = readEnvFile(path.join(cwd, ".env"));
    const effective = { ...local, ...process.env };
    if (
      !local ||
      effective.NODE_ENV === "production" ||
      !["127.0.0.1", "localhost", "::1"].includes(
        effective.DB_HOST ?? "127.0.0.1",
      )
    )
      throw new Error(
        "El bootstrap de seeds requiere el .env local de Auth y una base en loopback.",
      );
    if (!existsSync(path.join(cwd, "dist/cli/bootstrap-admin.js"))) {
      const [build, buildArgs, options] = npmCommand(["run", "build"]);
      const result = spawnSync(build, buildArgs, {
        cwd,
        stdio: "inherit",
        ...options,
      });
      if (result.error || result.status !== 0)
        throw new Error("No se pudo compilar el bootstrap de Auth.");
    }
    command = process.execPath;
    args = ["dist/cli/bootstrap-admin.js"];
    env = {
      ...env,
      BOOTSTRAP_ADMIN_EMAIL: email,
      BOOTSTRAP_ADMIN_GIVEN_NAMES: names.givenNames,
      BOOTSTRAP_ADMIN_FIRST_SURNAME: names.firstSurname,
      BOOTSTRAP_ADMIN_SECOND_SURNAME: names.secondSurname,
    };
  }
  const result = spawnSync(command, args, {
    cwd,
    env,
    input: `${password}\n`,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error || result.status !== 0)
    throw new Error(
      `No se pudo ejecutar el bootstrap de desarrollo: ${result.error?.message ?? result.stderr}`,
    );
  console.log(result.stdout.trim());
}

const keyFor = (name) => {
  const bytes = createHash("sha256")
    .update(`techdistribution-demo:v1:${name}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export async function seedPlatform({
  environment = "development",
  baseUrl,
  adminEmail,
  adminPassword,
  scope = "all",
  skipBootstrap = false,
  serviceOrigins,
  dataset,
} = {}) {
  const origin = seedOrigin(environment, baseUrl ?? process.env.SEED_BASE_URL);
  if (!["all", "administration", "inventory", "purchases"].includes(scope))
    throw new Error("Alcance de seed desconocido.");
  const allowInternal =
    environment === "testing" &&
    process.env.DEPLOY_ENV === "test" &&
    process.env.SEED_ALLOW_INTERNAL === "true";
  const origins = Object.fromEntries(
    Object.entries(serviceOrigins ?? {}).map(([domain, value]) => [
      domain,
      seedOrigin(environment, value, { allowInternal }),
    ]),
  );
  // Desarrollo usa el conjunto amplio; las pruebas de integración, el reducido.
  dataset ??= environment === "testing" ? integrationData : showcaseData;
  const { users, products, orders, adjustments = [] } = dataset;
  const demoPassword = process.env.SEED_USER_PASSWORD ?? dataset.demoPassword;
  const adminNames = {
    givenNames: process.env.SEED_ADMIN_GIVEN_NAMES ?? "Administrador",
    firstSurname: process.env.SEED_ADMIN_FIRST_SURNAME ?? "de demostración",
    secondSurname: process.env.SEED_ADMIN_SECOND_SURNAME ?? "",
  };
  await requireDevelopmentAuth(origins.auth ?? origin, {
    internal: Boolean(origins.auth),
  });
  adminEmail ??=
    process.env.SEED_ADMIN_EMAIL ??
    (environment === "testing"
      ? "integration-admin@example.com"
      : "admin.demo@example.com");
  adminPassword ??=
    process.env.SEED_ADMIN_PASSWORD ??
    (environment === "testing"
      ? "Integration-Segura-2026"
      : "Desarrollo-Seguro-2026");
  if (!skipBootstrap && ["all", "administration"].includes(scope))
    bootstrap(environment, adminEmail, adminPassword, adminNames);

  async function api(route, { method = "GET", token, data, key } = {}) {
    const domain = /^\/api\/(auth|inventory|purchases)(?:\/|$)/.exec(
      route,
    )?.[1];
    const target = origins[domain]
      ? origins[domain] + route
      : origin + publicRoute(route);
    const response = await fetch(target, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        Accept: "application/json",
        Connection: "close",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(data ? { "Content-Type": "application/json" } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = {
        code: "UPSTREAM_ERROR",
        message: "El servicio no devolvió JSON.",
      };
    }
    if (!response.ok) throw new ApiError(method, route, response, body);
    return body;
  }
  async function wait(label, task) {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      try {
        const value = await task();
        if (value) return value;
      } catch (error) {
        if (
          !(error instanceof ApiError) ||
          (!["PROJECTION_NOT_READY"].includes(error.code) &&
            ![502, 503, 504].includes(error.status))
        )
          throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(
      `Tiempo agotado esperando ${label}; revisa Kafka, outboxes y consumidores.`,
    );
  }
  async function list(route, token) {
    const items = [];
    for (let page = 1; ; page++) {
      const response = await api(
        `${route}${route.includes("?") ? "&" : "?"}limit=100&page=${page}`,
        { token },
      );
      items.push(...response.data);
      if (page >= response.meta.totalPages) return items;
    }
  }
  // Sin `system` la sesión es de la consola y exige su acceso explícito.
  async function login(email, password, system) {
    let data;
    // El login está limitado por IP. Si el límite se alcanza (por ejemplo, al
    // repetir el seed), se espera lo que indique Retry-After en vez de fallar.
    for (let attempt = 1; !data; attempt++) {
      try {
        ({ data } = await api("/api/auth/login", {
          method: "POST",
          data: { email, password, ...(system ? { system } : {}) },
        }));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 429 || attempt > 5)
          throw error;
        const seconds = Math.min(Math.max(error.retryAfter ?? 60, 1), 120);
        console.log(
          `Límite de inicios de sesión alcanzado; se reintentará en ${seconds} s.`,
        );
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      }
    }
    const claims = (token) =>
      JSON.parse(Buffer.from(token.split(".")[1], "base64url"));
    return Object.fromEntries([
      ["userId", claims(data.accessToken).sub],
      ...[data, ...(data.tokens ?? [])].map((entry) => [
        claims(entry.accessToken).system,
        entry.accessToken,
      ]),
    ]);
  }
  let admin;
  try {
    admin = await login(adminEmail, adminPassword);
  } catch {
    throw new Error(
      "No se pudo ingresar como administrador. Si ya existe uno, configura SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD; el bootstrap no lo reemplaza.",
    );
  }
  if (!admin.INVENTORY || !admin.PURCHASES)
    throw new Error(
      "El administrador del seed debe tener acceso ADMIN a ambos sistemas.",
    );
  if (["all", "administration"].includes(scope)) {
    const existingUsers = await list("/api/auth/users", admin.INVENTORY);
    for (const sample of users) {
      let user = existingUsers.find((item) => item.email === sample.email);
      if (user) continue;
      const { inactive, ...input } = sample;
      try {
        user = (
          await api("/api/auth/users", {
            method: "POST",
            token: admin.INVENTORY,
            data: { ...input, password: demoPassword },
          })
        ).data;
      } catch (error) {
        if (error.code !== "EMAIL_ALREADY_EXISTS") throw error;
        continue;
      }
      if (inactive)
        await api(`/api/auth/users/${user.id}`, {
          method: "PUT",
          token: admin.INVENTORY,
          data: { expectedVersion: user.version, active: false },
        });
    }
  }
  if (scope === "administration")
    return { users: users.length, products: 0, orders: 0 };
  console.log(
    "Usuarios de demostración disponibles; esperando las proyecciones.",
  );
  const catalogue = [];
  const newlyCreated = new Set();
  for (const sample of products) {
    if (scope === "purchases" && sample.inactive) {
      catalogue.push(null);
      continue;
    }
    if (scope === "purchases") {
      const matches = await wait(
        "catálogo del seed de Inventario en Compras",
        async () => {
          const items = await list(
            `/api/purchases/products?search=${encodeURIComponent(sample.sku)}`,
            admin.PURCHASES,
          );
          return items.find((item) => item.sku === sample.sku);
        },
      );
      catalogue.push({ id: matches.productId });
      continue;
    }
    const route = `/api/inventory/products?sku=${encodeURIComponent(sample.sku)}`;
    let product = await wait(
      "usuario de Auth en Inventario",
      async () => (await api(route, { token: admin.INVENTORY })).data,
    );
    product = product[0];
    if (!product) {
      const { inactive: _inactive, ...input } = sample;
      try {
        product = (
          await api("/api/inventory/products", {
            method: "POST",
            token: admin.INVENTORY,
            data: input,
          })
        ).data;
        newlyCreated.add(product.id);
      } catch (error) {
        if (error.code !== "SKU_ALREADY_EXISTS") throw error;
        product = (await api(route, { token: admin.INVENTORY })).data[0];
      }
    }
    catalogue.push(product);
  }
  if (["all", "purchases"].includes(scope))
    await wait("catálogo en Compras", async () => {
      const projected = await list("/api/purchases/products", admin.PURCHASES);
      return catalogue
        .filter((_, index) => !products[index].inactive)
        .every((product) =>
          projected.some((item) => item.productId === product.id),
        );
    });
  // Movimientos de existencias sobre productos recién creados.
  if (["all", "inventory"].includes(scope))
    for (const change of adjustments) {
      const index = products.findIndex((item) => item.sku === change.sku);
      const product = catalogue[index];
      if (!product || !newlyCreated.has(product.id)) continue;
      catalogue[index] = (
        await api(`/api/inventory/products/${product.id}`, {
          method: "PUT",
          token: admin.INVENTORY,
          data: {
            expectedVersion: product.version,
            sku: product.sku,
            name: change.name ?? product.name,
            stockOnHand: change.stockOnHand ?? product.stockOnHand,
            active: product.active,
            reason: change.reason,
          },
        })
      ).data;
    }
  if (["all", "purchases"].includes(scope)) {
    const sessions = new Map();
    for (const owner of new Set(orders.map((order) => order.owner)))
      sessions.set(
        owner,
        await login(users[owner].email, demoPassword, "PURCHASES"),
      );
    const lineData = (lines) =>
      lines.map(([index, quantity, unitPrice]) => ({
        productId: catalogue[index].id,
        quantity,
        unitPrice,
      }));
    // Una orden se reconoce por solicitante, proveedor y su posición entre las
    // del mismo par, así que se repiten proveedores sin duplicar al re-ejecutar.
    const seen = new Map();
    for (const sample of orders) {
      const { PURCHASES: token, userId } = sessions.get(sample.owner);
      const pair = `${sample.owner}:${sample.supplierName}`;
      const ordinal = seen.get(pair) ?? 0;
      seen.set(pair, ordinal + 1);
      const label = ordinal
        ? `${sample.supplierName}#${ordinal}`
        : sample.supplierName;
      const existing = (
        await wait("usuario operativo en Compras", () =>
          list(
            `/api/purchases/orders?search=${encodeURIComponent(sample.supplierName)}`,
            token,
          ),
        )
      )
        .filter(
          (item) =>
            item.supplierName === sample.supplierName &&
            item.requesterId === userId,
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      let order = existing[ordinal];
      if (!order) {
        order = (
          await api("/api/purchases/orders", {
            method: "POST",
            token,
            key: keyFor(`create:${userId}:${label}`),
            data: {
              supplierName: sample.supplierName,
              lines: lineData(sample.lines),
            },
          })
        ).data;
        if (sample.revisedLines)
          order = (
            await api(`/api/purchases/orders/${order.id}`, {
              method: "PUT",
              token,
              data: {
                expectedVersion: order.version,
                supplierName: sample.supplierName,
                lines: lineData(sample.revisedLines),
              },
            })
          ).data;
      }
      if (order.status === "DRAFT" && sample.status !== "DRAFT") {
        const action = sample.status === "SUBMITTED" ? "submit" : "cancel";
        await api(`/api/purchases/orders/${order.id}/${action}`, {
          method: "POST",
          token,
          key: keyFor(`${action}:${userId}:${label}`),
          data: {
            expectedVersion: order.version,
            ...(action === "cancel"
              ? { reason: sample.reason ?? "Cancelación de demostración" }
              : {}),
          },
        });
      }
    }
  }
  for (const [index, sample] of products.entries()) {
    const product = catalogue[index];
    if (sample.inactive && product && newlyCreated.has(product.id))
      await api(`/api/inventory/products/${product.id}`, {
        method: "PUT",
        token: admin.INVENTORY,
        data: {
          expectedVersion: product.version,
          sku: product.sku,
          name: product.name,
          stockOnHand: product.stockOnHand,
          active: false,
        },
      });
  }
  console.log(
    `Seed ${scope} completado. Los datos de los otros dominios se obtienen por Kafka.`,
  );
  console.log(
    "Las credenciales de demostración y el alcance están en environments/development/README.md.",
  );
  return {
    users: ["all", "administration"].includes(scope) ? users.length : 0,
    products: ["all", "inventory"].includes(scope) ? products.length : 0,
    orders: ["all", "purchases"].includes(scope) ? orders.length : 0,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const environment = args.includes("--environment")
    ? args[args.indexOf("--environment") + 1]
    : "development";
  seedPlatform({ environment }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
