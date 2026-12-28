import { useState } from "react";
import type { Product } from "@prisma/client";
import { catalog, folded, keyOf, lists, type ListKey } from "../api/catalog";
import { money } from "./visual";

const fields = Object.keys(lists) as ListKey[];
type Line = {
  name: string;
  id: number;
  cost: number;
  q: number;
  delta?: number;
  sku?: string;
  unit?: string;
  location?: string;
  category?: string;
};
type Props = {
  products: Product[];
  entries: {
    id: number;
    label: string;
    kind: string;
    created: string;
    operator: number | null;
    items: Line[];
  }[];
  busy: boolean;
  run: (body: unknown, path: string, done: () => void) => void;
};
export function ManageLists({ products, entries, busy, run }: Props) {
  const [field, pick] = useState<ListKey>("category"),
    [query, search] = useState(""),
    [original, edit] = useState(""),
    [name, rename] = useState("");
  const state = catalog(
    field,
    entries,
    products.map((p) => p[field]),
  );
  const links = new Map<string, number>();
  for (const p of products) {
    const key = keyOf(field, p[field]);
    links.set(key, (links.get(key) || 0) + 1);
  }
  return (
    <details className="stock-tool">
      <summary>Gerenciar categorias, unidades e localizações</summary>
      <div className="stock-controls">
        <select
          aria-label="Lista"
          value={field}
          onChange={(e) => {
            pick(e.target.value as ListKey);
            edit("");
            search("");
          }}
        >
          {fields.map((k) => (
            <option key={k} value={k}>
              {lists[k]}
            </option>
          ))}
        </select>
        <input
          type="search"
          placeholder="Pesquisar na lista"
          aria-label="Pesquisar na lista"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <p>
        Renomear atualiza os produtos vinculados. Para inativar, primeiro troque
        a opção nesses produtos.
      </p>
      {[state.active, state.inactive].map((map, i) => (
        <div key={i}>
          <h4>
            {i ? "Inativas" : "Ativas"} · {map.size}
          </h4>
          {[...map]
            .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
            .filter(([, v]) => folded(v).includes(folded(query)))
            .map(([key, v]) => {
              const count = links.get(key) || 0;
              const submit = (op: string) => {
                if (
                  window.confirm(
                    op +
                      " " +
                      v +
                      (op === "Editar"
                        ? " para " + name + " em " + count + " produto(s)"
                        : "") +
                      "?",
                  )
                )
                  run(
                    {
                      kind: "Lista",
                      field,
                      original: v,
                      op,
                      label: op === "Editar" ? name : undefined,
                    },
                    "store",
                    () => {
                      edit("");
                      search("");
                    },
                  );
              };
              return (
                <div className="stock-line" key={key}>
                  <div>
                    <strong>{v}</strong>
                    <small>{count} produto(s) vinculado(s)</small>
                  </div>
                  {original === v ? (
                    <>
                      <input
                        aria-label="Novo nome"
                        value={name}
                        maxLength={120}
                        onChange={(e) => rename(e.target.value)}
                      />
                      <button
                        disabled={busy || !name.trim() || name.trim() === v}
                        onClick={() => submit("Editar")}
                      >
                        Salvar nome
                      </button>
                      <button className="ghost" onClick={() => edit("")}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      {!i && (
                        <button
                          className="ghost"
                          onClick={() => {
                            edit(v);
                            rename(v);
                          }}
                        >
                          Editar
                        </button>
                      )}
                      <button
                        className="ghost"
                        disabled={busy || (!i && !!count)}
                        onClick={() => submit(i ? "Reativar" : "Inativar")}
                      >
                        {i ? "Reativar" : "Inativar"}
                      </button>
                    </>
                  )}
                </div>
              );
            })}
        </div>
      ))}
    </details>
  );
}
function Metrics({ lines }: { lines: Line[] }) {
  const diff = lines.filter((l) => l.delta),
    loss = diff.filter((l) => l.delta! < 0),
    value = (rows: Line[]) =>
      money(rows.reduce((n, l) => n + l.cost * l.delta!, 0));
  return (
    <div className="stock-metrics">
      <b>{lines.length} conferidos</b>
      <b>{diff.length} divergentes</b>
      <b>
        {((1 - diff.length / lines.length) * 100).toLocaleString("pt-BR", {
          maximumFractionDigits: 1,
        })}
        % de acurácia
      </b>
      <span>Faltas {value(loss)}</span>
      <span>Sobras {value(diff.filter((l) => l.delta! > 0))}</span>
      <strong>Saldo a custo {value(diff)}</strong>
    </div>
  );
}
function Detail({ line: l }: { line: Line }) {
  return (
    <div>
      <strong>
        {l.name} · {l.sku}
      </strong>
      <small>
        {l.category || "Sem categoria"} / {l.location || "Sem localização"} ·{" "}
        {l.unit}
      </small>
      <small>
        Esperado {l.q - l.delta!} → contado {l.q} · diferença{" "}
        {l.delta! > 0 ? "+" : ""}
        {l.delta} · {money(l.cost * l.delta!)}
      </small>
    </div>
  );
}
export function Counting({
  products,
  entries,
  users,
  busy,
  run,
}: Props & { users: { id: number; name: string }[] }) {
  const [draft, set] = useState<Record<number, { p: Product; value: string }>>(
      {},
    ),
    [filters, filter] = useState({ category: "", location: "", unit: "" }),
    [query, search] = useState(""),
    [review, check] = useState(false),
    [label, title] = useState(""),
    [limit, more] = useState(40);
  const matches = products.filter(
    (p) =>
      fields.every(
        (k) => !filters[k] || filters[k] === (keyOf(k, p[k]) || "-"),
      ) && folded([p.name, p.sku, p.barcode].join(" ")).includes(folded(query)),
  );
  const rows = Object.values(draft),
    lines = rows.map(({ p, value }) => ({
      ...p,
      q: Number(value),
      delta: Number(value) - p.stock,
    }));
  const reset = () => {
    set({});
    title("");
    check(false);
    search("");
    filter({ category: "", location: "", unit: "" });
  };
  const history = entries.filter((e) => e.kind === "Contagem");
  return (
    <details className="stock-tool">
      <summary>
        Contagem de estoque
        {rows.length ? " · " + rows.length + " em andamento" : ""}
      </summary>
      <p>
        Conte até 200 produtos por lote. Deixe em branco os não conferidos. Zero
        indica falta total. O rascunho é descartado ao sair da aba Estoque.
      </p>
      {!review && (
        <>
          <div className="stock-controls">
            {fields.map((k) => (
              <label key={k}>
                {lists[k]}
                <select
                  value={filters[k]}
                  onChange={(e) => filter({ ...filters, [k]: e.target.value })}
                >
                  <option value="">Todas</option>
                  {k !== "unit" && (
                    <option value="-">Sem {lists[k].toLowerCase()}</option>
                  )}
                  {[
                    ...catalog(
                      k,
                      entries,
                      products.map((p) => p[k]),
                    ).active,
                  ].map(([key, v]) => (
                    <option value={key} key={key}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <input
            type="search"
            aria-label="Localizar para contagem"
            placeholder="Produto, código ou barras"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <p>
            {matches.length} produtos no filtro · {rows.length} conferidos no
            lote
          </p>
          <div className="stock-scroll">
            {matches.slice(0, limit).map((p) => (
              <div key={p.id} className="stock-line">
                <div>
                  <strong>
                    {p.name} · {p.sku}
                  </strong>
                  <small>
                    {p.location || "Sem localização"} ·{" "}
                    {p.category || "Sem categoria"} · {p.unit}
                  </small>
                </div>
                <input
                  aria-label={"Contado " + p.sku}
                  disabled={busy || (!draft[p.id] && rows.length >= 200)}
                  inputMode="numeric"
                  placeholder="Contado"
                  value={draft[p.id]?.value ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (!/^\d{0,8}$/.test(value)) return;
                    const next = { ...draft };
                    if (!value) delete next[p.id];
                    else next[p.id] = { p: draft[p.id]?.p || p, value };
                    set(next);
                  }}
                />
              </div>
            ))}
            {matches.length > limit && (
              <button className="ghost" onClick={() => more(limit + 40)}>
                Mostrar mais
              </button>
            )}
          </div>
        </>
      )}
      {review && (
        <>
          <Metrics lines={lines} />
          <div className="stock-scroll">
            {lines.map((l) => (
              <div key={l.id} className="stock-line">
                <Detail line={l} />
              </div>
            ))}
          </div>
          <label>
            Identificação da contagem
            <input
              maxLength={120}
              placeholder="Ex. Conferência do corredor A"
              value={label}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <p>
            A confirmação ajusta somente os produtos acima, inclusive os de
            outros filtros.
          </p>
        </>
      )}
      <div className="stock-controls">
        <button
          className={review ? "ghost" : ""}
          disabled={busy || !rows.length}
          onClick={() => check(!review)}
        >
          {review ? "Voltar à contagem" : "Revisar contagem"}
        </button>
        {review && (
          <button
            disabled={busy || !label.trim()}
            onClick={() => {
              if (
                confirm(
                  "Registrar a contagem de " +
                    lines.length +
                    " produtos e aplicar as diferenças ao estoque?",
                )
              )
                run(
                  {
                    kind: "Contagem",
                    label,
                    lines: lines.map(
                      ({
                        id,
                        q,
                        stock,
                        category,
                        unit,
                        location,
                        sku,
                        cost,
                      }) => ({
                        id,
                        q,
                        expected: stock,
                        category,
                        unit,
                        location,
                        sku,
                        cost,
                      }),
                    ),
                  },
                  "store",
                  reset,
                );
            }}
          >
            Confirmar e ajustar estoque
          </button>
        )}
        {!!rows.length && (
          <button
            disabled={busy}
            className="ghost"
            onClick={() => {
              if (confirm("Descartar a contagem em andamento?")) reset();
            }}
          >
            Descartar
          </button>
        )}
      </div>
      <h4>Histórico de contagens · {history.length}</h4>
      {history.map((h) => (
        <details key={h.id}>
          <summary>
            {new Date(h.created).toLocaleString("pt-BR")} · {h.label} ·{" "}
            {users.find((u) => u.id === h.operator)?.name ||
              "Operador " + h.operator}
          </summary>
          <Metrics lines={h.items} />
          {h.items.map((l) => (
            <div className="stock-line" key={l.id}>
              <Detail line={l} />
            </div>
          ))}
        </details>
      ))}
    </details>
  );
}
