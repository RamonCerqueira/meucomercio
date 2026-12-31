import { allowed } from "./license";
import { PrismaClient, Prisma } from "@prisma/client";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import {
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
} from "@nestjs/common";
const derive = promisify(scrypt);
export const password = z.string().min(8).max(128);
const title = z.string().trim().min(2).max(60);
export async function hash(value: string) {
  const salt = randomBytes(16).toString("hex");
  const key = (await derive(value, salt, 64)) as Buffer;
  return salt + ":" + key.toString("hex");
}
export async function verify(value: string, stored: string) {
  const [salt, key] = stored.split(":");
  const attempt = (await derive(value, salt || "invalid", 64)) as Buffer;
  return !!key && timingSafeEqual(attempt, Buffer.from(key, "hex"));
}
export const publicMember = {
  id: true,
  name: true,
  admin: true,
  active: true,
  posOnly: true,
};
export const publicShop = {
  document: true,
  id: true,
  name: true,
  code: true,
  seats: true,
  monthly: true,
  plan: true,
  due: true,
  grace: true,
};
export type Identity = {
  shop: number;
  user: number;
  device?: string;
  terminal?: number;
};
export async function scope(tx: Prisma.TransactionClient, shop: number) {
  await tx.$queryRaw`SELECT set_config('app.shop',${String(shop)},true)`;
}
export async function member(tx: Prisma.TransactionClient, identity: Identity) {
  allowed(await tx.shop.findUniqueOrThrow({ where: { id: identity.shop } }));
  const m = await tx.member.findFirst({
    where: { id: identity.user, shop: identity.shop, active: true },
    select: publicMember,
  });
  if (!m) throw new UnauthorizedException();
  if (identity.device || identity.terminal) {
    if (!identity.device) throw new UnauthorizedException();
    await scope(tx, identity.shop);
    const device = await tx.terminal.findUnique({
      where: { shop_device: { shop: identity.shop, device: identity.device } },
    });
    if (
      !device ||
      (device.dedicated ? device.id : undefined) !== identity.terminal
    )
      throw new UnauthorizedException();
    if (device.dedicated) return { ...m, admin: false, posOnly: true };
  }
  return m;
}
export async function provision(db: PrismaClient, body: unknown) {
  const { code, name, pass } = z
    .object({
      code: z.string().regex(/^[a-z0-9-]{3,40}$/),
      name: title,
      pass: password,
    })
    .parse(body);
  return db.shop.create({
    data: { name, code, secret: await hash(pass) },
    select: publicShop,
  });
}
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    name: title,
    password,
    posOnly: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("access"),
    id: z.number().int().positive(),
    posOnly: z.boolean(),
  }),
  z.object({ action: z.literal("toggle"), id: z.number().int().positive() }),
  z.object({ action: z.literal("rename"), name: title }),
  z.object({
    action: z.literal("reset"),
    id: z.number().int().positive(),
    password,
  }),
]);
export async function manage(
  db: PrismaClient,
  identity: Identity,
  body: unknown,
  bootstrap = false,
) {
  const a = command.parse(body);
  const secret = "password" in a ? await hash(a.password) : "";
  const shop = identity.shop;
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM shops WHERE id=${shop} FOR UPDATE`;
      const store = await tx.shop.findUniqueOrThrow({ where: { id: shop } });
      if (bootstrap) {
        allowed(store);
        if (a.action !== "add" || (await tx.member.count({ where: { shop } })))
          throw new ForbiddenException();
      } else if (!(await member(tx, identity)).admin)
        throw new ForbiddenException();
      if (a.action === "rename")
        return tx.shop.update({
          where: { id: shop },
          data: { name: a.name },
          select: publicShop,
        });
      const target =
        "id" in a
          ? await tx.member.findFirst({ where: { shop, id: a.id } })
          : null;
      if ("id" in a && !target)
        throw new BadRequestException("Usuário inválido.");
      if (a.action === "toggle" && target?.active) {
        await scope(tx, shop);
        const [open] = await tx.$queryRaw<
          { id: number }[]
        >`SELECT a.id FROM entries a WHERE a.shop=${shop} AND a.terminal IS NOT NULL AND a.operator=${a.id} AND a.kind='Abertura' AND NOT EXISTS(SELECT FROM entries b WHERE b.terminal=a.terminal AND b.kind='Fechamento' AND b.id>a.id) LIMIT 1`;
        if (open)
          throw new BadRequestException(
            "Feche o caixa do terminal antes de desativar o operador.",
          );
      }
      if (a.action === "access") {
        if (target!.admin)
          throw new BadRequestException(
            "Não é possível alterar o acesso do administrador.",
          );
        return tx.member.update({
          where: { id: a.id },
          data: { posOnly: a.posOnly },
          select: publicMember,
        });
      }
      if (a.action === "reset")
        return tx.member.update({
          where: { id: a.id },
          data: { secret },
          select: publicMember,
        });
      if (a.action === "toggle" && target!.admin)
        throw new BadRequestException("O administrador deve permanecer ativo.");
      if (
        (a.action === "add" || !target!.active) &&
        (await tx.member.count({ where: { shop, active: true } })) >=
          store.seats
      )
        throw new BadRequestException(
          "Limite do plano atingido. Desative um usuário para liberar uma vaga.",
        );
      if (a.action === "toggle")
        return tx.member.update({
          where: { id: a.id },
          data: { active: !target!.active },
          select: publicMember,
        });
      return tx.member.create({
        data: {
          shop,
          name: a.name,
          secret,
          admin: bootstrap,
          posOnly: !bootstrap && a.posOnly,
        },
        select: publicMember,
      });
    },
    { timeout: 15000 },
  );
}
