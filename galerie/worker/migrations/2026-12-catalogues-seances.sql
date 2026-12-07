-- Parcours d'une séance réservée : catalogues (robes, accessoires, décors,
-- fonds) joints aux infos de séance, choix du client, galerie créée
-- automatiquement après la séance.

CREATE TABLE IF NOT EXISTS booking_catalogs (
  id              TEXT PRIMARY KEY,           -- bkc_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,              -- « Robes de grossesse », « Accessoires nouveau-né »…
  intro           TEXT NOT NULL DEFAULT '',   -- mot d'introduction montré au client
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_catalogs_photographer ON booking_catalogs(photographer_id, title);

CREATE TABLE IF NOT EXISTS booking_catalog_items (
  id              TEXT PRIMARY KEY,           -- bci_…
  catalog_id      TEXT NOT NULL REFERENCES booking_catalogs(id) ON DELETE CASCADE,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,              -- « Robe longue ivoire »
  note            TEXT NOT NULL DEFAULT '',   -- taille, couleur, remarque
  image_id        TEXT NOT NULL DEFAULT '',   -- R2 catalog/{photographer}/{image}.webp
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_catalog_items_catalog ON booking_catalog_items(catalog_id, position);

-- Catalogues proposés d'office avec une formule (ids séparés par des virgules).
ALTER TABLE booking_offers ADD COLUMN catalog_ids TEXT NOT NULL DEFAULT '';

-- Catalogues envoyés au client avec les infos de séance, son lien, ses choix.
ALTER TABLE bookings ADD COLUMN catalog_ids TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN catalog_token TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN catalog_picks TEXT NOT NULL DEFAULT '';   -- JSON [{id, title, catalog}]
ALTER TABLE bookings ADD COLUMN catalog_note TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN catalog_picked_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_bookings_catalog_token ON bookings(catalog_token);
-- Galerie créée automatiquement après la séance (heure de création).
ALTER TABLE bookings ADD COLUMN gallery_auto_at INTEGER;

-- Réglage du studio : créer la galerie de la séance une fois celle-ci passée
-- (désactivé par défaut : le photographe l'active s'il le souhaite).
ALTER TABLE photographers ADD COLUMN auto_session_gallery INTEGER NOT NULL DEFAULT 0;
