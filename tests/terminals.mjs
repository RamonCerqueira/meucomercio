import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
assert.equal(process.env.TEST_API, "isolated");
const {
  STORE_PASSWORD,
  NEW_STORE_PASSWORD,
  TEST_STORE_CODE,
  TEST_USER_PASSWORD,
} = process.env;
const client = () => {
  const cookies = new Map();
  let identity = "";
  async function request(path, body, expected = 200) {
    const r = await fetch("http://127.0.0.1:14312/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        "x-identity": identity,
        "Idempotency-Key": randomUUID(),
        cookie: [...cookies.values()].join("; "),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of r.headers.getSetCookie())
      cookies.set(c.split("=")[0], c.split(";")[0]);
    const out = await r.json();
    assert.equal(
      r.status === 201 ? 200 : r.status,
      expected,
      path +
        " " +
        (body?.kind || body?.action || "") +
        " " +
        (out.message || ""),
    );
    if (path === "store" && !body && r.ok)
      identity = out.shop.id + "/" + out.me.id;
    return out;
  }
  async function login(id, password) {
    await request("login", {
      code: TEST_STORE_CODE,
      password: NEW_STORE_PASSWORD,
    });
    await request("enter", { id, password });
    identity = "";
    return request("store");
  }
  return { request, login };
};
const admin = client(),
  station = client();
await admin.request("login", {
  code: TEST_STORE_CODE,
  password: STORE_PASSWORD,
});
await admin.request("activate", {
  password: NEW_STORE_PASSWORD,
  confirmation: NEW_STORE_PASSWORD,
});
await admin.request("enter", {
  setup: true,
  name: "Gerente",
  password: TEST_USER_PASSWORD,
  confirmation: TEST_USER_PASSWORD,
});
const { me } = await admin.request("store");
const approval = { id: me.id, password: TEST_USER_PASSWORD };
const password = randomUUID();
const operator = await admin.request("team", {
  action: "add",
  name: "Ana",
  posOnly: false,
  password,
});
await admin.request("store", {
  kind: "Cadastro",
  sku: "A",
  name: "Lápis",
  stock: 10,
  minimum: 1,
  price: 300,
  cost: 100,
});
await station.login(me.id, TEST_USER_PASSWORD);
await station.request("terminal", {
  action: "register",
  name: "Caixa 01",
  dedicated: false,
});
const { terminals } = await admin.request("store");
const id = terminals[0].id;
await station.login(operator.id, password);
const mode = { action: "mode", id, dedicated: true };
await admin.request("terminal", mode);
await station.request("store", undefined, 401);
const view = await station.login(operator.id, password);
assert.equal(view.terminal.id, id);
assert.equal(view.me.posOnly, true);
assert.equal(view.products[0].cost, undefined);
assert.equal(view.shiftState.strict, true);
await station.request("team", { action: "rename", name: "Outra loja" }, 403);
await station.request(
  "store",
  { kind: "Despesa", amount: 10, label: "Teste", method: "Pix" },
  403,
);
const sale = {
  kind: "Venda",
  method: "Dinheiro",
  items: [{ id: view.products[0].id, q: 1, price: 300 }],
};
await station.request("store", sale, 400);
const opening = { kind: "Abertura", amount: 100, label: "Troco" };
await station.request("store", opening);
await admin.request("terminal", { ...mode, dedicated: false }, 400);
await station.request("store", { ...sale, discount: 10 }, 400);
await station.request(
  "store",
  { ...sale, discount: 10, approval: { id: operator.id, password } },
  400,
);
const receipt = await station.request("store", {
  ...sale,
  discount: 10,
  approval,
});
assert.equal(receipt.approvedBy, me.id);
const cancel = { kind: "Estorno", reference: receipt.id };
await station.request("store", cancel, 400);
await station.request("store", { ...cancel, approval });
await station.request("store", sale);
await station.request("switch", {});
await station.request("store", undefined, 401);
await station.request("enter", approval);
const restricted = await station.login(me.id, TEST_USER_PASSWORD);
assert.equal(restricted.me.admin, false);
assert.equal(restricted.shiftState.occupied, true);
await station.request("store", opening, 400);
await station.login(operator.id, password);
await admin.request("store", { ...opening, amount: 900 });
const close = await station.request("store", {
  kind: "Fechamento",
  amount: 400,
});
assert.match(close.label, /Diferença R\$ 0\.00/);
const shared = await admin.request("store", {
  kind: "Fechamento",
  amount: 900,
});
assert.match(shared.label, /Diferença R\$ 0\.00/);
await station.request("terminal", { action: "release", ...approval });
assert.equal((await station.login(operator.id, password)).me.posOnly, false);
console.log(
  "Terminal, permissões, autorização, turnos e fechamento isolado OK",
);
