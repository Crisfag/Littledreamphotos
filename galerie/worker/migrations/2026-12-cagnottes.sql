-- Cagnottes de séance (pools.js) : un bon cadeau que les proches remplissent
-- à plusieurs. À la clôture, le total devient un bon cadeau (source 'pool').
CREATE TABLE IF NOT EXISTS gift_pools (
  id              TEXT PRIMARY KEY,                -- pool_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  token           TEXT NOT NULL UNIQUE,            -- adresse publique de la cagnotte
  manage_token    TEXT NOT NULL UNIQUE,            -- lien privé de l'organisateur
  status          TEXT NOT NULL DEFAULT 'open',    -- open | closed | cancelled
  source          TEXT NOT NULL DEFAULT 'studio',  -- studio (photographe) | client (mini-site)
  for_name        TEXT NOT NULL,
  for_email       TEXT NOT NULL DEFAULT '',
  organizer_name  TEXT NOT NULL DEFAULT '',
  organizer_email TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  offer_json      TEXT NOT NULL DEFAULT '{}',      -- séance visée (titre, forfait, image…)
  goal_cents      INTEGER NOT NULL DEFAULT 0,      -- 0 : sans objectif
  surprise        INTEGER NOT NULL DEFAULT 0,      -- le bon part à l'organisateur seulement
  deadline        INTEGER NOT NULL,
  lang            TEXT NOT NULL DEFAULT '',
  gift_card_id    TEXT NOT NULL DEFAULT '',        -- bon créé à la clôture
  goal_reached_at INTEGER,
  ip_hash         TEXT NOT NULL DEFAULT '',
  closed_at       INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_pools_photographer ON gift_pools(photographer_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_gift_pools_deadline ON gift_pools(status, deadline);

CREATE TABLE IF NOT EXISTS gift_pool_contributions (
  id              TEXT PRIMARY KEY,                -- pgc_…
  pool_id         TEXT NOT NULL REFERENCES gift_pools(id) ON DELETE CASCADE,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  message         TEXT NOT NULL DEFAULT '',
  amount_cents    INTEGER NOT NULL,
  fee_cents       INTEGER NOT NULL DEFAULT 0,
  hide_amount     INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending', -- pending | paid
  lang            TEXT NOT NULL DEFAULT '',
  stripe_session_id TEXT NOT NULL DEFAULT '',
  stripe_payment_intent_id TEXT NOT NULL DEFAULT '',
  paid_at         INTEGER,
  ip_hash         TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_pool_contrib_pool ON gift_pool_contributions(pool_id, status);
CREATE INDEX IF NOT EXISTS idx_gift_pool_contrib_ip ON gift_pool_contributions(ip_hash, created_at);
