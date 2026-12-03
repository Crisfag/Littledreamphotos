-- Bons cadeaux : afficher ou non la valeur sur le bon. Réglage du
-- photographe (toujours, jamais, au choix de l'acheteur) et choix par bon.
ALTER TABLE gift_settings ADD COLUMN value_display TEXT NOT NULL DEFAULT 'show';
ALTER TABLE gift_cards ADD COLUMN hide_value INTEGER NOT NULL DEFAULT 0;
