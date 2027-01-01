import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const me = { id: 2, name: "Ana", admin: false, posOnly: true, active: true };
  const data = {
    me,
    users: [me],
    shop: { id: 1, name: "Loja", fiscalCompany: true },
    shiftState: { strict: true, opening: 1, start: 0 },
    products: [
      {
        id: 1,
        name: "Produto",
        sku: "A",
        category: "",
        unit: "UN",
        location: "",
        price: 500,
        stock: 5,
        minimum: 0,
        barcode: "789",
        expiry: "",
      },
    ],
    entries: [],
    contacts: [],
    terminal: { id: 1, name: "Caixa 01" },
    managers: [],
    sales: [],
  };
  let request;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url()),
      body =
        route.request().method() === "POST"
          ? route.request().postDataJSON()
          : null;
    if (url.pathname === "/api/fiscal") {
      await route.fulfill({
        json:
          body.action === "quote"
            ? { total: 550, extra: 50 }
            : { environment: "2" },
      });
      return;
    }
    if (url.pathname === "/api/store" && body) {
      request = body;
      await route.fulfill({
        json: {
          kind: "Venda",
          id: 77,
          amount: 550,
          fiscalModel: 65,
          items: [{ id: 1, name: "Produto", q: 1, price: 500 }],
          discount: 0,
          payments: { Pix: 550 },
        },
      });
      return;
    }
    await route.fulfill({
      json: url.pathname === "/api/store" ? data : { ok: true },
    });
  });
  await page.goto("http://127.0.0.1:4325", { timeout: 120000 });
  await page.locator(".tiles button").first().click();
  await page.keyboard.press("F4");
  const dialog = page.getByRole("dialog", { name: "Venda", exact: true });
  await dialog.getByLabel("Calcular e preparar nota fiscal").check();
  await dialog.getByText(/Total a cobrar/).waitFor();
  assert.match(await dialog.innerText(), /5,50/);
  await page.keyboard.press("Escape");
  await page.keyboard.press("F4");
  assert.equal(
    await dialog.getByLabel("Calcular e preparar nota fiscal").isChecked(),
    false,
  );
  await dialog.getByLabel("Calcular e preparar nota fiscal").check();
  await dialog.getByText(/Total a cobrar/).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await dialog.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Comprovante", exact: true })
    .waitFor();
  assert.equal(request.fiscalCheckout.expected, 550);
  assert.equal(request.fiscalCheckout.model, 65);
  assert.equal(request.items[0].price, 500);
  assert.deepEqual(errors, []);
  console.log(
    "PDV móvel, revisão fiscal, total cobrado e reinício do formulário aprovados.",
  );
} finally {
  await browser.close();
}
