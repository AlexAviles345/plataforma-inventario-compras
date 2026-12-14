import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { seedOrigin, seedPlatform } from "./run.mjs";

test("seeds reject production targets and non-loopback origins", () => {
  assert.throws(() => seedOrigin("production"));
  for (const origin of [
    "https://127.0.0.1",
    "http://example.com",
    "http://user:secret@localhost",
    "http://localhost/api",
  ])
    assert.throws(() => seedOrigin("development", origin));
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(() => seedOrigin("development"));
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

for (const status of [404, 302]) {
  test(`seeds perform no writes or bootstrap when Auth rejects development access (${status})`, async () => {
    const requests = [];
    const server = createServer((request, response) => {
      requests.push([request.method, request.url]);
      response.writeHead(status, { Location: "http://example.com" });
      response.end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      await assert.rejects(
        seedPlatform({ baseUrl: `http://127.0.0.1:${server.address().port}` }),
        /Se rechazó el seed/,
      );
      assert.deepEqual(requests, [["GET", "/api/auth/openapi.json"]]);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
