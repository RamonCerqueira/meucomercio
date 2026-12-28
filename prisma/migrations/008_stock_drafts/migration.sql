BEGIN;
CREATE TABLE stock_drafts (
 shop integer NOT NULL, owner_id integer NOT NULL, version uuid NOT NULL, label text NOT NULL,
 PRIMARY KEY(shop,owner_id), FOREIGN KEY(shop,owner_id) REFERENCES members(shop,id) ON DELETE CASCADE
);
CREATE TABLE stock_draft_lines (
 shop integer NOT NULL, owner_id integer NOT NULL, product integer NOT NULL, snapshot jsonb NOT NULL,
 PRIMARY KEY(shop,owner_id,product), FOREIGN KEY(shop,owner_id) REFERENCES stock_drafts(shop,owner_id) ON DELETE CASCADE,
 FOREIGN KEY(shop,product) REFERENCES products(shop,id) ON DELETE CASCADE
);
ALTER TABLE stock_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_drafts FORCE ROW LEVEL SECURITY;
ALTER TABLE stock_draft_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_draft_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON stock_drafts USING (shop = nullif(current_setting('app.shop',true),'')::int);
CREATE POLICY scoped ON stock_draft_lines USING (shop = nullif(current_setting('app.shop',true),'')::int);
COMMIT;
