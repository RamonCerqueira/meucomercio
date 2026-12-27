"use client";
import { useEffect, useState, FormEvent } from "react";
import {
  Store,
  ScanBarcode,
  Boxes,
  BookOpen,
  LogOut,
  Search,
  Plus,
  Minus,
  ArrowRight,
  PenLine,
  Printer,
  ChartNoAxesColumn,
} from "lucide-react";
type Product = {
  id: number;
  name: string;
  sku: string;
  stock: number;
  minimum: number;
  price: number;
  cost: number;
};
type Entry = {
  id: number;
  label: string;
  kind: string;
  amount: number;
  margin: number;
  method: string;
  created: string;
};
const money = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const day = (d = new Date()) =>
  d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const tabs = ["Balcão", "Estoque", "Caixa", "Resumo"];
const icons = [ScanBarcode, Boxes, BookOpen, ChartNoAxesColumn];
const methods = ["Pix", "Dinheiro", "Débito", "Crédito"];
const total = (rows: Entry[]) => rows.reduce((n, r) => n + r.amount, 0);
const brand = (
  <strong className="brand">
    <Store />
    Meu Comércio
  </strong>
);
export default function Home() {
  const [data, set] = useState<{ products: Product[]; entries: Entry[] }>(),
    [loading, load] = useState(true),
    [busy, lock] = useState(false),
    [error, err] = useState(""),
    [tab, go] = useState(0),
    [query, search] = useState(""),
    [cart, change] = useState<Record<number, number>>({}),
    [method, pay] = useState("Pix"),
    [modal, open] = useState(""),
    [item, pick] = useState<Product>(),
    [from, start] = useState(day),
    [to, end] = useState(day),
    [notice, tell] = useState("");
  async function request(path: string, body?: unknown) {
    const r = await fetch(
      "/api/" + path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : { cache: "no-store" },
    );
    if (r.status === 401) {
      set(undefined);
      change({});
      open("");
      if (path === "login")
        throw Error("Senha inválida ou limite de tentativas.");
      return;
    }
    if (!r.ok)
      throw Error(
        r.status === 400
          ? (await r.json()).message
          : "Falha no servidor. Confira o histórico antes de repetir.",
      );
    if (path === "store" && !body) set(await r.json());
    return true;
  }
  async function run(body?: unknown, path = "store") {
    if (busy) return;
    lock(true);
    err("");
    tell("");
    try {
      if ((await request(path, body)) && body) {
        if (path === "logout") {
          set(undefined);
          change({});
          return;
        }
        if (path === "store") {
          open("");
          if (modal === "Venda") change({});
          tell(modal + " registrada com sucesso.");
        }
        await request("store");
      }
    } catch (e) {
      err(
        e instanceof TypeError
          ? "Sem conexão. Confira o histórico antes de repetir."
          : (e as Error).message,
      );
    } finally {
      lock(false);
      load(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (!data) return void run(fields, "login");
    const body: Record<string, unknown> = {
      kind: modal,
      id: item?.id,
      ...fields,
    };
    for (const k of ["price", "cost", "amount", "stock", "minimum", "q"])
      if (k in fields)
        body[k] = Math.round(
          Number(fields[k]) *
            (k === "q" || k === "stock" || k === "minimum" ? 1 : 100),
        );
    if (modal === "Venda")
      Object.assign(body, {
        method,
        items: lines.map((p) => ({ id: p.id, q: cart[p.id], price: p.price })),
      });
    void run(body);
  }
  if (loading) return <main>{brand}</main>;
  if (!data)
    return (
      <main className="login">
        <form onSubmit={submit}>
          {brand}
          <div className="awning" />
          <h1>Abrir o balcão</h1>
          <label>
            Senha da loja
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>
            Entrar <ArrowRight />
          </button>
        </form>
      </main>
    );
  const { products, entries } = data;
  const visible = products.filter((p) =>
    (p.name + " " + p.sku).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const lines = products.filter((p) => cart[p.id]);
  const sum = lines.reduce((n, p) => n + p.price * cart[p.id], 0);
  const rows = entries.filter((r) => {
    const date = day(new Date(r.created));
    return date >= from && date <= to;
  });
  const sales = rows.filter((r) => r.kind === "Venda");
  const shift = entries.slice(
    0,
    entries.findIndex((r) => r.kind === "Fechamento") < 0
      ? entries.length
      : entries.findIndex((r) => r.kind === "Fechamento"),
  );
  const cash = total(shift.filter((r) => r.method === "Dinheiro"));
  function qty(p: Product, d: number) {
    change({
      ...cart,
      [p.id]: Math.max(0, Math.min(p.stock, (cart[p.id] || 0) + d)),
    });
    tell("");
  }
  function show(name: string, p?: Product) {
    err("");
    tell("");
    pick(p);
    open(name);
  }
  function field(
    name: string,
    label: string,
    value?: number | string,
    type = "text",
  ) {
    return (
      <label>
        {label}
        <input
          name={name}
          required
          defaultValue={value}
          type={type}
          min={
            name === "q"
              ? 1
              : name === "price" || (name === "amount" && modal === "Despesa")
                ? 0.01
                : 0
          }
          step={["cost", "price", "amount"].includes(name) ? "0.01" : "1"}
        />
      </label>
    );
  }
  return (
    <>
      <header>
        {brand}
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                className={tab === i ? "active" : ""}
                onClick={() => {
                  go(i);
                  search("");
                  void run();
                }}
              >
                <Icon />
                {t}
              </button>
            );
          })}
        </nav>
        <button title="Sair" onClick={() => run({}, "logout")}>
          <LogOut />
        </button>
      </header>
      <main>
        <div className="row">
          <div>
            <small>
              {new Date().toLocaleDateString("pt-BR", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </small>
            <h1>
              {
                ["Nova venda", "Produtos", "Livro de caixa", "Resumo da loja"][
                  tab
                ]
              }
            </h1>
          </div>
          {tab < 2 ? (
            <button onClick={() => show("Cadastro")}>
              <Plus /> Novo produto
            </button>
          ) : tab === 2 ? (
            <div className="actions">
              <button onClick={() => show("Despesa")}>Despesa</button>
              <button onClick={() => show("Fechamento")}>Fechar caixa</button>
            </div>
          ) : (
            <button onClick={() => window.print()}>
              <Printer /> Imprimir
            </button>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && !modal && <p role="alert">{error}</p>}
        {tab < 2 ? (
          <div className={tab === 0 ? "split" : ""}>
            <section>
              <div className="search">
                <Search />
                <input
                  aria-label="Buscar produto"
                  placeholder="Nome ou código de barras"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  onKeyDown={(e) => {
                    if (!tab && e.key === "Enter") {
                      const p =
                        products.find((p) => p.sku === query) ||
                        (visible.length === 1 && visible[0]);
                      if (p) {
                        qty(p, 1);
                        search("");
                      }
                    }
                  }}
                />
              </div>
              {!visible.length && (
                <div className="empty">
                  <Boxes />
                  <h2>
                    {products.length ? "Nenhum resultado" : "Estoque vazio"}
                  </h2>
                  {products.length
                    ? "Tente outro nome ou código."
                    : "Cadastre o primeiro produto para começar a vender."}
                </div>
              )}
              {visible.map((p) => (
                <article key={p.id}>
                  <div>
                    <b>{p.name}</b>
                    <small>
                      {p.sku} ·{" "}
                      <span className={p.stock <= p.minimum ? "low" : ""}>
                        {p.stock} un.
                      </span>
                    </small>
                  </div>
                  <b>{money(p.price)}</b>
                  {tab ? (
                    <div className="actions">
                      <button onClick={() => show("Compra", p)}>Entrada</button>
                      <button onClick={() => show("Perda", p)}>Perda</button>
                      <button title="Editar" onClick={() => show("Edição", p)}>
                        <PenLine />
                      </button>
                    </div>
                  ) : (
                    <button
                      aria-label={"Adicionar " + p.name}
                      disabled={!p.stock || cart[p.id] >= p.stock}
                      onClick={() => qty(p, 1)}
                    >
                      <Plus />
                    </button>
                  )}
                </article>
              ))}
            </section>
            {!tab && (
              <aside>
                <small>Meu Comércio / PDV</small>
                <h2>Venda em curso</h2>
                {!lines.length && <p>Adicione um produto para iniciar.</p>}
                {lines.map((p) => (
                  <div key={p.id}>
                    <b>{p.name}</b>
                    <div className="row">
                      <div className="actions">
                        <button onClick={() => qty(p, -1)}>
                          <Minus />
                        </button>
                        {cart[p.id]}
                        <button
                          disabled={cart[p.id] >= p.stock}
                          onClick={() => qty(p, 1)}
                        >
                          <Plus />
                        </button>
                      </div>
                      {money(cart[p.id] * p.price)}
                    </div>
                  </div>
                ))}
                <hr />
                <div className="row">
                  Total<h2>{money(sum)}</h2>
                </div>
                <div className="methods">
                  {methods.map((m) => (
                    <button
                      className={method === m ? "selected" : ""}
                      key={m}
                      onClick={() => pay(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <button
                  className="wide"
                  disabled={!sum}
                  onClick={() => show("Venda")}
                >
                  Finalizar venda <ArrowRight />
                </button>
              </aside>
            )}
          </div>
        ) : (
          <section>
            <div className="actions">
              <label>
                De
                <input
                  type="date"
                  value={from}
                  onChange={(e) => start(e.target.value)}
                />
              </label>
              <label>
                Até
                <input
                  type="date"
                  value={to}
                  onChange={(e) => end(e.target.value)}
                />
              </label>
            </div>
            <div className="stats">
              {(tab === 2
                ? [
                    ["Dinheiro desde o fechamento", cash],
                    ["Movimento no período", total(rows)],
                  ]
                : [
                    ["Vendas (" + sales.length + ")", total(sales)],
                    ["Lucro bruto", sales.reduce((n, r) => n + r.margin, 0)],
                    [
                      "Despesas",
                      -total(rows.filter((r) => r.kind === "Despesa")),
                    ],
                    [
                      "Compras",
                      -total(rows.filter((r) => r.kind === "Compra")),
                    ],
                  ]
              ).map(([l, v]) => (
                <div key={l}>
                  <small>{l}</small>
                  <h2>{money(Number(v))}</h2>
                </div>
              ))}
            </div>
            {tab === 3 && (
              <>
                <h2>Vendas por pagamento</h2>
                {methods.map((m) => (
                  <article key={m}>
                    {m}
                    <b>{money(total(sales.filter((r) => r.method === m)))}</b>
                  </article>
                ))}
                <h2>Reposição necessária hoje</h2>
                {products
                  .filter((p) => p.stock <= p.minimum)
                  .map((p) => (
                    <article key={p.id}>
                      {p.name}
                      <b>{p.stock} un.</b>
                    </article>
                  ))}
              </>
            )}
            <h2>Histórico</h2>
            {!rows.length && <p>Sem movimentos no período.</p>}
            {rows.map((r) => (
              <article key={r.id}>
                <div>
                  <small>
                    #{r.id} · {new Date(r.created).toLocaleString("pt-BR")} ·{" "}
                    {r.method}
                  </small>
                  <b>{r.kind}</b> — {r.label}
                </div>
                <b>{money(r.amount)}</b>
              </article>
            ))}
          </section>
        )}
      </main>
      {modal && (
        <div className="overlay">
          <form onSubmit={submit}>
            <h2>{modal}</h2>
            {item && (
              <p>
                {item.name} · {item.stock} un.
              </p>
            )}
            {["Cadastro", "Edição"].includes(modal) ? (
              <>
                {field("name", "Nome", item?.name)}
                {field("sku", "Código", item?.sku)}
                {field(
                  "cost",
                  "Custo unitário (R$)",
                  item && item.cost / 100,
                  "number",
                )}
                {field(
                  "price",
                  "Preço de venda (R$)",
                  item && item.price / 100,
                  "number",
                )}
                {!item && field("stock", "Estoque inicial", 0, "number")}
                {field(
                  "minimum",
                  "Estoque mínimo",
                  item?.minimum ?? 3,
                  "number",
                )}
              </>
            ) : modal === "Venda" ? (
              <p>
                Confirmar recebimento de {money(sum)} via {method}?
              </p>
            ) : modal === "Fechamento" ? (
              <>
                <p>
                  Esperado em dinheiro {money(cash)}. O próximo caixa começa
                  zerado.
                </p>
                {field("amount", "Dinheiro contado (R$)", undefined, "number")}
              </>
            ) : modal === "Despesa" ? (
              <>
                {field("label", "Descrição")}
                {field("amount", "Valor (R$)", undefined, "number")}
                <select name="method">
                  {methods.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </>
            ) : (
              <>
                {modal === "Compra" && (
                  <>
                    <p>Compra a {money(item!.cost)} por unidade.</p>
                    <label>
                      Pagamento
                      <select name="method">
                        {methods.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {field("label", modal === "Compra" ? "Fornecedor" : "Motivo")}
                {field("q", "Quantidade", 1, "number")}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => open("")}>
                Cancelar
              </button>
              <button disabled={busy}>
                {busy ? "Salvando…" : "Confirmar"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
