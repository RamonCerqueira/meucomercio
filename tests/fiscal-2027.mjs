import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { XMLParser } from "fast-xml-parser";
import { productFiscal } from "../dist/product-fiscal.js";
import { legacyTax, calculateTaxes } from "../dist/tax-calculation.js";
import { advancedInvoice } from "../dist/advanced-invoice.js";
const config = {
  cnpj: "12345678000195",
  name: "COMERCIO TESTE",
  uf: "SP",
  crt: "3",
  ie: "110042490114",
  xLgr: "Rua Teste",
  nro: "123",
  xBairro: "Centro",
  cMun: "3550308",
  xMun: "Sao Paulo",
  CEP: "01001000",
};
const basic = {
  ncm: "48202000",
  cfop: "5102",
  cfopInterstate: "6102",
  origin: "0",
  icms: "00",
  icmsRate: 18,
  pis: "01",
  pisRate: 1.65,
  cofins: "01",
  cofinsRate: 7.6,
  validFrom: "2026-01-01",
  validUntil: "2027-12-31",
};
const interstate = {
  cnpj: "12345678000195",
  name: "Teste",
  ie: "",
  address: {
    xLgr: "Rua Teste",
    nro: "123",
    xBairro: "Centro",
    cMun: "3304557",
    xMun: "Rio de Janeiro",
    UF: "RJ",
    CEP: "20010000",
  },
};
const r = productFiscal.parse({
  ...basic,
  icms: "10",
  cest: "0100100",
  stMva: 40,
  stRate: 18,
  stFcpRate: 2,
  ipi: "50",
  ipiCode: "999",
  ipiRate: 5,
  ipi2027Exception: "ZFM",
  rtc: "regular",
  rtcCst: "000",
  rtcClass: "000001",
});
const st = legacyTax(r, 10000, 1, {
  model: 55,
  interstate: false,
  destination: "SP",
  consumer: true,
});
assert.equal(st.extra, 1640);
assert.equal(st.imposto.ICMS.ICMS10.vBCST, "147.00");
assert.equal(st.imposto.ICMS.ICMS10.vICMSST, "8.46");
assert.equal(st.imposto.ICMS.ICMS10.vFCPST, "2.94");
assert.equal(st.imposto.IPI.IPITrib.vIPI, "5.00");
const diff = legacyTax(
  productFiscal.parse({
    ...basic,
    difalUf: "RJ",
    difalRate: 20,
    difalInterstate: 12,
    difalFcpRate: 2,
  }),
  10000,
  1,
  { model: 55, interstate: true, destination: "RJ", consumer: true },
);
assert.equal(diff.imposto.ICMSUFDest.vICMSUFDest, "8.00");
assert.equal(diff.imposto.ICMSUFDest.vFCPUFDest, "2.00");
const vault = {
  pfx: readFileSync(process.argv[2]).toString("base64"),
  password: "teste",
  environment: "2",
  cscId: "000001",
  csc: "0123456789ABCDEF0123456789ABCDEF",
};
const parse = new XMLParser({ ignoreAttributes: false, parseTagValue: false });
const product = {
  id: 1,
  sku: "A",
  name: "Produto Teste",
  unit: "UN",
  barcode: "",
  fiscal: r,
};
const items = [{ id: 1, name: "Produto Teste", q: 1, price: 10000, rebate: 0 }];
async function check(model, f, recipient, date = "2027-01-01T12:00:00-03:00") {
  const products = [{ ...product, fiscal: f }];
  const quote = await calculateTaxes(
    config,
    products,
    items,
    0,
    { model, recipient },
    new Date(date),
  );
  assert.ok(quote.total >= 10000);
  const xml = advancedInvoice(
    config,
    model,
    1,
    42,
    2,
    items,
    products,
    { Dinheiro: quote.total },
    quote,
  );
  const n = parse.parse(xml).NFe.infNFe;
  assert.equal(
    Math.round(Number(n.total.vNFTot ?? n.total.ICMSTot.vNF) * 100),
    quote.total,
  );
  assert.equal(Math.round(Number(n.pag.detPag.vPag) * 100), quote.total);
  const signed = JSON.parse(
    execFileSync("php", ["ops/fiscal/bridge.php"], {
      input: JSON.stringify({ config, vault, action: "sign", model, xml }),
    }),
  );
  assert.ok(
    signed.signed?.includes("SignatureValue"),
    "XSD " + model + " " + JSON.stringify(signed),
  );
  return { quote, n };
}
const normal = { ...basic, rtc: "regular", rtcCst: "000", rtcClass: "000001" };
const own = {
  ...interstate,
  address: {
    ...interstate.address,
    UF: "SP",
    cMun: "3550308",
    xMun: "Sao Paulo",
    CEP: "01001000",
  },
};
const a = await check(55, r, own);
assert.equal(a.quote.total, 12501);
assert.equal(a.n.total.IBSCBSTot.gCBS.vCBS, "8.53");
await check(65, normal);
await check(
  55,
  {
    ...normal,
    difalUf: "RJ",
    difalRate: 20,
    difalInterstate: 12,
    difalFcpRate: 2,
    icmsRate: 12,
  },
  interstate,
);
const old = await check(65, normal, undefined, "2026-12-15T12:00:00-03:00");
assert.equal(old.n.total.IBSCBSTot.gCBS.vCBS, "0.67");
await assert.rejects(
  calculateTaxes(
    config,
    [product],
    items,
    0,
    { model: 55, recipient: own },
    new Date("2028-01-01T12:00:00Z"),
  ),
  /vigência/,
);
await assert.rejects(
  calculateTaxes(
    config,
    [{ ...product, fiscal: { ...normal, rtcClass: "999999" } }],
    items,
    0,
    { model: 65 },
    new Date("2027-01-01T12:00:00Z"),
  ),
  /fiscais|IBS|classifica/,
);
console.log(
  "ST, FCP, IPI, DIFAL, transição 2026/2027, vencimento e XSD 55/65 aprovados.",
);
