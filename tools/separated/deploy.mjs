import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEnvFile } from "./project.mjs";

// Template copied to tools/deploy.mjs in each standalone repository.
const root = fileURLToPath(new URL("../", import.meta.url));
const app = JSON.parse(
  readFileSync(path.join(root, "deployment.json"), "utf8"),
).application;
const [action] = process.argv.slice(2);
const file = process.env.ENV_FILE && path.resolve(process.env.ENV_FILE);
const target = process.env.TARGET_ENV;

try {
  if (!["test", "prod"].includes(target) || !file || !existsSync(file))
    throw new Error(
      "Define TARGET_ENV=test|prod y ENV_FILE con el Secret file de Jenkins.",
    );
  const values = { ...readEnvFile(file), ...process.env };
  if (values.DEPLOY_ENV !== target || values.STACK_PREFIX !== `td-${target}`)
    throw new Error(
      "DEPLOY_ENV y STACK_PREFIX no corresponden al pipeline solicitado.",
    );
  const required = [
    "JWT_SECRET",
    ...{
      administration: [
        "POSTGRES_ADMIN_PASSWORD",
        "AUTH_DB_PASSWORD",
        "PURCHASES_DB_PASSWORD",
        "BOOTSTRAP_ADMIN_PASSWORD",
        "BOOTSTRAP_ADMIN_EMAIL",
      ],
      inventory: ["INVENTORY_DB_PASSWORD", "MYSQL_ROOT_PASSWORD"],
      purchases: ["PURCHASES_DB_PASSWORD", "DJANGO_SECRET_KEY"],
    }[app],
  ];
  if (target === "test")
    required.push("SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD");
  for (const key of required)
    if (!values[key] || values[key].startsWith("REEMPLAZAR"))
      throw new Error(`Configura un valor real para ${key} en la credencial.`);
  const production = target === "prod";
  if (
    values.AUTH_NODE_ENV !== (production ? "production" : "development") ||
    values.DOCS_ENABLED !== String(!production) ||
    values.DJANGO_DEBUG !== String(!production) ||
    values.SEED_ALLOW_INTERNAL !== String(!production)
  )
    throw new Error(
      "Las banderas de seguridad/seeds no corresponden al ambiente.",
    );
  if (Buffer.byteLength(values.JWT_SECRET, "utf8") < 32)
    throw new Error("JWT_SECRET debe tener al menos 32 bytes.");
  const origin = new URL(values.PUBLIC_ORIGIN);
  if (
    origin.protocol !== "https:" ||
    origin.origin !== values.PUBLIC_ORIGIN ||
    origin.hostname !== values.PUBLIC_HOST
  )
    throw new Error(
      "PUBLIC_ORIGIN debe ser HTTPS y coincidir con PUBLIC_HOST.",
    );
  // El Nginx de prod también recibe el dominio de test por 80/443.
  const ingress = app === "administration" && production;
  if (
    ingress &&
    (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(
      values.TEST_PUBLIC_HOST ?? "",
    ) ||
      values.TEST_PUBLIC_HOST === values.PUBLIC_HOST)
  )
    throw new Error(
      "TEST_PUBLIC_HOST debe ser el dominio de test, distinto de PUBLIC_HOST.",
    );

  function docker(args) {
    const result = spawnSync("docker", args, {
      cwd: root,
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, COMPOSE_PARALLEL_LIMIT: "1" },
    });
    if (result.error || result.status !== 0)
      throw new Error(`Falló Docker: ${args[0]}.`);
  }
  const prefix = [
    "compose",
    "-p",
    `${values.STACK_PREFIX}-${app}`,
    "--env-file",
    file,
    "-f",
    "environments/deployment/compose.yml",
    ...(ingress ? ["-f", "environments/deployment/compose.prod.yml"] : []),
  ];
  const compose = (args) => docker([...prefix, ...args]);
  const builds = {
    // The only public Nginx belongs to Administración prod (compose.prod.yml).
    administration: [
      "auth",
      "frontend-admin",
      ...(ingress ? ["nginx-edge"] : []),
    ],
    inventory: ["inventory", "frontend-inventory"],
    purchases: ["purchases", "frontend-purchases"],
  }[app];
  switch (action) {
    case "config":
      compose(["config", "--quiet"]);
      break;
    case "build":
      for (const service of builds) compose(["build", service]);
      break;
    case "up": {
      if (app !== "administration") {
        for (const name of [
          "web-access",
          "kafka-events",
          ...(app === "purchases" ? ["postgres-data"] : []),
        ])
          docker([
            "network",
            "inspect",
            "--format",
            "{{.Name}}",
            `${values.STACK_PREFIX}-${name}`,
          ]);
        docker(["network", "inspect", "--format", "{{.Name}}", "td-ingress"]);
      } else {
        // Jenkins need not read Certbot's private key; Nginx's root master does.
        if (ingress)
          for (const directory of [
            values.TLS_CONFIG_DIR,
            values.TLS_WEBROOT_DIR,
          ])
            if (!path.isAbsolute(directory ?? "") || !existsSync(directory))
              throw new Error(
                "Prepara las carpetas TLS_CONFIG_DIR y TLS_WEBROOT_DIR antes del despliegue.",
              );
        // Shared by all repos and both environments: no Compose project owns or removes it.
        const exists = spawnSync(
          "docker",
          ["network", "inspect", "td-ingress"],
          { stdio: "ignore", windowsHide: true },
        );
        if (exists.error || exists.status !== 0)
          docker(["network", "create", "--internal", "td-ingress"]);
      }
      const timeout = values.STARTUP_TIMEOUT_SECONDS || "1200";
      if (
        !/^\d+$/.test(timeout) ||
        Number(timeout) < 60 ||
        Number(timeout) > 3600
      )
        throw new Error("STARTUP_TIMEOUT_SECONDS debe estar entre 60 y 3600.");
      compose([
        "up",
        "-d",
        "--no-build",
        // Removes services this version no longer defines (e.g. an old test Nginx).
        "--remove-orphans",
        "--wait",
        "--wait-timeout",
        timeout,
      ]);
      break;
    }
    case "seed":
      if (production) throw new Error("Producción no admite seeds de prueba.");
      compose(["run", "--rm", "--no-deps", "seed"]);
      break;
    case "status":
      compose(["ps", "-a"]);
      break;
    case "down":
      compose(["down", "--remove-orphans"]);
      break;
    default:
      throw new Error("Usa config, build, up, seed, status o down.");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
