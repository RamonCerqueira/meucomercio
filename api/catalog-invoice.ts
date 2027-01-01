import { XMLBuilder } from "fast-xml-parser";
import { BadRequestException } from "@nestjs/common";
import { productFiscal } from "./product-fiscal";
export function catalogTemplate(
  config: any,
  model: number,
  series: number,
  products: {
    sku: string;
    unit: string;
    name: string;
    barcode: string;
    fiscal: unknown;
  }[],
) {
  const fail = (s: string): never => {
    throw new BadRequestException(s);
  };
  for (const k of ["xLgr", "nro", "xBairro", "cMun", "xMun", "CEP"])
    if (!config[k]) fail("Complete o endereço fiscal da loja.");
  const uf: Record<string, string> = {
    RO: "11",
    AC: "12",
    AM: "13",
    RR: "14",
    PA: "15",
    AP: "16",
    TO: "17",
    MA: "21",
    PI: "22",
    CE: "23",
    RN: "24",
    PB: "25",
    PE: "26",
    AL: "27",
    SE: "28",
    BA: "29",
    MG: "31",
    ES: "32",
    RJ: "33",
    SP: "35",
    PR: "41",
    SC: "42",
    RS: "43",
    MS: "50",
    MT: "51",
    GO: "52",
    DF: "53",
  };
  if (!config.cMun.startsWith(uf[config.uf]))
    fail("Município incompatível com a UF.");
  const det = products.map((p, i) => {
    const parsed = productFiscal.safeParse(p.fiscal);
    if (!parsed.success) fail("Complete os dados fiscais de " + p.name);
    const f = parsed.data!;
    const simple = ["1", "4"].includes(config.crt);
    if (simple !== (f.icms.length === 3))
      fail("CST/CSOSN incompatível com o regime da loja: " + p.name);
    const icms =
      f.icms.length === 3
        ? { ICMSSN102: { orig: f.origin, CSOSN: f.icms } }
        : f.icms === "00"
          ? {
              ICMS00: {
                orig: f.origin,
                CST: f.icms,
                modBC: "3",
                vBC: "0.00",
                pICMS: f.icmsRate.toFixed(4),
                vICMS: "0.00",
              },
            }
          : { ICMS40: { orig: f.origin, CST: f.icms } };
    const contribution = (code: string, rate: number, tag: string) =>
      code === "01"
        ? {
            [tag + "Aliq"]: {
              CST: code,
              vBC: "0.00",
              ["p" + tag]: rate.toFixed(4),
              ["v" + tag]: "0.00",
            },
          }
        : { [tag + "NT"]: { CST: code } };
    return {
      "@_nItem": i + 1,
      prod: {
        cProd: p.sku,
        cEAN: p.barcode || "SEM GTIN",
        xProd: p.name,
        NCM: f.ncm,
        ...(f.cest ? { CEST: f.cest } : {}),
        CFOP: f.cfop,
        uCom: p.unit,
        qCom: "1",
        vUnCom: "0.00",
        vProd: "0.00",
        cEANTrib: p.barcode || "SEM GTIN",
        uTrib: p.unit,
        qTrib: "1",
        vUnTrib: "0.00",
        indTot: "1",
      },
      imposto: {
        ICMS: icms,
        PIS: contribution(f.pis, f.pisRate, "PIS"),
        COFINS: contribution(f.cofins, f.cofinsRate, "COFINS"),
      },
    };
  });
  const totals = Object.fromEntries(
    "vBC vICMS vICMSDeson vFCP vBCST vST vFCPST vFCPSTRet vProd vFrete vSeg vDesc vII vIPI vIPIDevol vPIS vCOFINS vOutro vNF"
      .split(" ")
      .map((k) => [k, "0.00"]),
  );
  return new XMLBuilder({ ignoreAttributes: false }).build({
    NFe: {
      infNFe: {
        ide: {
          cUF: uf[config.uf],
          cNF: "12345678",
          natOp: "Venda de mercadoria",
          mod: String(model),
          serie: String(series),
          nNF: "1",
          dhEmi: "2026-01-01T00:00:00-03:00",
          tpNF: "1",
          idDest: "1",
          cMunFG: config.cMun,
          tpImp: model === 65 ? "4" : "1",
          tpEmis: "1",
          cDV: "0",
          tpAmb: "2",
          finNFe: "1",
          indFinal: "1",
          indPres: "1",
          procEmi: "0",
          verProc: "MeuComercio",
        },
        emit: {
          CNPJ: config.cnpj,
          xNome: config.name,
          enderEmit: {
            xLgr: config.xLgr,
            nro: config.nro,
            xBairro: config.xBairro,
            cMun: config.cMun,
            xMun: config.xMun,
            UF: config.uf,
            CEP: config.CEP,
          },
          IE: config.ie,
          CRT: config.crt,
        },
        det,
        total: { ICMSTot: totals },
      },
    },
  });
}
