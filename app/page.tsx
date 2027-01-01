"use client";
import { LiveCounters } from "./live-counters";
import { Fiscal } from "./fiscal";
import { ProductFiscal } from "./product-fiscal";
import { FiscalCheckout, type FiscalSelection } from "./fiscal-checkout";
import { Issue } from "./issuance";
import { ClosedCounters } from "./closed-counters";
import { useState, useEffect, useRef, useCallback, FormEvent } from "react";
import {
  Devices,
  Counter,
  Approval,
  useTerminalLock,
  type TerminalData,
} from "./terminal";
import {
  LayoutDashboard,
  ScanBarcode,
  Package,
  Boxes,
  ShoppingCart,
  Wallet,
  BookOpen,
  Users,
  Truck,
  ChartColumn,
  Lightbulb,
  Settings,
  LogOut,
  Search,
  Plus,
  Minus,
  ArrowRight,
  PenLine,
  Printer,
  Menu,
  X,
  Sun,
  Moon,
  Eye,
  EyeOff,
  LockKeyhole,
  ArrowUpRight,
  Star,
  ChevronRight,
  Bell,
  CalendarDays,
  Check,
  RotateCcw,
  Box,
  ShoppingBag,
  Calculator,
  ReceiptText,
} from "lucide-react";
import { brand, Shop, Chart, Stats, money } from "./visual";
import type { Product, Contact, Entry as DbEntry } from "@prisma/client";
type Entry = Omit<DbEntry, "created" | "items" | "payments"> & {
  fiscalModel?: 55 | 65;
  fiscalAdditional?: number;
  created: string;
  items: {
    id: number;
    q: number;
    cost: number;
    price: number;
    rebate?: number;
    fiscalQuote?: { model: 55 | 65; extra?: number };
    category?: string;
    name: string;
  }[];
  payments: Record<string, number>;
};
import { Access, Team, type Gate, type Account } from "./access";
import { list, enqueue, remove, type Ticket } from "./queue";
import {
  catalog as listCatalog,
  folded,
  keyOf,
  lists,
  type ListKey,
} from "../api/catalog";
import { ManageLists, Counting } from "./inventory";
type Choice = { value: string; label: string; search?: string };
function PickList({
  name,
  title,
  values,
  initial = "",
  create,
}: {
  name: string;
  title: string;
  values: (string | Choice)[];
  initial?: string;
  create?: (body: unknown, path: string, done: (row: Entry) => void) => void;
}) {
  const options = values.map((v) =>
    typeof v === "string" ? { value: v, label: v, search: "" } : v,
  );
  const [selected, select] = useState(initial),
    [term, search] = useState(""),
    [expanded, expand] = useState(false),
    [index, highlight] = useState(0),
    [adding, add] = useState(false),
    [draft, edit] = useState(""),
    [phone, dial] = useState(""),
    [credit, limit] = useState("");
  const chosen = options.find((o) => o.value === selected);
  const matches = options
    .filter((o) =>
      folded(o.label + " " + (o.search || "")).includes(folded(term)),
    )
    .slice(0, 30);
  function choose(value: string) {
    select(value);
    search("");
    expand(false);
    highlight(0);
  }
  const id = "choices-" + name,
    contact = title === "Cliente" || title === "Fornecedor";
  function save() {
    if (!draft.trim() || !create) return;
    create(
      contact
        ? {
            kind: title,
            name: draft.trim(),
            phone: phone.trim(),
            credit: cents(credit.replace(",", ".") || "0"),
          }
        : { kind: title, label: draft.trim() },
      "store",
      (row) => {
        choose(name === "contact" ? String(row.contact) : row.label);
        add(false);
        edit("");
        dial("");
        limit("");
      },
    );
  }
  return (
    <div
      className="pick-list"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) expand(false);
      }}
    >
      <input type="hidden" name={name} value={chosen?.value || ""} />
      <label htmlFor={id + "-field"}>{title}</label>
      <input
        id={id + "-field"}
        role="combobox"
        autoComplete="off"
        aria-label={"Pesquisar " + title.toLowerCase()}
        aria-controls={id}
        aria-expanded={expanded}
        aria-autocomplete="list"
        aria-activedescendant={
          expanded && matches[index] ? id + index : undefined
        }
        placeholder={"Pesquisar " + title.toLowerCase()}
        value={chosen?.label ?? term}
        required={name === "unit" || title === "Cliente" || title === "Produto"}
        ref={(el) => {
          el?.setCustomValidity(
            adding
              ? "Salve ou cancele o cadastro."
              : term
                ? "Selecione uma opção da lista."
                : "",
          );
        }}
        onFocus={(e) => {
          expand(true);
          e.target.select();
        }}
        onClick={() => expand(true)}
        onChange={(e) => {
          select("");
          search(e.target.value);
          expand(true);
          highlight(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && expanded) {
            e.stopPropagation();
            expand(false);
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            expand(true);
            const next = Math.max(
              0,
              Math.min(
                matches.length - 1,
                index + (e.key === "ArrowDown" ? 1 : -1),
              ),
            );
            highlight(next);
            document
              .getElementById(id + next)
              ?.scrollIntoView({ block: "nearest" });
          }
          if (e.key === "Enter" && expanded) {
            e.preventDefault();
            if (matches[index]) choose(matches[index].value);
          }
        }}
      />
      {expanded && (
        <div role="listbox" id={id} className="pick-results">
          {matches.map((v, i) => (
            <button
              type="button"
              role="option"
              id={id + i}
              aria-selected={i === index}
              className="ghost"
              key={v.value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(v.value)}
            >
              {v.label}
            </button>
          ))}
          {!matches.length && <small>Nenhum resultado</small>}
        </div>
      )}
      {create && !adding && (
        <button
          type="button"
          className="quick-link"
          onClick={() => {
            edit(term);
            add(true);
            expand(false);
          }}
        >
          + {title}
        </button>
      )}
      {adding && (
        <div
          className="quick-create"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
        >
          <label>
            Nome · {title}
            <input
              autoFocus
              value={draft}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {contact && (
            <label>
              Telefone
              <input
                type="tel"
                value={phone}
                onChange={(e) => dial(e.target.value)}
              />
            </label>
          )}
          {title === "Cliente" && (
            <label>
              Limite (R$)
              <input
                inputMode="decimal"
                value={credit}
                onChange={(e) => limit(e.target.value)}
              />
            </label>
          )}
          <button type="button" disabled={!draft.trim()} onClick={save}>
            Salvar {title.toLowerCase()}
          </button>
          <button type="button" className="ghost" onClick={() => add(false)}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}
type Data = Account &
  TerminalData & {
    syncDelayed?: boolean;
    shiftState: {
      strict: boolean;
      opening: number;
      start: number;
      occupied?: boolean;
    };
    products: Product[];
    entries: Entry[];
    contacts: Contact[];
  };
const tabs = [
  "Visão geral",
  "Frente de caixa",
  "Produtos",
  "Estoque",
  "Compras",
  "Caixa",
  "Financeiro",
  "Clientes",
  "Fornecedores",
  "Relatórios",
  "Meu Consultor",
  "Configurações",
];
const icons = [
  LayoutDashboard,
  ScanBarcode,
  Package,
  Boxes,
  ShoppingCart,
  Wallet,
  BookOpen,
  Users,
  Truck,
  ChartColumn,
  Lightbulb,
  Settings,
];
const day = (d = new Date()) =>
  d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const ago = (n: number) => day(new Date(Date.now() - n * 86400000));
const date = (d: string) => d.split("-").reverse().join("/");
const methods = ["Pix", "Dinheiro", "Débito", "Crédito"];
const sum = (a: Entry[], key: "amount" | "margin" = "amount") =>
  a.reduce((n, e) => n + e[key], 0);
const cents = (v: unknown) => Math.round(Number(v || 0) * 100);
const paid = (a: Entry[], m: string) =>
  a.reduce((n, e) => n + (e.payments[m] || 0), 0);
const colors = ["#0aad79", "#4d83d1", "#e8a341", "#8d77d6", "#91a4bd"];
const days = () => Array.from({ length: 7 }, (_, i) => ago(6 - i));
export default function Home() {
  const writing = useRef(false);
  const pendingOperation = useRef<{ payload: string; key: string } | undefined>(
    undefined,
  );
  const [gate, unlock] = useState<Gate>();

  function dataIdentity() {
    return data?.me?.id ? data.shop.id + "/" + data.me.id : "";
  }
  const [modal, open] = useState("");
  const [limit, expand] = useState(60),
    [card, cardMethod] = useState("");
  const [paper, paperSize] = useState("80"),
    [rebates, reducePrice] = useState<Record<number, number>>({}),
    [extras, more] = useState<number[]>([]);
  useEffect(() => {
    if (localStorage.paper === "58") paperSize("58");
    if ("serviceWorker" in navigator && !("Capacitor" in window))
      void navigator.serviceWorker.register("/sw.js");
  }, []);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement;
    const dialog = document.querySelector<HTMLElement>(".dialog");
    dialog?.focus();
    return () => previous?.focus();
  }, [modal]);
  const [data, set] = useState<Data>(),
    [busy, lock] = useState(false),
    [loading, load] = useState(true),
    [error, err] = useState(""),
    [notice, tell] = useState(""),
    [tab, go] = useState(0),
    [item, pick] = useState<Product>(),
    [ref, select] = useState<Entry>(),
    [query, search] = useState(""),
    [filter, choose] = useState("Todos"),
    [cart, change] = useState<Record<number, number>>({}),
    [method, pay] = useState("Pix"),
    [fiscalSelection, setFiscalSelection] = useState<FiscalSelection>(null),
    [from, start] = useState(ago(29)),
    [to, end] = useState(day),
    [dark, theme] = useState(false),
    [menu, toggle] = useState(false),
    [reveal, see] = useState(false),
    [discount, cut] = useState(0),
    [second, split] = useState(""),
    [partial, divide] = useState(0),
    [received, give] = useState(0),
    [cost, setCost] = useState(0),
    [margin, rate] = useState(35),
    [fee, tax] = useState(0),
    [person, view] = useState<Contact>(),
    [period, range] = useState(1);
  const [queue, queued] = useState<Ticket[]>([]),
    [offline, disconnect] = useState(false);
  useEffect(() => {
    if (modal !== "Venda") setFiscalSelection(null);
  }, [modal]);
  const refreshed = useRef(0);
  useEffect(() => {
    const check = () => disconnect(!navigator.onLine);
    check();
    window.addEventListener("offline", check);
    window.addEventListener("online", check);
    return () => {
      window.removeEventListener("offline", check);
      window.removeEventListener("online", check);
    };
  }, []);
  async function transfer(t: Ticket) {
    if (
      busy ||
      writing.current ||
      !window.confirm(
        "Encaminhar para conferência do administrador? Esta ação não registra a venda nem altera o estoque. O responsável deverá conferir o pagamento e registrar a venda manualmente, se necessário.",
      )
    )
      return;
    writing.current = true;
    lock(true);
    try {
      const response = await fetch("/api/store", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-identity": t.owner,
          "Idempotency-Key": t.key,
        },
        body: JSON.stringify({
          kind: "Revisão",
          when: t.when,
          items: JSON.parse(t.encoded).items,
        }),
      });
      if (!response.ok) throw Error();
      await remove(t.key);
    } catch {
      err(
        "Não foi possível transferir. Sincronize para verificar se a venda já foi registrada.",
      );
      return;
    } finally {
      writing.current = false;
      lock(false);
    }
    await run();
    tell("Enviado para conferência no Caixa.");
  }
  async function reconcile() {
    if (busy || writing.current) return;
    writing.current = true;
    lock(true);
    let message = "";
    try {
      for (const t of await list(dataIdentity())) {
        const r = await fetch("/api/store", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-identity": t.owner,
            "Idempotency-Key": t.key,
            "x-opening": String(t.opening),
          },
          body: t.encoded,
        });
        if (!r.ok) {
          message =
            "Pendência " +
            t.key.slice(0, 8) +
            " · " +
            ((await r.json()).message || "Confira a sessão e o estoque.");
          break;
        }
        await remove(t.key);
      }
    } catch {
      message = "Conexão interrompida. Tente sincronizar novamente.";
    } finally {
      writing.current = false;
      lock(false);
    }
    await run();
    if (message) err(message);
  }
  async function run(
    body?: unknown,
    path = "store",
    done?: (row: Entry) => void,
    approval?: { id: number; password: string },
  ) {
    if (busy || writing.current) return;
    writing.current = !!body;
    lock(true);
    err("");
    tell("");
    try {
      if (body) {
        const encoded = JSON.stringify(body);
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "x-identity": dataIdentity(),
        };
        if (path === "store") {
          const payload = dataIdentity() + ":" + encoded;
          if (pendingOperation.current?.payload !== payload)
            pendingOperation.current = { payload, key: crypto.randomUUID() };
          headers["Idempotency-Key"] = pendingOperation.current.key;
          if (data && !navigator.onLine) {
            if (
              done ||
              fiscalSelection ||
              modal !== "Venda" ||
              method !== "Dinheiro" ||
              second ||
              discount ||
              Object.values(rebates).some(Boolean) ||
              Date.now() - refreshed.current > 3600000 ||
              (strict && !opening)
            )
              throw Error(
                "Sem conexão. Só é possível guardar vendas em dinheiro sem desconto até uma hora após atualizar o caixa.",
              );
            const t = {
              owner: dataIdentity(),
              encoded,
              key: pendingOperation.current.key,
              when: Date.now(),
              amount: total,
              opening,
            };
            await enqueue(t);
            queued(await list(t.owner));
            pendingOperation.current = undefined;
            change({});
            open("");
            tell(
              "Venda pendente " +
                t.key.slice(0, 8) +
                " · sincronize antes de fechar o caixa.",
            );
            return;
          }
          if (queue.some((t) => t.owner === dataIdentity()))
            throw Error("Sincronize as vendas pendentes antes de continuar.");
        }
        const r = await fetch("/api/" + path, {
          method: "POST",
          headers,
          body: approval
            ? JSON.stringify({ ...(body as object), approval })
            : encoded,
        });
        if (r.status === 401 || path === "logout") {
          set(undefined);
          unlock(undefined);
          view(undefined);
          select(undefined);
          pick(undefined);
          search("");
          choose("Todos");
          go(0);
          change({});
          open("");
          go(0);
          if (path !== "logout")
            err(
              path === "login"
                ? "Confira a senha ou aguarde um minuto."
                : "Sessão expirada. Entre novamente.",
            );
          return;
        }
        if (!r.ok)
          throw Error(
            r.status === 400 || r.status === 403
              ? (await r.json()).message
              : "Falha ao salvar. Confira o histórico.",
          );
        if (path === "login" || path === "activate") {
          unlock(await r.json());
          return;
        }
        if (path === "terminal") {
          if ((await r.json()).current) {
            window.location.reload();
            return;
          }
          tell("Modo do terminal atualizado.");
        }
        if (path === "team") tell("Alterações salvas.");
        if (path === "enter") {
          sessionStorage.removeItem("terminalLocked");
          sessionStorage.removeItem("operatorGate");
          unlock(undefined);
        }
        if (path === "store") {
          const saved = await r.json();
          pendingOperation.current = undefined;
          if (done) done(saved);
          else open("");
          tell("Registro salvo.");
          if (!done && modal === "Venda") {
            change({});
            select(saved);
            open("Comprovante");
          }
        }
      }
      const after = String(data?.entries[0]?.id || 0);
      const r = await fetch("/api/store", {
        cache: "no-store",
        headers: { "x-identity": dataIdentity(), "x-after": after },
      });
      if (r.status === 401 || r.status === 403) {
        if (r.status === 403) err((await r.json()).message);
        set(undefined);
        unlock(undefined);
        view(undefined);
        select(undefined);
        pick(undefined);
        search("");
        choose("Todos");
        go(0);
        change({});
        open("");
        return;
      }
      if (!r.ok)
        throw Error("Não foi possível atualizar. Recarregue a página.");
      const fresh: Data & { before?: number } = await r.json();
      while (fresh.before) {
        const next = await fetch("/api/store", {
          cache: "no-store",
          headers: {
            "x-identity": fresh.shop.id + "/" + fresh.me.id,
            "x-before": String(fresh.before),
            "x-after": after,
          },
        });
        if (!next.ok) throw Error("Histórico incompleto. Atualize a loja.");
        const batch = await next.json();
        fresh.entries.push(...batch.entries);
        fresh.before = batch.before;
      }
      if (
        !fresh.me.posOnly &&
        data &&
        dataIdentity() === fresh.shop.id + "/" + fresh.me.id
      )
        fresh.entries = fresh.entries.concat(data.entries);
      if (fresh.me.posOnly) {
        go(1);
        if (method === "Fiado") pay("Pix");
      }
      refreshed.current = Date.now();
      queued(await list(fresh.shop.id + "/" + fresh.me.id).catch(() => []));
      set(fresh);
    } catch (e) {
      err(
        e instanceof TypeError
          ? pendingOperation.current
            ? "Sem confirmação. Envie os mesmos dados novamente nesta janela para consultar ou concluir a operação sem duplicar."
            : "Sem conexão. Verifique o histórico antes de repetir."
          : (e as Error).message,
      );
    } finally {
      load(false);
      writing.current = false;
      lock(false);
    }
  }
  function nav(i: number) {
    expand(60);
    if (data?.me.posOnly && i !== 1) return;
    go(i);
    toggle(false);
    choose("Todos");
    search("");
    view(undefined);
    tell("");
    err("");
    if (!busy) void run();
  }
  function show(m: string, p?: Product, r?: Entry) {
    open(m);
    pick(p);
    select(r);
    err("");
    tell("");
    cut(0);
    reducePrice({});
    more([]);
    split("");
    divide(0);
    give(0);
    setFiscalSelection(null);
    setCost(p?.cost || 0);
  }
  useEffect(() => {
    theme(localStorage.theme === "dark");
    if (sessionStorage.getItem("terminalLocked")) {
      const pending = sessionStorage.getItem("operatorGate");
      if (pending) unlock(JSON.parse(pending));
      load(false);
      return;
    }
    void run();
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!data || writing.current) return;
      if (e.key === "Escape") {
        open("");
        toggle(false);
      }
      if (modal) return;
      if (e.key === "F2") {
        e.preventDefault();
        nav(1);
      }
      if (e.key === "F4" && tab === 1 && lines.length) {
        e.preventDefault();
        if (data.terminal && !data.shiftState.opening) {
          err("Abra o caixa antes de finalizar a venda.");
          return;
        }
        show("Venda");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function mode() {
    localStorage.theme = dark ? "light" : "dark";
    theme(!dark);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: Record<string, unknown> = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    if (!data) return;
    if (modal === "Cadastro" || modal === "Edição") {
      const fiscal = Object.fromEntries(
        Object.entries(f)
          .filter(([k]) => k.startsWith("fiscal."))
          .map(([k, v]) => [k.slice(7), v]),
      );
      for (const k of Object.keys(f)) if (k.startsWith("fiscal.")) delete f[k];
      if (Object.values(fiscal).some((v) => v !== "")) f.fiscal = fiscal;
      else if (data.shop.document?.length === 14) f.fiscal = {};
    }
    const approval = f.authorization
      ? { id: Number(f.manager), password: String(f.authorization) }
      : undefined;
    delete f.authorization;
    delete f.manager;
    if (approval)
      (
        e.currentTarget.elements.namedItem("authorization") as HTMLInputElement
      ).value = "";
    if (modal === "Gerência" && approval) {
      void run({ action: "release", ...approval }, "terminal");
      return;
    }
    if (modal === "Cadastro" || modal === "Edição") f.favorite = !!f.favorite;
    for (const k of ["cost", "amount", "credit", "price"])
      if (k in f) f[k] = cents(f[k]);
    for (const k of ["stock", "minimum", "q", "contact", "id"])
      if (k in f) {
        if (f[k] === "") delete f[k];
        else f[k] = Number(f[k]);
      }
    if (modal === "Venda")
      Object.assign(f, {
        ...(fiscalSelection
          ? { fiscalCheckout: fiscalSelection.checkout }
          : {}),
        method,
        discount,
        second: second || undefined,
        partial: second ? partial : 0,
        items: lines.map((p) => ({
          id: p.id,
          q: cart[p.id],
          price: p.price,
          rebate: rebates[p.id] || 0,
        })),
      });
    if (modal === "Compra")
      f.extra = extras.map((k) => ({
        id: Number(f["product" + k]),
        cost: cents(f["cost" + k]),
        q: Number(f["qty" + k]),
      }));
    if (modal === "Compra")
      f.label =
        contacts.find((c) => c.id === f.contact)?.name ||
        f.label ||
        "Compra avulsa";
    void run(
      { kind: modal, id: item?.id, reference: ref?.id, ...f },
      "store",
      undefined,
      approval,
    );
  }
  type Summary = {
    revenue: number;
    profit: number;
    expenses: number;
    sales: number;
    products: {
      id: number;
      average: number | null;
      sold: number;
      revenue: number;
    }[];
    categories: Record<string, number>;
  };
  const [summary, setSummary] = useState<Summary>(),
    [issue, reportError] = useState("");
  const owner = dataIdentity();
  const switchOperator = useCallback(async () => {
    sessionStorage.setItem("terminalLocked", "1");
    sessionStorage.removeItem("operatorGate");
    document.documentElement.style.visibility = "hidden";
    try {
      const r = await fetch("/api/switch", {
        method: "POST",
        headers: { "x-identity": owner, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok)
        sessionStorage.setItem("operatorGate", JSON.stringify(await r.json()));
    } finally {
      window.location.reload();
    }
  }, [owner]);
  useTerminalLock(!!data?.terminal, owner, switchOperator, !!data?.registered);
  useEffect(() => {
    setSummary(undefined);
    reportError("");
    if (!data || data.me.posOnly || ![6, 9].includes(tab)) return;
    if (!from || !to || from > to) {
      reportError("Confira as datas do período.");
      return;
    }
    const c = new AbortController();
    fetch("/api/report?from=" + from + "&to=" + to, {
      headers: { "x-identity": owner },
      signal: c.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result = await r.json();
        if (!c.signal.aborted) setSummary(result);
      })
      .catch(() => {
        if (!c.signal.aborted)
          reportError(
            "Relatório indisponível. Atualize a loja para tentar novamente.",
          );
      });
    return () => c.abort();
  }, [tab, from, to, data, owner]);
  if (!data)
    return (
      <Access
        gate={gate}
        run={run}
        busy={busy}
        error={error}
        loading={loading}
      />
    );
  const { entries, contacts } = data;
  const unsent = queue.filter((t) => t.owner === dataIdentity());
  const reserved = new Map<number, number>();
  for (const t of unsent)
    for (const i of JSON.parse(t.encoded).items)
      reserved.set(i.id, (reserved.get(i.id) || 0) + i.q);
  const products = unsent.length
    ? data.products.map((p) => ({
        ...p,
        stock: Math.max(0, p.stock - (reserved.get(p.id) || 0)),
      }))
    : data.products;
  const restricted = data.me.posOnly;
  const shop = data.shop.name;
  const clients = contacts.filter((c) => c.kind === "Cliente"),
    suppliers = contacts.filter((c) => c.kind === "Fornecedor");
  const low = products.filter((p) => p.stock <= p.minimum);
  const out = low.filter((p) => !p.stock);
  const expiring = products.filter(
    (p) => p.stock > 0 && p.expiry && p.expiry <= ago(-7),
  );
  const afterSale =
    modal === "Comprovante" && ref
      ? low.filter((p) => ref.items.some((i) => i.id === p.id))
      : [];
  const lines = products.filter((p) => cart[p.id]);
  const subtotal = lines.reduce((n, p) => n + cart[p.id] * p.price, 0);
  const total = fiscalSelection?.ready
    ? fiscalSelection.total
    : subtotal - discount - lines.reduce((n, p) => n + (rebates[p.id] || 0), 0);
  const dictionaries = (field: ListKey) =>
    listCatalog(
      field,
      entries,
      products.map((p) => p[field]),
    ).active;
  const categoriesByKey = dictionaries("category");
  const listValues = (field: ListKey) =>
    Array.from(dictionaries(field).values()).sort((a, b) =>
      a.localeCompare(b, "pt-BR"),
    );
  const visible = products.filter(
    (p) =>
      folded(
        [
          p.name,
          p.sku,
          p.barcode,
          p.category,
          p.location,
          p.unit,
          p.supplier,
        ].join(" "),
      ).includes(folded(query)) &&
      (filter === "Todos" ||
        (filter === "Favoritos" && p.favorite) ||
        (filter === "Reposição" && low.includes(p)) ||
        filter === "cat:" + folded(p.category)),
  );
  const { strict, opening, start: shiftStart } = data.shiftState;
  const current = entries.filter(
    (e) =>
      !e.terminal &&
      e.id > shiftStart &&
      (!strict || e.operator === data.me.id),
  );
  const close = current.find((e) => e.kind === "Fechamento");
  const shift = current.filter((e) => e.id > (close?.id || 0)),
    cash = paid(shift, "Dinheiro");
  const sales = entries.filter((e) =>
    ["Venda", "Estorno", "Devolução"].includes(e.kind),
  );
  const between = (a: Entry[], l: string, r: string) =>
    a.filter((e) => {
      const d = day(new Date(e.created));
      return d >= l && d <= r;
    });
  const rows = between(entries, from, to),
    sold = between(sales, from, to),
    recent = between(sales, ago(period - 1), day());
  const count = (a: Entry[]) => a.filter((e) => e.kind === "Venda").length;
  const expenses = summary?.expenses ?? 0;
  const balance = (e: Entry) =>
    e.kind === "Venda" &&
    entries.some((x) => x.reference === e.id && x.kind === "Estorno")
      ? 0
      : (e.kind === "Venda" ? e.payments.Fiado : e.amount) -
        entries
          .filter((x) => x.reference === e.id && x.kind === "Baixa")
          .reduce((n, x) => n + Math.abs(x.amount), 0);
  const bills = entries
    .filter((e) => e.due && balance(e) > 0)
    .sort((a, b) => a.due.localeCompare(b.due));
  const debt = (id?: number) =>
    bills
      .filter((e) => e.kind === "Venda" && (!id || e.contact === id))
      .reduce((n, e) => n + balance(e), 0);
  const soon = bills.filter((e) => e.due <= ago(-7));
  const costStock = products.reduce((n, p) => n + p.cost * p.stock, 0);
  const catalog = new Map(products.map((p) => [p.id, p]));
  const categories = Object.entries(summary?.categories || {});
  const rank = (summary?.products || []).flatMap((r) => {
    const p = catalog.get(r.id);
    return p ? [{ ...p, ...r }] : [];
  });
  function qty(p: Product, d: number) {
    change({
      ...cart,
      [p.id]: Math.max(0, Math.min(p.stock, (cart[p.id] || 0) + d)),
    });
  }
  function field(
    k: string,
    title: string,
    v?: string | number,
    type = "text",
    required = true,
  ) {
    return (
      <label>
        {title}
        <input
          name={k}
          onKeyDown={(e) => {
            if (k === "barcode" && e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.select();
            }
          }}
          defaultValue={v}
          type={type}
          required={required}
          min={
            type === "number"
              ? k === "price"
                ? 0.01
                : k === "q" && modal !== "Inventário"
                  ? 1
                  : 0
              : undefined
          }
          step={["credit", "price", "cost", "amount"].includes(k) ? ".01" : "1"}
        />
      </label>
    );
  }
  const payment = (
    <label>
      Forma de pagamento
      <select name="method">
        {methods.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
    </label>
  );
  const searchBox = (
    <div className="search">
      <Search />
      <input
        placeholder="Buscar produto ou código de barras"
        aria-label="Buscar produto"
        list="suggestions"
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (tab === 1 && e.key === "Enter" && query) {
            const p =
              products.find((p) => p.sku === query || p.barcode === query) ||
              (visible.length === 1 ? visible[0] : null);
            if (p) {
              qty(p, 1);
              search("");
            }
          }
        }}
      />
      <datalist id="suggestions">
        {visible.slice(0, 25).map((p) => (
          <option key={p.id} value={p.name}>
            {p.sku}
          </option>
        ))}
      </datalist>
    </div>
  );
  const newProduct = !restricted && (
    <button onClick={() => show("Cadastro")}>
      <Plus />
      Novo produto
    </button>
  );
  const dateRange = (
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
        <input type="date" value={to} onChange={(e) => end(e.target.value)} />
      </label>
      <button className="ghost" onClick={() => window.print()}>
        <Printer />
        Imprimir
      </button>
    </div>
  );
  function history(list: Entry[], title = "Últimas movimentações") {
    return (
      <section>
        <h3>{title}</h3>
        {list.length > limit && (
          <button className="ghost" onClick={() => expand(limit + 60)}>
            Mostrar mais · {limit} de {list.length}
          </button>
        )}
        {!list.length && <p>Nenhum registro neste período.</p>}
        {list.slice(0, limit).map((e) => (
          <article key={e.id}>
            <i>
              <ReceiptText />
            </i>
            <div className="grow">
              <b>
                {e.kind} · #{e.id}{" "}
                {data?.users.find((u) => u.id === e.operator)?.name}
                {e.terminal &&
                  " · " +
                    (data?.terminals?.find((t) => t.id === e.terminal)?.name ||
                      "Terminal " + e.terminal)}
                {e.approvedBy &&
                  " · Autorização: " +
                    (data?.users.find((u) => u.id === e.approvedBy)?.name ||
                      e.approvedBy)}
              </b>
              <small>
                {e.label} {contacts.find((c) => c.id === e.contact)?.name}
              </small>
              <small>
                {new Date(e.created).toLocaleString("pt-BR")} {e.method}
              </small>
            </div>
            <b>{money(e.amount)}</b>
            {e.kind === "Venda" && (
              <button
                className="plain"
                title="Ver venda"
                onClick={() => show("Comprovante", undefined, e)}
              >
                <ChevronRight />
              </button>
            )}
          </article>
        ))}
      </section>
    );
  }
  function pending(list: Entry[]) {
    return (
      <section>
        <h3>Contas em aberto</h3>
        {!list.length && <p>Nenhum vencimento pendente.</p>}
        {list.map((e) => (
          <article key={e.id}>
            <div className="grow">
              <b>
                {e.kind === "Venda"
                  ? contacts.find((c) => c.id === e.contact)?.name
                  : e.label}
              </b>
              <small className={e.due < day() ? "danger" : ""}>
                {e.kind === "A pagar" ? "Pagar" : "Receber"} até {date(e.due)}
              </small>
            </div>
            <b>{money(balance(e))}</b>
            <button onClick={() => show("Baixa", undefined, e)}>
              {e.kind === "A pagar" ? "Pagar" : "Receber"}
            </button>
          </article>
        ))}
      </section>
    );
  }
  function ring(list: Entry[]) {
    const amounts = [...methods, "Fiado"].map((m) =>
        Math.max(0, paid(list, m)),
      ),
      n = amounts.reduce((a, b) => a + b, 0);
    let angle = 0;
    const stops = amounts.map(
      (v, i) =>
        colors[i] +
        " " +
        angle +
        "deg " +
        (angle += (360 * v) / (n || 1)) +
        "deg",
    );
    return (
      <section>
        <h3>Formas de pagamento</h3>
        <div className="ringwrap">
          <div
            className="ring"
            style={{
              background: n
                ? "conic-gradient(" + stops.join(",") + ")"
                : "var(--line)",
            }}
          >
            <div>
              <small>Vendas</small>
              <b>{count(list)}</b>
            </div>
          </div>
          <div className="grow">
            {[...methods, "Fiado"].map((m, i) => (
              <div key={m} className="row legend">
                <span>
                  <em style={{ background: colors[i] }} />
                  {m}
                </span>
                <b>{money(paid(list, m))}</b>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }
  const alerts = (
    <section>
      <h3>Sua loja precisa de atenção</h3>
      {[
        [3, "Produtos para repor", low.length, Boxes],
        [6, "Contas vencidas ou próximas", soon.length, CalendarDays],
        [7, "Fiado a receber", money(debt()), BookOpen],
      ].map(([i, l, n, Icon]: any) => (
        <button
          className="plain alert"
          key={i}
          onClick={() => {
            nav(i);
            if (i === 3) choose("Reposição");
          }}
        >
          <Icon />
          {l}
          <b>{n}</b>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
  const suggested = Math.ceil(cost / (1 - (margin + fee) / 100));
  const calc = (
    <div className="calc">
      <h3>Simulador de preço</h3>
      <label>
        Margem desejada · {margin}%
        <input
          type="range"
          min="5"
          max="75"
          value={margin}
          onChange={(e) => rate(+e.target.value)}
        />
      </label>
      <label>
        Taxas · {fee}%
        <input
          type="range"
          min="0"
          max="15"
          step=".5"
          value={fee}
          onChange={(e) => tax(+e.target.value)}
        />
      </label>
      <b>Preço sugerido {money(suggested)}</b>
      <small>
        Resultado unitário {money(suggested * (1 - fee / 100) - cost)} · Taxas{" "}
        {money((suggested * fee) / 100)}
      </small>
      <button
        className="ghost"
        type="button"
        onClick={(e) => {
          (
            e.currentTarget.form!.elements.namedItem(
              "price",
            ) as HTMLInputElement
          ).value = (suggested / 100).toFixed(2);
        }}
      >
        Aplicar preço
      </button>
    </div>
  );
  return (
    <div
      className={
        "shell" + (dark ? " dark" : "") + (data.terminal ? " dedicated" : "")
      }
    >
      {menu && (
        <button
          className="shade"
          aria-label="Fechar menu"
          onClick={() => toggle(false)}
        />
      )}
      {!data.terminal && (
        <nav
          id="main-nav"
          aria-label="Módulos da loja"
          className={menu ? "shown" : ""}
        >
          {brand}
          {tabs.map((t, i) => {
            if (restricted && i !== 1) return null;
            const Icon = icons[i];
            return (
              <div key={t}>
                {[0, 5, 9].includes(i) && (
                  <small>
                    {i === 0
                      ? "Operação"
                      : i === 5
                        ? "Gestão"
                        : "Análise e ajustes"}
                  </small>
                )}
                <button
                  className={tab === i ? "current" : ""}
                  aria-current={tab === i ? "page" : undefined}
                  onClick={() => nav(i)}
                >
                  <Icon />
                  {t}
                  {i === 1 && <kbd>F2</kbd>}
                </button>
              </div>
            );
          })}
          <button
            className="exit"
            disabled={busy}
            onClick={() => run({}, "logout")}
          >
            <LogOut />
            Sair da loja
          </button>
        </nav>
      )}
      <div className="workspace">
        <header>
          {!data.terminal && (
            <button
              className="plain mobile"
              aria-label="Menu"
              aria-expanded={menu}
              aria-controls="main-nav"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
          )}
          <b>{tabs[tab]}</b>
          <div className="spacer" />
          <button className="plain" title="Alternar tema" onClick={mode}>
            {dark ? <Sun /> : <Moon />}
          </button>
          {!restricted && (
            <button className="plain" title="Alertas" onClick={() => nav(10)}>
              <Bell />
              {low.length + soon.length + expiring.length || ""}
            </button>
          )}
          <button
            className="plain profile"
            disabled={restricted}
            onClick={() => nav(11)}
          >
            <i>{shop.slice(0, 1)}</i>
            <span>
              {shop}
              <small>
                {data.me.name} ·{" "}
                {data.me.admin ? "Admin" : restricted ? "PDV" : "Operador"}
              </small>
            </span>
          </button>
        </header>
        <main>
          {data.syncDelayed && (
            <p role="alert">
              A sincronização com o portal está atrasada. Confira a conexão
              antes de alterar a assinatura.
            </p>
          )}
          {offline && (
            <p role="alert">
              Sem conexão · mantenha o aplicativo aberto. Apenas vendas em
              dinheiro sem desconto serão guardadas neste dispositivo.
            </p>
          )}
          {!!unsent.length && (
            <section>
              <h3>
                {unsent.length} {unsent.length === 1 ? "venda" : "vendas"}{" "}
                aguardando confirmação
              </h3>
              {unsent.map((t) => (
                <article key={t.key}>
                  {t.key.slice(0, 8)} ·{" "}
                  {new Date(t.when).toLocaleString("pt-BR")} · {money(t.amount)}
                  <details>
                    <summary>Conferir itens</summary>
                    {JSON.parse(t.encoded).items.map(
                      (i: { id: number; q: number; price: number }) => (
                        <p key={i.id}>
                          {i.q} × {catalog.get(i.id)?.name || "#" + i.id} ·{" "}
                          {money(i.price)}
                        </p>
                      ),
                    )}
                    <button
                      className="ghost"
                      disabled={busy || offline}
                      onClick={() => transfer(t)}
                    >
                      Encaminhar ao administrador
                    </button>
                  </details>
                </article>
              ))}
              <button disabled={busy || offline} onClick={reconcile}>
                Sincronizar vendas
              </button>
            </section>
          )}
          {data.me.admin &&
            (tab === 0 || tab === 5) &&
            entries
              .filter(
                (e) =>
                  e.kind === "Revisão" &&
                  !entries.some(
                    (x) => x.kind === "Resolvida" && x.reference === e.id,
                  ),
              )
              .map((e) => (
                <section key={e.id}>
                  <h3>
                    Conferir venda offline #{e.id} ·{" "}
                    {data.users.find((u) => u.id === e.operator)?.name}
                  </h3>
                  <p>{e.label}</p>
                  <p>
                    Sem baixa de estoque ou lançamento no caixa. Confira o
                    pagamento e registre a venda se necessário.
                  </p>
                  <button onClick={() => show("Resolvida", undefined, e)}>
                    Registrar resolução
                  </button>
                </section>
              ))}
          {data.terminal && (
            <Counter
              data={data}
              busy={busy}
              cart={!!lines.length}
              onSwitch={switchOperator}
              onExit={() => void run({}, "logout")}
              onRelease={() => show("Gerência")}
              onCancel={(id, amount) =>
                show("Estorno", undefined, { id, amount } as Entry)
              }
            />
          )}
          {strict && tab === 1 && (
            <section className="row">
              <strong>
                {opening ? "Caixa aberto" : "Caixa fechado"} · {data.me.name}
              </strong>
              {data.shiftState.occupied ? (
                <span>O operador anterior precisa fechar o caixa.</span>
              ) : (
                <button
                  onClick={() => show(opening ? "Fechamento" : "Abertura")}
                >
                  {opening ? "Fechar caixa" : "Abrir caixa"}
                </button>
              )}
            </section>
          )}
          <div className="row heading">
            <div>
              <h1>
                {tab === 0
                  ? new Date().getHours() < 12
                    ? "Bom dia!"
                    : new Date().getHours() < 18
                      ? "Boa tarde!"
                      : "Boa noite!"
                  : tabs[tab]}
              </h1>
              <p>
                {
                  [
                    "Veja como está seu comércio.",
                    "Busque um produto ou use o leitor de código de barras.",
                    products.length + " produtos cadastrados",
                    low.length + " produtos no mínimo ou abaixo",
                    "Entradas de mercadorias e custos",
                    "Movimentos desde o último fechamento",
                    "Receitas, despesas e vencimentos",
                    "Caderneta digital e histórico de compras",
                    "Contatos e histórico de compras",
                    "Desempenho por período",
                    "Veja o que os números da loja mostram.",
                    "Personalize este dispositivo.",
                  ][tab]
                }
              </p>
            </div>
            <div className="actions">
              {tab === 0 && (
                <>
                  <select
                    aria-label="Período"
                    value={period}
                    onChange={(e) => range(+e.target.value)}
                  >
                    <option value={1}>Hoje</option>
                    <option value={7}>Últimos 7 dias</option>
                    <option value={30}>Últimos 30 dias</option>
                  </select>
                  <button onClick={() => nav(1)}>
                    <Plus />
                    Nova venda
                  </button>
                </>
              )}
              {[1, 2, 3, 4].includes(tab) && newProduct}
              {tab === 4 && (
                <button onClick={() => nav(3)}>
                  <Plus />
                  Registrar entrada
                </button>
              )}
              {[7, 8].includes(tab) && (
                <button
                  onClick={() => show(tab === 7 ? "Cliente" : "Fornecedor")}
                >
                  <Plus />
                  {tab === 7 ? "Novo cliente" : "Novo fornecedor"}
                </button>
              )}
              {[9, 6].includes(tab) && dateRange}
            </div>
          </div>
          {notice && <p role="status">{notice}</p>}{" "}
          {data.me.admin && (
            <Counting
              key={dataIdentity()}
              identity={dataIdentity()}
              active={tab === 3}
              products={products}
              entries={entries}
              users={data.users}
              busy={busy}
              run={run}
            />
          )}
          {[0, 1, 3, 10].includes(tab) && !!(low.length + expiring.length) && (
            <section className="stock-warning" role="status">
              <div className="row">
                <div>
                  <b>Alertas de estoque</b>
                  <div>
                    {out.length} sem estoque · {low.length - out.length} no
                    mínimo ou abaixo · {expiring.length} com validade vencida ou
                    em até 7 dias
                  </div>
                </div>
                {!restricted && low.length > 0 && (
                  <button
                    className="ghost"
                    onClick={() => {
                      nav(3);
                      choose("Reposição");
                    }}
                  >
                    Ver reposição
                  </button>
                )}
              </div>
              {expiring.map((p) => (
                <div key={p.id}>
                  {p.name} · {p.expiry < day() ? "Venceu em" : "Vence em"}{" "}
                  {date(p.expiry)}
                </div>
              ))}
            </section>
          )}
          {error && !modal && <p role="alert">{error}</p>}
          {tab === 0 && data.me.admin && (
            <>
              <LiveCounters key={owner} identity={owner} />
              <ClosedCounters
                entries={entries}
                terminals={data.terminals || []}
                users={data.users}
                busy={busy}
                refresh={() => void run()}
              />
            </>
          )}
          {tab === 0 && (
            <>
              <Stats
                values={[
                  [
                    period === 1 ? "Vendas de hoje" : "Vendas",
                    sum(recent),
                    count(recent) === 1
                      ? "1 venda realizada"
                      : count(recent) + " vendas realizadas",
                  ],
                  [
                    "Lucro bruto",
                    sum(recent, "margin"),
                    "Margem de " +
                      (sum(recent)
                        ? (
                            (100 * sum(recent, "margin")) /
                            sum(recent)
                          ).toLocaleString("pt-BR", {
                            maximumFractionDigits: 1,
                          })
                        : 0) +
                      "%",
                  ],
                  ["Caixa físico", cash, "Dinheiro disponível"],
                  [
                    "Estoque a custo",
                    costStock,
                    products.reduce((n, p) => n + p.stock, 0) + " unidades",
                  ],
                ]}
              />
              <div className="duo">
                <section>
                  <div className="row">
                    <h3>Desempenho de vendas</h3>
                    <small>Últimos 7 dias</small>
                  </div>
                  <strong>{money(sum(between(sales, ago(6), day())))}</strong>
                  <Chart
                    days={days()}
                    values={days().map((d) => sum(between(sales, d, d)))}
                  />
                </section>
                <div className="stack">
                  <section className="quick">
                    <h3>Ações rápidas</h3>
                    <button onClick={() => nav(1)}>
                      <ScanBarcode />
                      Nova venda
                      <ArrowUpRight />
                    </button>
                    <button onClick={() => nav(3)}>
                      <Package />
                      Entrada de produtos
                      <ArrowUpRight />
                    </button>
                    <button onClick={() => show("Despesa")}>
                      <Wallet />
                      Lançar despesa
                      <ArrowUpRight />
                    </button>
                  </section>
                </div>
              </div>
              <div className="duo">
                {ring(recent)}
                {alerts}
              </div>
              {history(sales.slice(0, 5), "Vendas recentes")}
            </>
          )}
          {[1, 2, 3].includes(tab) && (
            <div className={tab === 1 ? "pos" : ""}>
              <div>
                {searchBox}
                <div className="chips">
                  {["Todos", tab === 3 ? "Reposição" : "Favoritos"].map((c) => (
                    <button
                      className={filter === c ? "picked" : "ghost"}
                      key={c}
                      onClick={() => choose(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="catalog-tools">
                  <label>
                    Filtrar por categoria
                    <select
                      value={filter.startsWith("cat:") ? filter : "Todos"}
                      onChange={(e) => {
                        choose(e.target.value);
                        expand(60);
                      }}
                    >
                      <option value="Todos">Todas as categorias</option>
                      <option value="cat:">Sem categoria</option>
                      {listValues("category").map((v) => (
                        <option key={v} value={"cat:" + folded(v)}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  {tab === 2 && !restricted && (
                    <div className="actions">
                      {Object.values(lists).map((k) => (
                        <button
                          className="ghost"
                          key={k}
                          onClick={() => show(k)}
                        >
                          + {k}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {data.me.admin && tab === 2 && (
                  <ManageLists
                    products={products}
                    entries={entries}
                    busy={busy}
                    run={run}
                  />
                )}

                {visible.length > limit && (
                  <button className="ghost" onClick={() => expand(limit + 60)}>
                    Mostrar mais · {limit} de {visible.length} produtos
                  </button>
                )}
                {!visible.length ? (
                  <section className="empty">
                    <Box />
                    <h3>
                      {products.length
                        ? "Nenhum produto neste filtro"
                        : "Comece pelo primeiro produto"}
                    </h3>
                    <p>
                      {products.length
                        ? "Tente outro nome, código ou categoria."
                        : restricted
                          ? "Peça ao administrador para cadastrar produtos."
                          : "Informe o preço e a quantidade disponível para começar a vender."}
                    </p>
                    {products.length ? (
                      <button
                        onClick={() => {
                          choose("Todos");
                          search("");
                        }}
                      >
                        Limpar filtros
                      </button>
                    ) : (
                      newProduct
                    )}
                  </section>
                ) : tab === 1 ? (
                  <div className="tiles">
                    {visible.slice(0, limit).map((p, i) => (
                      <button
                        key={p.id}
                        disabled={p.stock <= (cart[p.id] || 0)}
                        onClick={() => qty(p, 1)}
                      >
                        <i className={"tone" + (i % 4)}>
                          {p.favorite ? <Star /> : <Package />}
                        </i>
                        <small>
                          {p.sku} ·{" "}
                          {p.stock
                            ? Math.max(0, p.stock - (cart[p.id] || 0)) +
                              " " +
                              p.unit +
                              " disponíveis"
                            : "Esgotado"}
                        </small>
                        <b>{p.name}</b>
                        <div className="row">
                          {money(p.price)}
                          <Plus />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <section>
                    {visible.slice(0, limit).map((p) => (
                      <article key={p.id}>
                        <div className="grow">
                          <b>{p.name}</b>
                          <small>
                            {p.sku} · {p.category} {p.location}
                          </small>
                          <small
                            className={p.stock <= p.minimum ? "danger" : ""}
                          >
                            {p.stock} {p.unit} · Mín. {p.minimum}
                            {p.expiry && " · Val. " + date(p.expiry)}
                          </small>
                        </div>
                        <b>{money(p.price)}</b>
                        <div className="actions">
                          {tab === 3 ? (
                            ["Compra", "Perda", "Inventário"].map((m) => (
                              <button
                                className={m === "Compra" ? "" : "ghost"}
                                key={m}
                                onClick={() => show(m, p)}
                              >
                                {m === "Compra" ? "Entrada" : m}
                              </button>
                            ))
                          ) : (
                            <button
                              title="Editar"
                              className="ghost"
                              onClick={() => show("Edição", p)}
                            >
                              <PenLine />
                              Editar
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </section>
                )}
                {tab === 3 &&
                  history(
                    entries.filter((e) => e.items.length > 0),
                    "Movimentações de estoque",
                  )}
              </div>
              {tab === 1 && (
                <aside>
                  <h3>Itens da venda</h3>
                  {!lines.length && (
                    <div className="empty">
                      <ShoppingCart />
                      <p>O carrinho está vazio.</p>
                    </div>
                  )}
                  {lines.map((p) => (
                    <article key={p.id}>
                      <div className="grow">
                        <b>{p.name}</b>
                        <small>
                          {money(p.price)} por {p.unit}
                        </small>
                        <small
                          aria-live="polite"
                          className={
                            p.stock - cart[p.id] <= p.minimum ? "danger" : ""
                          }
                        >
                          Em estoque: {p.stock} {p.unit} · Disponível para
                          adicionar: {Math.max(0, p.stock - cart[p.id])}{" "}
                          {p.unit}
                          {p.stock - cart[p.id] <= p.minimum ? " · Repor" : ""}
                        </small>
                        <div className="actions">
                          <button
                            aria-label={"Diminuir quantidade de " + p.name}
                            className="ghost"
                            onClick={() => qty(p, -1)}
                          >
                            <Minus />
                          </button>
                          {cart[p.id]}
                          <button
                            className="ghost"
                            aria-label={"Aumentar quantidade de " + p.name}
                            disabled={cart[p.id] >= p.stock}
                            onClick={() => qty(p, 1)}
                          >
                            <Plus />
                          </button>
                        </div>
                      </div>
                      <b>{money(cart[p.id] * p.price)}</b>
                    </article>
                  ))}
                  <div className="row">
                    Subtotal<strong>{money(subtotal)}</strong>
                  </div>
                  <div className="chips">
                    {(restricted ? methods : [...methods, "Fiado"]).map((m) => (
                      <button
                        className={method === m ? "picked" : "ghost"}
                        key={m}
                        onClick={() => pay(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <button
                    className="wide"
                    disabled={!subtotal || (!!data.terminal && !opening)}
                    onClick={() => show("Venda")}
                  >
                    Finalizar venda <kbd>F4</kbd>
                  </button>
                </aside>
              )}
            </div>
          )}
          {tab === 4 && data.me.admin && data.shop.document?.length === 14 && (
            <Fiscal
              identity={owner}
              products={products}
              refresh={() => void run()}
            />
          )}
          {tab === 4 &&
            history(
              entries.filter((e) => e.kind === "Compra"),
              "Compras registradas",
            )}
          {tab === 5 && (
            <>
              <section>
                <h3>Dinheiro esperado</h3>
                <strong>{money(cash)}</strong>
                <div className="actions">
                  {["Abertura", "Suprimento", "Sangria", "Fechamento"].map(
                    (m) => (
                      <button key={m} onClick={() => show(m)}>
                        {m}
                      </button>
                    ),
                  )}
                </div>
              </section>
              {ring(
                shift.filter((e) =>
                  ["Venda", "Estorno", "Devolução"].includes(e.kind),
                ),
              )}
              {history(shift, "Expediente atual")}
              {history(
                entries.filter((e) => e.kind === "Fechamento"),
                "Fechamentos",
              )}
            </>
          )}
          {[6, 9].includes(tab) && !summary && (
            <p role="status">{issue || "Calculando relatório…"}</p>
          )}
          {[6, 9].includes(tab) && summary && (
            <>
              <Stats
                values={[
                  [
                    "Faturamento",
                    summary.revenue,
                    summary.sales === 1 ? "1 venda" : summary.sales + " vendas",
                  ],
                  ["Lucro bruto", summary.profit, "Após custo dos produtos"],
                  ["Despesas", expenses, "Inclui contas pagas"],
                  [
                    "Resultado estimado",
                    summary.profit - expenses,
                    "Lucro bruto − despesas",
                  ],
                ]}
              />
              {tab === 6 ? (
                <>
                  <section>
                    <div className="actions">
                      {["Despesa", "A pagar", "A receber"].map((m) => (
                        <button key={m} onClick={() => show(m)}>
                          <Plus />
                          {m}
                        </button>
                      ))}
                    </div>
                  </section>
                  {pending(bills)}
                  <section>
                    <h3>Conciliação de cartões</h3>
                    <p>
                      Confira as vendas do período com o extrato. A diferença
                      entre o bruto e o líquido entra como taxa na data da
                      conferência.
                    </p>
                    {sold
                      .filter(
                        (e) =>
                          e.kind === "Venda" &&
                          (e.payments.Crédito || e.payments.Débito),
                      )
                      .slice(0, limit)
                      .map((e) =>
                        ["Crédito", "Débito"].map((m) => {
                          const children = entries.filter(
                            (x) => x.reference === e.id,
                          );
                          const gross =
                            e.payments[m] +
                            children
                              .filter((x) => x.kind === "Devolução")
                              .reduce((n, x) => n + (x.payments[m] || 0), 0);
                          if (
                            !gross ||
                            children.some((x) => x.kind === "Estorno")
                          )
                            return null;
                          const settled = children.find(
                            (x) => x.kind === "Conciliação" && x.method === m,
                          );
                          return (
                            <article key={e.id + m}>
                              #{e.id} · {m} · {money(gross)}
                              {settled ? (
                                <b>Taxa {money(-settled.amount)}</b>
                              ) : (
                                <button
                                  onClick={() => {
                                    cardMethod(m);
                                    show("Conciliação", undefined, e);
                                  }}
                                >
                                  Conferir
                                </button>
                              )}
                            </article>
                          );
                        }),
                      )}
                  </section>
                  {history(
                    rows.filter((e) => Object.keys(e.payments).length > 0),
                  )}
                </>
              ) : (
                <>
                  <div className="duo">
                    {ring(sold)}
                    <section>
                      <h3>Lucro bruto por categoria</h3>
                      {Array.from(categories, ([group, profit]) => (
                        <article key={group}>
                          {group}
                          <b>{money(profit)}</b>
                        </article>
                      ))}
                    </section>
                    <section>
                      <h3>Curva ABC por receita líquida</h3>
                      <p>
                        A até 80% · B até 95% · C restante. Giro = unidades
                        vendidas líquidas ÷ estoque médio diário até hoje.
                      </p>
                      {(() => {
                        const list = rank
                          .filter((p) => p.revenue > 0)
                          .sort((a, b) => b.revenue - a.revenue);
                        const all = list.reduce((n, p) => n + p.revenue, 0);
                        let acc = 0;
                        return list.map((p) => {
                          const share = acc / all;
                          acc += p.revenue;
                          return (
                            <article key={p.id}>
                              <span>
                                {share < 0.8 ? "A" : share < 0.95 ? "B" : "C"} ·{" "}
                                {p.name}
                                <small>
                                  {" "}
                                  ·{" "}
                                  {p.average && p.average > 0
                                    ? "média " +
                                      p.average.toFixed(2) +
                                      " · giro " +
                                      (p.sold / p.average).toFixed(2) +
                                      "×"
                                    : p.average === null
                                      ? "histórico insuficiente"
                                      : "sem saldo médio"}
                                </small>
                              </span>
                              <b>{money(p.revenue)}</b>
                            </article>
                          );
                        });
                      })()}
                    </section>
                    <section>
                      <h3>Ticket médio</h3>
                      <strong>
                        {money(summary.revenue / (summary.sales || 1))}
                      </strong>
                      <h3>Produtos mais vendidos</h3>
                      {rank
                        .filter((p) => p.sold > 0)
                        .slice(0, 10)
                        .map((p) => (
                          <article key={p.id}>
                            {p.name}
                            <b>
                              {p.sold} {p.unit}
                            </b>
                          </article>
                        ))}
                    </section>
                  </div>
                  {history(sold, "Vendas no período")}
                </>
              )}
            </>
          )}
          {[7, 8].includes(tab) && (
            <>
              <section>
                <h3>
                  {tab === 7
                    ? "Fiado a receber · " + money(debt())
                    : "Fornecedores cadastrados"}
                </h3>
                {!(tab === 7 ? clients : suppliers).length && (
                  <p>Nenhum cadastro ainda.</p>
                )}
                <label>
                  {tab === 7 ? "Buscar cliente" : "Buscar fornecedor"}
                  <input
                    type="search"
                    list="contact-options"
                    placeholder="Nome ou telefone"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <datalist id="contact-options">
                  {(tab === 7 ? clients : suppliers)
                    .filter((c) =>
                      folded(c.name + " " + c.phone).includes(folded(query)),
                    )
                    .slice(0, 25)
                    .map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.phone}
                      </option>
                    ))}
                </datalist>
                {(tab === 7 ? clients : suppliers)
                  .filter((c) =>
                    folded(c.name + " " + c.phone).includes(folded(query)),
                  )
                  .map((c) => (
                    <button
                      className="plain alert"
                      key={c.id}
                      onClick={() => view(c)}
                    >
                      <span>
                        {c.name}
                        <small>{c.phone}</small>
                      </span>
                      <b>{tab === 7 ? money(debt(c.id)) : "Ver compras"}</b>
                      <ChevronRight />
                    </button>
                  ))}
              </section>
              {person && (
                <section>
                  <div className="row">
                    <h3>{person.name}</h3>
                    <button
                      aria-label="Fechar detalhes do contato"
                      className="plain"
                      onClick={() => view(undefined)}
                    >
                      <X />
                    </button>
                  </div>
                  {tab === 7 && (
                    <p>
                      Limite {money(person.credit)} · Disponível{" "}
                      {money(person.credit - debt(person.id))}
                    </p>
                  )}
                  {history(
                    entries.filter((e) => e.contact === person.id),
                    "Histórico",
                  )}
                </section>
              )}
              {tab === 7 &&
                pending(
                  bills.filter(
                    (e) =>
                      e.kind === "Venda" &&
                      (!person || e.contact === person.id),
                  ),
                )}
            </>
          )}
          {tab === 10 && (
            <>
              {alerts}
              <section>
                <h3>Quanto lucrei este mês?</h3>
                <p>
                  Lucro bruto de{" "}
                  {money(
                    sum(
                      between(sales, day().slice(0, 8) + "01", day()),
                      "margin",
                    ),
                  )}{" "}
                  antes das despesas.
                </p>
                <h3>Como estão as vendas?</h3>
                <p>
                  Últimos sete dias ·{" "}
                  {money(sum(between(sales, ago(6), day())))}. Sete dias
                  anteriores · {money(sum(between(sales, ago(13), ago(7))))}.
                </p>
                <h3>O que preciso comprar?</h3>
                {!low.length && <p>Nenhum produto abaixo do mínimo.</p>}
                {low.map((p) => (
                  <article key={p.id}>
                    {p.name}
                    <b>
                      {Math.max(1, p.minimum * 2 - p.stock)} {p.unit} para repor
                    </b>
                  </article>
                ))}
              </section>
              {pending(soon)}
            </>
          )}
          {tab === 11 && (
            <>
              <Team data={data} busy={busy} run={run} />
              {data.me.admin && data.shop.document?.length === 14 && (
                <Fiscal
                  identity={owner}
                  products={products}
                  config
                  refresh={() => void run()}
                />
              )}
              {data.me.admin && (
                <Devices
                  stations={data.terminals || []}
                  busy={busy || !!unsent.length}
                  run={run}
                />
              )}
              {data.me.admin && (
                <section>
                  <h3>Controle de caixa</h3>
                  <p>
                    {strict
                      ? "Cada operador abre e confere seu caixa."
                      : "A equipe compartilha o caixa."}{" "}
                    Feche os caixas antes de alterar.
                  </p>
                  <button
                    disabled={busy}
                    onClick={() => run({ kind: "Turnos", enabled: !strict })}
                  >
                    {strict
                      ? "Compartilhar caixa"
                      : "Exigir turno por operador"}
                  </button>
                </section>
              )}
              <section>
                <button onClick={mode}>
                  Usar tema {dark ? "claro" : "escuro"}
                </button>
                <p>
                  F2 · Abrir frente de caixa
                  <br />
                  F4 · Finalizar venda
                  <br />
                  Esc · Fechar janela
                </p>
              </section>
            </>
          )}
        </main>
      </div>
      {modal && (
        <div className="overlay">
          <form
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-label={modal}
            data-paper={modal === "Comprovante" ? paper : undefined}
            onKeyDown={(e) => {
              if (e.key !== "Tab") return;
              const nodes = Array.from(
                e.currentTarget.querySelectorAll<HTMLElement>(
                  "button:enabled,input:enabled,select:enabled,textarea:enabled",
                ),
              ).filter((n) => n.offsetWidth);
              const first = nodes[0],
                last = nodes.at(-1);
              if (
                e.shiftKey &&
                (e.target === first || e.target === e.currentTarget)
              ) {
                e.preventDefault();
                last?.focus();
              } else if (!e.shiftKey && e.target === last) {
                e.preventDefault();
                first?.focus();
              }
            }}
            className="dialog"
            onSubmit={submit}
          >
            <div className="row">
              <h2>{modal === "Cadastro" ? "Novo produto" : modal}</h2>
              <button
                className="plain"
                type="button"
                aria-label="Fechar"
                disabled={busy}
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {item && (
              <p>
                {item.name} · {item.stock} {item.unit}
              </p>
            )}
            {(Object.keys(lists) as ListKey[])
              .filter((k) => lists[k] === modal)
              .map((k) => (
                <div key={k}>
                  {field("label", "Nome da " + modal.toLowerCase())}
                  <p>Esta lista é compartilhada pela equipe da loja.</p>
                  <div className="list-preview">
                    {listValues(k).map((v) => (
                      <span key={v}>{v}</span>
                    ))}
                  </div>
                </div>
              ))}
            {["Cadastro", "Edição"].includes(modal) && (
              <>
                {field("name", "Nome do produto", item?.name)}
                {data.shop.document?.length === 14 && (
                  <ProductFiscal key={item?.id || "new"} value={item?.fiscal} />
                )}
                <div className="pair">
                  {field("sku", "Código interno", item?.sku)}
                  {field(
                    "barcode",
                    "Código de barras",
                    item?.barcode,
                    "text",
                    false,
                  )}
                  {(["category", "unit", "location"] as const).map((k) => (
                    <PickList
                      create={run}
                      key={k}
                      name={k}
                      title={lists[k]}
                      values={listValues(k)}
                      initial={
                        (k === "category"
                          ? categoriesByKey
                          : dictionaries(k)
                        ).get(keyOf(k, item?.[k] || "")) ||
                        (k === "unit"
                          ? dictionaries("unit").get("un") || ""
                          : "")
                      }
                    />
                  ))}
                  {field("expiry", "Validade", item?.expiry, "date", false)}
                  <label>
                    Custo (R$)
                    <input
                      type="number"
                      name="cost"
                      min="0"
                      step=".01"
                      required
                      defaultValue={cost / 100}
                      onChange={(e) => setCost(cents(e.target.value))}
                    />
                  </label>
                  {field(
                    "price",
                    "Venda (R$)",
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
                </div>
                <PickList
                  create={run}
                  key={"supplier-" + (item?.id || 0)}
                  name="supplier"
                  title="Fornecedor"
                  initial={item?.supplier}
                  values={Array.from(
                    new Set([
                      ...suppliers.map((s) => s.name),
                      item?.supplier || "",
                    ]),
                  ).filter(Boolean)}
                />
                <label className="flex">
                  <input
                    type="checkbox"
                    defaultChecked={item?.favorite}
                    name="favorite"
                  />
                  Favorito no PDV
                </label>
                <details>
                  <summary>Simular preço de venda</summary>
                  {calc}
                </details>
              </>
            )}
            {modal === "Venda" && (
              <>
                {(data.shop.document?.length === 14 ||
                  data.shop.fiscalCompany) && (
                  <FiscalCheckout
                    identity={owner}
                    items={lines.map((p) => ({
                      id: p.id,
                      q: cart[p.id],
                      price: p.price,
                      rebate: rebates[p.id] || 0,
                    }))}
                    discount={discount}
                    admin={data.me.admin}
                    onChange={setFiscalSelection}
                  />
                )}
                <p>
                  {lines.length} itens · {money(subtotal)}
                </p>
                {(!restricted || data.terminal) && (
                  <details>
                    <summary>Desconto por item</summary>
                    {lines.map((p) => (
                      <label key={p.id}>
                        {p.name} · {money(cart[p.id] * p.price)}
                        <input
                          type="number"
                          step=".01"
                          min="0"
                          max={(cart[p.id] * p.price - 1) / 100}
                          defaultValue="0"
                          onChange={(e) =>
                            reducePrice({
                              ...rebates,
                              [p.id]: cents(e.target.value),
                            })
                          }
                        />
                      </label>
                    ))}
                  </details>
                )}
                {(!restricted || data.terminal) && (
                  <label>
                    Desconto (R$)
                    <input
                      type="number"
                      min="0"
                      step=".01"
                      max={(subtotal - 1) / 100}
                      defaultValue="0"
                      onChange={(e) => cut(cents(e.target.value))}
                    />
                  </label>
                )}
                <label>
                  Segundo pagamento
                  <select
                    value={second}
                    onChange={(e) => {
                      split(e.target.value);
                      divide(0);
                    }}
                  >
                    <option value="">Sem divisão</option>
                    {methods
                      .filter((m) => m !== method)
                      .map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                  </select>
                </label>
                {second && (
                  <label>
                    Valor em {second}
                    <input
                      type="number"
                      step=".01"
                      min=".01"
                      max={(total - 1) / 100}
                      required
                      onChange={(e) => divide(cents(e.target.value))}
                    />
                  </label>
                )}
                <h3>
                  {method} · {money(total - partial)}
                </h3>
                {method === "Fiado" && (
                  <>
                    <PickList
                      create={run}
                      name="contact"
                      title="Cliente"
                      values={clients.map((c) => ({
                        value: String(c.id),
                        label:
                          c.name +
                          " · #" +
                          c.id +
                          " · " +
                          money(c.credit - debt(c.id)) +
                          " disponíveis",
                        search: c.phone,
                      }))}
                    />
                    {field("due", "Vencimento", undefined, "date")}
                  </>
                )}
                {(method === "Dinheiro" || second === "Dinheiro") && (
                  <>
                    <label>
                      Dinheiro entregue (R$)
                      <input
                        type="number"
                        step=".01"
                        required
                        min={
                          (method === "Dinheiro" ? total - partial : partial) /
                          100
                        }
                        onChange={(e) => give(cents(e.target.value))}
                      />
                    </label>
                    <p>
                      Troco{" "}
                      {money(
                        Math.max(
                          0,
                          received -
                            (method === "Dinheiro" ? total - partial : partial),
                        ),
                      )}
                    </p>
                  </>
                )}
                <strong>Total {money(total)}</strong>
              </>
            )}
            {["Cliente", "Fornecedor"].includes(modal) && (
              <>
                {field("name", "Nome")}
                {field("phone", "Telefone", "", "tel", false)}
                {modal === "Cliente" &&
                  field("credit", "Limite de fiado (R$)", 0, "number")}
              </>
            )}
            {["Compra", "Perda", "Inventário"].includes(modal) && (
              <>
                {modal === "Compra" ? (
                  <>
                    <PickList
                      create={run}
                      name="contact"
                      title="Fornecedor"
                      initial={String(
                        suppliers.find((c) => c.name === item?.supplier)?.id ||
                          "",
                      )}
                      values={suppliers.map((c) => ({
                        value: String(c.id),
                        label: c.name,
                        search: c.phone,
                      }))}
                    />
                    {field(
                      "cost",
                      "Custo unitário (R$)",
                      item!.cost / 100,
                      "number",
                    )}
                    {payment}
                    {extras.map((k) => (
                      <fieldset key={k}>
                        <legend>Outro produto</legend>
                        <PickList
                          name={"product" + k}
                          title="Produto"
                          values={products
                            .filter((p) => p.id !== item?.id)
                            .map((p) => ({
                              value: String(p.id),
                              label: p.name + " · " + p.sku,
                              search: p.barcode || "",
                            }))}
                        />
                        <label>
                          Custo unitário (R$)
                          <input
                            required
                            type="number"
                            step=".01"
                            min="0"
                            name={"cost" + k}
                          />
                        </label>
                        <label>
                          Quantidade
                          <input
                            required
                            type="number"
                            min="1"
                            name={"qty" + k}
                          />
                        </label>
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => more(extras.filter((x) => x !== k))}
                        >
                          Remover
                        </button>
                      </fieldset>
                    ))}
                    <button
                      type="button"
                      className="ghost"
                      onClick={() =>
                        more([...extras, (extras.at(-1) || 0) + 1])
                      }
                    >
                      Adicionar outro produto
                    </button>
                  </>
                ) : (
                  field("label", "Motivo")
                )}
                {field(
                  "q",
                  modal === "Inventário" ? "Quantidade contada" : "Quantidade",
                  modal === "Inventário" ? item?.stock : 1,
                  "number",
                )}
              </>
            )}
            {[
              "Despesa",
              "A pagar",
              "A receber",
              "Sangria",
              "Suprimento",
              "Abertura",
            ].includes(modal) && (
              <>
                {field(
                  "label",
                  "Descrição",
                  modal === "Abertura" ? "Fundo de troco" : "",
                )}
                {field("amount", "Valor (R$)", undefined, "number")}
                {modal === "Despesa" && payment}
                {modal.startsWith("A ") &&
                  field("due", "Vencimento", undefined, "date")}
              </>
            )}
            {modal === "Fechamento" && (
              <>
                <p>
                  {!restricted && <>Esperado {money(cash)} em dinheiro. </>}O
                  próximo expediente começa zerado.
                </p>
                {field("amount", "Dinheiro contado (R$)", undefined, "number")}
              </>
            )}
            {modal === "Resolvida" && ref && (
              <>
                <p>
                  Conferência #{ref.id} · {ref.label}
                </p>
                {field(
                  "label",
                  "Informe a solução e o número da venda, se houver",
                )}
              </>
            )}
            {modal === "Conciliação" && ref && (
              <>
                <p>
                  Venda #{ref.id} · {card}
                </p>
                <input type="hidden" name="method" value={card} />
                {field("amount", "Líquido recebido (R$)", undefined, "number")}
                {field("label", "Referência do extrato")}
              </>
            )}
            {modal === "Baixa" && ref && (
              <>
                <p>Saldo {money(balance(ref))}</p>
                {field(
                  "amount",
                  "Valor da baixa (R$)",
                  balance(ref) / 100,
                  "number",
                )}
                {payment}
              </>
            )}
            {modal === "Devolução" && ref && (
              <>
                <label>
                  Item da venda #{ref.id}
                  <select name="id" required>
                    {ref.items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} · vendido {i.q}
                      </option>
                    ))}
                  </select>
                </label>
                {field("q", "Quantidade devolvida", 1, "number")}
                {field("label", "Motivo")}
                <p>
                  Retorna ao estoque e registra o reembolso proporcional no meio
                  de pagamento original. Faça o reembolso ao cliente
                  separadamente.
                </p>
              </>
            )}
            {modal === "Gerência" && (
              <p>
                Restaurar o acesso por perfil neste terminal e encerrar a
                sessão? Feche o caixa antes de continuar.
              </p>
            )}
            {data.terminal &&
              (modal === "Gerência" ||
                modal === "Estorno" ||
                (modal === "Venda" &&
                  (discount > 0 || Object.values(rebates).some(Boolean)))) && (
                <Approval managers={data.managers || []} />
              )}
            {modal === "Estorno" && ref && (
              <p>
                Estornar a venda #{ref.id} de {money(ref.amount)} e devolver os
                itens ao estoque?
              </p>
            )}
            {modal === "Comprovante" && ref && (
              <>
                {ref.kind === "Venda" &&
                  (data.shop.document?.length === 14 ||
                    data.shop.fiscalCompany) && (
                    <Issue
                      key={ref.id}
                      identity={owner}
                      sale={ref.id}
                      initialModel={
                        ref.fiscalModel || ref.items[0]?.fiscalQuote?.model
                      }
                      admin={data.me.admin}
                    />
                  )}
                <h3>{shop}</h3>
                {!!(
                  ref.fiscalAdditional || ref.items[0]?.fiscalQuote?.extra
                ) && (
                  <p>
                    Tributos adicionais ·{" "}
                    {money(
                      ref.fiscalAdditional ||
                        ref.items[0]?.fiscalQuote?.extra ||
                        0,
                    )}
                  </p>
                )}
                {data.terminal && (
                  <small>
                    {data.terminal.name} · {data.me.name}
                  </small>
                )}
                <small>
                  Venda #{ref.id} ·{" "}
                  {new Date(ref.created).toLocaleString("pt-BR")} · Sem valor
                  fiscal
                </small>
                {ref.items.map((i) => (
                  <article key={i.id}>
                    {i.q} × {i.name} · {money(i.price)} cada
                    <b>{money(i.q * i.price)}</b>
                    {!!i.rebate && (
                      <small>Desconto do item {money(i.rebate)}</small>
                    )}
                  </article>
                ))}
                <p>Desconto {money(ref.discount)}</p>
                <strong>Total {money(ref.amount)}</strong>
                {Object.entries(ref.payments).map(([m, v]) => (
                  <p key={m}>
                    {m} · {money(v)}
                  </p>
                ))}
                {entries.some(
                  (e) => e.kind === "Estorno" && e.reference === ref.id,
                ) && <b>Venda estornada</b>}
                <div className="no-print">
                  {afterSale.length > 0 && (
                    <div className="stock-warning">
                      Repor estoque ·{" "}
                      {afterSale
                        .map(
                          (p) => p.name + " (" + p.stock + " " + p.unit + ")",
                        )
                        .join(", ")}
                    </div>
                  )}
                  {!restricted &&
                    ref.method !== "Fiado" &&
                    Object.keys(ref.payments).length === 1 &&
                    !entries.some(
                      (e) => e.reference === ref.id && e.kind === "Estorno",
                    ) && (
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => show("Devolução", undefined, ref)}
                      >
                        Devolver item
                      </button>
                    )}
                  <h3>Deseja imprimir o cupom?</h3>
                  <label>
                    Papel térmico
                    <select
                      value={paper}
                      onChange={(e) => {
                        paperSize(e.target.value);
                        localStorage.paper = e.target.value;
                      }}
                    >
                      <option value="80">80 mm</option>
                      <option value="58">58 mm</option>
                    </select>
                  </label>
                </div>
                <div className="actions">
                  <button type="button" onClick={() => window.print()}>
                    <Printer />
                    Imprimir cupom
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => open("")}
                  >
                    Concluir sem imprimir
                  </button>
                  {(!restricted || data.terminal) &&
                    !entries.some((e) => e.reference === ref.id) && (
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => show("Estorno", undefined, ref)}
                      >
                        Estornar
                      </button>
                    )}
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {modal !== "Comprovante" && (
              <button
                className="wide"
                disabled={
                  busy ||
                  (modal === "Venda" &&
                    !!fiscalSelection &&
                    !fiscalSelection.ready)
                }
              >
                {busy ? "Salvando…" : "Confirmar"}
              </button>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
