import type { Prisma } from "@prisma/client";

// Reconstruct each closing balance backwards. Each movement affects only
// the days before it, including the entire period for later movements.
export async function report(
  tx: Prisma.TransactionClient,
  shop: number,
  from: string,
  to: string,
) {
  const [result] = await tx.$queryRaw<{ payload: unknown }[]>`
WITH bounds AS (
 SELECT ${from}::date AS lo, least(${to}::date,(now() at time zone 'America/Sao_Paulo')::date) AS hi
), events AS MATERIALIZED (
 SELECT e.id,kind,amount,margin,items,(created at time zone 'America/Sao_Paulo')::date AS d
 FROM entries e,bounds WHERE e.shop=${shop} AND created >= (lo::timestamp AT TIME ZONE 'America/Sao_Paulo')
), summary AS (
 SELECT count(*) FILTER (WHERE kind='Venda') AS sales,
 coalesce(sum(amount) FILTER (WHERE kind IN ('Venda','Estorno','Devolução')),0) AS revenue,
 coalesce(sum(margin) FILTER (WHERE kind IN ('Venda','Estorno','Devolução')),0) AS profit,
 -coalesce(sum(amount) FILTER (WHERE kind IN ('Despesa','Conciliação') OR (kind='Baixa' AND amount<0)),0) AS expenses
 FROM events,bounds WHERE d<=hi
), detail AS MATERIALIZED (
 SELECT e.id,kind,amount,d,idx,(i->>'id')::int AS product,
 (i->>'q')::numeric AS q,(i->>'cost')::numeric AS cost,
 (i->>'q')::numeric*(i->>'price')::numeric-coalesce((i->>'rebate')::numeric,0) AS weight,
 i->>'category' AS category,(i->>'delta')::numeric AS delta
 FROM events e CROSS JOIN LATERAL jsonb_array_elements(items) WITH ORDINALITY AS line(i,idx)
), movement AS (
 SELECT product, bool_or(kind='Inventário' AND delta IS NULL AND d>lo) AS incomplete,
 sum(least(d-lo,hi-lo+1)*CASE
 WHEN kind IN ('Devolução','Estorno','Compra','Cadastro') THEN q
 WHEN kind IN ('Venda','Perda') THEN -q
 WHEN kind IN ('Inventário','Contagem') THEN delta ELSE 0 END) AS adjustment
 FROM detail,bounds GROUP BY product
), weighted AS (
 SELECT *,sum(weight) OVER (PARTITION BY id ORDER BY idx) AS through,
 sum(weight) OVER (PARTITION BY id) AS total
 FROM detail,bounds WHERE d<=hi AND kind IN ('Venda','Estorno','Devolução')
), lines AS (
 SELECT product,category,cost, CASE WHEN kind='Venda' THEN q ELSE -q END AS units,
 coalesce(round(amount*through/nullif(total,0))-round(amount*(through-weight)/nullif(total,0)),0) AS value
 FROM weighted
), totals AS (
 SELECT product,sum(units) AS sold,sum(value) AS revenue FROM lines GROUP BY product
), ranking AS (
 SELECT p.id,t.sold,t.revenue,
 CASE WHEN NOT m.incomplete AND hi>=lo THEN p.stock-m.adjustment/(hi-lo+1) END AS average
 FROM totals t JOIN products p ON p.id=t.product AND p.shop=${shop}
 JOIN movement m ON m.product=t.product CROSS JOIN bounds
), categories AS (
 SELECT coalesce(nullif(l.category,''),nullif(p.category,''),'Sem categoria') AS name,
 sum(value-units*l.cost) AS profit FROM lines l JOIN products p ON p.id=l.product AND p.shop=${shop}
 GROUP BY 1
)
SELECT to_jsonb(summary)||jsonb_build_object(
 'products',coalesce((SELECT jsonb_agg(r ORDER BY sold DESC,id) FROM ranking r),'[]'::jsonb),
 'categories',coalesce((SELECT jsonb_object_agg(name,profit) FROM categories),'{}'::jsonb)
) AS payload FROM summary`;
  return result.payload;
}
