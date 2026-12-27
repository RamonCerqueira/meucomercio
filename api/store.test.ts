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
    for (const migration of ["001_init", "002_management"])
      for (const sql of readFileSync(
        `prisma/migrations/${migration}/migration.sql`,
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
    const customer = await save(db, {
      kind: "Cliente",
      name: "Teste",
      phone: "",
      credit: 250,
    });
    const credit = {
      ...sale,
      method: "Fiado",
      contact: customer.contact,
      due: "2027-01-01",
      items: [{ id: 1, q: 1, price: 350 }],
    };
    await assert.rejects(save(db, credit), Invalid);
    const receipt = await save(db, {
      ...credit,
      second: "Pix",
      partial: 100,
      discount: 50,
    });
    assert.equal(receipt.amount, 300);
    assert.equal(receipt.margin, 100);
    assert.deepEqual(receipt.payments, { Pix: 100, Fiado: 200 });
    const collect = {
      kind: "Baixa",
      reference: receipt.id,
      method: "Dinheiro",
      amount: 110,
    };
    await save(db, collect);
    await assert.rejects(save(db, collect), Invalid);
    await assert.rejects(
      save(db, { kind: "Estorno", reference: receipt.id }),
      Invalid,
    );
    await save(db, { ...collect, amount: 90 });
    const cancel = { kind: "Estorno", reference: entry.id };
    await save(db, cancel);
    await assert.rejects(save(db, cancel), Invalid);
    await save(db, {
      kind: "Compra",
      id: 1,
      cost: 300,
      q: 2,
      label: "Teste",
      method: "Pix",
    });
    const product = await db.product.findUniqueOrThrow({ where: { id: 1 } });
    assert.equal(product.stock, 4);
    assert.equal(product.cost, 250);
  } finally {
    await db.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
    await db.$disconnect();
  }
});
