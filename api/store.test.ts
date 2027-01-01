import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fiscal } from "./fiscal";
import { stockDraft, readDraft } from "./draft";
import { allowed } from "./license";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { scope, manage, provision, verify } from "./team";
import { report } from "./report";
import { save as persist, Invalid } from "./store";
test("Venda, estoque, concorrência e caixa", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  const schema = "test_" + Date.now();
  url.searchParams.set("schema", schema);
  const db = new PrismaClient({ datasourceUrl: url.href });
  await db.$executeRawUnsafe("CREATE SCHEMA " + schema);
  try {
    for (const migration of [
      "001_init",
      "002_management",
      "003_tenants",
      "004_billing",
      "005_document",
      "006_checkout",
      "007_first_access",
      "008_stock_drafts",
      "009_terminals",
      "010_fiscal",
      "011_fiscal_issue",
      "012_product_fiscal",
    ])
      for (const sql of readFileSync(
        `prisma/migrations/${migration}/migration.sql`,
        "utf8",
      ).split(";"))
        if (sql.trim() && !["BEGIN", "COMMIT"].includes(sql.trim()))
          await db.$executeRawUnsafe(sql);
    const owner = await manage(
      db,
      { shop: 1, user: 0 },
      { action: "add", name: "Dono", password: "teste-caderneta" },
      true,
    );
    const identity = { shop: 1, user: owner.id };
    const save = (client: PrismaClient, data: unknown) =>
      persist(client, data, identity);
    const first = () =>
      db.$transaction(async (tx) => {
        await scope(tx, 1);
        return tx.product.findUniqueOrThrow({ where: { id: 1 } });
      });
    await save(db, { kind: "Categoria", label: "  Papelária   Escolar " });
    await assert.rejects(
      save(db, { kind: "Categoria", label: "PAPELARIA escolar" }),
      /já cadastrada/,
    );
    await save(db, { kind: "Localização", label: "Prateleira A" });
    await save(db, { kind: "Unidade", label: "Frasco" });
    await assert.rejects(
      save(db, { kind: "Unidade", label: "Unidade" }),
      /já cadastrada/,
    );
    const invalidProduct = {
      kind: "Cadastro",
      sku: "erro",
      name: "Inválido",
      stock: 1,
      minimum: 0,
      cost: 1,
      price: 2,
    };
    for (const k of ["location", "category", "unit", "supplier"])
      await assert.rejects(
        save(db, { ...invalidProduct, [k]: "Inexistente" }),
        /cadastrad/,
      );
    for (const sku of ["A", "B"])
      await save(db, {
        kind: "Cadastro",
        sku,
        name: sku,
        category: "papelaria escolar",
        location: "prateleira a",
        unit: "frasco",
        cost: 200,
        price: 350,
        stock: 3,
        minimum: 1,
      });
    assert.equal((await first()).category, "Papelária Escolar");
    assert.equal((await first()).unit, "FRASCO");
    for (const field of ["category", "location", "unit"] as const) {
      const original = (await first())[field];
      const edit = {
        kind: "Lista",
        field,
        original,
        op: "Editar",
        label: "Teste",
      };
      await assert.rejects(save(db, { ...edit, op: "Inativar" }), /vinculado/);
      await save(db, edit);
      const changed = (await first())[field];
      assert.equal(changed, field === "unit" ? "TESTE" : "Teste");
      await save(db, { ...edit, original: changed, label: original });
    }
    const toggle = {
      kind: "Lista",
      field: "unit",
      op: "Inativar",
      original: "CX",
    };
    await save(db, toggle);
    await assert.rejects(save(db, { kind: "Unidade", label: "cx" }), /inativa/);
    await assert.rejects(
      save(db, { ...invalidProduct, unit: "CX" }),
      /cadastrad/,
    );
    await save(db, { ...toggle, op: "Reativar" });
    const count = {
      kind: "Contagem",
      label: "Conferência",
      lines: ["A", "B"].map((sku, i) => ({
        id: i + 1,
        sku,
        cost: 200,
        category: "Papelária Escolar",
        unit: "FRASCO",
        location: "Prateleira A",
        expected: 3,
        q: i ? 4 : 0,
      })),
    };
    await assert.rejects(
      save(db, {
        ...count,
        lines: [count.lines[0], { ...count.lines[1], expected: 2 }],
      }),
      /Nenhum ajuste/,
    );
    assert.equal((await first()).stock, 3);
    const counted = await save(db, count);
    assert.deepEqual(
      (counted.items as { delta: number }[]).map((l) => l.delta),
      [-3, 1],
    );
    assert.equal((await first()).stock, 0);
    await save(db, {
      ...count,
      lines: count.lines.map((l) => ({ ...l, expected: l.q, q: 3 })),
    });
    const sale = {
      kind: "Venda",
      method: "Dinheiro",
      items: [{ id: 1, q: 2, price: 350 }],
    };
    await assert.rejects(
      save(db, {
        ...sale,
        items: [...sale.items, { id: 2, q: 4, price: 350 }],
      }),
      Invalid,
    );
    assert.equal((await first()).stock, 3);
    const results = await Promise.allSettled([save(db, sale), save(db, sale)]);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    const entry = await db.$transaction(async (tx) => {
      await scope(tx, 1);
      return tx.entry.findFirstOrThrow({ where: { kind: "Venda" } });
    });
    assert.equal(entry.amount, 700);
    assert.equal(entry.margin, 300);
    await save(db, {
      kind: "Despesa",
      label: "Frete",
      amount: 100,
      method: "Dinheiro",
    });
    assert.match(
      (await save(db, { kind: "Fechamento", amount: 600 })).label,
      /Diferença R\$ 0.00/,
    );
    assert.equal((await first()).stock, 1);
    const customer = await save(db, {
      kind: "Cliente",
      name: "Teste",
      phone: "",
      credit: 250,
    });
    const credit = {
      ...sale,
      method: "Fiado",
      contact: customer.contact,
      due: "2027-01-01",
      items: [{ id: 1, q: 1, price: 350 }],
    };
    await assert.rejects(save(db, credit), Invalid);
    const receipt = await save(db, {
      ...credit,
      second: "Pix",
      partial: 100,
      discount: 50,
    });
    assert.equal(receipt.amount, 300);
    assert.equal(receipt.margin, 100);
    assert.deepEqual(receipt.payments, { Pix: 100, Fiado: 200 });
    const collect = {
      kind: "Baixa",
      reference: receipt.id,
      method: "Dinheiro",
      amount: 110,
    };
    await save(db, collect);
    await assert.rejects(save(db, collect), Invalid);
    await assert.rejects(
      save(db, { kind: "Estorno", reference: receipt.id }),
      Invalid,
    );
    await save(db, { ...collect, amount: 90 });
    const cancel = { kind: "Estorno", reference: entry.id };
    await save(db, cancel);
    await assert.rejects(save(db, cancel), Invalid);
    await save(db, {
      kind: "Compra",
      id: 1,
      cost: 300,
      q: 2,
      label: "Teste",
      method: "Pix",
    });
    const product = await first();
    assert.equal(product.stock, 4);
    assert.equal(product.cost, 250);
    const other = await provision(db, {
      code: "segunda",
      name: "Segunda",
      pass: "teste-segunda",
    });
    const admin = await manage(
      db,
      { shop: other.id, user: 0 },
      { action: "add", name: "Dono", password: "teste-segunda" },
      true,
    );
    const tenant = { shop: other.id, user: admin.id };
    await assert.rejects(
      persist(db, { ...invalidProduct, category: "Papelária Escolar" }, tenant),
      /não cadastrada/,
    );
    await persist(
      db,
      {
        kind: "Cadastro",
        sku: "A",
        name: "Outro",
        stock: 1,
        cost: 1,
        price: 2,
        minimum: 0,
      },
      tenant,
    );
    await assert.rejects(persist(db, sale, tenant), Invalid);
    const pid = await db.$transaction(async (tx) => {
      await scope(tx, other.id);
      return (await tx.product.findFirstOrThrow()).id;
    });
    await persist(
      db,
      { kind: "Compra", id: pid, q: 9, cost: 1, method: "Pix", label: "Teste" },
      tenant,
    );
    await persist(
      db,
      { kind: "Venda", items: [{ id: pid, q: 2, price: 2 }], method: "Pix" },
      tenant,
    );
    await db.$transaction(async (tx) => {
      await scope(tx, other.id);
      await tx.$executeRaw`UPDATE entries SET created=CASE WHEN kind='Venda' THEN '2024-03-02 12:00:00+00'::timestamptz ELSE '2024-03-01 12:00:00+00'::timestamptz END WHERE shop=${other.id}`;
      const data = (await report(
        tx,
        other.id,
        "2024-03-01",
        "2024-03-02",
      )) as any;
      assert.equal(data.revenue, 4);
      assert.equal(data.profit, 2);
      assert.equal(data.products[0].average, 9);
      assert.equal(data.categories["Sem categoria"], 2);
    });
    assert.equal(
      await db.$transaction(async (tx) => {
        await scope(tx, other.id);
        return tx.product.count();
      }),
      1,
    );
    assert.equal(await db.product.count(), 0);
    const add = (name: string) =>
      manage(db, identity, { action: "add", name, password: "teste-equipe" });
    const employee = await add("Caixa");
    const cashier = { shop: 1, user: employee.id };
    await assert.rejects(
      persist(db, { kind: "Categoria", label: "Restrita" }, cashier),
      /restrito/,
    );
    const key = randomUUID();
    const responses = await Promise.all([
      persist(db, sale, cashier, key),
      persist(db, sale, cashier, key),
    ]);
    assert.equal(responses[0].id, responses[1].id);
    assert.equal((await first()).stock, 2);
    await assert.rejects(
      persist(db, { ...sale, method: "Pix" }, cashier, key),
      /outros dados/,
    );
    await assert.rejects(
      persist(db, { ...sale, discount: 1 }, cashier),
      /restrito/,
    );
    await assert.rejects(persist(db, credit, cashier), /restrito/);
    await assert.rejects(
      persist(db, { kind: "Estorno", reference: responses[0].id }, cashier),
      /restrito/,
    );
    await manage(db, identity, {
      action: "access",
      id: employee.id,
      posOnly: false,
    });
    await persist(db, { kind: "Estorno", reference: responses[0].id }, cashier);
    assert.equal((await first()).stock, 4);
    await assert.rejects(
      manage(
        db,
        { shop: 1, user: employee.id },
        { action: "rename", name: "Bloqueado" },
      ),
    );
    await add("Ana");
    await add("José");
    const slots = await Promise.allSettled([add("João"), add("Rosa")]);
    assert.equal(slots.filter((x) => x.status === "fulfilled").length, 1);
    await manage(db, identity, { action: "toggle", id: employee.id });
    await assert.rejects(persist(db, sale, { shop: 1, user: employee.id }));
    await add("Maria");
    await assert.rejects(
      manage(db, identity, { action: "toggle", id: employee.id }),
    );
    assert.equal(
      await verify(
        "teste-equipe",
        (await db.member.findUniqueOrThrow({ where: { id: employee.id } }))
          .secret,
      ),
      true,
    );
    await db.shop.update({ where: { id: 1 }, data: { blocked: true } });
    await assert.rejects(save(db, sale), /suspenso/);
    await db.shop.update({
      where: { id: 1 },
      data: { blocked: false, due: "2020-01-01" },
    });
    await assert.rejects(save(db, sale), /vencida/);
    await db.shop.update({ where: { id: 1 }, data: { due: null } });
    await save(db, { kind: "Fechamento", amount: 0 });
    await save(db, { kind: "Turnos", enabled: true });
    await assert.rejects(save(db, sale), /Abra/);
    await save(db, { kind: "Abertura", amount: 100, label: "Troco" });
    await save(db, {
      kind: "Compra",
      id: 1,
      q: 2,
      cost: 200,
      extra: [{ id: 2, q: 1, cost: 200 }],
      label: "Lote",
      method: "Pix",
    });
    const ticket = await save(db, {
      ...sale,
      discount: 1,
      items: [{ ...sale.items[0], rebate: 10 }],
    });
    assert.equal(ticket.amount, 689);
    const back = {
      kind: "Devolução",
      reference: ticket.id,
      id: 1,
      q: 1,
      label: "Troca",
    };
    const a = await save(db, back),
      b = await save(db, back);
    assert.equal(a.amount + b.amount, -689);
    assert.equal(a.margin + b.margin, -ticket.margin);
    const debit = await save(db, { ...sale, method: "Débito" });
    const settle = {
      kind: "Conciliação",
      reference: debit.id,
      method: "Débito",
      amount: 680,
      label: "Lote",
    };
    assert.equal((await save(db, settle)).amount, -20);
    await assert.rejects(save(db, settle), /conciliado/);
    const reviewKey = randomUUID();
    const review = await persist(
      db,
      { kind: "Revisão", when: Date.now(), items: sale.items },
      identity,
      reviewKey,
    );
    await assert.rejects(
      persist(db, sale, identity, reviewKey),
      /outros dados/,
    );
    const resolution = {
      kind: "Resolvida",
      reference: review.id,
      label: "Conferido",
    };
    await save(db, resolution);
    await assert.rejects(save(db, resolution), /resolvida/);
    await assert.rejects(save(db, back), /saldo/);
    await assert.rejects(save(db, { kind: "Estorno", reference: ticket.id }));
    await save(db, {
      kind: "Despesa",
      label: "Liberado",
      amount: 1,
      method: "Pix",
    });
    const volume = 3000;
    {
      await db.shop.update({
        where: { id: 1 },
        data: { document: "12345678901" },
      });
      await assert.rejects(fiscal(db, identity, null), /CNPJ/);
      const doc = "12345678000195",
        issuer = "11111111000191",
        key = "352612" + issuer + "550010000000011234567890";
      await db.shop.update({ where: { id: 1 }, data: { document: doc } });
      await fiscal(db, identity, {
        action: "settings",
        config: {
          cnpj: doc,
          name: "Loja Teste",
          uf: "SP",
          crt: "1",
          ie: "1234",
        },
      });
      const xml =
        '<nfeProc><NFe><infNFe Id="NFe' +
        key +
        '"><ide><mod>55</mod><tpAmb>1</tpAmb></ide><emit><CNPJ>' +
        issuer +
        "</CNPJ><xNome>Fornecedor</xNome></emit><dest><CNPJ>" +
        doc +
        '</CNPJ></dest><det nItem="1"><prod><cProd>A</cProd><xProd>Caixa</xProd><qCom>2</qCom><vProd>3.00</vProd><uCom>CX</uCom></prod></det></infNFe></NFe><protNFe><infProt><chNFe>' +
        key +
        "</chNFe><tpAmb>1</tpAmb><cStat>100</cStat><nProt>123456789012345</nProt></infProt></protNFe></nfeProc>";
      const before = await first();
      const receipt = {
        action: "import",
        xml,
        links: [{ number: "1", id: before.id, quantity: 12 }],
      };
      await assert.rejects(
        fiscal(db, identity, {
          ...receipt,
          xml: xml.replace("<dest><CNPJ>" + doc, "<dest><CNPJ>" + issuer),
        }),
        /destinatário/,
      );
      await assert.rejects(fiscal(db, identity, receipt), /A1/);
      const confirmed = async () => ({ authorized: true });
      await fiscal(db, identity, receipt, confirmed);
      await assert.rejects(
        fiscal(db, identity, receipt, confirmed),
        /já foi importada/,
      );
      assert.equal((await first()).stock, before.stock + 12);
    }
    const version = randomUUID();
    const initial = {
      base: null,
      version,
      label: "Balanço geral",
      changes: [],
      clear: false,
    };
    await stockDraft(db, identity, initial);
    await stockDraft(db, identity, initial);
    await assert.rejects(
      stockDraft(db, identity, { ...initial, version: randomUUID() }),
      /outra sessão/,
    );
    await db.$transaction(async (tx) => {
      await scope(tx, 1);
      await tx.$executeRaw`INSERT INTO products(sku,name,price,cost,stock,minimum) SELECT 'VOLUME-'||i,'Teste '||i,300,100,1,0 FROM generate_series(1,${volume}::int) i`;
      await tx.$executeRaw`INSERT INTO stock_draft_lines(shop,owner_id,product,snapshot)
       SELECT shop,${owner.id},id,jsonb_build_object('id',id,'name',name,'sku',sku,'cost',cost,'unit',unit,'category',category,'location',location,'expected',stock,'q',2) FROM products WHERE shop=1 AND sku LIKE 'VOLUME-%'`;
      assert.equal((await readDraft(tx, identity)).lines.length, volume);
    });
    const stored = await stockDraft(db, identity);
    if (!("lines" in stored)) throw Error("Contagem não recuperada");
    const patch = {
      ...initial,
      base: version,
      version: randomUUID(),
      changes: [{ ...stored.lines[0], expected: 3 }],
    };
    await stockDraft(db, identity, patch);
    const finish = {
      kind: "Contagem",
      version: patch.version,
      label: initial.label,
    };
    await assert.rejects(save(db, finish), /Nenhum ajuste/);
    const next = randomUUID();
    await stockDraft(db, identity, {
      ...patch,
      base: patch.version,
      version: next,
      changes: [stored.lines[0]],
    });
    const batch = await save(db, { ...finish, version: next });
    assert.equal((batch.items as unknown[]).length, volume);
    await db.$transaction(async (tx) => {
      await scope(tx, 1);
      assert.equal((await readDraft(tx, identity)).lines.length, 0);
      assert.equal(
        await tx.product.count({
          where: { shop: 1, stock: 2, sku: { startsWith: "VOLUME-" } },
        }),
        volume,
      );
    });
    {
      await save(db, {
        kind: "Cadastro",
        sku: "FISCAL-ST",
        name: "Produto fiscal",
        unit: "UN",
        price: 10000,
        cost: 1000,
        stock: 2,
        minimum: 0,
        fiscal: {
          ncm: "48202000",
          cest: "0100100",
          cfop: "5102",
          origin: "0",
          icms: "202",
          pis: "07",
          cofins: "07",
          stMva: 40,
          stRate: 18,
          stFcpRate: 2,
          ipi: "50",
          ipiCode: "999",
          ipiRate: 5,
          ipi2027Exception: "ZFM",
          validFrom: "2026-01-01",
          validUntil: "2027-12-31",
        },
      });
      const p = await db.$transaction(async (tx) => {
        await scope(tx, 1);
        return tx.product.findFirstOrThrow({ where: { sku: "FISCAL-ST" } });
      });
      const checkout = {
        model: 55,
        recipient: {
          cnpj: "12345678000195",
          name: "Teste",
          ie: "",
          address: {
            xLgr: "Rua A",
            nro: "1",
            xBairro: "Centro",
            cMun: "3550308",
            xMun: "Sao Paulo",
            UF: "SP",
            CEP: "01001000",
          },
        },
      };
      const sale = {
        kind: "Venda",
        method: "Dinheiro",
        items: [{ id: p.id, q: 1, price: p.price }],
        fiscalCheckout: { ...checkout, expected: 1 },
      };
      await assert.rejects(save(db, sale), /Total fiscal/);
      assert.equal(
        (
          await db.$transaction(async (tx) => {
            await scope(tx, 1);
            return tx.product.findUniqueOrThrow({ where: { id: p.id } });
          })
        ).stock,
        2,
      );
      const request = randomUUID();
      const completed = await persist(
        db,
        { ...sale, fiscalCheckout: { ...checkout, expected: 13440 } },
        identity,
        request,
      );
      assert.equal(completed.amount, 13440);
      assert.equal(
        (completed.payments as Record<string, number>).Dinheiro,
        13440,
      );
      assert.equal((completed.items as any[])[0].fiscalQuote.total, 13440);
      assert.equal(
        (
          await persist(
            db,
            { ...sale, fiscalCheckout: { ...checkout, expected: 13440 } },
            identity,
            request,
          )
        ).id,
        completed.id,
      );
    }
  } finally {
    await db.$executeRawUnsafe("DROP SCHEMA " + schema + " CASCADE");
    await db.$disconnect();
  }
});
test("A tolerância inclui o último dia e respeita bloqueio manual", () => {
  const subscription = { due: "2028-02-28", grace: 1, blocked: false };
  allowed(subscription, "2028-02-29");
  assert.throws(() => allowed(subscription, "2028-03-01"), /vencida/);
  assert.throws(
    () => allowed({ ...subscription, blocked: true }, "2028-02-27"),
    /suspenso/,
  );
});
