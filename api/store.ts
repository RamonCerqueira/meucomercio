import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { createHash } from "node:crypto";
import { ForbiddenException } from "@nestjs/common";
const num = z.number().int().min(0).max(99999999),
  positive = num.min(1),
  str = z.string().trim().min(1).max(120);
const product = z.object({
  name: str,
  sku: str,
  price: positive,
  cost: num,
  minimum: num,
  category: z.string().default(""),
  location: z.string().default(""),
  supplier: z.string().default(""),
  barcode: z.string().trim().default(""),
  expiry: z.string().default(""),
  favorite: z.boolean().default(false),
  unit: str.default("UN"),
});
const method = z.enum(["Pix", "Dinheiro", "Débito", "Crédito"]);
const due = z.iso.date();
const action = z.discriminatedUnion("kind", [
  product.extend({ kind: z.literal("Cadastro"), stock: num }),
  product.extend({ kind: z.literal("Edição"), id: positive }),
  z.object({
    kind: z.literal("Venda"),
    method: z.enum([...method.options, "Fiado"]),
    contact: positive.optional(),
    due: due.optional(),
    discount: num.default(0),
    second: method.optional(),
    partial: num.default(0),
    items: z
      .array(z.object({ id: positive, q: positive, price: positive }))
      .min(1)
      .max(200),
  }),
  z.object({
    kind: z.literal("Compra"),
    cost: num.optional(),
    contact: positive.optional(),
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
  z.object({
    kind: z.enum(["Cliente", "Fornecedor"]),
    name: str,
    phone: z.string().max(30),
    credit: num.default(0),
  }),
  z.object({
    kind: z.enum(["Abertura", "Sangria", "Suprimento"]),
    amount: num,
    label: str,
  }),
  z.object({
    kind: z.enum(["A pagar", "A receber"]),
    label: str,
    amount: positive,
    due,
  }),
  z.object({
    kind: z.literal("Baixa"),
    reference: positive,
    amount: positive,
    method,
  }),
  z.object({ kind: z.literal("Estorno"), reference: positive }),
  z.object({ kind: z.literal("Inventário"), id: positive, q: num, label: str }),
  z.object({ kind: z.literal("Fechamento"), amount: num }),
]);
export class Invalid extends Error {}
import { scope, member, Identity } from "./team";
export function save(
  db: PrismaClient,
  body: unknown,
  identity: Identity,
  requestId?: string,
) {
  const a = action.parse(body);
  const requestHash = requestId
    ? createHash("sha256").update(JSON.stringify(a)).digest("hex")
    : undefined;
  return db.$transaction(
    async (tx) => {
      await scope(tx, identity.shop);
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(4312,${identity.shop}::int)`;
      const actor = await member(tx, identity);
      if (
        actor.posOnly &&
        (a.kind !== "Venda" || a.method === "Fiado" || a.contact || a.discount)
      )
        throw new ForbiddenException(
          "Perfil restrito a vendas à vista sem desconto.",
        );
      if (requestId) {
        const previous = await tx.entry.findUnique({
          where: { shop_requestId: { shop: identity.shop, requestId } },
        });
        if (previous) {
          if (
            previous.requestHash !== requestHash ||
            previous.operator !== identity.user
          )
            throw new Invalid("A operação já foi registrada com outros dados.");
          return previous;
        }
      }
      const kind = a.kind;
      let payments: Record<string, number> = {},
        contact = "contact" in a ? a.contact : undefined,
        reference = "reference" in a ? a.reference : undefined,
        due = "due" in a ? a.due : undefined,
        discount = a.kind === "Venda" ? a.discount : 0;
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
      if (a.kind === "Cadastro" || a.kind === "Edição") {
        const codes = [a.sku, a.barcode].filter(Boolean);
        if (
          await tx.product.findFirst({
            where: {
              id: { not: a.kind === "Edição" ? a.id : 0 },
              OR: [{ sku: { in: codes } }, { barcode: { in: codes } }],
            },
          })
        )
          throw new Invalid("Código já cadastrado.");
      }
      if (a.kind === "Cliente" || a.kind === "Fornecedor") {
        const c = await tx.contact.create({ data: a });
        contact = c.id;
        label = c.name;
      } else if (a.kind === "A pagar" || a.kind === "A receber") {
        label = a.label;
        amount = a.amount;
      } else if (a.kind === "Baixa" || a.kind === "Estorno") {
        const base = await tx.entry.findUnique({ where: { id: a.reference } });
        if (!base) throw new Invalid("Registro inexistente.");
        const children = await tx.entry.findMany({
          where: { reference: a.reference },
        });
        if (children.some((x) => x.kind === "Estorno"))
          throw new Invalid("Venda já estornada.");
        contact = base.contact ?? undefined;
        label = "#" + base.id + " • " + base.label;
        if (a.kind === "Estorno") {
          if (base.kind !== "Venda" || children.length)
            throw new Invalid("Só é possível estornar vendas sem baixas.");
          for (const row of base.items as unknown as typeof items) {
            await tx.product.update({
              where: { id: row.id },
              data: { stock: { increment: row.q } },
            });
            items.push(row);
          }
          amount = -base.amount;
          margin = -base.margin;
          payment = base.method;
          for (const [k, v] of Object.entries(
            base.payments as Record<string, number>,
          ))
            payments[k] = -v;
        } else {
          const limit =
            base.kind === "Venda"
              ? (base.payments as Record<string, number>).Fiado
              : ["A pagar", "A receber"].includes(base.kind)
                ? base.amount
                : 0;
          if (
            !limit ||
            a.amount >
              limit - children.reduce((n, x) => n + Math.abs(x.amount), 0)
          )
            throw new Invalid("Valor maior que o saldo.");
          payment = a.method;
          amount = base.kind === "A pagar" ? -a.amount : a.amount;
        }
      } else if (
        a.kind === "Abertura" ||
        a.kind === "Sangria" ||
        a.kind === "Suprimento"
      ) {
        if (a.kind === "Abertura") {
          const last = await tx.entry.findFirst({
            where: { kind: { in: ["Abertura", "Fechamento", "Venda"] } },
            orderBy: { id: "desc" },
          });
          if (last && last.kind !== "Fechamento")
            throw new Invalid("Feche o caixa atual primeiro.");
        }
        amount = a.kind === "Sangria" ? -a.amount : a.amount;
        payment = "Dinheiro";
        label = a.label;
      } else if (a.kind === "Cadastro") {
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
        const shift = await tx.entry.findMany({
          where: { id: { gt: last?.id ?? 0 } },
        });
        const cash = shift.reduce(
          (n, e) => n + ((e.payments as Record<string, number>).Dinheiro || 0),
          0,
        );
        label =
          "Contado R$ " +
          (a.amount / 100).toFixed(2) +
          " • Diferença R$ " +
          ((a.amount - cash) / 100).toFixed(2);
      } else if (
        a.kind === "Venda" ||
        a.kind === "Compra" ||
        a.kind === "Perda" ||
        a.kind === "Inventário"
      ) {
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
          const delta =
            a.kind === "Compra" ? q : a.kind === "Inventário" ? q - stock : -q;
          const unitCost = a.kind === "Compra" ? (a.cost ?? cost) : cost;
          const avg =
            a.kind === "Compra"
              ? Math.round((cost * stock + unitCost * q) / (stock + q))
              : cost;
          if (stock + delta < 0)
            throw new Invalid("Estoque insuficiente para " + name);
          await tx.product.update({
            where: { id },
            data: { cost: avg, stock: { increment: delta } },
          });
          items.push({ id, name, q, price, cost: unitCost });
          amount += sale ? q * price : a.kind === "Compra" ? -q * unitCost : 0;
          margin += sale ? q * (price - cost) : 0;
        }
        label =
          items.map((i) => i.q + " × " + i.name).join(", ") +
          (sale ? "" : " • " + a.label);
        payment = sale ? a.method : a.kind === "Compra" ? a.method : "";
      }
      if (a.kind === "Venda") {
        amount -= discount;
        margin -= discount;
        if (
          amount <= 0 ||
          a.partial >= amount ||
          !!a.partial !== !!a.second ||
          a.method === a.second
        )
          throw new Invalid("Confira o desconto e a divisão do pagamento.");
        payments[a.method] = amount - a.partial;
        if (a.second) payments[a.second] = a.partial;
        if (a.method === "Fiado") {
          if (!contact || !due)
            throw new Invalid("Escolha cliente e vencimento.");
          const c = await tx.contact.findUnique({ where: { id: contact } });
          const history = await tx.entry.findMany({ where: { contact } });
          const debt = history.reduce(
            (n, x) =>
              n +
              ((x.payments as Record<string, number>).Fiado || 0) -
              (x.kind === "Baixa" ? x.amount : 0),
            0,
          );
          if (c?.kind !== "Cliente" || debt + payments.Fiado > c.credit)
            throw new Invalid("Limite de crédito insuficiente.");
        }
      }
      if (payment && !Object.keys(payments).length) payments[payment] = amount;
      if (Math.max(Math.abs(amount), Math.abs(margin)) > 2147483647)
        throw new Invalid("Valor acima do limite.");
      return tx.entry.create({
        data: {
          requestId,
          requestHash,
          operator: identity.user,
          kind,
          label,
          items,
          payments,
          contact,
          reference,
          discount,
          due,
          amount,
          margin,
          method: payment,
        },
      });
    },
    { timeout: 60000 },
  );
}
