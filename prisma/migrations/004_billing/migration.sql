ALTER TABLE shops ADD plan text NOT NULL DEFAULT 'Profissional', ADD due text, ADD grace int NOT NULL DEFAULT 0, ADD blocked boolean NOT NULL DEFAULT false;
