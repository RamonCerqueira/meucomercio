BEGIN;
ALTER TABLE products ADD fiscal jsonb NOT NULL DEFAULT '{}';
CREATE TABLE fiscal_sequences(shop integer NOT NULL REFERENCES shops(id),model integer NOT NULL,environment integer NOT NULL,series integer NOT NULL,next_number integer NOT NULL CHECK(next_number>0),PRIMARY KEY(shop,model,environment));
ALTER TABLE fiscal_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_sequences FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON fiscal_sequences USING(shop=nullif(current_setting('app.shop',true),'')::int);
COMMIT;
