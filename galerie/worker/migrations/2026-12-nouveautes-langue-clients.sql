-- Nouveautés : e-mails et pages des clients en anglais et en néerlandais.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_langue_clients',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Vos clients reçoivent tout dans leur langue',
  'Réservations, contrats, factures et bons cadeaux partent en français, en anglais ou en néerlandais, avec la page à signer, à payer ou à découvrir dans la même langue. Choisissez la langue sur la fiche du client ; sinon, c''est celle de sa dernière galerie.',
  'Your clients get everything in their language',
  'Bookings, contracts, invoices and gift cards go out in French, English or Dutch, with the page to sign, pay or discover in the same language. Choose the language on the client''s record; otherwise, it''s the language of their latest gallery.',
  'Je klanten krijgen alles in hun taal',
  'Boekingen, contracten, facturen en cadeaubonnen vertrekken in het Frans, Engels of Nederlands, met de pagina om te ondertekenen, te betalen of te ontdekken in dezelfde taal. Kies de taal op de klantenfiche; anders is het de taal van hun laatste galerij.',
  '#/clients',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
