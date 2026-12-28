import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    deviceScaleFactor: 0.65,
  });
  const errors = [];
  async function audit(name) {
    if (!process.env.AXE_PATH) return;
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: process.env.AXE_PATH });
    const result = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes.length,
        v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
      ]),
    );
    console.log("AUDIT", name, JSON.stringify(result));
  }
  let lostReceipt = false;
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.TEST_API === "isolated")
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({
        url: "http://127.0.0.1:14312" + url.pathname.slice(4) + url.search,
      });
      if (
        !lostReceipt &&
        url.pathname === "/api/store" &&
        route.request().method() === "POST" &&
        route.request().postDataJSON().kind === "Venda" &&
        response.ok()
      ) {
        lostReceipt = true;
        await route.abort("failed");
        return;
      }
      await route.fulfill({ response });
    });
  await page.goto(process.env.TEST_WEB_URL || "http://127.0.0.1:4311", {
    timeout: 90000,
  });
  await page.getByText("Abrir loja").waitFor();
  await audit("login");
  await page
    .locator("input[name=code]")
    .fill(process.env.TEST_STORE_CODE || "meucomercio");
  await page.locator("input[name=password]").fill(process.env.STORE_PASSWORD);
  await page.screenshot({ path: "dist/login.png" });
  await page.getByText("Abrir loja").click();
  if (process.env.TEST_API === "isolated") {
    await page.getByText("Salvar nova senha e continuar").waitFor();
    await page
      .locator("input[name=password]")
      .fill(process.env.NEW_STORE_PASSWORD);
    await page
      .locator("input[name=confirmation]")
      .fill(process.env.NEW_STORE_PASSWORD);
    await page.getByText("Salvar nova senha e continuar").click();
  }
  await page.locator("input[name=name],select[name=id]").first().waitFor();
  if (process.env.TEST_API === "isolated") {
    await page.locator("input[name=name]").fill("Dono");
    await page
      .locator("input[name=password]")
      .fill(process.env.TEST_USER_PASSWORD);
    await page
      .locator("input[name=confirmation]")
      .fill(process.env.TEST_USER_PASSWORD);
    await page.getByRole("button", { name: "Criar administrador" }).click();
  } else if (!process.env.TEST_USER_PASSWORD) {
    await page.screenshot({ path: "dist/primeiro-acesso.png" });
    console.log("Senha da loja aceita. Nenhuma conta alterada.");
    await browser.close();
    process.exit(0);
  } else {
    await page
      .locator("input[name=password]")
      .fill(process.env.TEST_USER_PASSWORD);
    await page.getByText("Entrar na loja").click();
  }
  await page.getByText("Desempenho de vendas").waitFor();
  if (process.env.TEST_API === "isolated") {
    await page.locator("nav div button").nth(11).click();
    await page.getByRole("button", { name: "Novo usuário" }).click();
    await page
      .locator("form:has(input[name=password]) input[name=name]")
      .fill("Equipe");
    await page
      .locator("input[name=password]")
      .fill(process.env.TEST_USER_PASSWORD);
    await page.getByRole("button", { name: "Cadastrar", exact: true }).click();
    await page.getByText("2 de 5 usuários ativos", { exact: false }).waitFor();
    await page.screenshot({ path: "dist/equipe.png", fullPage: true });
    await page.waitForLoadState("networkidle");
    await page.locator("nav div button").nth(2).click();

    await page
      .getByRole("button", { name: "+ Categoria", exact: true })
      .click();
    await page.locator("input[name=label]").fill("Papelária");
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.locator(".dialog").waitFor({ state: "hidden" });
    await page
      .getByLabel("Filtrar por categoria")
      .locator("option", { hasText: "Papelária" })
      .waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Novo produto" }).first().click();

    await page
      .getByRole("combobox", { name: "Pesquisar categoria" })
      .fill("papelaria");
    await page
      .getByRole("dialog")
      .getByRole("option", { name: "Papelária", exact: true })
      .click();
    assert.equal(
      await page.locator("input[name=category]").inputValue(),
      "Papelária",
    );
    await page
      .locator(".pick-list")
      .getByText("+ Localização", { exact: true })
      .click();
    await page.getByLabel("Nome · Localização").fill("Prateleira A");
    await page.getByText("Salvar localização", { exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector("input[name=location]")?.value ===
        "Prateleira A",
    );
    assert.equal(
      await page.locator("input[name=category]").inputValue(),
      "Papelária",
    );
    for (const [key, value] of Object.entries({
      name: "Produto de teste",
      sku: "QA001",
      barcode: "0012345678905",
      cost: "2",
      price: "5",
      stock: "2",
      minimum: "1",
    })) {
      await page.locator(".dialog input[name=" + key + "]").fill(value);
    }
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.getByText("Produto de teste", { exact: true }).waitFor();
    const tool = page.locator("details.stock-tool");
    await tool.locator("summary").first().click();
    assert.ok(
      await tool.getByRole("button", { name: "Inativar" }).isDisabled(),
    );
    await tool.getByRole("button", { name: "Editar" }).click();
    await tool.getByLabel("Novo nome").fill("Material escolar");
    page.once("dialog", (d) => d.accept());
    await tool.getByText("Salvar nome").click();
    await tool.getByText("Material escolar", { exact: true }).waitFor();
    await tool.getByRole("button", { name: "Editar" }).click();
    await tool.getByLabel("Novo nome").fill("Papelária");
    page.once("dialog", (d) => d.accept());
    await tool.getByText("Salvar nome").click();
    await tool.getByText("Papelária", { exact: true }).waitFor();
    await page.locator("nav div button").nth(3).click();
    await tool.locator("summary").first().click();
    const scanner = tool.getByLabel("Leitora de código de barras");
    for (const code of ["0012345678905", "0012345678905", "404"]) {
      await scanner.fill(code);
      await scanner.press("Enter");
    }
    await tool.getByText(/Código não encontrado/).waitFor();
    await tool.getByText("Pausar contagem").click();
    await page.locator("nav div button").nth(2).click();
    await page.locator("nav div button").nth(3).click();
    await tool.locator("summary").first().click();
    await tool.getByText("Contagem salva na loja").waitFor();
    assert.equal(await tool.getByLabel("Contado QA001").inputValue(), "2");
    await tool.getByText("Revisar contagem").click();
    await tool.getByText("100% de acurácia").waitFor();
    await tool.getByLabel("Identificação da contagem").fill("Lote inicial");
    page.once("dialog", (d) => d.accept());
    await tool.getByText("Confirmar e ajustar estoque").click();
    await tool.locator("summary").filter({ hasText: "Lote inicial" }).waitFor();
    await page.locator("nav div button").nth(2).click();
    await page
      .getByLabel("Filtrar por categoria")
      .selectOption({ label: "Sem categoria" });
    assert.equal(
      await page.getByText("Produto de teste", { exact: true }).count(),
      0,
    );
    await page
      .getByLabel("Filtrar por categoria")
      .selectOption({ label: "Papelária" });
    await page.getByText("Produto de teste", { exact: true }).waitFor();
    await page.locator("nav div button").nth(1).click();
    await page
      .getByLabel("Filtrar por categoria")
      .selectOption({ label: "Papelária" });
    await page.locator(".tiles button").first().click();
    await page.getByText(/Disponível para adicionar: 1/).waitFor();
    await page
      .getByRole("button", { name: "Aumentar quantidade de Produto de teste" })
      .waitFor();
    await page
      .getByRole("button", { name: "Diminuir quantidade de Produto de teste" })
      .waitFor();
    await page.keyboard.press("F4");
    await page.getByRole("dialog", { name: "Venda" }).waitFor();
    await page.keyboard.press("Shift+Tab");
    assert.ok(await page.locator(".dialog :focus").count());
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.getByText(/Sem confirmação/).waitFor();
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.getByText("Deseja imprimir o cupom?").waitFor();
    await page.getByText(/Repor estoque · Produto de teste \(1 UN\)/).waitFor();
    await page.getByText(/Repor estoque ·/).waitFor();
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printed = "yes";
      };
    });
    await page.getByRole("button", { name: "Imprimir cupom" }).click();
    assert.equal(
      await page.locator("body").getAttribute("data-printed"),
      "yes",
    );
    await page.screenshot({ path: "dist/cupom.png" });
    await page.getByRole("button", { name: "Concluir sem imprimir" }).click();
    await page.locator(".stock-warning").first().waitFor();
    await page.locator("nav div button").first().click();
  }
  await page.screenshot({ path: "dist/dashboard.png", fullPage: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (let i = 0; i < 12; i++) {
      if (width === 390)
        await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator("nav div button").nth(i).click();
      if (i === 6) await page.getByText("Conciliação de cartões").waitFor();
      if (i === 9) {
        await page.getByText("Curva ABC por receita líquida").waitFor();
        if (process.env.TEST_API === "isolated")
          await page.getByText(/giro 30\.00×/).waitFor();
      }
      await page.waitForTimeout(150);
      if (width === 1440) await audit(i);
      if (width === 390 && i === 0)
        await page.screenshot({ path: "dist/mobile.png", fullPage: true });
      if (i === 1) {
        const tile = page.locator(".tiles button:enabled").first();
        if (width === 1440 && (await tile.count())) await tile.click();
        await page.screenshot({
          path: "dist/pdv-" + width + ".png",
          fullPage: true,
        });
        if (await page.locator("aside article").count()) {
          await page.keyboard.press("F4");
          await page.locator(".dialog").waitFor();
          await page.keyboard.press("Escape");
        }
      }
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
      )
        errors.push("Overflow " + width + " " + i);
    }
  }
  if (process.env.TEST_API === "isolated") {
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Sair da loja" }).click();
    await page.locator("input[name=code]").fill(process.env.TEST_STORE_CODE);
    await page
      .locator("input[name=password]")
      .fill(process.env.NEW_STORE_PASSWORD);
    await page.getByText("Abrir loja").click();
    await page.locator("select[name=id]").selectOption({ label: "Equipe" });
    await page
      .locator("input[name=password]")
      .fill(process.env.TEST_USER_PASSWORD);
    const snapshot = page.waitForResponse(
      (r) => r.url().endsWith("/api/store") && r.status() === 200,
    );
    await page.getByText("Entrar na loja").click();
    const payload = await (await snapshot).json();
    assert.equal(payload.me.posOnly, true);
    assert.deepEqual(payload.entries, []);
    assert.deepEqual(payload.contacts, []);
    assert.ok(!("cost" in payload.products[0]));
    await page.locator(".tiles button").first().waitFor();
    assert.equal(await page.locator("nav div button").count(), 1);
    assert.equal(await page.getByText("Fiado", { exact: true }).count(), 0);
    await page.locator(".tiles button").first().click();
    await page
      .locator("aside .chips button")
      .getByText("Dinheiro", { exact: true })
      .first()
      .click({ timeout: 3000 })
      .catch(() =>
        page.getByRole("button", { name: "Dinheiro", exact: true }).click(),
      );
    await page.context().setOffline(true);
    await page.keyboard.press("F4");
    await page.getByLabel("Dinheiro entregue (R$)").fill("100");
    await page.getByRole("button", { name: "Confirmar", exact: true }).click();
    await page.getByText(/1 venda aguardando/).waitFor({ timeout: 6000 });
    await page.context().setOffline(false);
    const uploaded = page.waitForResponse(
      (r) => r.url().endsWith("/api/store") && r.request().method() === "POST",
    );
    const refreshed = page.waitForResponse(
      (r) => r.url().endsWith("/api/store") && r.request().method() === "GET",
    );
    await page.getByRole("button", { name: "Sincronizar vendas" }).click();
    const result = await uploaded;
    console.log("Sincronização", result.status());
    assert.ok(result.ok(), await result.text());
    const latest = await refreshed;
    assert.equal((await latest.json()).products[0].stock, 0);
    await page
      .getByText(/1 venda aguardando/)
      .waitFor({ state: "hidden", timeout: 10000 });
  }
  assert.deepEqual(errors, []);
  console.log("Login e 12 módulos verificados em 1440 e 390px");
} finally {
  await browser.contexts()[0]?.pages()[0]?.unrouteAll({ behavior: "wait" });
  await browser.close();
}
