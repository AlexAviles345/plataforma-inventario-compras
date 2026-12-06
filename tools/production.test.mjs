import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setupProduction } from "./production.mjs";

test("production setup generates distinct credentials and preserves existing configuration", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "inventory-production-"));
  try {
    setupProduction(directory, "inventory.example.com");
    const secretFiles = readdirSync(path.join(directory, "secrets"));
    assert.equal(secretFiles.length, 7);
    const values = secretFiles.map((file) =>
      readFileSync(path.join(directory, "secrets", file), "utf8"),
    );
    assert.equal(new Set(values).size, 7);
    for (const value of values) assert.ok(value.trim().length >= 32);
    const config = readFileSync(path.join(directory, ".env"), "utf8");
    assert.match(config, /PUBLIC_ORIGIN=https:\/\/inventory.example.com/);
    for (const secret of values) assert.ok(!config.includes(secret.trim()));
    writeFileSync(
      path.join(directory, ".env"),
      `${config}\n# personal configuration\n`,
    );
    setupProduction(directory, "another.example.com");
    assert.equal(
      readFileSync(path.join(directory, ".env"), "utf8"),
      `${config}\n# personal configuration\n`,
    );
    assert.deepEqual(
      secretFiles.map((file) =>
        readFileSync(path.join(directory, "secrets", file), "utf8"),
      ),
      values,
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
