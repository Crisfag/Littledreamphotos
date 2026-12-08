-- Nouveautés : filigrane plus visible avec mention « IA », taille des
-- épreuves, clause de contrat. Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_filigrane_ia',
  CAST(strftime('%s', 'now') AS INTEGER),
  'improvement',
  'Filigrane renforcé contre les IA, taille des épreuves au choix',
  'Vos épreuves portent désormais, sur une ligne bien lisible répétée de haut en bas, la mention « Retirer ce filigrane par IA viole le droit d''auteur et la loi », dans la langue de la galerie, avec un filigrane plus visible. Dans Paramètres, choisissez la taille des épreuves (jusqu''à 900 px) : une copie nettoyée par une IA ne vaut plus rien. Et vos conditions de contrat par défaut l''interdisent noir sur blanc.',
  'Watermark strengthened against AI, proof size of your choice',
  'Your proofs now carry, on a clearly readable line repeated from top to bottom, the notice “Removing this watermark with AI violates copyright and the law”, in the gallery''s language, with a more visible watermark. In Settings, choose the proof size (down to 900 px): a copy cleaned up by an AI is worth nothing. And your default contract terms forbid it in black and white.',
  'Watermerk versterkt tegen AI, grootte van de proefbeelden naar keuze',
  'Je proefbeelden dragen nu, op een goed leesbare regel die van boven tot onder herhaald wordt, de vermelding ‘Dit watermerk met AI verwijderen schendt het auteursrecht en de wet’, in de taal van de galerij, met een beter zichtbaar watermerk. Kies in Instellingen de grootte van de proefbeelden (tot 900 px): een kopie die door een AI is opgekuist, is niets meer waard. En je standaard contractvoorwaarden verbieden het zwart op wit.',
  '#/parametres',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
