import { useState, useEffect } from "react";
async function fiscalRequest(identity: string, body: unknown) {
  const r = await fetch("/api/fiscal", {
    method: "POST",
    headers: { "x-identity": identity, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.message || "Falha na operação fiscal.");
  return data;
}
export function CertificateSettings({ identity }: { identity: string }) {
  const [current, currentEnv] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fiscalRequest(identity, { action: "environment" })
      .then((v) => {
        if (live) currentEnv(v.environment);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [identity]);
  const [busy, lock] = useState(false),
    [message, tell] = useState("");
  return (
    <details className="stock-tool">
      <summary>Certificado A1 e ambiente SEFAZ</summary>
      <p>
        {current
          ? "A1 cadastrado · " + (current === "1" ? "Produção" : "Homologação")
          : "Carregue o certificado digital e informe a senha do arquivo."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form),
            file = f.get("pfx") as File;
          lock(true);
          try {
            if (file.size > 550000) throw Error("Certificado acima de 550 KB.");
            const bytes = new Uint8Array(await file.arrayBuffer());
            let binary = "";
            for (const b of bytes) binary += String.fromCharCode(b);
            await fiscalRequest(identity, {
              action: "credential",
              vault: {
                environment: f.get("environment"),
                csc: f.get("csc"),
                cscId: f.get("cscId"),
                password: f.get("password"),
                pfx: btoa(binary),
              },
            });
            tell("Certificado conferido e credenciais salvas.");
            currentEnv(String(f.get("environment")));
            form.reset();
          } catch (error) {
            tell((error as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <label>
          Ambiente de emissão
          <select name="environment" defaultValue="2">
            <option value="2">Homologação (teste)</option>
            <option value="1">Produção (valor fiscal)</option>
          </select>
        </label>
        <label>
          Certificado da empresa
          <input required name="pfx" type="file" accept=".pfx,.p12" />
        </label>
        <label>
          Senha do A1
          <input
            required
            name="password"
            type="password"
            autoComplete="new-password"
          />
        </label>
        <label>
          Identificador do CSC da NFC-e
          <input name="cscId" />
        </label>
        <label>
          CSC do ambiente escolhido
          <input name="csc" type="password" autoComplete="off" />
        </label>
        <button disabled={busy}>Salvar certificado e ambiente</button>
      </form>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          lock(true);
          try {
            await fiscalRequest(identity, {
              action: "sequence",
              model: Number(f.get("model")),
              series: Number(f.get("series")),
              next: Number(f.get("next")),
            });
            tell("Série e numeração salvas para este ambiente.");
          } catch (err) {
            tell((err as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        <h4>Emissão a partir da venda</h4>
        <p>
          Configure uma série exclusiva deste sistema para cada modelo e
          ambiente. As regras fiscais serão lidas do cadastro dos produtos.
        </p>
        <label>
          Documento
          <select name="model">
            <option value="65">NFC-e</option>
            <option value="55">NF-e</option>
          </select>
        </label>
        <label>
          Série
          <input required name="series" type="number" min="1" max="999" />
        </label>
        <label>
          Próximo número da série
          <input type="number" name="next" min="1" max="999999999" required />
        </label>
        <button disabled={busy}>Salvar série e sequência</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
export function Issue({
  identity,
  sale,
  admin,
  initialModel = 65,
}: {
  identity: string;
  sale: number;
  admin: boolean;
  initialModel?: 55 | 65;
}) {
  const [model, select] = useState<number>(initialModel),
    [xml, load] = useState(""),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    [result, set] = useState<{ xml: string; protocol: string }>();
  const [environment, env] = useState("");
  useEffect(() => {
    let active = true;
    fiscalRequest(identity, { action: "environment" })
      .then((v) => {
        if (active) {
          env(v.environment || "");
          if (!v.environment)
            tell("Cadastre o certificado A1 da loja para emitir.");
        }
      })
      .catch((e) => {
        if (active) tell(e.message);
      });
    return () => {
      active = false;
    };
  }, [identity]);
  const [destination, edit] = useState<Record<string, string>>({});
  async function submit(action: string) {
    lock(true);
    tell("");
    try {
      const { cnpj, name, ie = "", ...address } = destination;
      const r = await fiscalRequest(identity, {
        action,
        model,
        sale,
        xml,
        recipient: { cnpj, name, ie, address },
      });
      tell("SEFAZ " + r.code + " · " + r.reason);
      if (r.authorized) set(r);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="stock-tool">
      <summary>Documento fiscal da venda #{sale}</summary>
      {environment && (
        <p>
          {environment === "1"
            ? "Produção · documento com valor fiscal"
            : "Homologação · documento de teste"}
        </p>
      )}
      <label>
        Modelo
        <select value={model} onChange={(e) => select(Number(e.target.value))}>
          <option value={65}>NFC-e (65)</option>
          {admin && <option value={55}>NF-e de saída (55)</option>}
        </select>
      </label>
      {model === 55 && !xml && (
        <fieldset>
          <legend>Destinatário da NF-e</legend>
          {Object.entries({
            cnpj: "CNPJ",
            name: "Razão social",
            ie: "IE, se contribuinte",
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
                value={destination[k] || ""}
                onChange={(e) => edit({ ...destination, [k]: e.target.value })}
              />
            </label>
          ))}
        </fieldset>
      )}
      {admin && (
        <details>
          <summary>Usar XML específico desta venda</summary>
          <input
            aria-label="XML de saída"
            type="file"
            accept=".xml"
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              load("");
              if (f && f.size <= 1500000) load(await f.text());
              else tell("Selecione um XML de até 1,5 MB.");
            }}
          />
        </details>
      )}
      <div className="actions">
        <button
          type="button"
          disabled={busy || !!result || !environment}
          onClick={() => {
            if (
              confirm(
                "Assinar e transmitir o documento da venda no ambiente configurado para esta loja?",
              )
            )
              void submit("issue");
          }}
        >
          Assinar e transmitir
        </button>
        <button
          type="button"
          className="ghost"
          disabled={busy}
          onClick={() => void submit("status")}
        >
          Consultar emissão
        </button>
      </div>
      <p role="status">{message}</p>
      {result && (
        <button
          type="button"
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([result.xml], { type: "application/xml" }),
            );
            const a = document.createElement("a");
            a.href = url;
            a.download = result.protocol + ".xml";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          Baixar XML autorizado
        </button>
      )}
    </details>
  );
}
