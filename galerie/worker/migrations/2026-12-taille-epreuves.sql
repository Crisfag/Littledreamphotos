-- Taille des épreuves en ligne (Paramètres) : standard (1600 px), reduced
-- (1200 px), small (900 px). Appliquée aux photos importées ensuite.
ALTER TABLE photographers ADD COLUMN proof_size TEXT NOT NULL DEFAULT 'standard';
