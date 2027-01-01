import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { z } from "zod";
import { member, scope, type Identity } from "./team";
import { templateInfo, buildInvoice } from "./fiscal-template";
import { catalogTemplate } from "./catalog-invoice";
import { advancedInvoice } from "./advanced-invoice";
import {
  calculateTaxes,
  fiscalCheckout,
  type TaxSnapshot,
} from "./tax-calculation";
const vaultSchema = z.object({
  pfx: z.string().min(16).max(800000),
  password: z.string().max(512),
  environment: z.enum(["1", "2"]),
  csc: z.string().max(128),
  cscId: z.string().max(12),
});
type Vault = z.infer<typeof vaultSchema>;
function hostKey() {
  return readFileSync("/etc/mc-fiscal/master.key");
}
function seal(value: Vault, shop: number) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", hostKey(), iv);
  cipher.setAAD(Buffer.from(String(shop)));
  return Buffer.concat([
    iv,
    cipher.update(JSON.stringify(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
function unseal(value: string, shop: number): Vault {
  const raw = Buffer.from(value, "base64"),
    cipher = createDecipheriv("aes-256-gcm", hostKey(), raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(String(shop)));
  cipher.setAuthTag(raw.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(raw.subarray(12, -16)),
      cipher.final(),
    ]).toString(),
  );
}
export async function bridge(data: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const p = spawn(
      "/usr/bin/php",
      ["-d", "display_errors=0", "-d", "log_errors=0", "ops/fiscal/bridge.php"],
      { stdio: ["pipe", "pipe", "ignore"], timeout: 35000 },
    );
    let output = "";
    const fail = () =>
      reject(
        new ServiceUnavailableException(
          "Serviço fiscal indisponível. Consulte a chave antes de repetir.",
        ),
      );
    p.on("error", fail);
    p.stdin.on("error", fail);
    p.stdout.on("data", (b) => {
      output += b;
      if (output.length > 4500000) p.kill();
    });
    p.on("close", () => {
      try {
        const result = JSON.parse(output);
        if (result.error) reject(new BadRequestException(result.error));
        else resolve(result);
      } catch {
        fail();
      }
    });
    p.stdin.end(JSON.stringify(data));
  });
}
export async function authority(db: PrismaClient, user: Identity, body: any) {
  const shop = user.shop;
  const data = await db.$transaction(async (tx) => {
    await scope(tx, shop);
    const actor = await member(tx, user);
    if (
      !actor.admin &&
      !["issue", "status", "environment"].includes(body.action)
    )
      throw new ForbiddenException();
    const [cfg] = await tx.$queryRaw<
      {
        config: {
          cnpj: string;
          uf: string;
          ie: string;
          crt: string;
          name: string;
        };
      }[]
    >`SELECT config FROM fiscal_settings WHERE shop=${shop}`;
    const store = await tx.shop.findUniqueOrThrow({
      where: { id: shop },
      select: { document: true },
    });
    if (
      !cfg ||
      !store.document ||
      store.document.length !== 14 ||
      cfg.config.cnpj !== store.document
    )
      throw new BadRequestException("Configure os dados fiscais da empresa.");
    const [secret] = await tx.$queryRaw<
      { sealed: string }[]
    >`SELECT sealed FROM fiscal_secrets WHERE shop=${shop}`;
    return { config: cfg.config, actor, sealed: secret?.sealed };
  });
  if (body.action === "credential") {
    const vault = vaultSchema.parse(body.vault);
    await bridge({ action: "credential", config: data.config, vault });
    await db.$transaction(async (tx) => {
      await scope(tx, shop);
      await tx.$executeRaw`INSERT INTO fiscal_secrets(shop,sealed) VALUES(${shop},${seal(vault, shop)}) ON CONFLICT(shop) DO UPDATE SET sealed=excluded.sealed`;
    });
    return { saved: true };
  }
  if (body.action === "environment")
    return {
      environment: data.sealed ? unseal(data.sealed, shop).environment : null,
    };
  if (!data.sealed)
    throw new BadRequestException("Configure o certificado A1 da loja.");
  const vault = unseal(data.sealed, shop),
    config = data.config;
  if (body.action === "sequence") {
    const input = z
      .object({
        model: z.union([z.literal(55), z.literal(65)]),
        series: z.number().int().min(1).max(999),
        next: z.number().int().min(1).max(999999999),
      })
      .parse(body);
    const changed = await db.$transaction(async (tx) => {
      await scope(tx, shop);
      return tx.$executeRaw`INSERT INTO fiscal_sequences(shop,model,environment,series,next_number) VALUES(${shop},${input.model},${Number(vault.environment)},${input.series},${input.next}) ON CONFLICT(shop,model,environment) DO UPDATE SET next_number=excluded.next_number WHERE fiscal_sequences.series=excluded.series AND fiscal_sequences.next_number<=excluded.next_number`;
    });
    if (!changed)
      throw new BadRequestException(
        "Série já configurada. A numeração só pode avançar.",
      );
    return { saved: true };
  }
  if (body.action === "template") {
    const xml = z.string().max(1500000).parse(body.xml),
      n = templateInfo(xml),
      next = z.number().int().min(1).max(999999999).parse(body.next);
    if (
      n.emit.CNPJ !== config.cnpj ||
      n.emit.IE !== config.ie ||
      n.emit.CRT !== config.crt ||
      n.emit.enderEmit.UF !== config.uf
    )
      throw new BadRequestException(
        "Modelo de outro emitente ou cadastro divergente.",
      );
    const changed = await db.$transaction(async (tx) => {
      await scope(tx, shop);
      return tx.$executeRaw`INSERT INTO fiscal_templates(shop,model,environment,template,next_number,series) VALUES(${shop},${Number(n.ide.mod)},${Number(vault.environment)},${xml},${next},${Number(n.ide.serie)}) ON CONFLICT(shop,model,environment) DO UPDATE SET template=excluded.template,next_number=excluded.next_number,series=excluded.series WHERE fiscal_templates.series=excluded.series AND fiscal_templates.next_number<=excluded.next_number`;
    });
    if (!changed)
      throw new BadRequestException(
        "Confira a série e a próxima numeração já reservada.",
      );
    return { saved: true };
  }
  if (body.action === "verify") {
    const result = await bridge({
      action: "verify",
      xml: body.xml,
      key: body.key,
      protocol: body.protocol,
      config,
      vault,
      model: 55,
    });
    if (!result.authorized)
      throw new BadRequestException(
        "SEFAZ " + result.code + " · " + result.reason,
      );
    return result;
  }
  const sale = z.number().int().positive().parse(body.sale),
    env = Number(vault.environment);
  // Serialize submissions for a sale. Persist the signed document before contacting the authority.
  return (async () => {
    const doc = await db.$transaction(
      async (tx) => {
        await scope(tx, shop);
        const receipt = await tx.entry.findFirstOrThrow({
          where: { shop, id: sale, kind: "Venda" },
        });
        if (
          !data.actor.admin &&
          (receipt.operator !== user.user ||
            receipt.terminal !== (user.terminal ?? null))
        )
          throw new ForbiddenException();
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(${shop}::int,${sale}::int)`;
        type Document = {
          id: number;
          model: number;
          access_key: string;
          signed_xml: string;
          result: any;
        };
        const [existing] = await tx.$queryRaw<
          Document[]
        >`SELECT * FROM fiscal_issues WHERE shop=${shop} AND sale=${sale} AND environment=${env}`;
        if (existing) {
          if (body.action === "issue" && body.model !== existing.model)
            throw new BadRequestException(
              "Esta venda já possui uma emissão em outro modelo. Consulte a emissão.",
            );
          return { ...existing, fresh: false };
        }
        if (body.action !== "issue")
          throw new BadRequestException("Ainda não há emissão neste ambiente.");
        if (
          await tx.entry.findFirst({
            where: {
              shop,
              reference: sale,
              kind: { in: ["Estorno", "Devolução"] },
            },
          })
        )
          throw new BadRequestException("Venda estornada ou devolvida.");
        const model = z.union([z.literal(55), z.literal(65)]).parse(body.model);
        if (model === 55 && !data.actor.admin) throw new ForbiddenException();
        const items = receipt.items as {
          id: number;
          q: number;
          price: number;
          name: string;
          rebate?: number;
          fiscalQuote?: TaxSnapshot;
        }[];
        const products = await tx.product.findMany({
          where: { shop, id: { in: items.map((i) => i.id) } },
        });
        let xml: string;
        if (body.xml) {
          if (!data.actor.admin) throw new ForbiddenException();
          xml = z.string().min(20).max(1500000).parse(body.xml);
        } else {
          const [profile] = await tx.$queryRaw<
            { series: number; next_number: number }[]
          >`UPDATE fiscal_sequences SET next_number=next_number+1 WHERE shop=${shop} AND model=${model} AND environment=${env} AND next_number<=999999999 RETURNING series,next_number-1 AS next_number`;
          if (!profile)
            throw new BadRequestException(
              "Configure a série e a numeração para este ambiente.",
            );
          const snapshot =
            items[0].fiscalQuote ||
            (await calculateTaxes(
              config,
              products,
              items,
              receipt.discount - items.reduce((s, i) => s + (i.rebate || 0), 0),
              fiscalCheckout.parse({ model, recipient: body.recipient }),
            ));
          if (snapshot.total !== receipt.amount)
            throw new BadRequestException(
              "Esta venda exige tributos adicionais. Use Calcular e preparar nota fiscal antes de confirmar o pagamento.",
            );
          if (snapshot && snapshot.model !== model)
            throw new BadRequestException(
              "Escolha o modelo fiscal calculado na venda.",
            );
          const recipient = snapshot
            ? snapshot.recipient
            : model === 55
              ? z
                  .object({
                    cnpj: z.string().regex(/^\d{14}$/),
                    name: z.string().trim().min(2).max(60),
                    ie: z.string().max(14),
                    address: z.object({
                      xLgr: z.string().min(2),
                      nro: z.string().min(1),
                      xBairro: z.string().min(2),
                      cMun: z.string().regex(/^\d{7}$/),
                      xMun: z.string().min(2),
                      UF: z.string().length(2),
                      CEP: z.string().regex(/^\d{8}$/),
                    }),
                  })
                  .parse(body.recipient)
              : null;
          xml = snapshot
            ? advancedInvoice(
                config,
                model,
                profile.series,
                profile.next_number,
                env,
                items,
                products,
                receipt.payments as Record<string, number>,
                snapshot,
              )
            : buildInvoice(
                catalogTemplate(config, model, profile.series, products),
                profile.next_number,
                env,
                items,
                products,
                receipt.amount,
                receipt.payments as Record<string, number>,
                recipient,
              );
        }
        if (
          /<!DOCTYPE|<!ENTITY/i.test(xml) ||
          XMLValidator.validate(xml) !== true
        )
          throw new BadRequestException("XML inválido.");
        const parsed = new XMLParser({
          ignoreAttributes: false,
          parseTagValue: false,
          processEntities: false,
        }).parse(xml);
        const n = parsed.NFe?.infNFe,
          key = String(n?.["@_Id"] || "").replace(/^NFe/, "");
        if (
          !n ||
          parsed.NFe.Signature ||
          !/^\d{44}$/.test(key) ||
          n.emit?.CNPJ !== config.cnpj ||
          n.emit?.enderEmit?.UF !== config.uf ||
          n.emit?.IE !== config.ie ||
          n.emit?.CRT !== config.crt ||
          n.ide?.mod !== String(model) ||
          n.ide?.tpAmb !== String(env) ||
          n.ide?.tpNF !== "1" ||
          Math.round(Number(n.total?.vNFTot ?? n.total?.ICMSTot?.vNF) * 100) !==
            receipt.amount
        )
          throw new BadRequestException(
            "Confira emitente, ambiente, modelo e valor total do XML de saída.",
          );
        const details = Array.isArray(n.det) ? n.det : [n.det];
        if (
          details.length !== items.length ||
          items.some((item, i) => {
            const line = details[i]?.prod;
            return (
              !line ||
              line.cProd !== products.find((p) => p.id === item.id)?.sku ||
              Number(line.qCom) !== item.q ||
              Math.round(Number(line.vUnCom) * 100) !== item.price
            );
          })
        )
          throw new BadRequestException(
            "Produtos, ordem, quantidades ou preços divergentes da venda.",
          );
        const signed = await bridge({
          action: "sign",
          config,
          vault,
          model,
          xml,
        });
        const signedKey = new XMLParser({ ignoreAttributes: false }).parse(
          signed.signed,
        )?.NFe?.infNFe?.["@_Id"];
        if (signedKey !== "NFe" + key)
          throw new BadRequestException(
            "Chave recalculada divergente. Revise o XML.",
          );
        const [created] = await tx.$queryRaw<
          Document[]
        >`INSERT INTO fiscal_issues(shop,sale,model,environment,access_key,signed_xml) VALUES(${shop},${sale},${model},${env},${key},${signed.signed}) RETURNING *`;
        return { ...created, fresh: true };
      },
      { timeout: 45000 },
    );
    if (doc.result?.authorized) return doc.result;
    const args = {
      config,
      vault,
      model: doc.model,
      key: doc.access_key,
      xml: doc.signed_xml,
      lot: String(doc.id),
    };
    let result = await bridge({
      ...args,
      action: doc.fresh ? "send" : "status",
    });
    if (!doc.fresh && body.action === "issue" && result.code === "217")
      result = await bridge({ ...args, action: "send" });
    await db.$transaction(async (tx) => {
      await scope(tx, shop);
      await tx.$executeRaw`UPDATE fiscal_issues SET result=${JSON.stringify(result)}::jsonb WHERE shop=${shop} AND id=${doc.id} AND coalesce(result->>'authorized','false')<>'true'`;
    });
    return result;
  })();
}
