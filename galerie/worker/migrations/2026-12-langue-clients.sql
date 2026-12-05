-- E-mails des clients en français, anglais ou néerlandais : langue choisie
-- sur la page de réservation ou d'achat du bon (vide : celle de la fiche du
-- client, sinon de sa dernière galerie, sinon le français).
ALTER TABLE bookings ADD COLUMN lang TEXT NOT NULL DEFAULT '';
ALTER TABLE gift_cards ADD COLUMN lang TEXT NOT NULL DEFAULT '';
