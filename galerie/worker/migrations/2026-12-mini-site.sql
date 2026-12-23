-- Mini-site personnalisable : mise en page complète (couleurs, polices,
-- couverture, catégories de séances avec forfaits et options, avis,
-- ordre des sections), en un document JSON relu par minisite.js.
-- Vide : mise en page par défaut, construite à partir de l'accroche et de
-- la présentation déjà saisies.
ALTER TABLE portfolios ADD COLUMN site TEXT NOT NULL DEFAULT '';
