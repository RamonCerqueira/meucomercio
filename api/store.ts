import { PrismaClient } from "@prisma/client";
import {
  catalog,
  listKinds,
  folded,
  keyOf,
  lists,
  tidy,
  type ListKey,
} from "./catalog";
import { z } from "zod";
import { productFiscal } from "./product-fiscal";
import { checkoutTax } from "./fiscal-checkout";
import { fiscalCheckout, type TaxSnapshot } from "./tax-calculation";
import { readDraft, deleteDraft } from "./draft";
import { createHash } from "node:crypto";
import { ForbiddenException } from "@nestjs/common";
const num = z.number().int().min(0).max(99999999),
  positive = num.min(1),
  str = z.string().trim().min(1).max(120);
const product = z.object({
  fiscal: z.union([productFiscal, z.object({}).strict()]).optional(),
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
  z.object({
    kind: z.literal("Lista"),
    field: z.enum(["category", "location", "unit"]),
    op: z.enum(["Editar", "Inativar", "Reativar"]),
    original: str,
    label: str.optional(),
  }),
  z.object({
    kind: z.literal("Contagem"),
    label: str,
    version: z.uuid().optional(),
    lines: z
      .array(
        z.object({
          id: positive,
          q: num,
          expected: num,
          unit: z.string(),
          location: z.string(),
          category: z.string(),
          cost: num,
          sku: str,
        }),
      )
      .min(1)
      .optional(),
  }),
  z.object({
    kind: z.enum(["Categoria", "Unidade", "Localização"]),
    label: str,
  }),
  product.extend({ kind: z.literal("Cadastro"), stock: num }),
  product.extend({ kind: z.literal("Edição"), id: positive }),
  z.object({
    kind: z.literal("Venda"),
    fiscalCheckout: fiscalCheckout.optional(),
    method: z.enum([...method.options, "Fiado"]),
    contact: positive.optional(),
    due: due.optional(),
    discount: num.default(0),
    second: method.optional(),
    partial: num.default(0),
    items: z
      .array(
        z.object({
          id: positive,
          q: positive,
          price: positive,
          rebate: num.default(0),
        }),
      )
      .min(1)
      .max(200),
  }),
  z.object({
    kind: z.literal("Compra"),
    extra: z
      .array(z.object({ id: positive, q: positive, cost: num }))
      .max(199)
      .default([]),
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
  z.object({
    kind: z.literal("Devolução"),
    reference: positive,
    id: positive,
    q: positive,
    label: str,
  }),
  z.object({ kind: z.literal("Estorno"), reference: positive }),
  z.object({ kind: z.literal("Inventário"), id: positive, q: num, label: str }),
  z.object({ kind: z.literal("Fechamento"), amount: num }),
  z.object({
    kind: z.literal("Conciliação"),
    reference: positive,
    amount: num,
    method: z.enum(["Crédito", "Débito"]),
    label: str,
  }),
  z.object({ kind: z.literal("Turnos"), enabled: z.boolean() }),
  z.object({
    kind: z.literal("Revisão"),
    when: z.number().int().positive().max(8640000000000000),
    items: z
      .array(z.object({ id: positive, q: positive, price: positive }))
      .min(1)
      .max(200),
  }),
  z.object({ kind: z.literal("Resolvida"), reference: positive, label: str }),
]);
export class Invalid extends Error {}
import { scope, member, Identity, verify } from "./team";
import type { Prisma } from "@prisma/client";
export async function shiftInfo(
  tx: Prisma.TransactionClient,
  user: number,
  terminal?: number,
) {
  if (terminal) {
    const last = await tx.entry.findFirst({
      where: { terminal, kind: { in: ["Abertura", "Fechamento"] } },
      orderBy: { id: "desc" },
    });
    const active = last?.kind === "Abertura";
    return {
      strict: true,
      start: 0,
      opening: active && last.operator === user ? last.id : 0,
      occupied: active && last.operator !== user,
    };
  }
  const setting = await tx.entry.findFirst({
    where: { kind: "Turnos" },
    orderBy: { id: "desc" },
    select: { label: true, id: true },
  });
  const strict = setting?.label === "Por operador";
  const start = setting?.id || 0;
  const last = strict
    ? await tx.entry.findFirst({
        where: {
          operator: user,
          terminal: null,
          id: { gt: start },
          kind: { in: ["Abertura", "Fechamento"] },
        },
        orderBy: { id: "desc" },
        select: { kind: true, id: true },
      })
    : null;
  return { strict, start, opening: last?.kind === "Abertura" ? last.id : 0 };
}
export function save(
  db: PrismaClient,
  body: unknown,
  identity: Identity,
  requestId?: string,
  expectedOpening?: number,
  approval?: unknown,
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
      async function options(field: ListKey) {
        const records = await tx.entry.findMany({
          where: { shop: identity.shop, kind: { in: listKinds(field) } },
          select: { label: true, kind: true, id: true },
          orderBy: { id: "asc" },
        });
        const previous = await tx.product.findMany({
          where: { shop: identity.shop },
          select: { [field]: true },
          distinct: [field],
          orderBy: { name: "asc" },
        });
        return catalog(
          field,
          records,
          previous.map((r) => r[field]),
        );
      }
      const terminal = identity.terminal;
      const shiftState = await shiftInfo(tx, actor.id, terminal);
      const { strict, opening, start } = shiftState;
      const privileged =
        !!terminal &&
        (a.kind === "Estorno" ||
          (a.kind === "Venda" &&
            (a.discount > 0 || a.items.some((i) => i.rebate > 0))));
      if (
        actor.posOnly &&
        a.kind !== "Revisão" &&
        !(strict && ["Abertura", "Fechamento"].includes(a.kind)) &&
        !(terminal && a.kind === "Estorno") &&
        (a.kind !== "Venda" ||
          a.method === "Fiado" ||
          a.contact ||
          (!terminal && (a.discount || a.items.some((i) => i.rebate))))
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
            previous.operator !== identity.user ||
            previous.terminal !== (terminal ?? null)
          )
            throw new Invalid("A operação já foi registrada com outros dados.");
          return previous;
        }
      }
      const kind = a.kind === "Lista" ? a.op + " " + lists[a.field] : a.kind;
      let approvedBy: number | undefined;
      if (privileged) {
        const input = z
          .object({ id: positive, password: z.string().min(8).max(128) })
          .safeParse(approval);
        const manager = input.success
          ? await tx.member.findFirst({
              where: {
                shop: identity.shop,
                id: input.data.id,
                active: true,
                admin: true,
              },
            })
          : null;
        if (
          !input.success ||
          !manager ||
          !(await verify(input.data.password, manager.secret))
        )
          throw new Invalid(
            "É necessária a senha pessoal de um administrador ativo.",
          );
        approvedBy = manager.id;
      }
      if (expectedOpening !== undefined && expectedOpening !== opening)
        throw new Invalid("Turno alterado. Confira a venda com o responsável.");
      if (
        strict &&
        !opening &&
        [
          "Venda",
          "Sangria",
          "Suprimento",
          "Fechamento",
          "Estorno",
          "Devolução",
          "Baixa",
          "Despesa",
          "Compra",
        ].includes(kind)
      )
        throw new Invalid("Abra seu caixa antes de movimentar valores.");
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
        rebate?: number;
        category?: string;
        delta?: number;
        location?: string;
        unit?: string;
        sku?: string;
        fiscalQuote?: TaxSnapshot;
      }[] = [];
      if (a.kind === "Lista") {
        if (!actor.admin) throw new ForbiddenException();
        const { field, op, original } = a,
          key = keyOf(field, original);
        const { active, inactive } = await options(field);
        if ((op === "Reativar" ? inactive : active).get(key) !== original)
          throw new Invalid("Lista alterada. Atualize a página.");
        const linked = (
          await tx.product.findMany({
            where: { shop: identity.shop },
            select: { id: true, category: true, unit: true, location: true },
          })
        ).filter((p) => keyOf(field, p[field]) === key);
        label = original;
        if (op === "Inativar" && linked.length)
          throw new Invalid(
            "Há " +
              linked.length +
              " produto(s) vinculado(s). Reclassifique antes de inativar.",
          );
        if (op === "Editar") {
          label = tidy(a.label || "");
          if (field === "unit") label = label.toUpperCase();
          const next = keyOf(field, label);
          if (
            !next ||
            label === original ||
            label.length > 120 ||
            (field === "category" && next === "sem categoria")
          )
            throw new Invalid("Escolha outro nome válido.");
          if (next !== key && (active.has(next) || inactive.has(next)))
            throw new Invalid(
              "Nome já cadastrado, inclusive nas opções inativas.",
            );
          if (linked.length)
            await tx.product.updateMany({
              where: {
                shop: identity.shop,
                id: { in: linked.map((p) => p.id) },
              },
              data: { [field]: label },
            });
          // Preserve both names in the append-only ledger in the same transaction.
          await tx.entry.create({
            data: {
              operator: identity.user,
              kind: "Anterior " + lists[field],
              label: original,
              amount: 0,
              margin: 0,
              method: "",
              items: [],
            },
          });
        }
      } else if (a.kind === "Contagem") {
        if (!actor.admin) throw new ForbiddenException();
        label = a.label;
        let lines = a.lines;
        if (a.version) {
          const draft = await readDraft(tx, identity);
          if (draft.version !== a.version || draft.label.trim() !== label)
            throw new Invalid("A contagem mudou. Recarregue para revisar.");
          lines = draft.lines.map((l) => ({ ...l, q: l.q! }));
          await deleteDraft(tx, identity, a.version);
        }
        if (!lines?.length) throw new Invalid("Nenhum produto contado.");
        const rows = await tx.product.findMany({
          where: { shop: identity.shop },
        });
        const index = new Map(rows.map((p) => [p.id, p]));
        if (new Set(lines.map((l) => l.id)).size !== lines.length)
          throw new Invalid("Produtos inválidos ou repetidos.");
        for (const line of lines) {
          const p = index.get(line.id);
          if (!p) throw new Invalid("Produto não encontrado.");
          if (
            p.stock !== line.expected ||
            p.unit !== line.unit ||
            p.category !== line.category ||
            p.location !== line.location ||
            p.cost !== line.cost ||
            p.sku !== line.sku
          )
            throw new Invalid(
              p.name + " mudou. Nenhum ajuste aplicado. Atualize e reconte.",
            );
          const delta = line.q - p.stock;
          const { id, name, sku, price, cost, category, location, unit } = p;
          items.push({
            id,
            name,
            sku,
            price,
            cost,
            category,
            location,
            unit,
            q: line.q,
            delta,
          });
        }
        const changes = items
          .filter((i) => i.delta)
          .map(({ id, q }) => ({ id, q }));
        if (changes.length)
          await tx.$executeRaw`UPDATE products p SET stock=c.q FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS c(id int,q int) WHERE p.shop=${identity.shop} AND p.id=c.id`;
      } else if (a.kind === "Revisão") {
        label =
          "PDV offline · " +
          new Date(a.when).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          }) +
          " · " +
          a.items
            .map(
              (i) =>
                i.q +
                " × produto #" +
                i.id +
                " a R$ " +
                (i.price / 100).toFixed(2),
            )
            .join(", ");
      } else if (a.kind === "Resolvida") {
        if (!actor.admin) throw new ForbiddenException();
        if (
          !(await tx.entry.findFirst({
            where: { id: a.reference, kind: "Revisão" },
          })) ||
          (await tx.entry.findFirst({
            where: { reference: a.reference, kind: "Resolvida" },
          }))
        )
          throw new Invalid("Pendência inválida ou já resolvida.");
        label = "#" + a.reference + " • " + a.label;
      } else if (a.kind === "Turnos") {
        if (!actor.admin) throw new ForbiddenException();
        const movements = await tx.entry.findMany({
          where: {
            terminal: null,
            id: { gt: start },
            kind: {
              in: [
                "Abertura",
                "Venda",
                "Fechamento",
                "Suprimento",
                "Sangria",
                "Despesa",
                "Compra",
                "Baixa",
                "Estorno",
                "Devolução",
              ],
            },
          },
          select: { kind: true, operator: true },
          orderBy: { id: "asc" },
        });
        const active = new Set();
        for (const m of movements) {
          const key = strict ? m.operator : 0;
          if (m.kind === "Fechamento") active.delete(key);
          else active.add(key);
        }
        if (active.size)
          throw new Invalid(
            "Feche todos os caixas antes de mudar o controle de turnos.",
          );
        label = a.enabled ? "Por operador" : "Compartilhado";
      } else if (
        a.kind === "Categoria" ||
        a.kind === "Unidade" ||
        a.kind === "Localização"
      ) {
        const field =
          a.kind === "Categoria"
            ? "category"
            : a.kind === "Unidade"
              ? "unit"
              : "location";
        label = field === "unit" ? tidy(a.label).toUpperCase() : tidy(a.label);
        const key = keyOf(field, label);
        if (!key || (field === "category" && key === "sem categoria"))
          throw new Invalid("Escolha um nome válido.");
        const state = await options(field);
        if (state.inactive.has(key))
          throw new Invalid(
            "Opção inativa. Solicite a reativação ao administrador.",
          );
        if (state.active.has(key))
          throw new Invalid(
            a.kind + " já cadastrada. Escolha a opção existente.",
          );
      } else if (a.kind === "Cadastro" || a.kind === "Edição") {
        for (const field of Object.keys(lists) as ListKey[]) {
          const key = keyOf(field, a[field]);
          if (!key && field !== "unit") {
            a[field] = "";
            continue;
          }
          const name = (await options(field)).active.get(key);
          if (!name)
            throw new Invalid(
              lists[field] + " não cadastrada. Confira as listas de Produtos.",
            );
          a[field] = name;
        }
        if (
          a.supplier &&
          !(await tx.contact.findFirst({
            where: {
              shop: identity.shop,
              kind: "Fornecedor",
              name: a.supplier,
            },
          }))
        ) {
          if (
            a.kind !== "Edição" ||
            !(await tx.product.findFirst({
              where: { id: a.id, supplier: a.supplier },
            }))
          )
            throw new Invalid("Selecione um fornecedor cadastrado.");
        }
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
        if (a.kind === "Fornecedor") {
          a.name = tidy(a.name);
          const existing = await tx.contact.findMany({
            where: { kind: "Fornecedor", shop: identity.shop },
            select: { name: true },
          });
          if (existing.some((c) => folded(c.name) === folded(a.name)))
            throw new Invalid("Fornecedor já cadastrado.");
        }
        const c = await tx.contact.create({ data: a });
        contact = c.id;
        label = c.name;
      } else if (a.kind === "A pagar" || a.kind === "A receber") {
        label = a.label;
        amount = a.amount;
      } else if (
        a.kind === "Baixa" ||
        a.kind === "Devolução" ||
        a.kind === "Estorno"
      ) {
        const base = await tx.entry.findUnique({ where: { id: a.reference } });
        if (!base) throw new Invalid("Registro inexistente.");
        if (
          terminal &&
          (base.terminal !== terminal ||
            base.operator !== actor.id ||
            base.id <= opening)
        )
          throw new Invalid("Venda fora do seu turno neste terminal.");
        const children = await tx.entry.findMany({
          where: { reference: a.reference },
        });
        if (children.some((x) => x.kind === "Estorno"))
          throw new Invalid("Venda já estornada.");
        contact = base.contact ?? undefined;
        label = "#" + base.id + " • " + base.label;
        if (a.kind === "Devolução") {
          if (
            base.kind !== "Venda" ||
            base.method === "Fiado" ||
            Object.keys(base.payments as object).length !== 1
          )
            throw new Invalid(
              "Devolução parcial exige pagamento único à vista.",
            );
          const lines = base.items as unknown as typeof items;
          const row = lines.find((i) => i.id === a.id);
          const returned = children
            .flatMap((x) => x.items as unknown as typeof items)
            .filter((i) => i.id === a.id)
            .reduce((n, i) => n + i.q, 0);
          if (!row || returned + a.q > row.q)
            throw new Invalid("Quantidade superior ao saldo da venda.");
          const value = (i: typeof row) => i.price * i.q - (i.rebate || 0);
          const total = lines.reduce((n, i) => n + value(i), 0);
          const before = lines
            .slice(0, lines.indexOf(row))
            .reduce((n, i) => n + value(i), 0);
          const allocated = (n: number) =>
            Number((BigInt(n) * BigInt(base.amount)) / BigInt(total));
          const taxLine = lines[0]?.fiscalQuote?.items.find(
            (i) => i.id === row.id,
          );
          const net = taxLine
            ? taxLine.net + taxLine.extra
            : allocated(before + value(row)) - allocated(before);
          const part = (n: number) =>
            Number((BigInt(net) * BigInt(n)) / BigInt(row.q));
          amount = part(returned) - part(returned + a.q);
          margin = amount + row.cost * a.q;
          if (taxLine)
            margin =
              -(
                Math.floor((taxLine.net * (returned + a.q)) / row.q) -
                Math.floor((taxLine.net * returned) / row.q)
              ) +
              row.cost * a.q;
          payment = base.method;
          label =
            "#" + base.id + " • " + a.q + " × " + row.name + " • " + a.label;
          items.push({ ...row, q: a.q, rebate: row.price * a.q + amount });
          await tx.product.update({
            where: { id: row.id },
            data: { stock: { increment: a.q } },
          });
        } else if (a.kind === "Estorno") {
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
          if (shiftState.occupied)
            throw new Invalid(
              "Outro operador precisa fechar o caixa deste terminal.",
            );
          const last = await tx.entry.findFirst({
            where: {
              terminal: terminal ?? null,
              operator: strict ? actor.id : undefined,
              id: { gt: start },
              kind: { in: ["Abertura", "Fechamento", "Venda"] },
            },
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
        const product = await tx.product.create({ data });
        items.push({
          id: product.id,
          name: product.name,
          q: product.stock,
          price: product.price,
          cost: product.cost,
          delta: product.stock,
        });
        label = data.name + " • " + data.stock + " un.";
      } else if (a.kind === "Edição") {
        const { id, kind, ...data } = a;
        await tx.product.update({ where: { id }, data });
        label = data.name;
      } else if (a.kind === "Conciliação") {
        const base = await tx.entry.findFirst({
          where: { id: a.reference, kind: "Venda" },
        });
        const gross = (base?.payments as Record<string, number> | undefined)?.[
          a.method
        ];
        const children = await tx.entry.findMany({
          where: { reference: a.reference },
        });
        if (
          !gross ||
          children.some(
            (c) =>
              c.kind === "Estorno" ||
              (c.kind === "Conciliação" && c.method === a.method),
          )
        )
          throw new Invalid("Pagamento inválido ou já conciliado.");
        const net =
          gross +
          children
            .filter((c) => c.kind === "Devolução" && c.method === a.method)
            .reduce((n, c) => n + c.amount, 0);
        if (net <= 0 || a.amount > net)
          throw new Invalid("Confira o valor recebido.");
        amount = a.amount - net;
        payment = a.method;
        label =
          "#" +
          a.reference +
          " • " +
          a.label +
          " • Líquido R$ " +
          (a.amount / 100).toFixed(2) +
          " • Taxa";
      } else if (a.kind === "Despesa") {
        amount = -a.amount;
        label = a.label;
        payment = a.method;
      } else if (a.kind === "Fechamento") {
        const last = await tx.entry.findFirst({
          where: {
            kind,
            terminal: terminal ?? null,
            operator: strict ? actor.id : undefined,
          },
          orderBy: { id: "desc" },
        });
        const [summary] = await tx.$queryRaw<
          { cash: string }[]
        >`SELECT coalesce(sum((payments->>'Dinheiro')::bigint),0)::text AS cash FROM entries WHERE shop=${identity.shop} AND terminal IS NOT DISTINCT FROM ${terminal ?? null}::int AND id>${Math.max(start, last?.id ?? 0)} AND (${!strict} OR operator=${actor.id})`;
        const cash = Number(summary.cash);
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
        const rows = sale
          ? a.items
          : [{ id: a.id, q: a.q }, ...(a.kind === "Compra" ? a.extra : [])];
        const products = await tx.product.findMany({
          where: { id: { in: rows.map((r) => r.id) } },
        });
        if (products.length !== rows.length)
          throw new Invalid("Confira os produtos.");
        for (const { id, q } of rows) {
          const { name, price, cost, stock, category } = products.find(
            (p) => p.id === id,
          )!;
          if (sale && a.items.find((i) => i.id === id)?.price !== price)
            throw new Invalid("Preço atualizado. Recarregue o balcão.");
          const delta =
            a.kind === "Compra" ? q : a.kind === "Inventário" ? q - stock : -q;
          const unitCost =
            a.kind === "Compra"
              ? (a.extra.find((i) => i.id === id)?.cost ?? a.cost ?? cost)
              : cost;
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
          const rebate = sale ? a.items.find((i) => i.id === id)!.rebate : 0;
          if (sale && rebate >= q * price)
            throw new Invalid("Desconto excede o valor do item.");
          discount += rebate;
          items.push({
            id,
            name,
            q,
            price,
            cost: unitCost,
            category,
            rebate,
            delta,
          });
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
        if (a.fiscalCheckout) {
          if (a.fiscalCheckout.model === 55 && !actor.admin)
            throw new ForbiddenException();
          const quote = await checkoutTax(tx, identity.shop, {
            checkout: a.fiscalCheckout,
            items: a.items,
            discount: a.discount,
          });
          if (quote.total !== a.fiscalCheckout.expected)
            throw new Invalid(
              "Total fiscal mudou. Recalcule os impostos antes de confirmar.",
            );
          items[0].fiscalQuote = quote;
          amount = quote.total;
        }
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
          terminal,
          approvedBy,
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
