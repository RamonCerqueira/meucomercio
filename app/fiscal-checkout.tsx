import { useEffect, useState } from "react";
import { money } from "./visual";
export type FiscalSelection = {
  checkout: { model: 55 | 65; recipient?: any; expected?: number };
  total: number;
  ready: boolean;
} | null;
export function FiscalCheckout({
  identity,
  items,
  discount,
  admin,
  onChange,
}: {
  identity: string;
  items: { id: number; q: number; price: number; rebate: number }[];
  discount: number;
  admin: boolean;
  onChange: (value: FiscalSelection) => void;
}) {
  const [enabled, toggle] = useState(false),
    [model, pick] = useState<55 | 65>(65),
    [recipient, edit] = useState<Record<string, string>>({}),
    [message, tell] = useState(""),
    [total, show] = useState<number>();
  const { cnpj, name, ie = "", ...address } = recipient;
  const checkout = {
    model,
    ...(model === 55 ? { recipient: { cnpj, name, ie, address } } : {}),
  };
  const payload = JSON.stringify({
    action: "quote",
    checkout,
    items,
    discount,
  });
  useEffect(() => {
    if (!enabled) {
      onChange(null);
      return;
    }
    onChange({ checkout, total: 0, ready: false });
    show(undefined);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      tell("Calculando tributos…");
      try {
        const r = await fetch("/api/fiscal", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-identity": identity,
          },
          body: payload,
          signal: controller.signal,
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.message || "Falha no cálculo fiscal.");
        if (controller.signal.aborted) return;
        onChange({
          checkout: { ...checkout, expected: data.total },
          total: data.total,
          ready: true,
        });
        show(data.total);
        tell("Tributos adicionais: " + money(data.extra));
      } catch (e) {
        if (!controller.signal.aborted) tell((e as Error).message);
      }
    }, 450);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled, payload, identity, onChange]);
  return (
    <fieldset>
      <legend>Documento da venda</legend>
      <label className="flex">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
        />{" "}
        Calcular e preparar nota fiscal
      </label>
      {enabled && (
        <>
          <label>
            Modelo
            <select
              value={model}
              onChange={(e) => pick(Number(e.target.value) as 55 | 65)}
            >
              <option value={65}>NFC-e</option>
              {admin && <option value={55}>NF-e de saída</option>}
            </select>
          </label>
          {model === 55 && (
            <div className="pair">
              {Object.entries({
                cnpj: "CPF/CNPJ do destinatário",
                name: "Nome / razão social",
                ie: "IE (em branco para não contribuinte)",
                xLgr: "Logradouro",
                nro: "Número",
                xBairro: "Bairro",
                cMun: "Código IBGE",
                xMun: "Município",
                UF: "UF",
                CEP: "CEP",
              }).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    value={recipient[k] || ""}
                    onChange={(e) =>
                      edit({
                        ...recipient,
                        [k]:
                          k === "UF"
                            ? e.target.value.toUpperCase()
                            : e.target.value,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          )}
          <p role="status">{message}</p>
          {total !== undefined && (
            <strong>Total a cobrar · {money(total)}</strong>
          )}
        </>
      )}
    </fieldset>
  );
}
