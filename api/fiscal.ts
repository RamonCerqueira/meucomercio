import { XMLParser, XMLValidator } from "fast-xml-parser";
import { authority } from "./issuance";
import { PrismaClient } from "@prisma/client";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import { scope, member, type Identity } from "./team";
const fail = (message: string): never => {
  throw new BadRequestException(message);
};
const cnpj = z.string().regex(/^\d{14}$/);
const settings = z.object({
  xLgr: z.string().max(60).default(""),
  nro: z.string().max(60).default(""),
  xBairro: z.string().max(60).default(""),
  cMun: z
    .string()
    .regex(/^\d{7}$/)
    .or(z.literal(""))
    .default(""),
  xMun: z.string().max(60).default(""),
  CEP: z
    .string()
    .regex(/^\d{8}$/)
    .or(z.literal(""))
    .default(""),
  cnpj,
  uf: z.enum([
    "AC",
    "AL",
    "AP",
    "AM",
    "BA",
    "CE",
    "DF",
    "ES",
    "GO",
    "MA",
    "MT",
    "MS",
    "MG",
    "PA",
    "PB",
    "PR",
    "PE",
    "PI",
    "RJ",
    "RN",
    "RS",
    "RO",
    "RR",
    "SC",
    "SP",
    "SE",
    "TO",
  ]),
  ie: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2).max(120),
  crt: z.enum(["1", "2", "3", "4"]),
});
export function parseInvoice(xml: string) {
  if (
    Buffer.byteLength(xml) > 2000000 ||
    /<!(?:DOCTYPE|ENTITY)/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    fail("XML inválido ou acima de 2 MB.");
  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    parseTagValue: false,
    processEntities: false,
  });
  const doc = parser.parse(xml).nfeProc,
    n = doc?.NFe?.infNFe,
    protocol = doc?.protNFe?.infProt,
    key = protocol?.chNFe;
  if (
    !n ||
    !protocol ||
    !/^\d{44}$/.test(key) ||
    n["@_Id"] !== "NFe" + key ||
    n.ide?.mod !== "55" ||
    n.ide.tpAmb !== "1" ||
    protocol.tpAmb !== "1" ||
    !["100", "150"].includes(protocol.cStat) ||
    !/^\d{15}$/.test(protocol.nProt) ||
    key.slice(6, 20) !== n.emit?.CNPJ
  )
    fail(
      "Selecione o XML processado da NF-e modelo 55 de produção com protocolo de autorização.",
    );
  const items = (Array.isArray(n.det) ? n.det : [n.det]).map((det: any) => {
    const p = det?.prod;
    if (
      !p ||
      !/^\d+(\.\d{1,4})?$/.test(p.qCom) ||
      !(Number(p.qCom) > 0) ||
      !/^\d+(\.\d{1,2})?$/.test(p.vProd)
    )
      fail("Item com quantidade ou valor inválido.");
    return {
      number: String(det["@_nItem"]),
      name: String(p.xProd),
      sku: String(p.cProd),
      barcode: String(p.cEAN || ""),
      unit: String(p.uCom),
      q: Number(p.qCom),
      value: Math.round(Number(p.vProd) * 100),
    };
  });
  if (
    new Set(items.map((i: { number: string }) => i.number)).size !==
    items.length
  )
    fail("Itens repetidos.");
  return {
    key,
    protocol: String(protocol.nProt),
    issuer: String(n.emit.CNPJ),
    supplier: String(n.emit.xNome),
    recipient: String(n.dest?.CNPJ || ""),
    items,
  };
}
export async function fiscal(
  db: PrismaClient,
  user: Identity,
  body: any,
  verify = authority,
) {
  return db.$transaction(
    async (tx) => {
      await scope(tx, user.shop);
      if (!(await member(tx, user)).admin) throw new ForbiddenException();
      const shop = user.shop;
      const { document } = await tx.shop.findUniqueOrThrow({
        where: { id: shop },
        select: { document: true },
      });
      if (!document || document.length !== 14)
        throw new ForbiddenException(
          "Módulo fiscal disponível para lojas CNPJ.",
        );
      if (body?.action === "settings") {
        const cfg = settings.parse({ ...body.config, cnpj: document });
        await tx.$executeRaw`INSERT INTO fiscal_settings(shop,config) VALUES(${shop},${JSON.stringify(cfg)}::jsonb) ON CONFLICT(shop) DO UPDATE SET config=excluded.config`;
        return cfg;
      }
      const [row] = await tx.$queryRaw<
        { config: z.infer<typeof settings> }[]
      >`SELECT config FROM fiscal_settings WHERE shop=${shop} FOR SHARE`;
      if (!body) return { ...row?.config, cnpj: document };
      if (!row) fail("Cadastre os dados fiscais da loja em Configurações.");
      if (row.config.cnpj !== document)
        fail("Atualize o cadastro fiscal da loja.");
      const xml = z.string().min(1).max(2000000).parse(body.xml);
      const note = parseInvoice(xml);
      if (note.recipient !== row.config.cnpj)
        fail("O destinatário do XML é diferente do CNPJ configurado.");
      await verify(db, user, {
        action: "verify",
        xml,
        key: note.key,
        protocol: note.protocol,
      });
      if (body.action === "preview") return note;
      if (body.action !== "import") fail("Operação inválida.");
      const links = z
        .array(
          z.object({
            number: z.string(),
            id: z.number().int().positive(),
            quantity: z.number().int().positive().max(99999999),
          }),
        )
        .parse(body.links);
      if (
        links.length !== note.items.length ||
        new Set(links.map((i) => i.number)).size !== links.length
      )
        fail("Vincule todos os itens.");
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(4312,${shop}::int)`;
      const inserted =
        await tx.$executeRaw`INSERT INTO fiscal_invoices(shop,key,xml) VALUES(${shop},${note.key},${xml}) ON CONFLICT DO NOTHING`;
      if (!inserted) fail("Esta NF-e já foi importada nesta loja.");
      const items = [];
      for (const line of note.items) {
        const link = links.find((l) => l.number === line.number);
        if (!link) throw new BadRequestException("Item sem vínculo.");
        const p = await tx.product.findFirstOrThrow({
          where: { shop, id: link.id },
        });
        const cost = Math.round(
          (p.cost * p.stock + line.value) / (p.stock + link.quantity),
        );
        await tx.product.update({
          where: { id: p.id },
          data: { stock: { increment: link.quantity }, cost },
        });
        items.push({
          id: p.id,
          name: p.name,
          sku: p.sku,
          q: link.quantity,
          delta: link.quantity,
          cost: Math.round(line.value / link.quantity),
          price: p.price,
          category: p.category,
          sourceItem: line.number,
        });
      }
      return tx.entry.create({
        data: {
          shop,
          operator: user.user,
          kind: "Compra",
          label: "NF-e " + note.key + " · " + note.supplier,
          items,
          amount: -note.items.reduce(
            (s: number, i: { value: number }) => s + i.value,
            0,
          ),
          margin: 0,
          method: "",
          payments: {},
        },
      });
    },
    { timeout: 60000 },
  );
}
