import { PrismaClient } from "@prisma/client";
import { ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import { createHash } from "node:crypto";
let lastSync = 0;
export const syncHealthy = () =>
  process.env.NODE_ENV !== "production" ||
  process.env.TEST_API === "isolated" ||
  Date.now() - lastSync < 300000;
type License = { blocked: boolean; due: string | null; grace: number };
export function allowed(
  shop: License,
  today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }),
) {
  if (shop.blocked)
    throw new ForbiddenException(
      "Acesso suspenso. Fale com a administração da GenioPlay.",
    );
  if (
    shop.due &&
    Date.parse(today) > Date.parse(shop.due) + shop.grace * 86400000
  )
    throw new ForbiddenException(
      "Mensalidade vencida. Fale com a GenioPlay para regularizar o acesso.",
    );
}
const rows = z.array(
  z.object({
    name: z.string(),
    code: z.string(),
    document: z
      .string()
      .regex(/^(?:\d{11}|[A-Z0-9]{12}\d{2})$/)
      .nullable(),
    setupHash: z
      .string()
      .regex(/^[a-f0-9]{32}:[a-f0-9]{128}$/)
      .nullable(),
    monthly: z.number().int().positive(),
    seats: z.number().int().positive(),
    plan: z.string(),
    due: z.iso.date().nullable(),
    grace: z.number().int().nonnegative(),
    blocked: z.boolean(),
  }),
);
export async function sync(
  db: PrismaClient,
  key: string,
  revoke: (id: number) => void = () => {},
) {
  const shops = await db.shop.findMany({
    where: { document: { not: null } },
    select: { id: true, code: true, name: true, secret: true, issued: true },
  });
  const users = await db.member.groupBy({
    by: ["shop"],
    where: { active: true },
    _count: true,
  });
  const stores = shops.map((s) => ({
    code: s.code,
    applied: s.issued ?? createHash("sha256").update(s.secret).digest("hex"),
    name: s.name,
    users: users.find((x) => x.shop === s.id)?._count || 0,
  }));
  const response = await fetch(
    "https://portal.genioplay.com.br/api/v1/licenses/meucomercio",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ stores }),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    },
  );
  if (!response.ok) throw Error("HTTP " + response.status);
  const licenses = rows.parse(await response.json());
  for (const { name, code, setupHash, ...data } of licenses) {
    if (!data.document) continue;
    const issued = setupHash
      ? createHash("sha256").update(setupHash).digest("hex")
      : null;
    if (!shops.some((s) => s.code === code)) {
      if (setupHash)
        await db.shop.create({
          data: {
            ...data,
            code,
            name,
            secret: setupHash,
            issued,
            temporary: true,
          },
        });
    } else {
      const existing = shops.find((s) => s.code === code)!;
      const reset =
        setupHash &&
        issued !== existing.issued &&
        setupHash !== existing.secret;
      await db.shop.update({
        where: { code },
        data: {
          ...data,
          ...(reset ? { secret: setupHash, issued, temporary: true } : {}),
        },
      });
      if (reset || data.blocked) revoke(existing.id);
    }
  }
}
export function schedule(db: PrismaClient, revoke: (id: number) => void) {
  const key = process.env.PORTAL_SYNC_KEY;
  if (
    !key ||
    process.env.NODE_ENV !== "production" ||
    process.env.TEST_API === "isolated"
  )
    return;
  async function poll() {
    try {
      await sync(db, key!, revoke);
      if (lastSync && !syncHealthy())
        console.info("Sincronização restabelecida");
      lastSync = Date.now();
    } catch {
      console.warn("Sincronização indisponível. Mantendo última licença.");
    }
    setTimeout(poll, 60000).unref();
  }
  void poll();
}
