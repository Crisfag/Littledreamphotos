-- Livraison HD : date du premier téléchargement par le client (photo ou
-- ZIP). Gardée sur la galerie : le journal d'accès, lui, est effacé après
-- 13 mois. Le photographe est prévenu une fois, au premier téléchargement.
ALTER TABLE galleries ADD COLUMN hd_downloaded_at INTEGER;
