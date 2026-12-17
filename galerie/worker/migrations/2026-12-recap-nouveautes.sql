-- Récap des nouveautés par e-mail à tous les photographes (src/digest.js).
-- À exécuter une fois :
--   npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-recap-nouveautes.sql
ALTER TABLE photographers ADD COLUMN digest_opt_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE photographers ADD COLUMN digest_sent_at INTEGER;
CREATE TABLE IF NOT EXISTS platform_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
