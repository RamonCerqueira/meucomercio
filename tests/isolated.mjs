import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const schema = "ui_" + randomUUID().replaceAll("-", "");
const url = new URL(process.env.DATABASE_URL);
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: url.href });
await db.$executeRawUnsafe("CREATE SCHEMA " + schema);
let server;
try {
  for (const m of [
    "001_init",
    "002_management",
    "003_tenants",
    "004_billing",
    "005_document",
    "006_checkout",
    "007_first_access",
    "008_stock_drafts",
    "009_terminals",
    "010_fiscal",
    "011_fiscal_issue",
    "012_product_fiscal",
  ]) {
    for (const sql of readFileSync(
      "prisma/migrations/" + m + "/migration.sql",
      "utf8",
    ).split(";")) {
      if (sql.trim() && !["BEGIN", "COMMIT"].includes(sql.trim()))
        await db.$executeRawUnsafe(sql);
    }
  }
  const env = {
    ...process.env,
    API_PORT: "14312",
    TEST_STORE_CODE: "12.345.678/0001-95",
    DATABASE_URL: url.href,
    STORE_PASSWORD: randomUUID(),
    NEW_STORE_PASSWORD: randomUUID(),
    TEST_USER_PASSWORD: randomUUID(),
    TEST_API: "isolated",
  };
  const { hash } = await import("../dist/team.js");
  await db.shop.update({
    where: { code: "meucomercio" },
    data: {
      secret: await hash(env.STORE_PASSWORD),
      document: "12345678000195",
    },
  });
  server = spawn(process.execPath, ["dist/main.js"], { env, stdio: "inherit" });
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw Error("API indisponível");
    try {
      if ((await fetch("http://127.0.0.1:14312/store")).status === 401) break;
    } catch {}
    await wait(1000);
  }
  const child = spawn(
    process.execPath,
    [
      process.argv.includes("--terminals")
        ? "tests/terminals.mjs"
        : "tests/screens.mjs",
    ],
    {
      env,
      stdio: "inherit",
    },
  );
  const status = await new Promise((resolve) => child.on("exit", resolve));
  if (status !== 0) throw Error("Falha no navegador");
} finally {
  server?.kill();
  await db.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
  await db.$disconnect();
}
