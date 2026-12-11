import assert from "node:assert/strict";
import { seedPlatform } from "../seeds/run.mjs";

export async function verifyDevelopmentSeeds({
  base,
  http,
  authSql,
  inventorySql,
  purchasesSql,
  eventually,
  admin,
  passed,
}) {
  await seedPlatform({ environment: "testing", baseUrl: base });
  await eventually("proyecciones completas de los seeds", async () => {
    assert.equal(
      authSql(
        "SELECT count(*) FROM users WHERE email LIKE '%.demo@example.com'",
      ),
      "4",
    );
    assert.equal(
      inventorySql(
        "SELECT count(*) FROM user_projections WHERE email LIKE '%.demo@example.com'",
      ),
      "4",
    );
    assert.equal(
      purchasesSql(
        "SELECT count(*) FROM user_projections WHERE email LIKE '%.demo@example.com'",
      ),
      "4",
    );
    assert.equal(
      purchasesSql(
        "SELECT count(*) FROM product_projections WHERE sku LIKE 'DEMO-%'",
      ),
      "8",
    );
    assert.equal(
      purchasesSql(
        "SELECT count(*) FROM user_projections WHERE email = 'inactivo.demo@example.com' AND active = false",
      ),
      "1",
    );
    assert.equal(
      purchasesSql(
        "SELECT count(*) FROM product_projections WHERE sku = 'DEMO-CABLE-HDMI' AND active = false",
      ),
      "1",
    );
    return true;
  });
  const product = (
    await http("/api/inventory/products?sku=DEMO-MOUSE", {
      token: admin.INVENTORY,
    })
  ).data[0];
  const changed = (
    await http(`/api/inventory/products/${product.id}`, {
      method: "PUT",
      token: admin.INVENTORY,
      data: {
        expectedVersion: product.version,
        sku: product.sku,
        name: product.name,
        stockOnHand: product.stockOnHand + 1,
        active: product.active,
        reason: "Verificar repetición de seeds",
      },
    })
  ).data;
  const snapshot = () => ({
    users: authSql(
      "SELECT count(*) FROM users WHERE email LIKE '%.demo@example.com'",
    ),
    products: inventorySql(
      "SELECT count(*) FROM products WHERE sku LIKE 'DEMO-%'",
    ),
    orders: purchasesSql(
      "SELECT status, count(*) FROM purchase_orders WHERE supplier_name LIKE '%Demo %' GROUP BY status ORDER BY status",
    ),
    stockHistory: inventorySql(
      "SELECT count(*) FROM stock_adjustments WHERE product_id IN (SELECT id FROM products WHERE sku LIKE 'DEMO-%')",
    ),
    orderHistory: purchasesSql(
      "SELECT count(*) FROM purchase_order_history WHERE order_id IN (SELECT id FROM purchase_orders WHERE supplier_name LIKE '%Demo %')",
    ),
  });
  const before = snapshot();
  assert.equal(before.products, "8");
  assert.equal(before.orders, "CANCELLED|2\nDRAFT|2\nSUBMITTED|2");
  await seedPlatform({ environment: "testing", baseUrl: base });
  assert.deepEqual(snapshot(), before);
  const after = (
    await http(`/api/inventory/products/${product.id}`, {
      token: admin.INVENTORY,
    })
  ).data;
  assert.equal(after.stockOnHand, changed.stockOnHand);
  assert.equal(after.version, changed.version);
  passed(
    "Seeds por servicios propietarios, proyecciones completas y repetición sin duplicados ni restablecer existencias",
  );
}
