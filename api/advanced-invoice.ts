import { XMLBuilder, XMLParser } from "fast-xml-parser";
import { catalogTemplate } from "./catalog-invoice";
import { buildInvoice } from "./fiscal-template";
import { moneyTag as t, type TaxSnapshot } from "./tax-calculation";
export function advancedInvoice(
  config: any,
  model: number,
  series: number,
  number: number,
  env: number,
  items: any[],
  products: any[],
  payments: Record<string, number>,
  quote: TaxSnapshot,
) {
  const neutral = products.map((p) => {
    const line = quote.items.find((i) => i.id === p.id)!;
    return {
      ...p,
      sku: line.sku,
      unit: line.unit,
      fiscal: {
        ...line.fiscal,
        cfop: line.fiscal.cfop,
        icms: ["1", "4"].includes(config.crt) ? "102" : "00",
        icmsRate: 0,
        pis: "07",
        pisRate: 0,
        cofins: "07",
        cofinsRate: 0,
      },
    };
  });
  const xml = buildInvoice(
    catalogTemplate(config, model, series, neutral),
    number,
    env,
    items,
    neutral,
    quote.baseAmount,
    payments,
    quote.recipient,
  );
  const doc = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
  }).parse(xml);
  const n = doc.NFe.infNFe;
  n.ide.dhEmi = quote.date;
  const original = String(n["@_Id"]).slice(3);
  const prefix =
    original.slice(0, 2) +
    quote.date.slice(2, 4) +
    quote.date.slice(5, 7) +
    original.slice(6, -1);
  const remainder =
    [...prefix]
      .reverse()
      .reduce((s, c, i) => s + Number(c) * (2 + (i % 8)), 0) % 11;
  const digit = remainder < 2 ? 0 : 11 - remainder;
  n.ide.cDV = String(digit);
  n["@_Id"] = "NFe" + prefix + digit;
  const details = Array.isArray(n.det) ? n.det : [n.det];
  const total: any = { ...n.total.ICMSTot };
  const keys = [
    "vBC",
    "vICMS",
    "vBCST",
    "vST",
    "vFCPST",
    "vFCPSTRet",
    "vIPI",
    "vFCPUFDest",
    "vICMSUFDest",
    "vICMSUFRemet",
    "vPIS",
    "vCOFINS",
  ];
  const sums: Record<string, number> = Object.fromEntries(
    keys.map((k) => [k, 0]),
  );
  let legacyExtra = 0;
  details.forEach((d: any, i: number) => {
    const line = quote.items[i],
      tax = structuredClone(line.imposto);
    const { IS, IBSCBS, ...legacy } = tax;
    d.imposto = {
      ...legacy,
      ...(IS ? { IS } : {}),
      ...(IBSCBS ? { IBSCBS } : {}),
    };
    if (quote.recipient && quote.recipient.address.UF !== config.uf)
      d.prod.CFOP = line.fiscal.cfopInterstate;
    const icms: any = Object.values(tax.ICMS)[0];
    const value = (v: any) => Math.round(Number(v || 0) * 100);
    for (const k of ["vBC", "vICMS", "vBCST", "vFCPST", "vFCPSTRet"])
      sums[k] += value(icms[k]);
    sums.vST += value(icms.vICMSST);
    sums.vIPI += value(tax.IPI?.IPITrib?.vIPI);
    sums.vPIS += value(tax.PIS.PISAliq?.vPIS);
    sums.vCOFINS += value(tax.COFINS.COFINSAliq?.vCOFINS);
    for (const k of ["vFCPUFDest", "vICMSUFDest", "vICMSUFRemet"])
      sums[k] += value(tax.ICMSUFDest?.[k]);
    legacyExtra +=
      value(icms.vICMSST) + value(icms.vFCPST) + value(tax.IPI?.IPITrib?.vIPI);
    if (quote.rtcTotal) d.vItem = t(line.net + line.extra);
  });
  for (const k of keys) total[k] = t(sums[k]);
  // Rebuild in XSD order. Destination totals precede FCP and ST totals.
  n.total = {
    ICMSTot: {
      vBC: total.vBC,
      vICMS: total.vICMS,
      vICMSDeson: total.vICMSDeson,
      ...(sums.vICMSUFDest || sums.vFCPUFDest
        ? {
            vFCPUFDest: total.vFCPUFDest,
            vICMSUFDest: total.vICMSUFDest,
            vICMSUFRemet: total.vICMSUFRemet,
          }
        : {}),
      vFCP: total.vFCP,
      vBCST: total.vBCST,
      vST: total.vST,
      vFCPST: total.vFCPST,
      vFCPSTRet: total.vFCPSTRet,
      vProd: total.vProd,
      vFrete: total.vFrete,
      vSeg: total.vSeg,
      vDesc: total.vDesc,
      vII: total.vII,
      vIPI: total.vIPI,
      vIPIDevol: total.vIPIDevol,
      vPIS: total.vPIS,
      vCOFINS: total.vCOFINS,
      vOutro: total.vOutro,
      vNF: t(quote.baseAmount + legacyExtra),
    },
    ...(quote.isTotal ? { ISTot: quote.isTotal } : {}),
    ...(quote.rtcTotal
      ? { IBSCBSTot: quote.rtcTotal, vNFTot: t(quote.total) }
      : {}),
  };
  n.det = details;
  return new XMLBuilder({ ignoreAttributes: false }).build(doc);
}
