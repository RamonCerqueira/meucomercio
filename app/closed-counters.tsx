import { useMemo, useState } from "react";
import { money } from "./visual";
type Event = {
  id: number;
  kind: string;
  terminal: number | null;
  operator: number | null;
  label: string;
  created: string;
  payments: Record<string, number>;
};
type Named = { id: number; name: string };
type Shift = { opened: string; payments: Record<string, number> };
function summarize(entries: Event[]) {
  const shifts = new Map<string, Shift>();
  let individual = false,
    period = 0;
  const result = [];
  for (const event of [...entries].sort((a, b) => a.id - b.id)) {
    if (event.kind === "Turnos") {
      individual = event.label === "Por operador";
      period = event.id;
      continue;
    }
    const key = event.terminal
      ? "t" + event.terminal
      : "p" + period + "/" + (individual ? event.operator : 0);
    const shift = shifts.get(key) ?? {
      opened: "",
      payments: {} as Record<string, number>,
    };
    shifts.set(key, shift);
    if (event.kind === "Abertura") shift.opened = event.created;
    if (event.kind === "Venda" || event.kind === "Estorno") {
      for (const [method, amount] of Object.entries(event.payments))
        shift.payments[method] = (shift.payments[method] ?? 0) + amount;
    }
    if (event.kind === "Fechamento") {
      const match =
        /Contado R\$ (-?\d+\.\d{2}) • Diferença R\$ (-?\d+\.\d{2})/.exec(
          event.label,
        );
      result.push({
        event,
        ...shift,
        individual,
        counted: match ? Math.round(Number(match[1]) * 100) : null,
        difference: match ? Math.round(Number(match[2]) * 100) : null,
      });
      shifts.delete(key);
    }
  }
  return result.reverse();
}
const zone = "America/Sao_Paulo";
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const date = (s: string) =>
  new Date(s).toLocaleString("pt-BR", { timeZone: zone });
export function ClosedCounters({
  entries,
  terminals,
  users,
  refresh,
  busy,
}: {
  entries: Event[];
  terminals: Named[];
  users: Named[];
  refresh: () => void;
  busy: boolean;
}) {
  const shifts = useMemo(() => summarize(entries), [entries]);
  const [start, from] = useState(""),
    [end, to] = useState(""),
    [device, terminal] = useState(""),
    [person, operator] = useState(""),
    [limit, more] = useState(25);
  const invalid = !!start && !!end && start > end;
  const filtered = shifts.filter(({ event }) => {
    const d = day.format(new Date(event.created));
    return (
      (!device || String(event.terminal ?? 0) === device) &&
      (!person || String(event.operator) === person) &&
      (!start || d >= start) &&
      (!end || d <= end)
    );
  });
  return (
    <section>
      <div className="station-row">
        <h3>Histórico dos caixas fechados</h3>
        <button className="ghost" disabled={busy} onClick={refresh}>
          Atualizar histórico
        </button>
      </div>
      <div className="stock-controls">
        <label>
          Fechado de
          <input
            type="date"
            value={start}
            max={end || undefined}
            onChange={(e) => from(e.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={end}
            min={start || undefined}
            onChange={(e) => to(e.target.value)}
          />
        </label>
        <label>
          Terminal
          <select value={device} onChange={(e) => terminal(e.target.value)}>
            <option value="">Todos</option>
            <option value="0">Sem terminal dedicado</option>
            {terminals.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Operador do fechamento
          <select value={person} onChange={(e) => operator(e.target.value)}>
            <option value="">Todos</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {invalid ? (
        <p role="alert">Confira o intervalo de datas.</p>
      ) : (
        <>
          <small>{filtered.length} fechamento(s) · Horário de Brasília</small>
          {filtered
            .slice(0, limit)
            .map(
              ({
                event,
                opened,
                payments,
                counted,
                difference,
                individual,
              }) => (
                <details key={event.id} className="stock-tool">
                  <summary>
                    {terminals.find((t) => t.id === event.terminal)?.name ||
                      (individual
                        ? "Caixa por operador"
                        : "Caixa compartilhado")}{" "}
                    · {date(event.created)} ·{" "}
                    {users.find((u) => u.id === event.operator)?.name ||
                      "Operador não registrado"}{" "}
                    ·{" "}
                    {difference === null
                      ? "Diferença indisponível"
                      : difference === 0
                        ? "Conferido"
                        : (difference < 0 ? "Falta " : "Sobra ") +
                          money(Math.abs(difference))}
                  </summary>
                  {opened && <p>Abertura em {date(opened)}</p>}
                  <h4>Vendas líquidas por forma de pagamento</h4>
                  {Object.entries(payments).map(([method, amount]) => (
                    <div className="station-row" key={method}>
                      <span>{method}</span>
                      <b>{money(amount)}</b>
                    </div>
                  ))}
                  <p>
                    Total vendido ·{" "}
                    {money(Object.values(payments).reduce((a, b) => a + b, 0))}
                  </p>
                  {counted !== null && difference !== null && (
                    <p>
                      Dinheiro esperado · {money(counted - difference)}
                      <br />
                      Dinheiro contado · {money(counted)}
                    </p>
                  )}
                </details>
              ),
            )}
          {filtered.length > limit && (
            <button className="ghost" onClick={() => more(limit + 25)}>
              Mostrar mais fechamentos
            </button>
          )}
        </>
      )}
    </section>
  );
}
