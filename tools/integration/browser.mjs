import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// El perfil efímero de Chrome debe quedar dentro del área escribible de la
// prueba. En Windows, limpiar perfiles en Temp puede entrar en reintentos de
// permisos y dejar browser.close() esperando indefinidamente.
const browserTemp = fileURLToPath(
  new URL("../../.integration-browser-tmp/", import.meta.url),
);
mkdirSync(browserTemp, { recursive: true });
if (process.platform === "win32") {
  Object.assign(process.env, {
    TEMP: browserTemp,
    TMP: browserTemp,
    TMPDIR: browserTemp,
  });
}

// Cada frontend conserva sus dependencias. La prueba externa usa Playwright
// instalado en Inventario, sin introducir un workspace ni imports entre apps.
const require = createRequire(
  new URL("../../apps/frontend/inventory-app/package.json", import.meta.url),
);

async function removeProfile(profile) {
  const relative = path.relative(browserTemp, path.resolve(profile));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Perfil temporal fuera del directorio de la prueba");
  // Evitar los reintentos recursivos de Playwright sobre archivos de caché
  // bloqueados por Windows. El perfil pertenece únicamente a esta ejecución.
  await rm(profile, { recursive: true, force: true, maxRetries: 0 }).catch(
    (error) =>
      console.log(
        `Perfil temporal conservado: ${path.basename(profile)} (${error.code})`,
      ),
  );
}

export async function createBrowserSession(viewport) {
  const { chromium } = require("@playwright/test");
  const profile = mkdtempSync(path.join(browserTemp, "session-"));
  try {
    const context = await chromium.launchPersistentContext(profile, {
      headless: true,
      viewport,
      ...(process.env.PLAYWRIGHT_CHANNEL
        ? { channel: process.env.PLAYWRIGHT_CHANNEL }
        : {}),
    });
    const browser = context.browser();
    if (!browser) throw new Error("El contexto no tiene un navegador asociado");
    return {
      context,
      browser,
      async close() {
        try {
          await context.close();
        } finally {
          await removeProfile(profile);
        }
      },
    };
  } catch (error) {
    await removeProfile(profile);
    throw error;
  }
}

export async function verifyBrowser({
  base,
  email,
  password,
  product,
  suffix,
  artifacts,
  passed,
}) {
  const { expect: playwrightExpect } = require("@playwright/test");
  const expect = playwrightExpect.configure({ timeout: 45000 });
  const session = await createBrowserSession({ width: 1440, height: 1000 });
  const { browser, context } = session;
  context.setDefaultTimeout(45000);
  const errors = [];
  context.on("page", (page) =>
    page.on("pageerror", (error) => errors.push(error.message)),
  );
  try {
    const inventory = await context.newPage();
    await inventory.goto(base + "/inventario/login");
    await inventory.getByLabel("Correo electrónico").fill(email);
    await inventory.getByLabel("Contraseña", { exact: true }).fill(password);
    await inventory.locator('form button[type="submit"]').click();
    const summary = inventory.getByRole("heading", {
      name: "Resumen de Inventario",
    });
    const retry = inventory.getByRole("button", {
      name: "Reintentar",
      exact: true,
    });
    await expect(summary.or(retry)).toBeVisible();
    // Una consulta inicial puede fallar mientras se calienta el servicio.
    // Recorrer la recuperación visible una vez; un fallo persistente no se acepta.
    if (await retry.isVisible()) await retry.click();
    await expect(summary).toBeVisible();
    // El botón muestra el rol de esta app; el nombre real del perfil de Auth
    // aparece dentro del diálogo "Mi cuenta".
    const inventoryAccount = inventory.getByRole("button", {
      name: "Mi cuenta",
      exact: true,
    });
    await expect(inventoryAccount).toContainText("Gestor de inventario");
    await inventoryAccount.click();
    await expect(inventory.getByRole("dialog")).toContainText(
      "Integration Operator",
    );
    await inventory.keyboard.press("Escape");
    await inventory.goto(base + "/inventario/productos");
    const skuResponse = inventory.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/inventory/products" &&
        url.searchParams.get("sku") === product.sku
      );
    });
    await inventory.getByLabel("SKU exacto").fill(product.sku);
    expect((await skuResponse).status()).toBe(200);
    await expect(inventory.getByRole("table").getByRole("row")).toHaveCount(2);
    await expect(
      inventory.getByRole("link", { name: new RegExp(product.name) }),
    ).toBeVisible();
    await inventory.getByLabel("Existencias máximas").fill("0");
    await expect(
      inventory.getByText("Sin coincidencias", { exact: true }),
    ).toBeVisible();
    await inventory
      .getByLabel("Existencias máximas")
      .fill(String(product.stockOnHand));
    await expect(
      inventory.getByRole("link", { name: new RegExp(product.name) }),
    ).toBeVisible();
    await inventory.screenshot({
      path: path.join(artifacts, "inventory-real.png"),
      fullPage: true,
    });

    const purchases = await context.newPage();
    await purchases.goto(base + "/compras/login");
    await purchases.getByLabel("Correo electrónico").fill(email);
    await purchases.getByLabel("Contraseña", { exact: true }).fill(password);
    await purchases.locator('form button[type="submit"]').click();
    // Navegar antes de que termine el login cancela la petición y deja la app
    // sin sesión; la app sale de /login solo cuando el login se confirmó.
    await purchases.waitForURL((url) => !url.pathname.endsWith("/login"));
    await purchases.goto(base + "/compras/ordenes/nueva");
    await expect(
      purchases.getByLabel("Proveedor", { exact: true }),
    ).toBeVisible();
    const suggestions = purchases.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/purchases/suppliers",
    );
    await purchases
      .getByLabel("Proveedor", { exact: true })
      .fill(`Proveedor ${suffix}`);
    expect((await suggestions).status()).toBe(200);
    await expect(
      purchases.locator("#supplier-suggestions option").first(),
    ).toHaveAttribute("value", `Proveedor ${suffix}`);
    await purchases
      .getByLabel("Proveedor", { exact: true })
      .fill(`Proveedor UI ${suffix}`);
    await purchases
      .getByLabel("Buscar producto de la línea 1")
      .fill(product.sku);
    await purchases
      .getByRole("option")
      .filter({ hasText: product.sku })
      .first()
      .click();
    await purchases.getByLabel("Cantidad").fill("3");
    await purchases.getByLabel("Precio unitario").fill("12.50");
    const createdPromise = purchases.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/purchases/orders" &&
        response.request().method() === "POST",
    );
    await purchases
      .getByRole("button", { name: "Crear borrador", exact: true })
      .click();
    const created = await createdPromise;
    expect(created.status()).toBe(201);
    const body = await created.json();
    expect(body.data.totalAmount).toBe("37.50");
    await expect(
      purchases.getByText(`Proveedor UI ${suffix}`, { exact: true }).first(),
    ).toBeVisible();
    await purchases.goto(base + "/compras/ordenes");
    await purchases
      .getByLabel("Buscar proveedor", { exact: true })
      .fill(`Proveedor UI ${suffix}`);
    await purchases.getByLabel("Desde", { exact: true }).fill("2020-01-01");
    await purchases
      .getByLabel("Hasta (incluido)", { exact: true })
      .fill("2100-01-01");
    const filteredOrders = purchases.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/purchases/orders" &&
        url.searchParams.get("search") === `Proveedor UI ${suffix}` &&
        url.searchParams.has("createdFrom") &&
        url.searchParams.has("createdTo")
      );
    });
    await purchases
      .getByRole("button", { name: "Buscar órdenes", exact: true })
      .click();
    expect((await filteredOrders).status()).toBe(200);
    await expect(purchases.getByRole("table")).toContainText(
      `Proveedor UI ${suffix}`,
    );
    await expect(purchases.getByRole("table").getByRole("row")).toHaveCount(2);
    await purchases.screenshot({
      path: path.join(artifacts, "purchases-real.png"),
      fullPage: true,
    });
    // En Compras "Mi cuenta" lleva a la página completa del perfil.
    await purchases
      .getByRole("link", { name: "Mi cuenta", exact: true })
      .click();
    await expect(purchases).toHaveURL(/\/compras\/perfil$/);
    await purchases
      .getByRole("button", { name: "Cambiar contraseña", exact: true })
      .click();
    await expect(
      purchases.getByLabel("Contraseña actual", { exact: true }),
    ).toBeVisible();

    const adminContext = await browser.newContext();
    const admin = await adminContext.newPage();
    await admin.goto(base + "/login");
    await admin
      .getByLabel("Correo electrónico")
      .fill("integration-admin@example.com");
    await admin.getByLabel("Contraseña", { exact: true }).fill(password);
    await admin.locator('form button[type="submit"]').click();
    const adminAccount = admin.getByRole("button", {
      name: "Mi cuenta",
      exact: true,
    });
    await expect(adminAccount).toContainText("Administrador");
    await adminAccount.click();
    await expect(admin.getByRole("dialog")).toContainText("Integration Admin");
    await admin.keyboard.press("Escape");
    await expect(admin.getByRole("dialog")).toHaveCount(0);
    await admin.screenshot({
      path: path.join(artifacts, "admin-real.png"),
      fullPage: true,
    });
    await adminContext.close();
    expect(errors).toEqual([]);
    passed(
      "Navegador sin mocks: tres frontends, sesiones independientes, filtros, perfil y orden creada desde la UI",
    );
  } catch (error) {
    if (errors.length)
      console.error("Errores JavaScript del navegador:", errors.join("\n"));
    for (const [index, page] of context.pages().entries()) {
      await page
        .screenshot({
          path: path.join(artifacts, `browser-failure-${index + 1}.png`),
          fullPage: true,
          timeout: 5000,
        })
        .catch(() => {});
    }
    throw error;
  } finally {
    await session.close();
  }
}

export async function verifyPasswordInBrowser({
  base,
  email,
  password,
  passed,
}) {
  const { expect: playwrightExpect } = require("@playwright/test");
  const expect = playwrightExpect.configure({ timeout: 60000 });
  const session = await createBrowserSession({ width: 390, height: 844 });
  const { context } = session;
  context.setDefaultTimeout(60000);
  try {
    const inventory = await context.newPage();
    await inventory.goto(base + "/inventario/login");
    await inventory.getByLabel("Correo electrónico").fill(email);
    await inventory.getByLabel("Contraseña", { exact: true }).fill(password);
    await inventory.locator('form button[type="submit"]').click();
    await expect(
      inventory.getByRole("heading", { name: "Resumen de Inventario" }),
    ).toBeVisible();
    const purchases = await context.newPage();
    await purchases.goto(base + "/compras/login");
    await purchases.getByLabel("Correo electrónico").fill(email);
    await purchases.getByLabel("Contraseña", { exact: true }).fill(password);
    await purchases.locator('form button[type="submit"]').click();
    await purchases
      .getByRole("link", { name: "Mi cuenta", exact: true })
      .click();
    await expect(purchases).toHaveURL(/\/compras\/perfil$/);
    await purchases
      .getByRole("button", { name: "Cambiar contraseña", exact: true })
      .click();
    await purchases
      .getByLabel("Contraseña actual", { exact: true })
      .fill(password);
    await purchases
      .getByLabel("Nueva contraseña", { exact: true })
      .fill("Integration-Nueva-2026");
    await purchases
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill("Integration-Nueva-2026");
    await purchases
      .getByRole("button", { name: "Guardar contraseña", exact: true })
      .click();
    await expect(purchases).toHaveURL(/\/compras\/login/);
    await inventory.reload();
    await expect(inventory).toHaveURL(/\/inventario\/login/);
    passed(
      "Contraseña desde la UI móvil y revocación de las sesiones independientes",
    );
  } finally {
    await session.close();
  }
}
