import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { save } from "../dist/store.js";
import { scope } from "../dist/team.js";
const url = new URL(process.env.DATABASE_URL);
const schema = "volume_" + randomUUID().replaceAll("-", "");
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: url.href });
await db.$executeRawUnsafe("CREATE SCHEMA " + schema);
try {
  for (const folder of readdirSync("prisma/migrations")
    .filter((f) => /^\d+_/.test(f))
    .sort()) {
    for (const sql of readFileSync(
      "prisma/migrations/" + folder + "/migration.sql",
      "utf8",
    ).split(";")) {
      if (sql.trim() && !["BEGIN", "COMMIT"].includes(sql.trim()))
        await db.$executeRawUnsafe(sql);
    }
  }
  const me = await db.member.create({
    data: { shop: 1, name: "Teste", admin: true, secret: "" },
  });
  await db.$transaction(
    async (tx) => {
      await scope(tx, 1);
      await tx.$executeRawUnsafe(
        "INSERT INTO products(name,sku,price,cost,stock,minimum) SELECT 'Produto '||i,'SKU'||i,500,250,1000,2 FROM generate_series(1,10000) i",
      );
      await tx.$executeRawUnsafe(
        "INSERT INTO entries(kind,label,amount,margin,method,items,payments) SELECT 'Venda','Teste',500,250,'Pix',jsonb_build_array(jsonb_build_object('id',1+i%10000,'q',1,'price',500,'cost',250)),jsonb_build_object('Pix',500) FROM generate_series(1,100000) i",
      );
    },
    { timeout: 60000 },
  );
  for (const test of ["sku", "venda", "histórico 100"]) {
    const times = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      if (test === "venda")
        await save(
          db,
          {
            kind: "Venda",
            method: "Pix",
            items: [{ id: i + 1, price: 500, q: 1 }],
          },
          { shop: 1, user: me.id },
          randomUUID(),
        );
      else
        await db.$transaction(async (tx) => {
          await scope(tx, 1);
          if (test === "sku")
            await tx.product.findFirstOrThrow({
              where: { shop: 1, sku: "SKU" + (1 + i * 99) },
            });
          else
            await tx.entry.findMany({
              where: { shop: 1, kind: "Venda" },
              orderBy: { id: "desc" },
              take: 100,
            });
        });
      times.push(performance.now() - start);
    }
    console.log(
      test,
      "p95 ms",
      times.sort((a, b) => a - b)[94].toFixed(2),
      "RSS MB",
      Math.round(process.memoryUsage().rss / 1048576),
    );
  }
} finally {
  await db.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
  await db.$disconnect();
}
