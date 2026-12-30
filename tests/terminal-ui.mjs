import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1440, height: 900 },
  });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const me = { id: 2, name: "Ana", admin: false, posOnly: true, active: true };
  const data = {
    me,
    users: [me],
    shop: { id: 1, name: "Loja Teste" },
    shiftState: { strict: true, opening: 1, start: 0 },
    products: [
      {
        id: 2,
        name: "Lápis",
        sku: "ABC",
        category: "",
        unit: "UN",
        location: "",
        price: 500,
        stock: 6,
        minimum: 0,
        barcode: "789",
        expiry: "",
      },
    ],
    entries: [],
    contacts: [],
    terminal: { id: 1, name: "Caixa 01" },
    managers: [{ id: 1, name: "Gerente" }],
    sales: [],
  };
  let switches = 0;
  await p.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const json =
      path === "/api/store"
        ? data
        : path === "/api/switch"
          ? (switches++, { users: [me], name: "Loja", seats: 5 })
          : { ok: true };
    await route.fulfill({ json });
  });
  await p.goto("http://127.0.0.1:4325", { timeout: 120000 });
  await p.getByText("Caixa 01", { exact: true }).first().waitFor();
  assert.equal(await p.locator("nav").count(), 0);
  await p.locator(".tiles button").first().click();
  await p.keyboard.press("F4");
  await p.getByLabel("Desconto (R$)", { exact: true }).fill("1");
  await p.locator("input[name=authorization]").waitFor();
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 860 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  p.once("dialog", (d) => d.accept());
  await p.getByText("Trocar operador").click();
  await p.locator("select[name=id]").waitFor();
  assert.equal(switches, 1);
  await p.locator("input[name=password]").fill("operador123");
  await p.getByRole("button", { name: "Entrar na loja" }).click();
  await p.getByText("Caixa 01", { exact: true }).first().waitFor();
  await p.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 310000;
    window.dispatchEvent(new Event("pointerdown"));
  });
  await p.locator("select[name=id]").waitFor();
  assert.equal(switches, 2);
  assert.deepEqual(errors, []);
  console.log("Navegação, gerência, troca e bloqueio automático OK");
} finally {
  await browser.close();
}
