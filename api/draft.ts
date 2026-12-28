import { ForbiddenException, ConflictException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { scope, member, type Identity } from "./team";

const qty = z.number().int().min(0).max(99999999);
const change = z.object({
  id: z.number().int().positive(),
  q: qty.nullable(),
  expected: qty,
  sku: z.string(),
  unit: z.string(),
  category: z.string(),
  location: z.string(),
  name: z.string(),
  cost: qty,
});
const patch = z.object({
  base: z.uuid().nullable(),
  version: z.uuid(),
  label: z.string().max(120),
  clear: z.boolean(),
  changes: z.array(change),
});
type Row = z.infer<typeof change>;
const conflict = () =>
  new ConflictException(
    "A contagem foi alterada em outra sessão. Recarregue antes de continuar.",
  );
export async function readDraft(
  tx: Prisma.TransactionClient,
  { shop, user }: Identity,
) {
  const [header] = await tx.$queryRaw<
    { version: string; label: string }[]
  >`SELECT version,label FROM stock_drafts WHERE shop=${shop} AND owner_id=${user}`;
  const rows = await tx.$queryRaw<
    { snapshot: Row }[]
  >`SELECT snapshot FROM stock_draft_lines WHERE shop=${shop} AND owner_id=${user}`;
  return {
    version: header?.version ?? null,
    label: header?.label ?? "",
    lines: rows.map((r) => r.snapshot),
  };
}
export async function deleteDraft(
  tx: Prisma.TransactionClient,
  { shop, user }: Identity,
  version: string,
) {
  if (
    !(await tx.$executeRaw`DELETE FROM stock_drafts WHERE shop=${shop} AND owner_id=${user} AND version=${version}::uuid`)
  )
    throw conflict();
}
export function stockDraft(
  db: PrismaClient,
  identity: Identity,
  body?: unknown,
) {
  const edit = body === undefined ? null : patch.parse(body);
  const { shop, user } = identity;
  return db.$transaction(
    async (tx) => {
      await scope(tx, shop);
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(4312,${shop}::int)`;
      const actor = await member(tx, identity);
      if (!actor.admin || actor.posOnly) throw new ForbiddenException();
      if (!edit) return readDraft(tx, identity);
      const [header] = await tx.$queryRaw<
        { version: string }[]
      >`SELECT version FROM stock_drafts WHERE shop=${shop} AND owner_id=${user}`;
      if (header?.version === edit.version) return { version: edit.version };
      if ((header?.version ?? null) !== edit.base) throw conflict();
      await tx.$executeRaw`INSERT INTO stock_drafts(shop,owner_id,version,label) VALUES(${shop},${user},${edit.version}::uuid,${edit.label}) ON CONFLICT(shop,owner_id) DO UPDATE SET label=excluded.label,version=excluded.version`;
      if (edit.clear)
        await tx.$executeRaw`DELETE FROM stock_draft_lines WHERE shop=${shop} AND owner_id=${user}`;
      else
        for (const row of edit.changes) {
          if (row.q === null)
            await tx.$executeRaw`DELETE FROM stock_draft_lines WHERE shop=${shop} AND owner_id=${user} AND product=${row.id}`;
          else
            await tx.$executeRaw`INSERT INTO stock_draft_lines(shop,owner_id,product,snapshot) VALUES(${shop},${user},${row.id},${JSON.stringify(row)}::jsonb) ON CONFLICT(shop,owner_id,product) DO UPDATE SET snapshot=excluded.snapshot`;
        }
      return { version: edit.version };
    },
    { maxWait: 15000, timeout: 30000 },
  );
}
