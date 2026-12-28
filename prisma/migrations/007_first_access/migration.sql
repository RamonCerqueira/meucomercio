BEGIN;
ALTER TABLE shops ADD COLUMN temporary boolean NOT NULL DEFAULT false, ADD COLUMN issued text;
UPDATE shops s SET temporary=true WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.shop=s.id);
COMMIT;
