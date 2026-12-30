BEGIN;
CREATE TABLE terminals(id serial PRIMARY KEY, shop integer NOT NULL REFERENCES shops(id), name text NOT NULL, device text NOT NULL, dedicated boolean NOT NULL DEFAULT false, UNIQUE(shop,id), UNIQUE(shop,device));
CREATE UNIQUE INDEX terminal_name ON terminals(shop,lower(name));
ALTER TABLE terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE terminals FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON terminals USING(shop=nullif(current_setting('app.shop',true),'')::int);
ALTER TABLE entries ADD terminal integer, ADD approved_by integer, ADD FOREIGN KEY(shop,terminal) REFERENCES terminals(shop,id), ADD FOREIGN KEY(shop,approved_by) REFERENCES members(shop,id);
CREATE INDEX entries_terminal ON entries(shop,terminal,id);
COMMIT;
