-- Nouveautés : prolonger une galerie.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_prolonger_galerie',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Prolongez une galerie en un clic',
  'Votre client n''a pas fini de choisir ? Bouton « Prolonger » sur la galerie : + 7 jours, + 1 mois, la date de votre choix ou sans limite. Les rappels repartent pour la nouvelle date, et votre client peut être prévenu par e-mail. Une galerie expirée se rouvre de la même façon.',
  'Extend a gallery in one click',
  'Your client hasn''t finished choosing? “Extend” button on the gallery: + 7 days, + 1 month, the date of your choice or no limit. Reminders start again for the new date, and your client can be told by email. An expired gallery reopens the same way.',
  'Verleng een galerij met één klik',
  'Is je klant nog niet klaar met kiezen? Knop ‘Verlengen’ op de galerij: + 7 dagen, + 1 maand, een datum naar keuze of zonder limiet. De herinneringen vertrekken opnieuw voor de nieuwe datum, en je klant kan per e-mail verwittigd worden. Een verlopen galerij open je zo opnieuw.',
  '#/',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
