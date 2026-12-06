import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setupProduction } from "./production.mjs";
import { seedPlatform } from "./seeds/run.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const artifacts = path.join(root, ".production-artifacts");
const project = "inventory-production-smoke";
const port = 18443;
const checks = [];
let started = false;
let failure;
mkdirSync(artifacts, { recursive: true, mode: 0o700 });
const envFile = path.join(artifacts, ".env");
const prefix = [
  "compose",
  "-p",
  project,
  "--env-file",
  envFile,
  "-f",
  "environments/production/compose.yml",
];

function docker(args) {
  const result = spawnSync("docker", args, {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    timeout: 1200000,
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, COMPOSE_PARALLEL_LIMIT: "1" },
  });
  if (result.error || result.status !== 0)
    throw new Error(
      `Docker ${args[0]}: ${result.error?.message ?? result.stderr}`,
    );
  return result.stdout;
}
const compose = (args) => docker([...prefix, ...args]);
const passed = (name) => {
  checks.push(name);
  console.log(`OK ${name}`);
};

function request(route, { method = "GET", token, data } = {}) {
  return new Promise((resolve, reject) => {
    // Exclusivo de esta sonda con certificado autofirmado; no modifica la
    // confianza TLS del proceso, de los navegadores ni de producción.
    const req = https.request(
      {
        hostname: "127.0.0.1",
        port,
        path: route,
        method,
        rejectUnauthorized: false,
        agent: false,
        headers: {
          Host: `localhost:${port}`,
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(data ? { "Content-Type": "application/json" } : {}),
        },
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("error", reject);
        response.on("end", () => {
          let body;
          try {
            body = JSON.parse(text);
          } catch {
            body = text;
          }
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body,
          });
        });
      },
    );
    req.setTimeout(20000, () =>
      req.destroy(new Error("Tiempo agotado en HTTPS.")),
    );
    req.on("error", reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}
async function eventually(label, task) {
  const deadline = Date.now() + 180000;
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

try {
  setupProduction(artifacts, "localhost");
  let env = readFileSync(envFile, "utf8");
  const replacements = {
    PUBLIC_HOST: "localhost",
    PUBLIC_ORIGIN: `https://localhost:${port}`,
    HTTPS_PORT: String(port),
    HTTP_PORT: "18089",
    HTTP_BIND: "127.0.0.1",
    IMAGE_PREFIX: "techdistribution-smoke",
    IMAGE_TAG: "verification",
    BOOTSTRAP_ADMIN_EMAIL: "admin@localhost.test",
    EDGE_SUBNET: "172.30.81.0/24",
    EDGE_PROXY_IP: "172.30.81.10",
    JWT_SECRET_FILE: "secrets/jwt_secret",
    AUTH_DB_PASSWORD_FILE: "secrets/auth_db_password",
    PURCHASES_DB_PASSWORD_FILE: "secrets/purchases_db_password",
    INVENTORY_DB_PASSWORD_FILE: "secrets/inventory_db_password",
    MYSQL_ROOT_PASSWORD_FILE: "secrets/mysql_root_password",
    DJANGO_SECRET_KEY_FILE: "secrets/django_secret_key",
    ADMIN_PASSWORD_FILE: "secrets/admin_password",
    TLS_CERT_FILE: "tls/fullchain.pem",
    TLS_KEY_FILE: "tls/privkey.pem",
  };
  for (const [key, raw] of Object.entries(replacements)) {
    const value = key.endsWith("_FILE")
      ? path.join(artifacts, raw).replaceAll("\\", "/")
      : raw;
    const line = `${key}=${value}`;
    env = new RegExp(`^${key}=.*$`, "m").test(env)
      ? env.replace(new RegExp(`^${key}=.*$`, "m"), line)
      : `${env}\n${line}\n`;
  }
  writeFileSync(envFile, env);
  if (compose(["ps", "-aq"]).trim() && !process.argv.includes("--reuse"))
    throw new Error(
      "Ya existe el proyecto de pruebas de producción; usa --reuse solo para este entorno.",
    );
  started = true;
  const tls = path.join(artifacts, "tls");
  if (!existsSync(path.join(tls, "fullchain.pem")))
    docker([
      "run",
      "--rm",
      "--network",
      "none",
      "--user",
      "0",
      "--mount",
      `type=bind,source=${tls},target=/tls`,
      "--entrypoint",
      "bash",
      "confluentinc/cp-kafka:7.4.0",
      "-c",
      "openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1 -keyout /tls/privkey.pem -out /tls/fullchain.pem 2>/dev/null && chmod 444 /tls/privkey.pem /tls/fullchain.pem",
    ]);
  if (!process.argv.includes("--skip-build")) {
    for (const service of [
      "auth",
      "inventory",
      "purchases",
      "gateway",
      "frontend-admin",
      "frontend-inventory",
      "frontend-purchases",
      "nginx-edge",
    ]) {
      console.log(`Construyendo imagen de producción: ${service}...`);
      compose(["build", service]);
    }
  }
  console.log("Iniciando el Compose de producción en un proyecto aislado...");
  compose(["up", "-d", "--no-build", "--wait", "--wait-timeout", "1200"]);
  passed(
    "Toda la plataforma arranca con secretos, migraciones, redes privadas y HTTPS",
  );
  for (const route of ["/", "/inventario/", "/compras/"]) {
    const response = await request(route);
    assert.equal(response.status, 200);
    assert.match(response.body, /<html/);
  }
  const redirected = await fetch("http://127.0.0.1:18089/", {
    redirect: "manual",
  });
  assert.equal(redirected.status, 308);
  assert.equal(
    redirected.headers.get("location"),
    `https://localhost:${port}/`,
  );
  for (const route of [
    "/docs",
    "/api/auth/openapi.json",
    "/api/inventory/openapi.json",
    "/api/purchases/openapi.json",
  ])
    assert.equal((await request(route)).status, 404);
  passed(
    "Tres frontends, redirección a HTTPS y documentación de desarrollo oculta",
  );

  const password = readFileSync(
    path.join(artifacts, "secrets/admin_password"),
    "utf8",
  ).trim();
  async function login(value, status = 200) {
    const response = await request("/api/auth/login", {
      method: "POST",
      data: { email: "admin@localhost.test", password: value },
    });
    assert.equal(response.status, status);
    return response;
  }
  const credentialStateFile = path.join(artifacts, "credential-state.json");
  const previousCredentials = existsSync(credentialStateFile)
    ? JSON.parse(readFileSync(credentialStateFile, "utf8"))
    : {};
  let currentPassword;
  let session;
  for (const candidate of new Set(
    [previousCredentials.pending, previousCredentials.current, password].filter(
      Boolean,
    ),
  )) {
    const response = await request("/api/auth/login", {
      method: "POST",
      data: { email: "admin@localhost.test", password: candidate },
    });
    if (response.status === 200) {
      session = response;
      currentPassword = candidate;
      break;
    }
    assert.equal(response.status, 401, "Login inicial de la sonda");
  }
  assert.ok(
    session,
    "Las credenciales del administrador de prueba deben funcionar.",
  );
  const cookies = session.headers["set-cookie"];
  assert.ok(
    cookies.some(
      (cookie) =>
        cookie.startsWith("td_refresh=") &&
        /HttpOnly/i.test(cookie) &&
        /Secure/i.test(cookie),
    ),
  );
  assert.ok(
    cookies.some(
      (cookie) => cookie.startsWith("td_csrf=") && /Secure/i.test(cookie),
    ),
  );
  const tokens = Object.fromEntries(
    [session.body.data, ...(session.body.data.tokens ?? [])].map((entry) => [
      JSON.parse(Buffer.from(entry.accessToken.split(".")[1], "base64url"))
        .system,
      entry.accessToken,
    ]),
  );
  const stats = await request("/api/auth/users/stats", {
    token: tokens.INVENTORY,
  });
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.totalUsers, 1);
  for (const [route, token] of [
    ["/api/inventory/products", tokens.INVENTORY],
    ["/api/purchases/orders", tokens.PURCHASES],
  ])
    await eventually("proyección del único administrador", async () => {
      const response = await request(route, { token });
      if (response.status !== 200) return false;
      assert.equal(response.body.meta.total, 0);
      return true;
    });
  passed(
    "Únicamente existe el administrador inicial; productos y órdenes vacíos y cookies Secure",
  );
  await assert.rejects(
    seedPlatform({ baseUrl: "http://127.0.0.1:18089" }),
    /Se rechazó el seed/,
  );
  passed(
    "El seed se rechaza ante el entorno de producción antes de cualquier escritura",
  );

  const changed = `Nueva-${randomBytes(24).toString("base64url")}-9aA`;
  // Conservar ambos candidatos permite diagnosticar una respuesta perdida tras
  // el commit sin restablecer la cuenta ni repetir una escritura a ciegas.
  writeFileSync(
    credentialStateFile,
    JSON.stringify({ current: currentPassword, pending: changed }),
    { mode: 0o600 },
  );
  assert.equal(
    (
      await request("/api/auth/me/password", {
        method: "PUT",
        token: tokens.INVENTORY,
        data: { currentPassword, newPassword: changed },
      })
    ).status,
    200,
  );
  compose(["run", "--rm", "--no-deps", "auth-init"]);
  await login(password, 401);
  session = await login(changed);
  assert.equal(
    (
      await request("/api/auth/users/stats", {
        token: session.body.data.accessToken,
      })
    ).body.data.totalUsers,
    1,
  );
  passed(
    "Repetir el bootstrap no duplica el administrador ni restablece su contraseña",
  );
  compose([
    "up",
    "-d",
    "--no-deps",
    "--force-recreate",
    "--wait",
    "postgres-auth",
  ]);
  await eventually(
    "persistencia de Auth tras recrear su contenedor de base de datos",
    async () => {
      const response = await request("/api/auth/login", {
        method: "POST",
        data: { email: "admin@localhost.test", password: changed },
      });
      return response.status === 200;
    },
  );
  passed(
    "El administrador y su nueva contraseña persisten al recrear PostgreSQL",
  );
} catch (error) {
  failure = error.message;
  console.error(failure);
  process.exitCode = 1;
} finally {
  if (started) {
    try {
      writeFileSync(
        path.join(artifacts, "compose.log"),
        compose(["logs", "--no-color"]),
      );
    } catch {
      /* preservar el fallo principal */
    }
    if (!process.argv.includes("--keep")) {
      try {
        compose(["down", "--volumes", "--remove-orphans"]);
      } catch (error) {
        failure ??= error.message;
        process.exitCode = 1;
      }
    }
  }
  writeFileSync(
    path.join(artifacts, "result.json"),
    JSON.stringify(
      {
        completedAt: new Date().toISOString(),
        status: failure ? "failed" : "passed",
        checks,
        ...(failure ? { failure } : {}),
      },
      null,
      2,
    ) + "\n",
  );
}
