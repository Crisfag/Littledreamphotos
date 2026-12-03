-- Nouveautés : bons cadeaux reliés aux fiches clients et aux réservations.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_bons_reservation',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Bons cadeaux : prévenu quand le bon est ouvert, séance réservée avec le bon',
  'Dès que la personne qui a reçu le bon l''ouvre, un e-mail vous prévient et le Planning vous le rappelle. Elle peut réserver sa date en ligne depuis la page du bon, sans acompte ; sinon, notez la date convenue avec « Réserver une date ». La séance rejoint vos réservations et la fiche client, et le bon est marqué « Utilisé » tout seul après la séance.',
  'Gift cards: know when a card is opened, book the session with the card',
  'As soon as the recipient opens their gift card, an email lets you know and your Planning reminds you. They can book their date online from the card''s page, with no deposit; otherwise, record the agreed date with “Book a date”. The session joins your bookings and the client record, and the card is marked “Used” on its own after the session.',
  'Cadeaubonnen: weet wanneer een bon geopend wordt, boek de shoot met de bon',
  'Zodra de ontvanger de cadeaubon opent, krijg je een e-mail en herinnert je planning je eraan. De ontvanger kan de datum online boeken via de pagina van de bon, zonder voorschot; anders noteer je de afgesproken datum met “Datum boeken”. De shoot komt bij je boekingen en op de klantenfiche, en de bon wordt na de shoot vanzelf als “Gebruikt” gemarkeerd.',
  '#/bons-cadeaux',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
