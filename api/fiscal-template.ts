import { XMLParser, XMLBuilder, XMLValidator } from "fast-xml-parser";
import { randomInt } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
const parse = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  processEntities: true,
});
const builder = new XMLBuilder({ ignoreAttributes: false });
const invalid = (s: string): never => {
  throw new BadRequestException(s);
};
export function templateInfo(xml: string) {
  if (
    xml.length > 1500000 ||
    /<!DOCTYPE|<!ENTITY/i.test(xml) ||
    XMLValidator.validate(xml) !== true
  )
    invalid("Modelo XML inválido.");
  const n = parse.parse(xml).NFe?.infNFe;
  if (
    !n ||
    n.ide?.tpNF !== "1" ||
    n.ide?.idDest !== "1" ||
    n.ide?.finNFe !== "1" ||
    n.ide?.tpEmis !== "1" ||
    !["55", "65"].includes(n.ide.mod) ||
    !/^\d{1,3}$/.test(n.ide.serie)
  )
    invalid("Use um modelo de venda interna normal.");
  const details = Array.isArray(n.det) ? n.det : [n.det];
  for (const d of details) {
    const groups = d?.imposto || {};
    const icms = groups.ICMS || {};
    if (
      Object.keys(groups).some((k) => !["ICMS", "PIS", "COFINS"].includes(k)) ||
      Object.keys(icms).length !== 1 ||
      !["ICMSSN102", "ICMS40", "ICMS00"].includes(Object.keys(icms)[0]) ||
      !(groups.PIS?.PISNT || groups.PIS?.PISAliq) ||
      !(groups.COFINS?.COFINSNT || groups.COFINS?.COFINSAliq)
    )
      invalid(
        "Use emissão por XML para produtos com cálculo de tributos, ST ou outros grupos fiscais.",
      );
    if (
      !d.prod?.cProd ||
      d.prod.uTrib !== d.prod.uCom ||
      Number(d.prod.qCom) !== Number(d.prod.qTrib) ||
      Object.keys(d.prod).some(
        (k) =>
          ![
            "cProd",
            "cEAN",
            "xProd",
            "NCM",
            "CEST",
            "CFOP",
            "uCom",
            "qCom",
            "vUnCom",
            "vProd",
            "cEANTrib",
            "uTrib",
            "qTrib",
            "vUnTrib",
            "indTot",
            "vDesc",
          ].includes(k),
      ) ||
      d.prod.indTot !== "1"
    )
      invalid(
        "Produto com conversão tributária ou campos adicionais: use XML por venda.",
      );
  }
  const totals = n.total?.ICMSTot || {};
  if (
    Object.keys(n.total || {}).length !== 1 ||
    Object.entries(totals).some(
      ([k, v]) => !["vNF", "vProd", "vDesc"].includes(k) && Number(v) !== 0,
    )
  )
    invalid(
      "O modelo automático admite somente totais sem tributos destacados ou acréscimos.",
    );
  return n;
}
type Item = {
  id: number;
  q: number;
  price: number;
  name: string;
  rebate?: number;
};
export function buildInvoice(
  xml: string,
  number: number,
  env: number,
  items: Item[],
  products: { id: number; sku: string; unit: string }[],
  amount: number,
  payments: Record<string, number>,
  recipient: any,
) {
  const n = templateInfo(xml),
    model = n.ide.mod;
  const lines = Array.isArray(n.det) ? n.det : [n.det];
  let cumulative = 0,
    allocated = 0;
  const gross = items.reduce((s, i) => s + i.q * i.price, 0),
    net = gross - items.reduce((s, i) => s + (i.rebate || 0), 0),
    extra = net - amount;
  const total = (v: number) => (v / 100).toFixed(2);
  const det = items.map((item, index) => {
    const p = products.find((p) => p.id === item.id),
      line = lines.find((l: any) => l.prod.cProd === p?.sku);
    if (!line || line.prod.uCom !== p?.unit)
      invalid(
        "Cadastre a regra deste SKU e unidade no modelo fiscal: " + item.name,
      );
    const value = item.price * item.q;
    cumulative += value - (item.rebate || 0);
    const through = Math.round((extra * cumulative) / net),
      discount = through - allocated + (item.rebate || 0);
    allocated = through;
    const prod = {
      ...line.prod,
      xProd:
        env === 2 && index === 0 && model === "65"
          ? "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"
          : item.name,
      qCom: item.q,
      qTrib: item.q,
      vUnCom: total(item.price),
      vUnTrib: total(item.price),
      vProd: total(value),
    };
    delete prod.indTot;
    delete prod.vDesc;
    if (discount) prod.vDesc = total(discount);
    prod.indTot = "1";
    const imposto = structuredClone(line.imposto);
    const base = value - discount;
    let icms = 0;
    if (imposto.ICMS.ICMS00) {
      const group = imposto.ICMS.ICMS00;
      icms = Math.round((base * Number(group.pICMS)) / 100);
      group.vBC = total(base);
      group.vICMS = total(icms);
    }
    for (const tag of ["PIS", "COFINS"]) {
      const group = imposto[tag]?.[tag + "Aliq"];
      if (group) {
        group.vBC = total(Math.max(0, base - icms));
        group["v" + tag] = total(
          Math.round(
            (Math.max(0, base - icms) * Number(group["p" + tag])) / 100,
          ),
        );
      }
    }
    return { "@_nItem": index + 1, prod, imposto };
  });
  const now = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 19),
    code = String(randomInt(10000000, 100000000));
  const prefix =
    n.ide.cUF +
    now.slice(2, 4) +
    now.slice(5, 7) +
    n.emit.CNPJ +
    model +
    n.ide.serie.padStart(3, "0") +
    String(number).padStart(9, "0") +
    "1" +
    code;
  if (!/^\d{43}$/.test(prefix)) invalid("Dados da chave inválidos.");
  const rest =
      [...prefix]
        .reverse()
        .reduce((s, c, i) => s + Number(c) * (2 + (i % 8)), 0) % 11,
    dv = rest < 2 ? 0 : 11 - rest;
  const ide = {
    ...n.ide,
    cNF: code,
    nNF: number,
    dhEmi: now + "-03:00",
    cDV: dv,
    tpAmb: env,
  };
  for (const k of ["dhSaiEnt", "NFref", "dhCont", "xJust"]) delete ide[k];
  const tags: Record<string, string> = {
    Dinheiro: "01",
    Crédito: "03",
    Débito: "04",
    Pix: "17",
  };
  const pay = Object.entries(payments).map(([method, v]) => {
    if (!tags[method])
      invalid("Use XML por venda para esta forma de pagamento.");
    return {
      tPag: tags[method],
      vPag: total(v),
      ...(["Crédito", "Débito"].includes(method)
        ? { card: { tpIntegra: "2" } }
        : {}),
    };
  });
  let dest;
  if (model === "55") {
    if (
      !recipient ||
      !/^\d{11}(\d{3})?$/.test(recipient.cnpj) ||
      !recipient.name ||
      !recipient.address
    )
      invalid(
        "Informe os dados completos do destinatário da NF-e de venda interna.",
      );
    dest = {
      ...(recipient.cnpj.length === 11
        ? { CPF: recipient.cnpj }
        : { CNPJ: recipient.cnpj }),
      xNome:
        env === 2
          ? "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"
          : recipient.name,
      enderDest: recipient.address,
      indIEDest: recipient.ie ? "1" : "9",
      ...(recipient.ie ? { IE: recipient.ie } : {}),
    };
  }
  if (dest && recipient.address.UF !== n.emit.enderEmit.UF) ide.idDest = "2";
  return builder.build({
    NFe: {
      "@_xmlns": "http://www.portalfiscal.inf.br/nfe",
      infNFe: {
        "@_versao": "4.00",
        "@_Id": "NFe" + prefix + dv,
        ide,
        emit: n.emit,
        ...(dest ? { dest } : {}),
        det,
        total: {
          ICMSTot: {
            ...n.total.ICMSTot,
            vProd: total(gross),
            vDesc: total(gross - amount),
            vNF: total(amount),
            vBC: total(
              det.reduce(
                (s, l) =>
                  s + Math.round(Number(l.imposto.ICMS.ICMS00?.vBC || 0) * 100),
                0,
              ),
            ),
            vICMS: total(
              det.reduce(
                (s, l) =>
                  s +
                  Math.round(Number(l.imposto.ICMS.ICMS00?.vICMS || 0) * 100),
                0,
              ),
            ),
            vPIS: total(
              det.reduce(
                (s, l) =>
                  s +
                  Math.round(Number(l.imposto.PIS.PISAliq?.vPIS || 0) * 100),
                0,
              ),
            ),
            vCOFINS: total(
              det.reduce(
                (s, l) =>
                  s +
                  Math.round(
                    Number(l.imposto.COFINS.COFINSAliq?.vCOFINS || 0) * 100,
                  ),
                0,
              ),
            ),
          },
        },
        transp: { modFrete: "9" },
        pag: { detPag: pay },
        ...(n.infRespTec ? { infRespTec: n.infRespTec } : {}),
      },
    },
  });
}
