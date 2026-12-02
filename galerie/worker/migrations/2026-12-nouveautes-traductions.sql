-- Nouveautés : tout l'espace photographe en anglais et en néerlandais.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_espace_trois_langues',
  CAST(strftime('%s', 'now') AS INTEGER),
  'improvement',
  'Tout l''espace photographe en anglais et en néerlandais',
  'Réservations, devis et contrats, fiches clients, relances et campagnes, ventes, bons cadeaux et portfolio s''affichent maintenant dans la langue choisie dans Paramètres. Seuls les modèles de contrat prêts à l''emploi restent rédigés en français.',
  'Your whole dashboard in English and Dutch',
  'Bookings, quotes and contracts, client records, reminders and campaigns, sales, gift cards and portfolio now appear in the language chosen in Settings. Only the ready-made contract templates are still written in French.',
  'Je hele omgeving in het Engels en Nederlands',
  'Boekingen, offertes en contracten, klantenfiches, herinneringen en campagnes, verkoop, cadeaubonnen en portfolio verschijnen nu in de taal die je in Instellingen kiest. Alleen de kant-en-klare contractsjablonen zijn nog in het Frans opgesteld.',
  '#/parametres',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
