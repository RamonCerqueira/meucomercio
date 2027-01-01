// Offline smoke test. The input PFX belongs to a temporary, synthetic issuer.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { buildInvoice } from "../dist/fiscal-template.js";
import { catalogTemplate } from "../dist/catalog-invoice.js";
const cnpj = "12345678000195",
  name = "COMERCIO TESTE",
  uf = "SP";
const config = { cnpj, name, uf, crt: "1", ie: "110042490114" };
const vault = {
  pfx: readFileSync(process.argv[2]).toString("base64"),
  password: "teste",
  environment: "2",
  cscId: "000001",
  csc: "0123456789ABCDEF0123456789ABCDEF",
};
function call(r) {
  return JSON.parse(
    execFileSync("php", ["ops/fiscal/bridge.php"], {
      input: JSON.stringify({ config, vault, ...r }),
    }).toString(),
  );
}
assert.equal(call({ action: "credential" }).valid, true);
assert.ok(
  call({ action: "credential", vault: { ...vault, password: "incorreta" } })
    .error,
);
assert.ok(
  call({ action: "credential", config: { ...config, cnpj: "11111111000191" } })
    .error,
);
const address = {
  xLgr: "Rua Teste",
  nro: "123",
  xBairro: "Centro",
  cMun: "3550308",
  xMun: "Sao Paulo",
  UF: "SP",
  CEP: "01001000",
};
const tags = (o) =>
  Object.entries(o)
    .map(([k, v]) => "<" + k + ">" + v + "</" + k + ">")
    .join("");
for (const model of [55, 65]) {
  const ide = tags({
    cUF: 35,
    cNF: 12345678,
    natOp: "Venda",
    mod: model,
    serie: 1,
    nNF: 1,
    dhEmi: "2026-12-21T10:00:00-03:00",
    tpNF: 1,
    idDest: 1,
    cMunFG: 3550308,
    tpImp: model === 55 ? 1 : 4,
    tpEmis: 1,
    cDV: 1,
    tpAmb: 2,
    finNFe: 1,
    indFinal: 1,
    indPres: 1,
    procEmi: 0,
    verProc: "1.0",
  });
  const template =
    "<NFe><infNFe><ide>" +
    ide +
    "</ide><emit>" +
    tags({ CNPJ: cnpj, xNome: name }) +
    "<enderEmit>" +
    tags(address) +
    "</enderEmit>" +
    tags({ IE: config.ie, CRT: 1 }) +
    "</emit><det><prod>" +
    tags({
      cProd: "A",
      cEAN: "SEM GTIN",
      xProd: "Item fiscal",
      NCM: "48202000",
      CFOP: "5102",
      uCom: "UN",
      qCom: "1",
      vUnCom: "5.00",
      vProd: "5.00",
      cEANTrib: "SEM GTIN",
      uTrib: "UN",
      qTrib: "1",
      vUnTrib: "5.00",
      indTot: 1,
    }) +
    "</prod><imposto><ICMS><ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS><PIS><PISNT><CST>07</CST></PISNT></PIS><COFINS><COFINSNT><CST>07</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot>" +
    tags(
      Object.fromEntries(
        "vBC vICMS vICMSDeson vFCP vBCST vST vFCPST vFCPSTRet vProd vFrete vSeg vDesc vII vIPI vIPIDevol vPIS vCOFINS vOutro vNF"
          .split(" ")
          .map((k) => [k, "0.00"]),
      ),
    ) +
    "</ICMSTot></total></infNFe></NFe>";
  const xml = buildInvoice(
    catalogTemplate({ ...config, ...address }, model, 1, [
      {
        id: 1,
        sku: "A",
        name: "Teste",
        unit: "UN",
        barcode: "",
        fiscal: {
          ncm: "48202000",
          cfop: "5102",
          origin: "0",
          icms: "102",
          pis: "07",
          cofins: "07",
        },
      },
    ]),
    42,
    2,
    [{ id: 1, name: "Teste", q: 2, price: 500 }],
    [{ id: 1, sku: "A", unit: "UN" }],
    950,
    { Dinheiro: 950 },
    { cnpj: "12345678000195", name, ie: "", address },
  );
  const signed = call({ action: "sign", model, xml });
  assert.ok(
    signed.signed?.includes("SignatureValue"),
    "Assinatura e XSD modelo " + model + " " + JSON.stringify(signed.error),
  );
  assert.ok(signed.signed.includes("<vNF>9.50</vNF>"));
  if (model === 65) assert.ok(signed.signed.includes("qrCode"));
}
console.log(
  "A1, senha incorreta, assinatura e XSD dos modelos 55/65 verificados sem transmissão.",
);
