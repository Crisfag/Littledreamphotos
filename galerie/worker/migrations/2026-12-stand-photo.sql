-- Stand photo : vente sur place (Saint-Nicolas en magasin, marchés, salons).
-- Un stand, ses tickets numérotés (code secret imprimé avec le QR), et une
-- galerie client par ticket (galleries.stand_ticket_id), créée à la
-- première photo importée. Voir worker/src/stands.js.
CREATE TABLE IF NOT EXISTS stands (
  id                      TEXT PRIMARY KEY,          -- std_…
  photographer_id         TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title                   TEXT NOT NULL,
  event_date              TEXT NOT NULL DEFAULT '',  -- AAAA-MM-JJ
  place                   TEXT NOT NULL DEFAULT '',
  print_on_site           INTEGER NOT NULL DEFAULT 1, -- une photo imprimée remise sur place
  included_photos         INTEGER NOT NULL DEFAULT 0, -- photos numériques comprises dans le ticket
  extra_photo_price_cents INTEGER NOT NULL DEFAULT 0,
  language                TEXT NOT NULL DEFAULT 'fr',
  expires_days            INTEGER NOT NULL DEFAULT 30,
  intro                   TEXT NOT NULL DEFAULT '',
  status                  TEXT NOT NULL DEFAULT 'open',
  published_at            INTEGER,                   -- galeries envoyées aux familles
  created_at              INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stands_photographer ON stands(photographer_id, created_at);

CREATE TABLE IF NOT EXISTS stand_tickets (
  id                  TEXT PRIMARY KEY,              -- stt_…
  stand_id            TEXT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  photographer_id     TEXT NOT NULL,
  number              INTEGER NOT NULL,
  code                TEXT NOT NULL UNIQUE,          -- 8 caractères, mot de passe de la galerie
  gallery_id          TEXT NOT NULL DEFAULT '',
  client_name         TEXT NOT NULL DEFAULT '',
  client_email        TEXT NOT NULL DEFAULT '',
  lang                TEXT NOT NULL DEFAULT '',
  marketing           INTEGER NOT NULL DEFAULT 0,
  registered_at       INTEGER,                       -- fiche remplie par la famille
  paid_on_site_cents  INTEGER NOT NULL DEFAULT 0,
  paid_on_site_photos INTEGER NOT NULL DEFAULT 0,    -- photos réglées au stand, ajoutées au forfait
  invited_at          INTEGER,
  created_at          INTEGER NOT NULL,
  UNIQUE (stand_id, number)
);
CREATE INDEX IF NOT EXISTS idx_stand_tickets_gallery ON stand_tickets(gallery_id);

ALTER TABLE galleries ADD COLUMN stand_ticket_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_galleries_stand_ticket ON galleries(stand_ticket_id);
