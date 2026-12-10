-- Droit à l'image : autorisations de diffusion données par les clients
-- (cases à la signature du contrat, dans la galerie, ou notées par le
-- studio). Une ligne par décision : la plus récente fait foi, l'historique
-- reste comme preuve (texte affiché, date, source).
CREATE TABLE IF NOT EXISTS image_consents (
  id              TEXT PRIMARY KEY,           -- icn_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  client_email    TEXT NOT NULL DEFAULT '',   -- en minuscules ; vide : galerie sans e-mail
  client_name     TEXT NOT NULL DEFAULT '',
  gallery_id      TEXT NOT NULL DEFAULT '',
  contract_id     TEXT NOT NULL DEFAULT '',
  source          TEXT NOT NULL,              -- contract | gallery | studio
  scopes          TEXT NOT NULL DEFAULT '',   -- social,website,print,contest,ads,press (vide : refus ou retrait)
  minors          INTEGER NOT NULL DEFAULT 0, -- accord donné pour des enfants, avec l'autre parent
  statement       TEXT NOT NULL DEFAULT '',   -- texte exact montré au client, gardé comme preuve
  note            TEXT NOT NULL DEFAULT '',   -- note du studio (accord papier, retrait par e-mail…)
  lang            TEXT NOT NULL DEFAULT 'fr',
  ip_hash         TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_image_consents_client ON image_consents(photographer_id, client_email, created_at);
CREATE INDEX IF NOT EXISTS idx_image_consents_gallery ON image_consents(gallery_id, created_at);

-- Choix figé sur le contrat signé (aussi dans son PDF).
ALTER TABLE contracts ADD COLUMN image_consent TEXT NOT NULL DEFAULT '';
-- Réglage du studio : proposer la question dans les galeries (1 : oui).
ALTER TABLE photographers ADD COLUMN consent_in_gallery INTEGER NOT NULL DEFAULT 1;
