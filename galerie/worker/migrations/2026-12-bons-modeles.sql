-- Bons cadeaux personnalisés : modèles de mise en page du photographe
-- (éditeur de l'onglet Bons cadeaux) et modèle recopié dans chaque bon.
CREATE TABLE IF NOT EXISTS gift_designs (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  doc             TEXT NOT NULL,
  is_default      INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_designs_photographer ON gift_designs(photographer_id);
ALTER TABLE gift_cards ADD COLUMN design_json TEXT NOT NULL DEFAULT '';
