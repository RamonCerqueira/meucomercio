export function ProductFiscal({ value }: { value: unknown }) {
  const data = (value || {}) as Record<string, string | number>;
  const choices: Record<string, Record<string, string>> = {
    origin: {
      "0": "Nacional",
      "1": "Importação direta",
      "2": "Estrangeira adquirida no mercado interno",
      "3": "Nacional com importação superior a 40%",
      "4": "Nacional conforme processos produtivos básicos",
      "5": "Nacional com importação até 40%",
      "6": "Importação direta sem similar",
      "7": "Estrangeira sem similar adquirida internamente",
      "8": "Nacional com importação superior a 70%",
    },
    icms: {
      "102": "102 · Simples sem crédito",
      "103": "103 · Isenção do Simples por receita",
      "300": "300 · Imune",
      "400": "400 · Não tributada pelo Simples",
      "00": "00 · Tributada integralmente",
      "40": "40 · Isenta",
      "41": "41 · Não tributada",
      "50": "50 · Suspensão",
    },
    pis: {
      "01": "01 · Tributável por alíquota",
      "04": "04 · Monofásica com alíquota zero",
      "06": "06 · Alíquota zero",
      "07": "07 · Isenta",
      "08": "08 · Sem incidência",
      "09": "09 · Suspensão",
    },
    cofins: {
      "01": "01 · Tributável por alíquota",
      "04": "04 · Monofásica com alíquota zero",
      "06": "06 · Alíquota zero",
      "07": "07 · Isenta",
      "08": "08 · Sem incidência",
      "09": "09 · Suspensão",
    },
  };
  return (
    <details className="stock-tool">
      <summary>Dados fiscais do produto</summary>
      <p>
        Preencha conforme a classificação tributária da mercadoria. CFOP para
        venda interna. Configure as regras com a contabilidade.
      </p>
      <div className="pair">
        {Object.entries({
          ncm: "NCM (8 dígitos)",
          cest: "CEST (7 dígitos, quando aplicável)",
          cfop: "CFOP interno",
          origin: "Origem",
          icms: "CST / CSOSN do ICMS",
          icmsRate: "ICMS (%)",
          pis: "CST do PIS",
          pisRate: "PIS (%)",
          cofins: "CST da COFINS",
          cofinsRate: "COFINS (%)",
        }).map(([k, label]) => (
          <label key={k}>
            {label}
            {choices[k] ? (
              <select name={"fiscal." + k} defaultValue={data[k] ?? ""}>
                <option value="">Selecione</option>
                {Object.entries(choices[k]).map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={"fiscal." + k}
                defaultValue={data[k] ?? ""}
                inputMode={k.endsWith("Rate") ? "decimal" : "numeric"}
                type={k.endsWith("Rate") ? "number" : "text"}
                min={0}
                max={k.endsWith("Rate") ? 100 : undefined}
                step="0.0001"
              />
            )}
          </label>
        ))}
      </div>
    </details>
  );
}
