import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { XMLParser } from "fast-xml-parser";
import { productFiscal } from "./product-fiscal";
import { z } from "zod";
export const fiscalCheckout = z.object({
  model: z.union([z.literal(55), z.literal(65)]),
  expected: z.number().int().nonnegative().optional(),
  recipient: z
    .object({
      cnpj: z.string().regex(/^\d{11}(\d{3})?$/),
      name: z.string().min(2).max(60),
      ie: z.string().max(14).default(""),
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
    .optional(),
});
type Fiscal = z.infer<typeof productFiscal>;
export const moneyTag = (cents: number) => (cents / 100).toFixed(2);
const pct = (cents: number, rate: number) => Math.round((cents * rate) / 100);
const fail = (message: string): never => {
  throw new BadRequestException(message);
};
export function legacyTax(
  f: Fiscal,
  base: number,
  q: number,
  context: {
    model: number;
    interstate: boolean;
    destination: string;
    consumer: boolean;
  },
) {
  const t = moneyTag,
    own = ["00", "10"].includes(f.icms) ? pct(base, f.icmsRate) : 0;
  let st = 0,
    fcpSt = 0,
    ipi = 0;
  const icms: any = {
    orig: f.origin,
    ...(f.icms.length === 3 ? { CSOSN: f.icms } : { CST: f.icms }),
  };
  if (["00", "10"].includes(f.icms))
    Object.assign(icms, {
      modBC: "3",
      vBC: t(base),
      pICMS: f.icmsRate.toFixed(4),
      vICMS: t(own),
    });
  let ipiGroup: any;
  if (f.ipi) {
    if (context.model === 65)
      fail("IPI destacado exige emissão de NF-e modelo 55.");
    ipi = ["50", "99"].includes(f.ipi) ? pct(base, f.ipiRate) : 0;
    ipiGroup = {
      cEnq: f.ipiCode,
      ...(["50", "99"].includes(f.ipi)
        ? {
            IPITrib: {
              CST: f.ipi,
              vBC: t(base),
              pIPI: f.ipiRate.toFixed(4),
              vIPI: t(ipi),
            },
          }
        : { IPINT: { CST: f.ipi } }),
    };
  }
  if (["10", "30", "201", "202", "203"].includes(f.icms)) {
    if (context.model === 65)
      fail("Retenção de ICMS-ST nesta operação exige NF-e 55.");
    const bc = pct(pct(base + ipi, 100 + f.stMva), 100 - f.stReduction);
    const deduction = f.icms === "10" ? own : pct(base, f.stOwnRate);
    st = Math.max(0, pct(bc, f.stRate) - deduction);
    fcpSt = pct(bc, f.stFcpRate);
    Object.assign(icms, {
      modBCST: "4",
      pMVAST: f.stMva.toFixed(4),
      pRedBCST: f.stReduction.toFixed(4),
      vBCST: t(bc),
      pICMSST: f.stRate.toFixed(4),
      vICMSST: t(st),
    });
    if (f.stFcpRate)
      Object.assign(icms, {
        vBCFCPST: t(bc),
        pFCPST: f.stFcpRate.toFixed(4),
        vFCPST: t(fcpSt),
      });
    if (f.icms === "201")
      Object.assign(icms, {
        pCredSN: f.creditRate.toFixed(4),
        vCredICMSSN: t(pct(base, f.creditRate)),
      });
  }
  if (["60", "500"].includes(f.icms)) {
    Object.assign(icms, {
      vBCSTRet: t(Math.round(f.retainedBase * 100 * q)),
      pST: f.retainedRate.toFixed(4),
      vICMSSTRet: t(Math.round(f.retainedAmount * 100 * q)),
    });
    if (f.retainedFcpRate)
      Object.assign(icms, {
        vBCFCPSTRet: t(Math.round(f.retainedFcpBase * 100 * q)),
        pFCPSTRet: f.retainedFcpRate.toFixed(4),
        vFCPSTRet: t(Math.round(f.retainedFcpAmount * 100 * q)),
      });
  }
  const name =
    f.icms === "00"
      ? "ICMS00"
      : f.icms === "10"
        ? "ICMS10"
        : f.icms === "30"
          ? "ICMS30"
          : f.icms === "60"
            ? "ICMS60"
            : f.icms === "201"
              ? "ICMSSN201"
              : ["202", "203"].includes(f.icms)
                ? "ICMSSN202"
                : f.icms === "500"
                  ? "ICMSSN500"
                  : f.icms.length === 3
                    ? "ICMSSN102"
                    : "ICMS40";
  const contribution = (code: string, rate: number, tag: string) =>
    code === "01"
      ? {
          [tag + "Aliq"]: {
            CST: code,
            vBC: t(Math.max(0, base - own)),
            ["p" + tag]: rate.toFixed(4),
            ["v" + tag]: t(pct(Math.max(0, base - own), rate)),
          },
        }
      : { [tag + "NT"]: { CST: code } };
  const imposto: any = {
    ICMS: { [name]: icms },
    ...(ipiGroup ? { IPI: ipiGroup } : {}),
    PIS: contribution(f.pis, f.pisRate, "PIS"),
    COFINS: contribution(f.cofins, f.cofinsRate, "COFINS"),
  };
  let difal = 0,
    fcp = 0;
  if (context.interstate && context.consumer) {
    if (
      context.model !== 55 ||
      f.difalUf !== context.destination ||
      !f.difalRate ||
      !f.difalInterstate
    )
      fail("Configure o DIFAL e a UF de destino deste produto.");
    if (f.difalRate < f.difalInterstate)
      fail("Alíquota interna menor que a interestadual.");
    const bc = base + ipi;
    difal = pct(bc, f.difalRate) - pct(bc, f.difalInterstate);
    fcp = pct(bc, f.difalFcpRate);
    imposto.ICMSUFDest = {
      vBCUFDest: t(bc),
      vBCFCPUFDest: t(bc),
      pFCPUFDest: f.difalFcpRate.toFixed(4),
      pICMSUFDest: f.difalRate.toFixed(4),
      pICMSInter: f.difalInterstate.toFixed(2),
      pICMSInterPart: "100.00",
      vFCPUFDest: t(fcp),
      vICMSUFDest: t(difal),
      vICMSUFRemet: "0.00",
    };
  }
  return { imposto, extra: st + fcpSt + ipi, own, st, fcpSt, ipi, difal, fcp };
}
export type TaxSnapshot = {
  model: 55 | 65;
  recipient?: z.infer<typeof fiscalCheckout>["recipient"];
  date: string;
  baseAmount: number;
  total: number;
  extra: number;
  items: {
    id: number;
    sku: string;
    unit: string;
    fiscal: Fiscal;
    net: number;
    extra: number;
    imposto: any;
    rtc?: any;
  }[];
  rtcTotal?: any;
  isTotal?: any;
  rtcVersion?: string;
};
async function rtcRequest(path: string, body: unknown) {
  let r: Response;
  try {
    r = await fetch("http://127.0.0.1:14315/api/calculadora/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(18000),
    });
  } catch {
    throw new ServiceUnavailableException(
      "Calculadora oficial IBS/CBS indisponível. Tente novamente.",
    );
  }
  if (!r.ok) {
    const error = await r.json().catch(() => ({}));
    fail(
      "IBS/CBS: " +
        String(
          error.detail ||
            error.message ||
            error.title ||
            "classificação ou operação não aceita",
        ).slice(0, 350),
    );
  }
  return { r, data: await r.text() };
}
export async function calculateTaxes(
  config: any,
  products: {
    id: number;
    sku: string;
    unit: string;
    name: string;
    fiscal: unknown;
  }[],
  lines: { id: number; q: number; price: number; rebate?: number }[],
  discount: number,
  checkout: z.infer<typeof fiscalCheckout>,
  date = new Date(),
) {
  const dateString =
      new Date(date.getTime() - 3 * 3600000).toISOString().slice(0, 19) +
      "-03:00",
    day = dateString.slice(0, 10),
    target = checkout.recipient?.address.UF || config.uf;
  if (checkout.model === 55 && !checkout.recipient)
    fail("Informe o destinatário.");
  const interstate = target !== config.uf,
    consumer = !checkout.recipient?.ie;
  if (checkout.model === 65 && interstate)
    fail("NFC-e disponível apenas para operação interna.");
  const gross = lines.reduce((s, l) => s + l.q * l.price, 0),
    net = gross - lines.reduce((s, l) => s + (l.rebate || 0), 0);
  if (!Number.isSafeInteger(net) || discount < 0 || discount >= net)
    fail("Confira os descontos.");
  const snapshot: TaxSnapshot = {
    model: checkout.model,
    recipient: checkout.recipient,
    date: dateString,
    baseAmount: net - discount,
    total: net - discount,
    extra: 0,
    items: [],
  };
  let through = 0,
    allocated = 0;
  const rtcItems: any[] = [];
  for (const [index, line] of lines.entries()) {
    const p = products.find((p) => p.id === line.id);
    if (!p) fail("Produto inexistente.");
    const rule = productFiscal.safeParse(p!.fiscal);
    if (!rule.success) fail("Complete os dados fiscais de " + p!.name);
    const f = rule.data!;
    if (
      (f.validFrom && day < f.validFrom) ||
      (f.validUntil && day > f.validUntil)
    )
      fail("Regra fiscal fora da vigência: " + p!.name);
    const advanced =
      ["10", "30", "60", "201", "202", "203", "500"].includes(f.icms) ||
      !!f.ipi ||
      interstate ||
      !!f.rtc;
    if (advanced && (!f.validFrom || !f.validUntil))
      fail("Defina início e fim de vigência fiscal: " + p!.name);
    const simple = ["1", "4"].includes(config.crt);
    if (simple !== (f.icms.length === 3))
      fail("CST/CSOSN incompatível com o regime da loja.");
    if (interstate && !f.cfopInterstate)
      fail("Preencha o CFOP interestadual de " + p!.name);
    if (
      (config.crt === "3" || config.crt === "2") &&
      day >= "2027-01-01" &&
      f.rtc !== "regular"
    )
      fail("Configure a tributação regular de IBS/CBS para " + p!.name);
    through += line.q * line.price - (line.rebate || 0);
    const next = Math.round((discount * through) / net),
      base = line.q * line.price - (line.rebate || 0) - (next - allocated);
    allocated = next;
    if (day >= "2027-01-01" && f.ipiRate > 0 && f.ipi2027Exception !== "ZFM")
      fail(
        "IPI positivo em 2027 exige enquadramento da exceção ZFM: " + p!.name,
      );
    if (
      interstate &&
      ["00", "10"].includes(f.icms) &&
      f.icmsRate !== f.difalInterstate &&
      consumer
    )
      fail("Confira a alíquota própria e a interestadual do DIFAL.");
    const effective =
      day >= "2027-01-01"
        ? {
            ...f,
            pis: "08" as const,
            pisRate: 0,
            cofins: "08" as const,
            cofinsRate: 0,
          }
        : f;
    const tax = legacyTax(effective, base, line.q, {
      model: checkout.model,
      interstate,
      destination: target,
      consumer,
    });
    snapshot.items.push({
      id: line.id,
      sku: p!.sku,
      unit: p!.unit,
      fiscal: f,
      net: base,
      extra: tax.extra,
      imposto: tax.imposto,
    });
    snapshot.extra += tax.extra;
    if (f.rtc === "regular") {
      const pis = Number(tax.imposto.PIS.PISAliq?.vPIS || 0),
        cofins = Number(tax.imposto.COFINS.COFINSAliq?.vCOFINS || 0);
      const rtcItem: any = {
        numero: index + 1,
        ncm: f.ncm,
        cst: f.rtcCst,
        cClassTrib: f.rtcClass,
        baseCalculo: Number(
          (
            (base - tax.own - tax.difal - tax.fcp) / 100 -
            (day < "2027-01-01" ? pis + cofins : 0)
          ).toFixed(2),
        ),
        quantidade: line.q,
        unidade: p!.unit,
      };
      if (f.isCst) {
        if (checkout.model !== 55)
          fail("Imposto Seletivo nesta operação exige NF-e 55.");
        rtcItem.impostoSeletivo = {
          cst: f.isCst,
          cClassTrib: f.isClass,
          baseCalculo: rtcItem.baseCalculo,
          quantidade: line.q,
          unidade: p!.unit,
        };
        delete rtcItem.baseCalculo;
      }
      rtcItems.push(rtcItem);
    }
  }
  if (rtcItems.length) {
    const request = {
      id: "mc-quote",
      versao: "1.0",
      dhFatoGerador: dateString,
      municipio: Number(checkout.recipient?.address.cMun || config.cMun),
      uf: target,
      tpDoc: checkout.model,
      itens: rtcItems,
    };
    const { data, r } = await rtcRequest("regime-geral", request),
      result = JSON.parse(data);
    if (result.objetos?.some((o: any) => o.calculoSimulado))
      fail(
        "Calculadora retornou simulação de IBS/CBS. Confira a configuração.",
      );
    const xml = (await rtcRequest("xml/generate?tipo=nfe", result)).data;
    const parsed = new XMLParser({
      ignoreAttributes: false,
      removeNSPrefix: true,
      parseTagValue: false,
    }).parse(xml);
    // The official service generates an NF-e fragment with tax groups and document totals.
    const root = parsed.NFe?.infNFe || parsed.infNFe || parsed;
    const details = Array.isArray(root.det) ? root.det : [root.det];
    if (!details[0]) fail("Resposta XML da calculadora incompatível.");
    for (const detail of details) {
      const position = Number(detail["@_nItem"]) - 1,
        item = snapshot.items[position];
      const group = detail.imposto?.IBSCBS;
      if (!item || !group) fail("Grupos IBS/CBS ausentes na calculadora.");
      item.rtc = group;
      if (detail.imposto?.IS) {
        item.imposto.IS = detail.imposto.IS;
        if (day >= "2027-01-01")
          item.extra += Math.round(Number(detail.imposto.IS.vIS || 0) * 100);
      }
      item.imposto.IBSCBS = group;
      if (day >= "2027-01-01")
        item.extra += Math.round(
          (Number(group.gIBSCBS?.vIBS || 0) +
            Number(group.gIBSCBS?.gCBS?.vCBS || 0)) *
            100,
        );
    }
    snapshot.rtcTotal = root.total?.IBSCBSTot;
    snapshot.isTotal = root.total?.ISTot;
    if (!snapshot.rtcTotal) fail("Totais IBS/CBS ausentes na calculadora.");
    snapshot.rtcVersion =
      [r.headers.get("x-calc-app-version"), r.headers.get("x-calc-db-version")]
        .filter(Boolean)
        .join("/") || "ReceitaFederal " + String(result.oper?.versao || "");
    snapshot.extra = snapshot.items.reduce((s, i) => s + i.extra, 0);
  }
  snapshot.total = snapshot.baseAmount + snapshot.extra;
  return snapshot;
}
