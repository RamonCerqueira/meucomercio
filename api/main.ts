import "reflect-metadata";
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
import { randomUUID } from "crypto";
import { Invalid, save } from "./store";
import { ZodError } from "zod";
const db = new PrismaClient(),
  sessions = new Map<string, number>();
const token = (r: any) => r.headers.cookie?.match(/(?:^|; )loja=([^;]+)/)?.[1];
function auth(r: any) {
  if ((sessions.get(token(r)) ?? 0) < Date.now())
    throw new UnauthorizedException();
}
let attempts = 0;
setInterval(() => {
  attempts = 0;
  for (const [k, v] of sessions) if (v < Date.now()) sessions.delete(k);
}, 60000).unref();
@Controller()
class Store {
  @Post("login") login(@Req() r: any, @Res({ passthrough: true }) res: any) {
    if (
      ++attempts > 12 ||
      !process.env.STORE_PASSWORD ||
      r.body?.password !== process.env.STORE_PASSWORD
    )
      throw new UnauthorizedException();
    const id = randomUUID();
    sessions.set(id, Date.now() + 43200000);
    res.cookie("loja", id, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.SECURE_COOKIE === "true",
      maxAge: 43200000,
    });
    return { ok: true };
  }
  @Post("logout") logout(@Req() r: any) {
    sessions.delete(token(r));
  }
  @Get("store") async read(
    @Req() r: any,
    @Res({ passthrough: true }) res: any,
  ) {
    auth(r);
    res.set("Cache-Control", "no-store");
    const [products, entries, contacts] = await db.$transaction(
      [
        db.product.findMany({ orderBy: { name: "asc" } }),
        db.entry.findMany({ orderBy: { id: "desc" } }),
        db.contact.findMany({ orderBy: { name: "asc" } }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { products, entries, contacts };
  }
  @Post("store") async write(@Req() r: any) {
    auth(r);
    try {
      return await save(db, r.body);
    } catch (e: any) {
      if (e instanceof Invalid || e instanceof ZodError || e.code === "P2002")
        throw new BadRequestException(
          e.code === "P2002"
            ? "Código já cadastrado."
            : e instanceof Invalid
              ? e.message
              : "Confira os campos.",
        );
      throw e;
    }
  }
}
@Module({ controllers: [Store] })
class App {}
NestFactory.create(App).then((app) => {
  app.getHttpServer().keepAliveTimeout = 65000;
  return app.listen(4312, "127.0.0.1");
});
