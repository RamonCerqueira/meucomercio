import { PrismaClient } from "@prisma/client";
import { z } from "zod";
const num = z.number().int().min(0).max(99999999),
  positive = num.min(1),
  str = z.string().trim().min(1).max(120);
const product = z.object({
  name: str,
  sku: str,
  price: positive,
  cost: num,
  minimum: num,
});
const method = z.enum(["Pix", "Dinheiro", "Débito", "Crédito"]);
const action = z.discriminatedUnion("kind", [
  product.extend({ kind: z.literal("Cadastro"), stock: num }),
  product.extend({ kind: z.literal("Edição"), id: positive }),
  z.object({
    kind: z.literal("Venda"),
    method,
    items: z
      .array(z.object({ id: positive, q: positive, price: positive }))
      .min(1)
      .max(200),
  }),
  z.object({
    kind: z.literal("Compra"),
    method,
    id: positive,
    q: positive,
    label: str,
  }),
  z.object({ kind: z.literal("Perda"), id: positive, q: positive, label: str }),
  z.object({
    kind: z.literal("Despesa"),
    amount: positive,
    label: str,
    method,
  }),
  z.object({ kind: z.literal("Fechamento"), amount: num }),
]);
export class Invalid extends Error {}
export function save(db: PrismaClient, body: unknown) {
  const a = action.parse(body);
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(4312)`;
      const kind = a.kind;
      let amount = 0,
        margin = 0,
        label = "",
        payment = "";
      const items: {
        id: number;
        name: string;
        q: number;
        price: number;
        cost: number;
      }[] = [];
      if (a.kind === "Cadastro") {
        const { kind, ...data } = a;
        await tx.product.create({ data });
        label = data.name + " • " + data.stock + " un.";
      } else if (a.kind === "Edição") {
        const { id, kind, ...data } = a;
        await tx.product.update({ where: { id }, data });
        label = data.name;
      } else if (a.kind === "Despesa") {
        amount = -a.amount;
        label = a.label;
        payment = a.method;
      } else if (a.kind === "Fechamento") {
        const last = await tx.entry.findFirst({
          where: { kind },
          orderBy: { id: "desc" },
        });
        const sum = await tx.entry.aggregate({
          where: { id: { gt: last?.id ?? 0 }, method: "Dinheiro" },
          _sum: { amount: true },
        });
        label =
          "Contado R$ " +
          (a.amount / 100).toFixed(2) +
          " • Diferença R$ " +
          ((a.amount - (sum._sum.amount ?? 0)) / 100).toFixed(2);
      } else {
        const sale = a.kind === "Venda";
        const rows = sale ? a.items : [{ id: a.id, q: a.q }];
        const products = await tx.product.findMany({
          where: { id: { in: rows.map((r) => r.id) } },
        });
        if (products.length !== rows.length)
          throw new Invalid("Confira os produtos.");
        for (const { id, q } of rows) {
          const { name, price, cost, stock } = products.find(
            (p) => p.id === id,
          )!;
          if (sale && a.items.find((i) => i.id === id)?.price !== price)
            throw new Invalid("Preço atualizado. Recarregue o balcão.");
          const delta = a.kind === "Compra" ? q : -q;
          if (stock + delta < 0)
            throw new Invalid("Estoque insuficiente para " + name);
          await tx.product.update({
            where: { id },
            data: { stock: { increment: delta } },
          });
          items.push({ id, name, q, price, cost });
          amount += sale ? q * price : a.kind === "Compra" ? -q * cost : 0;
          margin += sale ? q * (price - cost) : 0;
        }
        label =
          items.map((i) => i.q + " × " + i.name).join(", ") +
          (sale ? "" : " • " + a.label);
        payment = sale ? a.method : a.kind === "Compra" ? a.method : "";
      }
      if (Math.max(Math.abs(amount), Math.abs(margin)) > 2147483647)
        throw new Invalid("Valor acima do limite.");
      return tx.entry.create({
        data: { kind, label, items, amount, margin, method: payment },
      });
    },
    { timeout: 60000 },
  );
}
