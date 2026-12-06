import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEnvFile } from "./project.mjs";

const directory = fileURLToPath(
  new URL("../environments/production/", import.meta.url),
);
const envFile = path.join(directory, ".env");
const composeFile = path.join(directory, "compose.yml");
const args = process.argv.slice(2);
const action = args.shift();
const options = new Set(args);

export function setupProduction(targetDirectory, domain) {
  if (
    !domain ||
    !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(
      domain,
    )
  )
    throw new Error(
      "Uso: npm run prod:setup -- --domain inventario.example.com",
    );
  const targetEnv = path.join(targetDirectory, ".env");
  if (!existsSync(targetEnv)) {
    const template = readFileSync(path.join(directory, ".env.example"), "utf8")
      .replaceAll("inventario.example.com", domain)
      .replace("admin@example.com", `admin@${domain}`);
    writeFileSync(targetEnv, template, { mode: 0o600, flag: "wx" });
  }
  const secretsDirectory = path.join(targetDirectory, "secrets");
  mkdirSync(secretsDirectory, { recursive: true, mode: 0o700 });
  mkdirSync(path.join(targetDirectory, "tls"), {
    recursive: true,
    mode: 0o700,
  });
  for (const name of [
    "jwt_secret",
    "auth_db_password",
    "purchases_db_password",
    "inventory_db_password",
    "mysql_root_password",
    "django_secret_key",
    "admin_password",
  ]) {
    const target = path.join(secretsDirectory, name);
    if (existsSync(target)) continue;
    const value =
      name === "admin_password"
        ? `Admin-${randomBytes(24).toString("base64url")}-9aA`
        : randomBytes(48).toString("base64url");
    // El directorio 0700 protege los archivos en el host. Los archivos 0444
    // permiten leer el bind mount a los distintos UID no root de los servicios.
    writeFileSync(target, `${value}\n`, { mode: 0o444, flag: "wx" });
  }
  console.log(
    "Configuración y secretos preparados sin sobrescribir archivos existentes.",
  );
  console.log(
    "Revisa environments/production/.env y proporciona el certificado y la clave TLS.",
  );
  console.log(
    "La contraseña inicial está en environments/production/secrets/admin_password; no se imprime.",
  );
}

function compose(command) {
  if (!existsSync(envFile))
    throw new Error(
      "Ejecuta primero npm run prod:setup -- --domain tu-dominio.",
    );
  const result = spawnSync(
    "docker",
    ["compose", "--env-file", envFile, "-f", composeFile, ...command],
    {
      cwd: path.resolve(directory, "../.."),
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, COMPOSE_PARALLEL_LIMIT: "1" },
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Docker terminó con código ${result.status ?? 1}.`);
}

function requireProductionFiles() {
  if (!existsSync(envFile))
    throw new Error(
      "Ejecuta primero npm run prod:setup -- --domain tu-dominio.",
    );
  const env = { ...readEnvFile(envFile), ...process.env };
  const origin = new URL(env.PUBLIC_ORIGIN ?? "");
  if (
    origin.protocol !== "https:" ||
    origin.origin !== env.PUBLIC_ORIGIN ||
    origin.hostname !== env.PUBLIC_HOST
  )
    throw new Error(
      "PUBLIC_ORIGIN debe ser un origen HTTPS cuyo dominio coincida con PUBLIC_HOST.",
    );
  for (const [key, fallback] of Object.entries({
    JWT_SECRET_FILE: "secrets/jwt_secret",
    AUTH_DB_PASSWORD_FILE: "secrets/auth_db_password",
    PURCHASES_DB_PASSWORD_FILE: "secrets/purchases_db_password",
    INVENTORY_DB_PASSWORD_FILE: "secrets/inventory_db_password",
    MYSQL_ROOT_PASSWORD_FILE: "secrets/mysql_root_password",
    DJANGO_SECRET_KEY_FILE: "secrets/django_secret_key",
    ADMIN_PASSWORD_FILE: "secrets/admin_password",
    TLS_CERT_FILE: "tls/fullchain.pem",
    TLS_KEY_FILE: "tls/privkey.pem",
  })) {
    const target = path.resolve(directory, env[key] || fallback);
    if (!existsSync(target) || readFileSync(target).length === 0)
      throw new Error(
        `Falta el archivo de ${key}. Revisa environments/production/.env y proporciona secretos y TLS antes de iniciar.`,
      );
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  try {
    switch (action) {
      case "setup":
        setupProduction(
          directory,
          args.includes("--domain")
            ? args[args.indexOf("--domain") + 1]
            : undefined,
        );
        break;
      case "up":
        requireProductionFiles();
        if (!options.has("--no-build")) {
          for (const service of [
            "auth",
            "inventory",
            "purchases",
            "gateway",
            "frontend-admin",
            "frontend-inventory",
            "frontend-purchases",
            "nginx-edge",
          ])
            compose(["build", service]);
        }
        {
          const timeout =
            process.env.STARTUP_TIMEOUT_SECONDS ??
            readEnvFile(envFile)?.STARTUP_TIMEOUT_SECONDS ??
            "1200";
          if (
            !/^\d+$/.test(timeout) ||
            Number(timeout) < 60 ||
            Number(timeout) > 3600
          )
            throw new Error(
              "STARTUP_TIMEOUT_SECONDS debe estar entre 60 y 3600.",
            );
          compose([
            "up",
            "-d",
            "--no-build",
            "--wait",
            "--wait-timeout",
            timeout,
          ]);
        }
        break;
      case "down":
        compose(["down", "--remove-orphans"]);
        break;
      case "status":
        compose(["ps", "-a"]);
        break;
      case "logs":
        compose(["logs", "--tail=100", "--follow"]);
        break;
      case "config":
        compose(["config", "--quiet"]);
        break;
      default:
        throw new Error(
          "Uso: node tools/production.mjs <setup|up|down|status|logs|config>",
        );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
