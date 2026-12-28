import { useEffect, useMemo, useRef, useState } from "react";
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
type CountProduct = Pick<
  Product,
  "id" | "sku" | "stock" | "unit" | "category" | "location" | "cost" | "name"
>;
type CountLine = { p: CountProduct; value: string };
type SavedRow = Omit<CountProduct, "stock"> & {
  expected: number;
  q: number | null;
};
function useDraft(identity: string, active: boolean) {
  const [draft, set] = useState<Record<number, CountLine>>({}),
    [label, title] = useState(""),
    [status, show] = useState("loading"),
    [attempt, retry] = useState(0);
  const state = useRef({
    base: null as string | null,
    changes: new Map<number, SavedRow>(),
    pending: "",
    dirty: false,
    clear: false,
    label: "",
    sending: false,
  }).current;
  const headers = {
    "x-identity": identity,
    "content-type": "application/json",
  };
  useEffect(() => {
    if (!active || state.sending || state.dirty || state.pending) return;
    let live = true;
    show("loading");
    fetch("/api/stock-draft", {
      headers: { "x-identity": identity },
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const saved = await r.json();
        if (!live) return;
        const next: Record<number, CountLine> = {};
        for (const { q, expected, ...p } of saved.lines)
          next[p.id] = { p: { ...p, stock: expected }, value: String(q) };
        state.base = saved.version;
        state.label = saved.label;
        title(saved.label);
        set(next);
        show("saved");
      })
      .catch(() => {
        if (live) show("unavailable");
      });
    return () => {
      live = false;
    };
  }, [active, identity, attempt, state]);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (state.dirty || state.pending) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);
  async function flush() {
    if (state.sending) return;
    state.sending = true;
    show("saving");
    try {
      while (state.pending || state.dirty) {
        if (!state.pending) {
          const changes = Array.from(state.changes.values()).slice(0, 12);
          for (const c of changes) state.changes.delete(c.id);
          state.pending = JSON.stringify({
            version: crypto.randomUUID(),
            base: state.base,
            changes,
            label: state.label,
            clear: state.clear,
          });
          state.clear = false;
          state.dirty = !!state.changes.size;
        }
        const r = await fetch("/api/stock-draft", {
          method: "POST",
          headers,
          body: state.pending,
          keepalive: true,
        });
        if (r.status === 409) {
          show("conflict");
          return;
        }
        if (!r.ok) throw Error();
        state.base = (await r.json()).version;
        state.pending = "";
      }
      show("saved");
    } catch {
      show("error");
    } finally {
      state.sending = false;
    }
  }
  function update(p: CountProduct, value: string) {
    const {
      id,
      name,
      sku,
      stock: expected,
      category,
      unit,
      location,
      cost,
    } = p;
    state.changes.set(id, {
      id,
      name,
      sku,
      expected,
      category,
      unit,
      location,
      cost,
      q: value === "" ? null : Number(value),
    });
    set((old) => {
      const next = { ...old };
      if (value === "") delete next[id];
      else next[id] = { p, value };
      return next;
    });
    state.dirty = true;
    void flush();
  }
  function rename(value: string) {
    state.label = value;
    title(value);
    state.dirty = true;
    void flush();
  }
  function clear(finished: boolean) {
    set({});
    title("");
    state.label = "";
    if (finished) {
      state.base = null;
      show("saved");
    } else {
      state.clear = true;
      state.dirty = true;
      void flush();
    }
  }
  return {
    draft,
    label,
    status,
    update,
    rename,
    clear,
    base: state.base,
    flush,
    reload: () => retry((n) => n + 1),
  };
}
function CountHistory({ items }: { items: Line[] }) {
  const [expanded, open] = useState(false),
    [limit, more] = useState(50);
  return (
    <details onToggle={(e) => open(e.currentTarget.open)}>
      <summary>Detalhar {items.length} produtos</summary>
      {expanded && (
        <>
          {items.slice(0, limit).map((l) => (
            <div className="stock-line" key={l.id}>
              <Detail line={l} />
            </div>
          ))}
          {limit < items.length && (
            <button className="ghost" onClick={() => more(limit + 50)}>
              Mostrar mais
            </button>
          )}
        </>
      )}
    </details>
  );
}
export function Counting({
  products,
  entries,
  users,
  busy,
  run,
  identity,
  active,
}: Props & {
  users: { id: number; name: string }[];
  identity: string;
  active: boolean;
}) {
  const { draft, label, status, update, rename, clear, base, flush, reload } =
    useDraft(identity, active);
  const [filters, filter] = useState({ category: "", location: "", unit: "" }),
    [query, search] = useState(""),
    [review, check] = useState(false),
    [limit, more] = useState(40),
    [feedback, notify] = useState(""),
    [reviewLimit, expand] = useState(60);
  const panel = useRef<HTMLDetailsElement>(null);
  const index = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const codes = useMemo(() => {
    const options = new Map<string, Product | null>();
    for (const p of products)
      for (const code of new Set([p.sku.trim(), p.barcode.trim()]))
        if (code) options.set(code, options.has(code) ? null : p);
    return options;
  }, [products]);
  const matches = useMemo(
    () =>
      products.filter(
        (p) =>
          fields.every(
            (k) => !filters[k] || filters[k] === (keyOf(k, p[k]) || "-"),
          ) &&
          folded([p.name, p.sku, p.barcode].join(" ")).includes(folded(query)),
      ),
    [products, filters, query],
  );
  if (!active) return null;
  const locked = busy || (status !== "saved" && status !== "saving");
  const rows = Object.values(draft);
  const lines = review
    ? rows.map(({ p, value }) => ({
        ...p,
        q: Number(value),
        delta: Number(value) - p.stock,
      }))
    : [];
  function changed(p: CountProduct) {
    const current = index.get(p.id);
    return (
      !current ||
      current.stock !== p.stock ||
      current.sku !== p.sku ||
      current.unit !== p.unit ||
      current.location !== p.location ||
      current.category !== p.category ||
      current.cost !== p.cost
    );
  }
  const stale = rows.filter((r) => changed(r.p));
  const reset = (finished: boolean) => {
    clear(finished);
    check(false);
    search("");
    notify("");
    filter({ category: "", location: "", unit: "" });
  };
  function scan(raw: string) {
    const code = raw.trim();
    if (!code || locked) return;
    const p = codes.get(code);
    if (!p) {
      notify(
        p === null
          ? "Código ambíguo. Confira o cadastro."
          : "Código não encontrado: " + code,
      );
      return;
    }
    if (
      fields.some((k) => filters[k] && filters[k] !== (keyOf(k, p[k]) || "-"))
    ) {
      notify(p.name + " está fora dos filtros. Nenhuma unidade somada.");
      return;
    }
    const old = draft[p.id];
    if (old && changed(old.p)) {
      notify("Reconte " + p.name + " antes de continuar.");
      return;
    }
    const q = Number(old?.value || 0) + 1;
    if (q > 99999999) {
      notify("Quantidade máxima por produto atingida.");
      return;
    }
    update(old?.p || p, String(q));
    notify(p.name + " · " + q + " " + p.unit + " contados");
  }
  const history = entries.filter((e) => e.kind === "Contagem");
  return (
    <details className="stock-tool" ref={panel}>
      <summary>
        Contagem de estoque
        {rows.length ? " · " + rows.length + " em andamento" : ""}
      </summary>
      <p>
        Uma contagem por administrador nesta loja. Aguarde a confirmação de
        salvamento antes de sair. Em branco ignora o item. Zero indica falta
        total.
      </p>
      <div className="stock-controls" role="status">
        {status === "saved"
          ? rows.length || label
            ? "Contagem salva na loja"
            : "Pronto para contar"
          : status === "loading"
            ? "Carregando contagem…"
            : status === "saving"
              ? "Salvando…"
              : status === "conflict"
                ? "Outra sessão alterou esta contagem. Anote as últimas alterações e recarregue."
                : status === "error"
                  ? "Não foi possível salvar. Não feche a página."
                  : "Não foi possível abrir a contagem."}
        {status === "error" && (
          <button onClick={() => void flush()}>Tentar salvar novamente</button>
        )}
        {status === "unavailable" && (
          <button onClick={reload}>Tentar carregar</button>
        )}
        {!!rows.length && (
          <button
            className="ghost"
            disabled={busy || status !== "saved"}
            onClick={() => {
              check(false);
              notify("");
              if (panel.current) panel.current.open = false;
            }}
          >
            Pausar contagem
          </button>
        )}
      </div>
      <label>
        Identificação da contagem
        <input
          disabled={locked}
          maxLength={120}
          placeholder="Ex. Conferência do corredor A"
          value={label}
          onChange={(e) => rename(e.target.value)}
        />
      </label>
      {!!stale.length && (
        <div className="stock-warning">
          <strong>Reconte os itens alterados antes de confirmar.</strong>
          {stale.map(({ p, value }) => (
            <div key={p.id} className="stock-line">
              <span>
                {p.name} · contagem anterior {value}
              </span>
              <button
                disabled={locked}
                onClick={() => {
                  update(p, "");
                  check(false);
                  search(index.get(p.id)?.sku || "");
                  filter({ category: "", location: "", unit: "" });
                }}
              >
                Retirar para recontar
              </button>
            </div>
          ))}
        </div>
      )}
      {!review && (
        <>
          <label>
            Leitora de código de barras
            <input
              disabled={locked}
              autoComplete="off"
              placeholder="Leia o código ou digite o SKU e pressione Enter"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  scan(e.currentTarget.value);
                  e.currentTarget.value = "";
                }
              }}
            />
          </label>
          <small>
            Com o cursor neste campo, cada leitura com Enter soma 1. Para
            informar várias unidades, digite a quantidade na lista.
          </small>
          <strong role="status">{feedback}</strong>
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
                  disabled={locked || (!!draft[p.id] && changed(draft[p.id].p))}
                  inputMode="numeric"
                  placeholder="Contado"
                  value={draft[p.id]?.value ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (!/^\d{0,8}$/.test(value)) return;
                    update(draft[p.id]?.p || p, value);
                    notify("");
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
      {review && rows.length > 0 && (
        <>
          <Metrics lines={lines} />
          <div className="stock-scroll">
            {lines.slice(0, reviewLimit).map((l) => (
              <div key={l.id} className="stock-line">
                <Detail line={l} />
              </div>
            ))}
          </div>
          {lines.length > reviewLimit && (
            <button className="ghost" onClick={() => expand(reviewLimit + 60)}>
              Mostrar mais
            </button>
          )}
          <p>
            A confirmação ajusta somente os produtos acima, inclusive os de
            outros filtros.
          </p>
        </>
      )}
      <div className="stock-controls">
        <button
          className={review ? "ghost" : ""}
          disabled={busy || !rows.length || status !== "saved"}
          onClick={() => check(!review)}
        >
          {review ? "Voltar à contagem" : "Revisar contagem"}
        </button>
        {review && (
          <button
            disabled={
              busy ||
              !label.trim() ||
              !base ||
              status !== "saved" ||
              !!stale.length ||
              !rows.length
            }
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
                    version: base,
                  },
                  "store",
                  () => reset(true),
                );
            }}
          >
            Confirmar e ajustar estoque
          </button>
        )}
        {!!rows.length && (
          <button
            disabled={busy || status !== "saved"}
            className="ghost"
            onClick={() => {
              if (confirm("Descartar a contagem em andamento?")) reset(false);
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
          <CountHistory items={h.items} />
        </details>
      ))}
    </details>
  );
}
