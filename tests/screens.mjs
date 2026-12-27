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
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(process.env.STORE_URL || "http://127.0.0.1:4311");
  await page.locator("input[name=password]").fill(process.env.STORE_PASSWORD);
  await page.getByText("Entrar na loja").waitFor();
  await page.screenshot({ path: "dist/login.png" });
  await page.getByText("Entrar na loja").click();
  await page.getByText("Desempenho de vendas").waitFor();
  await page.screenshot({ path: "dist/dashboard.png", fullPage: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (let i = 0; i < 12; i++) {
      if (width === 390)
        await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator("nav div button").nth(i).click();
      await page.waitForTimeout(150);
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
  assert.deepEqual(errors, []);
  console.log("Login e 12 módulos verificados em 1440 e 390px");
} finally {
  await browser.close();
}
