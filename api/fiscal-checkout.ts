import type { Prisma, PrismaClient } from "@prisma/client";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { member, scope, type Identity } from "./team";
import { calculateTaxes, fiscalCheckout } from "./tax-calculation";
const request = z.object({
  checkout: fiscalCheckout,
  discount: z.number().int().min(0).max(99999999).default(0),
  items: z
    .array(
      z.object({
        id: z.number().int().positive(),
        q: z.number().int().positive().max(99999999),
        price: z.number().int().positive(),
        rebate: z.number().int().min(0).default(0),
      }),
    )
    .min(1)
    .max(200),
});
export async function checkoutTax(
  tx: Prisma.TransactionClient,
  shop: number,
  body: unknown,
) {
  const input = request.parse(body);
  if (new Set(input.items.map((i) => i.id)).size !== input.items.length)
    throw new BadRequestException("Produtos repetidos.");
  const store = await tx.shop.findUniqueOrThrow({
    where: { id: shop },
    select: { document: true },
  });
  const [cfg] = await tx.$queryRaw<
    { config: any }[]
  >`SELECT config FROM fiscal_settings WHERE shop=${shop}`;
  if (
    !cfg ||
    store.document !== cfg.config.cnpj ||
    store.document?.length !== 14
  )
    throw new BadRequestException("Configure os dados fiscais da loja CNPJ.");
  const products = await tx.product.findMany({
    where: { shop, id: { in: input.items.map((i) => i.id) } },
  });
  if (
    products.length !== input.items.length ||
    products.some(
      (p) => p.price !== input.items.find((i) => i.id === p.id)?.price,
    )
  )
    throw new BadRequestException("Produtos ou preços alterados.");
  return calculateTaxes(
    cfg.config,
    products,
    input.items,
    input.discount,
    input.checkout,
  );
}
export async function previewTax(
  db: PrismaClient,
  user: Identity,
  body: unknown,
) {
  return db.$transaction(
    async (tx) => {
      await scope(tx, user.shop);
      const actor = await member(tx, user);
      if ((body as any)?.checkout?.model === 55 && !actor.admin)
        throw new BadRequestException(
          "NF-e de saída exige perfil de administrador.",
        );
      return checkoutTax(tx, user.shop, body);
    },
    { timeout: 45000 },
  );
}
