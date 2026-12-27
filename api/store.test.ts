import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { save, Invalid } from "./store";
test("Venda, estoque, concorrência e caixa", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  const schema = "test_" + Date.now();
  url.searchParams.set("schema", schema);
  const db = new PrismaClient({ datasourceUrl: url.href });
  await db.$executeRawUnsafe("CREATE SCHEMA " + schema);
  try {
    for (const sql of readFileSync(
      "prisma/migrations/001_init/migration.sql",
      "utf8",
    ).split(";"))
      if (sql.trim()) await db.$executeRawUnsafe(sql);
    for (const sku of ["A", "B"])
      await save(db, {
        kind: "Cadastro",
        sku,
        name: sku,
        cost: 200,
        price: 350,
        stock: 3,
        minimum: 1,
      });
    const sale = {
      kind: "Venda",
      method: "Dinheiro",
      items: [{ id: 1, q: 2, price: 350 }],
    };
    await assert.rejects(
      save(db, {
        ...sale,
        items: [...sale.items, { id: 2, q: 4, price: 350 }],
      }),
      Invalid,
    );
    assert.equal(
      (await db.product.findUniqueOrThrow({ where: { id: 1 } })).stock,
      3,
    );
    const results = await Promise.allSettled([save(db, sale), save(db, sale)]);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    const entry = await db.entry.findFirstOrThrow({ where: { kind: "Venda" } });
    assert.equal(entry.amount, 700);
    assert.equal(entry.margin, 300);
    await save(db, {
      kind: "Despesa",
      label: "Frete",
      amount: 100,
      method: "Dinheiro",
    });
    assert.match(
      (await save(db, { kind: "Fechamento", amount: 600 })).label,
      /Diferença R\$ 0.00/,
    );
    assert.equal(
      (await db.product.findUniqueOrThrow({ where: { id: 1 } })).stock,
      1,
    );
  } finally {
    await db.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
    await db.$disconnect();
  }
});
