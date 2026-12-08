import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
const app = args.includes("--app") && option("--app");
const destination =
  args.includes("--destination") && path.resolve(option("--destination"));
const applications = {
  administration: { backend: "auth-service", frontend: "admin-console" },
  inventory: { backend: "inventory-service", frontend: "inventory-app" },
  purchases: { backend: "purchases-service", frontend: "purchases-app" },
};

try {
  const settings = applications[app];
  if (!settings || !destination)
    throw new Error(
      "Usa --app administration|inventory|purchases --destination carpeta-vacía.",
    );
  if (
    destination === root ||
    destination.startsWith(path.join(root, "apps") + path.sep)
  )
    throw new Error("La salida no puede reemplazar el código fuente.");
  if (existsSync(destination) && readdirSync(destination).length)
    throw new Error(
      "La carpeta de salida debe estar vacía; no se sobrescriben archivos ni repositorios.",
    );
  mkdirSync(destination, { recursive: true });
  const copy = (source, target = source) => {
    const output = path.join(destination, target);
    mkdirSync(path.dirname(output), { recursive: true });
    cpSync(path.join(root, source), output);
  };
  // Git selects source files only: no node_modules, .env, build output or .git.
  const serverSource = `apps/backend/${settings.backend}`;
  const clientSource = `apps/frontend/${settings.frontend}`;
  const selected = [
    serverSource,
    clientSource,
    "contracts",
  ];
  if (app === "administration")
    selected.push("infrastructure/kafka", "infrastructure/nginx");
  const files = execFileSync(
    "git",
    [
      "-c",
      `safe.directory=${root.replaceAll("\\", "/")}`,
      "ls-files",
      "-z",
      "--",
      ...selected,
    ],
    { cwd: root },
  )
    .toString()
    .split("\0")
    .filter(Boolean);
  for (const file of files) {
    const target = file.startsWith(`${serverSource}/`)
      ? path.join("server", path.relative(serverSource, file))
      : file.startsWith(`${clientSource}/`)
        ? path.join("client", path.relative(clientSource, file))
        : file;
    copy(file, target);
  }
  for (const file of [
    ".gitignore",
    ".gitattributes",
    "tools/seeds/run.mjs",
    "tools/seeds/data.mjs",
    "tools/seeds/deploy.mjs",
  ])
    copy(file);
  copy("tools/separated/project.mjs", "tools/project.mjs");
  copy("tools/separated/deploy.mjs", "tools/deploy.mjs");
  const template = `environments/separated/${app}`;
  for (const file of [
    "compose.yml",
    ".env.test.example",
    ".env.prod.example",
    "Jenkinsfile.test",
    "Jenkinsfile.prod",
  ])
    copy(
      `${template}/${file}`,
      file.startsWith("Jenkinsfile") ? file : `environments/deployment/${file}`,
    );
  copy(
    `${template}/compose.development.yml`,
    "environments/development/compose.yml",
  );
  // Administración prod owns the only public Nginx; test has no Nginx of its own.
  // One database server serves both environments: PostgreSQL belongs to
  // Administración and MySQL to Inventario, each in its own Compose project.
  const deploymentFiles = {
    administration: [
      "compose.prod.yml",
      "compose.postgres.yml",
      "nginx.conf.template",
      "edge-server.conf",
    ],
    inventory: ["compose.mysql.yml"],
    purchases: [],
  }[app];
  for (const file of deploymentFiles)
    copy(`${template}/${file}`, `environments/deployment/${file}`);
  if (app === "inventory")
    copy(
      `${template}/mysql-init.sh`,
      "environments/deployment/runtime/mysql-init.sh",
    );
  for (const file of [
    "auth-init.sh",
    "retry-command.sh",
    ...(app === "administration"
      ? ["postgres-init.sh", "postgres-init.sql"]
      : []),
  ])
    copy(
      `environments/production/runtime/${file}`,
      `environments/deployment/runtime/${file}`,
    );
  copy("tools/separated/ci.yml", ".github/workflows/ci.yml");
  writeFileSync(
    path.join(destination, "deployment.json"),
    JSON.stringify(
      {
        application: app,
        client: "client",
        server: "server",
        source: {
          client: clientSource,
          server: serverSource,
        },
        components: {
          client: settings.frontend,
          server: settings.backend,
        },
      },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(
    path.join(destination, "package.json"),
    JSON.stringify(
      {
        name: `techdistribution-${app}`,
        private: true,
        type: "module",
        engines: { node: ">=24 <25" },
        scripts: {
          "dev:infra":
            "docker compose -f environments/development/compose.yml up -d --wait",
          "dev:infra:down":
            "docker compose -f environments/development/compose.yml down",
          "deploy:config": "node tools/deploy.mjs config",
          "deploy:build": "node tools/deploy.mjs build",
          "deploy:up": "node tools/deploy.mjs up",
          "deploy:seed": "node tools/deploy.mjs seed",
          "deploy:status": "node tools/deploy.mjs status",
          "deploy:down": "node tools/deploy.mjs down",
        },
      },
      null,
      2,
    ) + "\n",
  );
  copy("docs/separation/README.md", "README.md");
  if (app === "administration") {
    let routes = readFileSync(
      path.join(root, "infrastructure/nginx/api-routes.conf"),
      "utf8",
    );
    for (const name of [
      "auth_backend",
      "inventory_backend",
      "purchases_backend",
    ])
      routes = routes.replaceAll(`http://${name}`, `$${name}`);
    writeFileSync(
      path.join(destination, "infrastructure/nginx/api-routes.conf"),
      routes,
    );
    // Standard Nginx uses a root master to read Certbot's private key, and nginx workers.
    const dockerfile = path.join(
      destination,
      "infrastructure/nginx/Dockerfile",
    );
    writeFileSync(
      dockerfile,
      readFileSync(dockerfile, "utf8").replace(
        "nginxinc/nginx-unprivileged:1.27-alpine",
        "nginx:1.27-alpine",
      ),
    );
  }
  console.log(
    `Exportado ${app} en ${destination}. Sin .git, credenciales ni historial inventado.`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
