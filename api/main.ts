import "reflect-metadata";
import { fiscal } from "./fiscal";
import { authority } from "./issuance";
import { previewTax } from "./fiscal-checkout";
import { allowed, schedule, syncHealthy } from "./license";
import "dotenv/config";
import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Module,
  UnauthorizedException,
  BadRequestException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { PrismaClient } from "@prisma/client";
import { randomUUID, createHash } from "crypto";
import { Invalid, save } from "./store";
import { stockDraft } from "./draft";
import { report } from "./report";
import { ZodError } from "zod";
import {
  scope,
  member,
  publicMember,
  publicShop,
  manage,
  hash,
  verify,
  password,
} from "./team";
import { z } from "zod";
import { HttpException } from "@nestjs/common";
type Session = {
  terminal?: number;
  device?: string;
  idle?: number;
  shop: number;
  user: number;
  expires: number;
  initial?: string;
};
import { shiftInfo } from "./store";
const db = new PrismaClient(),
  sessions = new Map<string, Session>(),
  attempts = new Map<string, number>();
const token = (r: any) => r.headers.cookie?.match(/(?:^|; )loja=([^;]+)/)?.[1];
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
function deviceKey(r: any, shop: number) {
  const raw = r.headers.cookie
    ?.split(/;\s*/)
    .find((p: string) => p.startsWith("mc_device_" + shop + "="))
    ?.split("=")[1];
  return raw ? digest(raw) : undefined;
}
function auth(r: any, pending = false) {
  const session = sessions.get(token(r));
  if (!session || session.expires < Date.now() || (!pending && !session.user))
    throw new UnauthorizedException();
  const expected = r.headers["x-identity"];
  if (
    session.user &&
    (session.device !== deviceKey(r, session.shop) ||
      (session.idle && session.idle <= Date.now()))
  ) {
    sessions.delete(token(r));
    throw new UnauthorizedException();
  }
  if (
    !pending &&
    (expected || r.method === "POST") &&
    expected !== session.shop + "/" + session.user
  )
    throw new UnauthorizedException();
  return session;
}
function issue(
  r: any,
  res: any,
  shop: number,
  user = 0,
  initial?: string,
  terminal?: number,
) {
  sessions.delete(token(r));
  const id = randomUUID(),
    maxAge = user ? 43200000 : 300000;
  sessions.set(id, {
    shop,
    user,
    initial,
    expires: Date.now() + maxAge,
    terminal,
    device: user ? deviceKey(r, shop) : undefined,
    idle: terminal ? Date.now() + 300000 : undefined,
  });
  res.cookie("loja", id, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.SECURE_COOKIE === "true",
    maxAge,
  });
}
function limit(key: string) {
  const n = (attempts.get(key) || 0) + 1;
  attempts.set(key, n);
  if (n > 12)
    throw new BadRequestException(
      "Aguarde um minuto antes de tentar novamente.",
    );
}
setInterval(() => {
  attempts.clear();
  for (const [k, v] of sessions) if (v.expires < Date.now()) sessions.delete(k);
}, 60000).unref();
function invalid(e: any): never {
  if (e instanceof HttpException) throw e;
  if (
    e instanceof Invalid ||
    e instanceof ZodError ||
    ["P2002", "P2003", "P2025"].includes(e.code)
  )
    throw new BadRequestException(
      e.code === "P2002"
        ? "Nome ou código já cadastrado."
        : e instanceof Invalid
          ? e.message
          : "Confira os dados. A senha deve ter pelo menos 8 caracteres.",
    );
  throw e;
}
@Controller()
class Store {
  @Get("report") async summary(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const session = auth(r);
    res.set("Cache-Control", "no-store");
    const input = z
      .object({ from: z.iso.date(), to: z.iso.date() })
      .safeParse(r.query);
    if (!input.success || input.data.from > input.data.to)
      throw new BadRequestException("Período inválido.");
    return db.$transaction(
      async (tx) => {
        await scope(tx, session.shop);
        if ((await member(tx, session)).posOnly)
          throw new UnauthorizedException();
        return report(tx, session.shop, input.data.from, input.data.to);
      },
      { isolationLevel: "RepeatableRead", maxWait: 10000, timeout: 30000 },
    );
  }
  @Get("counters") async counters(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const user = auth(r);
    res.set("Cache-Control", "no-store");
    return db.$transaction(async (tx) => {
      await scope(tx, user.shop);
      if (!(await member(tx, user)).admin) throw new UnauthorizedException();
      return tx.$queryRaw`SELECT t.id,t.name,m.name AS operator,s.created AS opened,
        (SELECT coalesce(sum(e.amount),0)::text FROM entries e WHERE e.shop=t.shop AND e.terminal=t.id AND e.id>s.id AND e.kind IN ('Venda','Estorno')) AS total
        FROM terminals t JOIN LATERAL (SELECT kind,id,operator,created FROM entries WHERE shop=t.shop AND terminal=t.id AND kind IN ('Abertura','Fechamento') ORDER BY id DESC LIMIT 1) s ON s.kind='Abertura'
        JOIN members m ON m.shop=t.shop AND m.id=s.operator WHERE t.shop=${user.shop} ORDER BY t.name`;
    });
  }
  @Get("fiscal") async fiscalSettings(@Req() r: any) {
    return fiscal(db, auth(r), null);
  }
  @Post("fiscal") async fiscalWrite(@Req() r: any) {
    try {
      if (r.body?.action === "quote")
        return await previewTax(db, auth(r), r.body);
      if (
        [
          "issue",
          "status",
          "credential",
          "template",
          "environment",
          "sequence",
        ].includes(r.body?.action)
      )
        return await authority(db, auth(r), r.body);
      return await fiscal(db, auth(r), r.body);
    } catch (e) {
      invalid(e);
    }
  }
  @Get("health") async health() {
    await db.$queryRaw`SELECT 1`;
    return { database: true, licenses: syncHealthy() };
  }
  @Post("login") async login(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const parsed = z
      .object({
        code: z.string().trim().toLowerCase().max(40),
        password: z.string().max(128),
      })
      .safeParse(r.body);
    if (!parsed.success) throw new UnauthorizedException();
    const { code, password } = parsed.data;
    const document = code.replace(/[.\/\s-]/g, "").toUpperCase();
    limit("shop:" + document);
    const shop = await db.shop.findUnique({ where: { document } });
    const valid = await verify(password, shop?.secret || "");
    if (!shop || !valid) throw new UnauthorizedException();
    allowed(shop);
    const users = await db.member.findMany({
      where: { shop: shop.id, active: true },
      select: publicMember,
      orderBy: { name: "asc" },
    });
    if (
      (
        await db.shop.findUnique({
          where: { id: shop.id },
          select: { secret: true },
        })
      )?.secret !== shop.secret
    )
      throw new UnauthorizedException();
    if (shop.temporary) {
      issue(r, res, shop.id, 0, shop.secret);
      return { name: shop.name, users: [], seats: shop.seats, temporary: true };
    }
    issue(r, res, shop.id);
    return { name: shop.name, users, seats: shop.seats };
  }
  @Post("activate") async activate(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const session = auth(r, true);
    if (session.user || !session.initial) throw new UnauthorizedException();
    limit("activate:" + session.shop);
    const input = password.safeParse(r.body.password);
    if (
      !input.success ||
      !input.data.trim() ||
      input.data !== r.body.confirmation
    )
      throw new BadRequestException(
        "Confirme a nova senha com pelo menos 8 caracteres.",
      );
    if (await verify(input.data, session.initial))
      throw new BadRequestException(
        "Escolha uma senha diferente da provisória.",
      );
    const secret = await hash(input.data);
    const shop = await db.shop.findUniqueOrThrow({
      where: { id: session.shop },
    });
    allowed(shop);
    const users = await db.member.findMany({
      where: { shop: session.shop, active: true },
      select: publicMember,
      orderBy: { name: "asc" },
    });
    auth(r, true);
    const changed = await db.shop.updateMany({
      where: {
        id: session.shop,
        temporary: true,
        secret: session.initial,
        blocked: false,
      },
      data: {
        secret,
        temporary: false,
        issued: createHash("sha256").update(session.initial).digest("hex"),
      },
    });
    if (!changed.count) throw new UnauthorizedException();
    for (const [k, v] of sessions)
      if (v.shop === session.shop) sessions.delete(k);
    issue(r, res, session.shop);
    return { name: shop.name, seats: shop.seats, users };
  }
  @Post("enter") async enter(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const session = auth(r, true);
    if (session.user || session.initial) throw new UnauthorizedException();
    const shop = session.shop;
    const currentShop = await db.shop.findUniqueOrThrow({
      where: { id: shop },
    });
    if (currentShop.temporary) throw new UnauthorizedException();
    allowed(currentShop);
    limit("enter:" + shop);
    try {
      let id: number;
      if (r.body.setup === true) {
        const first = password.parse(r.body.password);
        if (first !== r.body.confirmation)
          throw new BadRequestException("As senhas precisam coincidir.");
        const store = await db.shop.findUniqueOrThrow({ where: { id: shop } });
        if (await verify(first, store.secret))
          throw new BadRequestException(
            "Use uma senha pessoal diferente da senha da loja.",
          );
        const admin = await manage(
          db,
          session,
          { action: "add", name: r.body.name, password: r.body.password },
          true,
        );
        id = admin.id;
      } else {
        const input = z
          .object({ id: z.number().int().positive(), password: password })
          .parse(r.body);
        const m = await db.member.findFirst({
          where: { shop, id: input.id, active: true },
        });
        if (!m || !(await verify(input.password, m.secret)))
          throw new BadRequestException("Senha pessoal inválida.");
        id = m.id;
      }
      const device = deviceKey(r, shop);
      const station = device
        ? await db.$transaction(async (tx) => {
            await scope(tx, shop);
            return tx.terminal.findUnique({
              where: { shop_device: { shop, device } },
            });
          })
        : null;
      if (device && !station) throw new UnauthorizedException();
      auth(r, true);
      issue(
        r,
        res,
        shop,
        id,
        undefined,
        station?.dedicated ? station.id : undefined,
      );
      return { ok: true };
    } catch (e) {
      invalid(e);
    }
  }
  @Post("terminal") async terminal(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const identity = auth(r);
    const input = z
      .discriminatedUnion("action", [
        z.object({
          action: z.literal("register"),
          name: z.string().trim().min(2).max(48),
          dedicated: z.boolean(),
        }),
        z.object({
          action: z.literal("mode"),
          id: z.number().int().positive(),
          dedicated: z.boolean(),
        }),
        z.object({
          action: z.literal("release"),
          id: z.number().int().positive(),
          password: z.string().min(8).max(128),
        }),
      ])
      .safeParse(r.body);
    if (!input.success)
      throw new BadRequestException(
        "Confira o terminal e os dados do administrador.",
      );
    const a = input.data;
    if (a.action === "release") limit("approval:" + identity.shop);
    const secret = randomUUID();
    try {
      const target = await db.$transaction(async (tx) => {
        await scope(tx, identity.shop);
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(4312,${identity.shop}::int)`;
        const me = await member(tx, identity);
        const shop = identity.shop;
        if (a.action === "release") {
          if (!identity.terminal) throw new UnauthorizedException();
          const admin = await tx.member.findFirst({
            where: { shop, id: a.id, admin: true, active: true },
          });
          if (!admin || !(await verify(a.password, admin.secret)))
            throw new BadRequestException("Autorização inválida.");
        } else if (!me.admin) throw new UnauthorizedException();
        if (a.action === "register") {
          if (identity.device || deviceKey(r, shop))
            throw new BadRequestException("Este navegador já foi cadastrado.");
          return tx.terminal.create({
            data: {
              shop,
              name: a.name.replace(/\s+/g, " "),
              device: digest(secret),
              dedicated: a.dedicated,
            },
          });
        }
        const id = a.action === "release" ? identity.terminal : a.id;
        const target = await tx.terminal.findFirst({ where: { shop, id } });
        if (!target) throw new BadRequestException("Terminal inexistente.");
        const last = await tx.entry.findFirst({
          where: {
            shop,
            terminal: id,
            kind: { in: ["Abertura", "Fechamento"] },
          },
          orderBy: { id: "desc" },
        });
        if (last?.kind === "Abertura")
          throw new BadRequestException(
            "Feche o caixa deste terminal antes de mudar o modo.",
          );
        return tx.terminal.update({
          where: { id },
          data: { dedicated: a.action === "mode" && a.dedicated },
        });
      });
      if (a.action === "register")
        res.cookie("mc_device_" + identity.shop, secret, {
          httpOnly: true,
          sameSite: "strict",
          secure: process.env.SECURE_COOKIE === "true",
          maxAge: 34560000000,
        });
      const current =
        a.action === "register" || target.device === identity.device;
      for (const [key, s] of sessions)
        if (s.shop === identity.shop && s.device === target.device)
          sessions.delete(key);
      if (current) sessions.delete(token(r));
      return { current };
    } catch (e) {
      invalid(e);
    }
  }
  @Post("activity") activity(@Req() r: any) {
    const s = auth(r);
    if (s.terminal && r.body?.active === true) s.idle = Date.now() + 300000;
    return { ok: true };
  }
  @Post("switch") async switchOperator(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const s = auth(r);
    if (!s.terminal) throw new UnauthorizedException();
    const shop = await db.shop.findUniqueOrThrow({ where: { id: s.shop } });
    allowed(shop);
    const users = await db.member.findMany({
      where: { shop: s.shop, active: true },
      select: publicMember,
      orderBy: { name: "asc" },
    });
    auth(r);
    issue(r, res, s.shop);
    return { name: shop.name, seats: shop.seats, users };
  }
  @Post("team") async team(@Req() r: any) {
    const session = auth(r);
    try {
      const result = await manage(db, session, r.body);
      if (["toggle", "reset", "access"].includes(r.body.action))
        for (const [key, v] of sessions)
          if (
            v.shop === session.shop &&
            v.user === result.id &&
            key !== token(r)
          )
            sessions.delete(key);
      return result;
    } catch (e) {
      invalid(e);
    }
  }
  @Post("logout") logout(@Req() r: any, @Res({ passthrough: true }) res: any) {
    sessions.delete(token(r));
    res.clearCookie("loja");
  }
  @Get("store") async read(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const session = auth(r);
    res.set("Cache-Control", "no-store");
    return db.$transaction(
      async (tx) => {
        await scope(tx, session.shop);
        const me = await member(tx, session);
        const shiftState = await shiftInfo(tx, me.id, session.terminal);
        const where = { shop: session.shop };
        const lower = z.coerce
          .number()
          .int()
          .min(0)
          .max(2147483647)
          .safeParse(r.headers["x-after"]);
        const upper = z.coerce
          .number()
          .int()
          .positive()
          .max(2147483647)
          .safeParse(r.headers["x-before"]);
        const page = async () => {
          const batch = await tx.entry.findMany({
            where: {
              ...where,
              id: {
                gt: lower.success ? lower.data : 0,
                lt: upper.success ? upper.data : undefined,
              },
            },
            omit: { requestId: true, requestHash: true },
            orderBy: { id: "desc" },
            take: lower.success ? 2001 : undefined,
          });
          const more = lower.success && batch.length > 2000;
          if (more) batch.pop();
          return { entries: batch, before: more ? batch.at(-1)?.id : null };
        };
        if (upper.success && lower.success) {
          if (me.posOnly) throw new UnauthorizedException();
          return page();
        }
        const shop = await tx.shop.findUniqueOrThrow({
          where: { id: session.shop },
          select: publicShop,
        });
        if (me.posOnly) {
          const terminal = session.terminal
            ? await tx.terminal.findUniqueOrThrow({
                where: { id: session.terminal },
                select: { id: true, name: true },
              })
            : null;
          const managers = terminal
            ? await tx.member.findMany({
                where: { ...where, active: true, admin: true },
                select: { name: true, id: true },
              })
            : [];
          const sales =
            terminal && shiftState.opening
              ? await tx.entry.findMany({
                  where: {
                    ...where,
                    terminal: terminal.id,
                    operator: me.id,
                    id: { gt: shiftState.opening },
                    kind: { in: ["Venda", "Estorno"] },
                  },
                  select: {
                    id: true,
                    amount: true,
                    kind: true,
                    reference: true,
                    created: true,
                  },
                  orderBy: { id: "desc" },
                })
              : [];
          const products = await tx.product.findMany({
            where,
            orderBy: { name: "asc" },
            omit: { cost: true, supplier: true },
          });
          return {
            shiftState,
            me,
            shop: {
              id: shop.id,
              name: shop.name,
              fiscalCompany: shop.document?.length === 14,
            },
            users: [me],
            registered: !!session.device,
            terminal,
            managers,
            sales,
            products,
            entries: [],
            contacts: [],
          };
        }
        const users = await tx.member.findMany({
          where,
          select: publicMember,
          orderBy: { id: "asc" },
        });
        const products = await tx.product.findMany({
          where,
          orderBy: { name: "asc" },
        });
        const history = await page();
        const contacts = await tx.contact.findMany({
          where,
          orderBy: { name: "asc" },
        });
        return {
          me,
          registered: !!session.device,
          terminals: me.admin
            ? (
                await tx.terminal.findMany({ where, orderBy: { name: "asc" } })
              ).map((t) => ({
                id: t.id,
                name: t.name,
                dedicated: t.dedicated,
                current: t.device === session.device,
              }))
            : [],
          shop,
          users,
          products,
          ...history,
          contacts,
          shiftState,
          syncDelayed: !syncHealthy(),
        };
      },
      { isolationLevel: "RepeatableRead", timeout: 20000 },
    );
  }
  @Get("stock-draft") async draft(@Req() r: any) {
    return stockDraft(db, auth(r));
  }
  @Post("stock-draft") async patchDraft(@Req() r: any) {
    try {
      return await stockDraft(db, auth(r), r.body ?? null);
    } catch (e) {
      invalid(e);
    }
  }
  @Post("store") async write(@Req() r: any) {
    try {
      const identity = auth(r);
      const key = z.uuid().safeParse(r.headers["idempotency-key"]);
      if (!key.success)
        throw new BadRequestException("Atualize a página antes de continuar.");
      const opening = r.headers["x-opening"];
      if (identity.terminal && r.body?.approval)
        limit("approval:" + identity.shop);
      const saved = await save(
        db,
        r.body,
        identity,
        key.data,
        opening === undefined ? undefined : Number(opening),
        r.body?.approval,
      );
      const { requestHash, requestId, margin, items, ...receipt } = saved;
      return {
        ...receipt,
        fiscalModel: (items as any[])[0]?.fiscalQuote?.model,
        fiscalAdditional: (items as any[])[0]?.fiscalQuote?.extra,
        items: (
          items as {
            id: number;
            name: string;
            q: number;
            price: number;
            rebate?: number;
          }[]
        ).map(({ id, name, q, price, rebate }) => ({
          id,
          name,
          q,
          price,
          rebate,
        })),
      };
    } catch (e) {
      invalid(e);
    }
  }
}
@Module({ controllers: [Store] })
class App {}
async function main() {
  const app =
    await NestFactory.create<
      import("@nestjs/platform-express").NestExpressApplication
    >(App);
  app.useBodyParser("json", { limit: "3mb" });
  app.getHttpServer().keepAliveTimeout = 65000;
  await app.listen(Number(process.env.API_PORT || 4312), "127.0.0.1");
  schedule(db, (id) => {
    for (const [key, s] of sessions) if (s.shop === id) sessions.delete(key);
  });
}
void main();
