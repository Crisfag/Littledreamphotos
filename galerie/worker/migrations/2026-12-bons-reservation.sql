-- Bons cadeaux reliés aux réservations (giftcards.js, booking.js) : bon
-- ouvert par son bénéficiaire (première et dernière ouverture, nombre),
-- réservation faite avec le bon (en ligne ou par le photographe), adresse de
-- la personne qui l'utilise si ce n'est pas celle du bénéficiaire.
ALTER TABLE gift_cards ADD COLUMN first_opened_at INTEGER;
ALTER TABLE gift_cards ADD COLUMN last_opened_at INTEGER;
ALTER TABLE gift_cards ADD COLUMN open_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE gift_cards ADD COLUMN booking_id TEXT NOT NULL DEFAULT '';
ALTER TABLE gift_cards ADD COLUMN booked_at INTEGER;
ALTER TABLE gift_cards ADD COLUMN holder_email TEXT NOT NULL DEFAULT '';
ALTER TABLE bookings ADD COLUMN gift_card_id TEXT NOT NULL DEFAULT '';
