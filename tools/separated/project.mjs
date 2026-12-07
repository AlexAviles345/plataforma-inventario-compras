import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const toolsDirectory = path.dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = path.resolve(toolsDirectory, "..");
export const isWindows = process.platform === "win32";

const { application } = JSON.parse(
  readFileSync(path.join(repositoryRoot, "deployment.json"), "utf8"),
);
const localServer = path.join(repositoryRoot, "server");
const externalServer = (name) =>
  path.join(repositoryRoot, ".external-services", name);

export const servicePaths = {
  auth:
    application === "administration"
      ? localServer
      : externalServer("auth-service"),
  inventory:
    application === "inventory"
      ? localServer
      : externalServer("inventory-service"),
  purchases:
    application === "purchases"
      ? localServer
      : externalServer("purchases-service"),
};

export function readEnvFile(file) {
  if (!existsSync(file)) return undefined;
  const values = {};
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    let value = line.slice(index + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    values[line.slice(0, index).trim()] = value;
  }
  return values;
}

export const npmCommand = (args) =>
  isWindows
    ? [["npm", ...args].join(" "), [], { shell: true }]
    : ["npm", args, {}];
