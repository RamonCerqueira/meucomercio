import { useState, useEffect } from "react";
import { CertificateSettings } from "./issuance";
type Item = {
  number: string;
  name: string;
  sku: string;
  barcode: string;
  unit: string;
  q: number;
  value: number;
};
type Product = {
  id: number;
  sku: string;
  name: string;
  barcode: string;
  unit: string;
};
export function Fiscal({
  identity,
  products,
  config = false,
  refresh,
}: {
  identity: string;
  products: Product[];
  config?: boolean;
  refresh: () => void;
}) {
  const [cfg, setCfg] = useState<Record<string, string>>({}),
    [ready, enable] = useState(false),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    [xml, file] = useState(""),
    [note, preview] = useState<{
      supplier: string;
      key: string;
      items: Item[];
    }>(),
    [links, map] = useState<Record<string, { sku: string; q: string }>>({});
  async function request(body?: unknown) {
    const r = await fetch("/api/fiscal", {
      method: body ? "POST" : "GET",
      cache: "no-store",
      headers: { "x-identity": identity, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok)
      throw Error(
        (await r.json().catch(() => ({}))).message ||
          "Falha ao acessar dados fiscais.",
      );
    return r.json();
  }
  useEffect(() => {
    if (config)
      request()
        .then((v) => {
          setCfg(v);
          enable(true);
        })
        .catch((e) => tell(e.message));
  }, [identity, config]);
  async function act(fn: () => Promise<void>) {
    lock(true);
    tell("");
    try {
      await fn();
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <h3>{config ? "Cadastro fiscal da loja" : "Entrada por XML de NF-e"}</h3>
      {config ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              await request({ action: "settings", config: cfg });
              tell("Cadastro fiscal salvo.");
            });
          }}
        >
          <div className="pair">
            {Object.entries({
              cnpj: "CNPJ (14 dígitos)",
              name: "Razão social",
              uf: "UF",
              ie: "Inscrição estadual",
              crt: "Código de regime tributário (1 a 4)",
              xLgr: "Logradouro",
              nro: "Número",
              xBairro: "Bairro",
              cMun: "Código IBGE do município",
              xMun: "Município",
              CEP: "CEP (8 dígitos)",
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                {k === "crt" ? (
                  <select
                    required
                    value={cfg.crt || ""}
                    onChange={(e) => setCfg({ ...cfg, crt: e.target.value })}
                  >
                    <option value="">Escolha o regime</option>
                    <option value="1">Simples Nacional</option>
                    <option value="2">
                      Simples Nacional com excesso de sublimite
                    </option>
                    <option value="3">Regime normal</option>
                    <option value="4">MEI</option>
                  </select>
                ) : (
                  <input
                    readOnly={k === "cnpj"}
                    required
                    value={cfg[k] || ""}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        [k]:
                          k === "uf"
                            ? e.target.value.toUpperCase()
                            : e.target.value,
                      })
                    }
                  />
                )}
              </label>
            ))}
          </div>
          <button disabled={busy || !ready}>Salvar cadastro fiscal</button>
        </form>
      ) : (
        <>
          <label>
            XML com protocolo de autorização
            <input
              type="file"
              accept=".xml,application/xml,text/xml"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                preview(undefined);
                if (!f) return;
                void act(async () => {
                  if (f.size > 2000000) throw Error("Limite de 2 MB.");
                  const text = await f.text();
                  const n = await request({ action: "preview", xml: text });
                  file(text);
                  preview(n);
                  map(
                    Object.fromEntries(
                      n.items.map((i: Item) => {
                        const p = products.find(
                          (p) => p.barcode && p.barcode === i.barcode,
                        );
                        return [
                          i.number,
                          {
                            sku: p?.sku || "",
                            q:
                              p && p.unit !== i.unit
                                ? ""
                                : Number.isInteger(i.q)
                                  ? String(i.q)
                                  : "",
                          },
                        ];
                      }),
                    ),
                  );
                });
              }}
            />
          </label>
          {note && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  const mapped = note.items.map((i) => {
                    const l = links[i.number],
                      p = products.find((p) => p.sku === l.sku);
                    if (!p)
                      throw Error("Selecione o produto do item " + i.number);
                    return {
                      number: i.number,
                      id: p.id,
                      quantity: Number(l.q),
                    };
                  });
                  await request({ action: "import", xml, links: mapped });
                  preview(undefined);
                  tell("NF-e registrada e estoque atualizado.");
                  refresh();
                });
              }}
            >
              <p>
                {note.supplier} · {note.key}
              </p>
              <datalist id="fiscal-products">
                {products.map((p) => (
                  <option key={p.id} value={p.sku}>
                    {p.name} · {p.unit}
                  </option>
                ))}
              </datalist>
              {note.items.map((i) => (
                <fieldset key={i.number}>
                  <legend>
                    {i.number} · {i.name} · {i.q} {i.unit}
                  </legend>
                  <div className="pair">
                    <label>
                      Produto no estoque
                      <input
                        list="fiscal-products"
                        required
                        placeholder="Código ou nome"
                        value={links[i.number].sku}
                        onChange={(e) =>
                          map({
                            ...links,
                            [i.number]: { sku: e.target.value, q: "" },
                          })
                        }
                      />
                    </label>
                    <label>
                      Quantidade na unidade do estoque
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={links[i.number].q}
                        onChange={(e) =>
                          map({
                            ...links,
                            [i.number]: {
                              ...links[i.number],
                              q: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                </fieldset>
              ))}
              <button disabled={busy}>Confirmar entrada no estoque</button>
            </form>
          )}
        </>
      )}
      {config && <CertificateSettings identity={identity} />}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
