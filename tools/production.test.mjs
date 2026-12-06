import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { requireProductionFiles, setupProduction } from "./production.mjs";
import { readEnvFile } from "./project.mjs";

test("production setup generates distinct credentials and preserves existing configuration", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "inventory-production-"));
  try {
    setupProduction(directory, "inventory.example.com");
    const env = readEnvFile(path.join(directory, ".env"));
    const values = [
      "JWT_SECRET",
      "POSTGRES_ADMIN_PASSWORD",
      "AUTH_DB_PASSWORD",
      "PURCHASES_DB_PASSWORD",
      "INVENTORY_DB_PASSWORD",
      "MYSQL_ROOT_PASSWORD",
      "DJANGO_SECRET_KEY",
      "BOOTSTRAP_ADMIN_PASSWORD",
    ].map((key) => env[key]);
    assert.equal(new Set(values).size, 8);
    for (const value of values) assert.ok(value.trim().length >= 32);
    const config = readFileSync(path.join(directory, ".env"), "utf8");
    assert.match(config, /PUBLIC_ORIGIN=https:\/\/inventory.example.com/);
    assert.ok(!config.includes("REEMPLAZAR_"));
    assert.match(env.BOOTSTRAP_ADMIN_PASSWORD, /^Admin-.+-9aA$/);
    writeFileSync(
      path.join(directory, ".env"),
      `${config}\n# personal configuration\n`,
    );
    setupProduction(directory, "another.example.com");
    assert.equal(
      readFileSync(path.join(directory, ".env"), "utf8"),
      `${config}\n# personal configuration\n`,
    );
    // Un archivo externo (como credentials de Jenkins) no requiere un .env local.
    const externalFile = path.join(directory, "jenkins.env");
    const cert = path.join(directory, "tls/fullchain.pem");
    const key = path.join(directory, "tls/privkey.pem");
    writeFileSync(cert, "test certificate");
    writeFileSync(key, "test private key");
    writeFileSync(
      externalFile,
      `${config}\nTLS_CERT_FILE=${cert}\nTLS_KEY_FILE=${key}\n`,
    );
    assert.doesNotThrow(() => requireProductionFiles(externalFile, {}));
    assert.throws(
      () => requireProductionFiles(externalFile, { JWT_SECRET: "" }),
      /JWT_SECRET/,
    );
    assert.throws(
      () =>
        requireProductionFiles(externalFile, {
          AUTH_DB_PASSWORD: "REEMPLAZAR_AUTH_DB_PASSWORD",
        }),
      /AUTH_DB_PASSWORD/,
    );
  } finally {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  }
});

test("production setup rejects a domain containing configuration directives", () => {
  assert.throws(() => setupProduction("unused", "example.com\nHTTP_PORT=1"));
  assert.throws(() => setupProduction("unused", "https://example.com"));
  assert.throws(() => setupProduction("unused", undefined));
});
