import { useEffect, useState } from "react";
import {
  Maximize,
  Minimize,
  Monitor,
  LockKeyhole,
  ArrowLeftRight,
} from "lucide-react";
import { money } from "./visual";
export type Station = {
  id: number;
  name: string;
  current?: boolean;
  dedicated?: boolean;
};
export type TerminalData = {
  registered?: boolean;
  terminal?: Station;
  terminals?: Station[];
  managers?: Station[];
  sales?: {
    id: number;
    kind: string;
    reference: number | null;
    amount: number;
    created: string;
  }[];
};
type Controls = { run: (body: unknown, path: string) => void; busy: boolean };
export function Devices({
  stations,
  run,
  busy,
}: Controls & { stations: Station[] }) {
  const current = stations.find((t) => t.current);
  return (
    <section className="devices">
      <h3>
        <Monitor size={20} /> Terminais da loja
      </h3>
      <p>
        Cadastre cada navegador ou aplicativo no próprio aparelho. Em modo
        dedicado, todos entram somente no PDV. Em modo normal, vale o perfil de
        cada usuário.
      </p>
      {!current && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (confirm("Cadastrar este terminal e entrar novamente?"))
              run(
                {
                  action: "register",
                  name: f.get("station"),
                  dedicated: f.has("dedicated"),
                },
                "terminal",
              );
          }}
        >
          <label>
            Nome deste terminal
            <input
              name="station"
              maxLength={48}
              required
              minLength={2}
              placeholder="Caixa 01"
            />
          </label>
          <label className="flex">
            <input type="checkbox" name="dedicated" defaultChecked /> Somente
            PDV
          </label>
          <button disabled={busy}>Cadastrar este terminal</button>
        </form>
      )}
      {stations.map((t) => (
        <div className="station-row" key={t.id}>
          <div>
            <b>
              {t.name}
              {t.current ? " · Este aparelho" : ""}
            </b>
            <small>{t.dedicated ? "Somente PDV" : "Perfil do usuário"}</small>
          </div>
          <button
            disabled={busy}
            className="ghost"
            onClick={() => {
              if (
                confirm(
                  (t.dedicated
                    ? "Restaurar acesso por perfil em "
                    : "Restringir ao PDV em ") +
                    t.name +
                    "? Isso encerrará a sessão do terminal.",
                )
              )
                run(
                  { action: "mode", id: t.id, dedicated: !t.dedicated },
                  "terminal",
                );
            }}
          >
            {t.dedicated ? "Usar perfil do usuário" : "Somente PDV"}
          </button>
        </div>
      ))}
      <small>
        O vínculo depende dos cookies deste navegador ou app. Limpar os dados
        remove o vínculo local. Use também o perfil Somente PDV para operadores
        de caixa.
      </small>
    </section>
  );
}
export function Approval({ managers }: { managers: Station[] }) {
  return (
    <fieldset>
      <legend>Autorização da gerência</legend>
      <label>
        Administrador
        <select required name="manager">
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Senha do administrador
        <input
          required
          name="authorization"
          type="password"
          minLength={8}
          autoComplete="off"
        />
      </label>
    </fieldset>
  );
}
export function Counter({
  data,
  busy,
  onSwitch,
  onCancel,
  onRelease,
  onExit,
  cart,
}: {
  data: TerminalData;
  busy: boolean;
  cart: boolean;
  onSwitch: () => void;
  onCancel: (id: number, amount: number) => void;
  onRelease: () => void;
  onExit: () => void;
}) {
  const [full, screen] = useState(false),
    [hint, warn] = useState("");
  useEffect(() => {
    function change() {
      screen(!!document.fullscreenElement);
    }
    change();
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  const sales = data.sales || [],
    cancelled = new Set(sales.map((s) => s.reference));
  return (
    <section className="counter">
      <div className="station-row">
        <b>
          <Monitor size={19} /> {data.terminal?.name}
        </b>
        <button
          className="ghost"
          disabled={busy}
          onClick={() => {
            if (
              !cart ||
              confirm("Trocar de operador e limpar o carrinho atual?")
            )
              onSwitch();
          }}
        >
          <ArrowLeftRight size={17} /> Trocar operador
        </button>
        <button
          className="ghost"
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await document.documentElement.requestFullscreen();
            } catch {
              warn(
                "Use o modo de tela cheia do dispositivo ou F11 no computador.",
              );
            }
          }}
        >
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
          {full ? "Sair da tela cheia" : "Tela cheia"}
        </button>
        <button disabled={busy} className="ghost" onClick={onRelease}>
          <LockKeyhole size={16} /> Gerência
        </button>
        <button
          disabled={busy}
          className="ghost"
          onClick={() => {
            if (!cart || confirm("Sair da loja e limpar o carrinho?")) onExit();
          }}
        >
          Sair da loja
        </button>
      </div>
      {hint && <small>{hint}</small>}
      <small>
        Bloqueio após 5 minutos sem uso. Feche o caixa antes de passar o turno.
      </small>
      {!!sales.length && (
        <details>
          <summary>Vendas deste turno</summary>
          {sales
            .filter((s) => s.kind === "Venda")
            .map((s) => (
              <div className="station-row" key={s.id}>
                <span>
                  #{s.id} · {new Date(s.created).toLocaleTimeString("pt-BR")} ·{" "}
                  {money(s.amount)}
                </span>
                {cancelled.has(s.id) ? (
                  <small>Estornada</small>
                ) : (
                  <button
                    type="button"
                    className="ghost"
                    disabled={busy}
                    onClick={() => onCancel(s.id, s.amount)}
                  >
                    Estornar com autorização
                  </button>
                )}
              </div>
            ))}
        </details>
      )}
    </section>
  );
}
export function useTerminalLock(
  enabled: boolean,
  identity: string,
  onLock: () => void,
  registered: boolean,
) {
  useEffect(() => {
    if (!registered || enabled) return;
    let live = true;
    const timer = setInterval(() => {
      fetch("/api/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-identity": identity },
        body: "{}",
      })
        .then((r) => {
          if (live && r.status === 401) window.location.reload();
        })
        .catch(() => {});
    }, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [identity, registered, enabled]);
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now(),
      reported = 0,
      stopped = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      onLock();
    }
    function activity() {
      if (Date.now() - last >= 300000) stop();
      else last = Date.now();
    }
    function check() {
      if (stopped) return;
      if (Date.now() - last >= 300000) return stop();
      const active = last > reported;
      fetch("/api/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-identity": identity },
        body: JSON.stringify({ active }),
      })
        .then((r) => {
          if (r.status === 401 && !stopped) window.location.reload();
          if (r.ok && active) reported = last;
        })
        .catch(() => {});
    }
    function resume() {
      if (document.visibilityState === "visible") check();
    }
    const events = ["keydown", "pointerdown", "touchstart", "wheel"];
    for (const event of events) window.addEventListener(event, activity, true);
    const timer = setInterval(check, 15000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      for (const event of events)
        window.removeEventListener(event, activity, true);
    };
  }, [enabled, identity, onLock]);
}
