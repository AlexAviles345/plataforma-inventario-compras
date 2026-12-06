import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readEnvFile } from "./project.mjs";

const directory = fileURLToPath(
  new URL("../environments/production/", import.meta.url),
);
// Jenkins credentials(Secret file) entrega una ruta absoluta en ENV_FILE.
const envFile = process.env.ENV_FILE
  ? path.resolve(process.env.ENV_FILE)
  : path.join(directory, ".env");
const composeFile = path.join(directory, "compose.yml");
const credentialKeys = [
  "JWT_SECRET",
  "POSTGRES_ADMIN_PASSWORD",
  "AUTH_DB_PASSWORD",
  "PURCHASES_DB_PASSWORD",
  "INVENTORY_DB_PASSWORD",
  "MYSQL_ROOT_PASSWORD",
  "DJANGO_SECRET_KEY",
  "BOOTSTRAP_ADMIN_PASSWORD",
];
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
    let template = readFileSync(path.join(directory, ".env.example"), "utf8")
      .replaceAll("inventario.example.com", domain)
      .replace("admin@example.com", `admin@${domain}`);
    for (const key of credentialKeys) {
      const value =
        key === "BOOTSTRAP_ADMIN_PASSWORD"
          ? `Admin-${randomBytes(24).toString("base64url")}-9aA`
          : randomBytes(48).toString("base64url");
      template = template.replace(`REEMPLAZAR_${key}`, value);
    }
    writeFileSync(targetEnv, template, { mode: 0o600, flag: "wx" });
  }
  mkdirSync(path.join(targetDirectory, "tls"), {
    recursive: true,
    mode: 0o700,
  });
  console.log(
    "Archivo .env preparado sin sobrescribir configuración existente.",
  );
  console.log(
    "Revisa environments/production/.env y proporciona el certificado y la clave TLS.",
  );
  console.log(
    "Sube el .env a Jenkins como Secret file con ID inventory-production-env; no se imprime.",
  );
}

function compose(command) {
  if (!existsSync(envFile))
    throw new Error(
      "Falta el archivo env. Configura ENV_FILE desde Jenkins o ejecuta prod:setup.",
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

export function requireProductionFiles(
  file = envFile,
  overrides = process.env,
) {
  if (!existsSync(file))
    throw new Error(
      "Falta el archivo env. Configura ENV_FILE desde Jenkins o ejecuta prod:setup.",
    );
  const env = { ...readEnvFile(file), ...overrides };
  for (const key of credentialKeys) {
    if (!env[key] || env[key].startsWith("REEMPLAZAR_"))
      throw new Error(
        `Falta un valor real para ${key} en ENV_FILE. Si usabas secretos separados, migra sus valores al env sin regenerarlos.`,
      );
  }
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
    TLS_CERT_FILE: "tls/fullchain.pem",
    TLS_KEY_FILE: "tls/privkey.pem",
  })) {
    const target = path.resolve(directory, env[key] || fallback);
    if (!existsSync(target) || readFileSync(target).length === 0)
      throw new Error(
        `Falta el archivo de ${key}. Configura su ruta en ENV_FILE antes de iniciar.`,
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
      case "build":
      case "up":
        requireProductionFiles();
        if (action === "build" || !options.has("--no-build")) {
          for (const service of [
            "auth",
            "inventory",
            "purchases",
            "frontend-admin",
            "frontend-inventory",
            "frontend-purchases",
            "nginx-edge",
          ])
            compose(["build", service]);
        }
        if (action === "build") break;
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
        requireProductionFiles();
        compose(["config", "--quiet"]);
        break;
      default:
        throw new Error(
          "Uso: node tools/production.mjs <setup|build|up|down|status|logs|config>",
        );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
