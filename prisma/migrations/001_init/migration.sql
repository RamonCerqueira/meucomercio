CREATE TABLE products(
 id serial PRIMARY KEY, name text NOT NULL, sku text UNIQUE NOT NULL,
 cost integer NOT NULL CHECK(cost>=0),price integer NOT NULL CHECK(price>0),
 stock integer NOT NULL CHECK(stock>=0), minimum integer NOT NULL CHECK(minimum>=0)
);
CREATE TABLE entries(
 id serial PRIMARY KEY,kind text NOT NULL,label text NOT NULL,amount integer NOT NULL,
 method text NOT NULL, margin integer NOT NULL,items jsonb NOT NULL,created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX entries_created ON entries(created);
