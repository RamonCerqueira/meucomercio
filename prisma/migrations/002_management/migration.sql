ALTER TABLE products ADD category text NOT NULL DEFAULT '', ADD barcode text NOT NULL DEFAULT '', ADD location text NOT NULL DEFAULT '', ADD unit text NOT NULL DEFAULT 'UN', ADD expiry text NOT NULL DEFAULT '', ADD favorite boolean NOT NULL DEFAULT false, ADD supplier text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX products_barcode ON products(barcode) WHERE barcode <> '';
CREATE TABLE contacts(id serial PRIMARY KEY, name text NOT NULL, phone text NOT NULL, kind text NOT NULL, credit integer NOT NULL);
ALTER TABLE entries ADD contact integer REFERENCES contacts(id), ADD due text NOT NULL DEFAULT '', ADD reference integer REFERENCES entries(id), ADD discount integer NOT NULL DEFAULT 0, ADD payments jsonb NOT NULL DEFAULT '{}';
UPDATE entries SET payments=jsonb_build_object(method,amount) WHERE method<>'';
