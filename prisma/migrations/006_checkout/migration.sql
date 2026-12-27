ALTER TABLE members ADD COLUMN "posOnly" boolean NOT NULL DEFAULT false;
ALTER TABLE entries ADD COLUMN "requestId" uuid, ADD COLUMN "requestHash" text;
CREATE UNIQUE INDEX entries_request ON entries(shop, "requestId");
CREATE INDEX entries_shop_kind_id ON entries(shop, kind, id);
CREATE INDEX entries_shop_reference ON entries(shop, reference);
CREATE INDEX entries_shop_contact ON entries(shop, contact);
