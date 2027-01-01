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
      "10": "10 · ICMS e ST",
      "30": "30 · Isenta com ST",
      "60": "60 · ST cobrada anteriormente",
      "201": "201 · Simples com crédito e ST",
      "202": "202 · Simples sem crédito com ST",
      "203": "203 · Simples isento com ST",
      "500": "500 · Simples com ST anterior",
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
    ipi: {
      "50": "50 · Saída tributada",
      "51": "51 · Saída com alíquota zero",
      "52": "52 · Saída isenta",
      "53": "53 · Saída não tributada",
      "54": "54 · Saída imune",
      "55": "55 · Saída com suspensão",
      "99": "99 · Outras saídas",
    },
    rtc: {
      regular: "Apuração regular de IBS/CBS",
      outside: "Sem destaque nesta operação conforme enquadramento",
    },
    ipi2027Exception: {
      ZFM: "Produto abrangido pela exceção da Zona Franca de Manaus",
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
          validFrom: "Regra fiscal válida desde",
          validUntil: "Regra fiscal válida até",
          cfopInterstate: "CFOP interestadual",
          stMva: "MVA ajustada da operação (%)",
          stReduction: "Redução da base ST (%)",
          stRate: "Alíquota interna de ST (%)",
          stFcpRate: "FCP-ST (%)",
          stOwnRate: "Alíquota própria para dedução ST (%)",
          creditRate: "Crédito do Simples (%)",
          retainedBase: "Base ST retida por unidade (R$)",
          retainedRate: "Alíquota ST retida (%)",
          retainedAmount: "ST retida por unidade (R$)",
          retainedFcpBase: "Base FCP retida por unidade (R$)",
          retainedFcpRate: "FCP retido (%)",
          retainedFcpAmount: "FCP retido por unidade (R$)",
          ipi: "CST do IPI",
          ipiCode: "Código de enquadramento IPI",
          ipiRate: "IPI (%)",
          ipi2027Exception: "Exceção ao IPI zero em 2027",
          difalUf: "UF de destino da regra DIFAL",
          difalRate: "Alíquota interna do destino (%)",
          difalInterstate: "Alíquota interestadual (4, 7 ou 12%)",
          difalFcpRate: "FCP do destino (%)",
          rtc: "Enquadramento IBS/CBS",
          rtcCst: "CST IBS/CBS",
          rtcClass: "cClassTrib",
          isCst: "CST do Imposto Seletivo (se aplicável)",
          isClass: "Classificação do Imposto Seletivo",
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
                inputMode={
                  [
                    "Rate",
                    "Mva",
                    "Reduction",
                    "Base",
                    "Amount",
                    "Interstate",
                  ].some((s) => k.endsWith(s))
                    ? "decimal"
                    : undefined
                }
                type={
                  k.startsWith("valid")
                    ? "date"
                    : [
                          "Rate",
                          "Mva",
                          "Reduction",
                          "Base",
                          "Amount",
                          "Interstate",
                        ].some((s) => k.endsWith(s))
                      ? "number"
                      : "text"
                }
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
