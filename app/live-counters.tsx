import { useEffect, useState } from "react";
import { money } from "./visual";
type Counter = {
  id: number;
  name: string;
  operator: string;
  opened: string;
  total: string;
};
export function LiveCounters({ identity }: { identity: string }) {
  const [rows, setRows] = useState<Counter[]>([]);
  const [updated, setUpdated] = useState(""),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch("/api/counters", {
          headers: { "x-identity": identity },
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if (!response.ok) throw Error();
        const snapshot = await response.json();
        if (controller.signal.aborted) return;
        setRows(snapshot);
        setUpdated(new Date().toLocaleTimeString("pt-BR"));
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [identity]);
  return (
    <section>
      <h3>Caixas abertos</h3>
      <small>
        {failed
          ? "Atualização interrompida. Tentando novamente."
          : updated
            ? "Atualização automática a cada 5 segundos"
            : "Consultando terminais…"}{" "}
        {updated && " · Última consulta " + updated}
      </small>
      {updated && !rows.length && <p>Nenhum terminal com turno aberto.</p>}
      {rows.map((row) => (
        <div className="station-row" key={row.id}>
          <div>
            <strong>{row.name}</strong>
            <small>
              {row.operator} · Aberto em{" "}
              {new Date(row.opened).toLocaleString("pt-BR")}
            </small>
          </div>
          <div>
            <strong>{money(Number(row.total))}</strong>
            <small>Vendas líquidas no turno</small>
          </div>
        </div>
      ))}
    </section>
  );
}
