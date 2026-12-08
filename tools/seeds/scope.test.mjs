import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { seedPlatform } from "./run.mjs";
import { products, users, orders } from "./data.mjs";

for (const scope of ["administration", "inventory", "purchases"]) {
  test(`seed ${scope} writes only its own domain`, async () => {
    const requests = [];
    const created = { users: [], products: [], orders: [] };
    const token = (system) =>
      `header.${Buffer.from(JSON.stringify({ system })).toString("base64url")}.signature`;
    const projected = products
      .filter((p) => !p.inactive)
      .map((p, i) => ({ ...p, productId: `product-${i}` }));
    const server = createServer(async (request, response) => {
      const url = new URL(request.url, "http://localhost");
      requests.push([request.method, url.pathname]);
      let input = "";
      for await (const chunk of request) input += chunk;
      input = input ? JSON.parse(input) : {};
      let body = { data: [], meta: { totalPages: 1 } };
      if (url.pathname.endsWith("openapi.json"))
        body = { info: { title: "TechDistribution Auth Service" } };
      else if (url.pathname === "/api-1/login")
        body = {
          data: {
            accessToken: token("INVENTORY"),
            tokens: [{ accessToken: token("PURCHASES") }],
          },
        };
      else if (
        request.method === "GET" &&
        url.pathname === "/api-3/products"
      )
        body.data = projected;
      else if (request.method === "GET" && url.pathname === "/api-1/users")
        body.data = created.users;
      else if (
        request.method === "POST" &&
        url.pathname === "/api-1/users"
      ) {
        const user = {
          ...input,
          id: `user-${created.users.length}`,
          version: 1,
        };
        created.users.push(user);
        body.data = user;
      } else if (
        request.method === "GET" &&
        url.pathname === "/api-2/products"
      ) {
        body.data = created.products.filter(
          (p) => p.sku === url.searchParams.get("sku"),
        );
      } else if (
        request.method === "POST" &&
        url.pathname === "/api-2/products"
      ) {
        const product = {
          ...input,
          id: `product-${created.products.length}`,
          version: 1,
        };
        created.products.push(product);
        body.data = product;
      } else if (
        request.method === "GET" &&
        url.pathname === "/api-3/orders"
      ) {
        body.data = created.orders.filter(
          (o) => o.supplierName === url.searchParams.get("search"),
        );
      } else if (
        request.method === "POST" &&
        url.pathname === "/api-3/orders"
      ) {
        const order = {
          ...input,
          id: `order-${created.orders.length}`,
          version: 1,
          status: "DRAFT",
        };
        created.orders.push(order);
        body.data = order;
      } else if (
        request.method === "POST" &&
        /^\/api\/purchases\/orders\/.+\/(submit|cancel)$/.test(url.pathname)
      ) {
        const order = created.orders.find((o) => url.pathname.includes(o.id));
        order.status = url.pathname.endsWith("submit")
          ? "SUBMITTED"
          : "CANCELLED";
      }
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const options = {
        environment: "testing",
        scope,
        skipBootstrap: true,
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        adminEmail: "admin@test.local",
        adminPassword: "fixture",
      };
      const result = await seedPlatform(options);
      assert.deepEqual(result, {
        users: scope === "administration" ? users.length : 0,
        products: scope === "inventory" ? products.length : 0,
        orders: scope === "purchases" ? orders.length : 0,
      });
      const before = Object.values(created).map((items) => items.length);
      await seedPlatform(options);
      assert.deepEqual(
        Object.values(created).map((items) => items.length),
        before,
      );
      const prefix = {
        administration: "/api-1/",
        inventory: "/api-2/",
        purchases: "/api-3/",
      }[scope];
      for (const [method, route] of requests)
        if (method !== "GET" && route !== "/api-1/login")
          assert.ok(route.startsWith(prefix), `${method} ${route}`);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
