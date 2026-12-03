-- Nouveautés : valeur du bon cadeau affichée ou non.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_bons_valeur',
  CAST(strftime('%s', 'now') AS INTEGER),
  'improvement',
  'Bons cadeaux : montrer ou cacher la valeur',
  'Choisissez si la valeur apparaît sur vos bons cadeaux : toujours, jamais, ou au choix de la personne qui offre, avec une case à cocher sur votre mini-site. La personne gâtée découvre alors sa séance sans connaître son prix ; vous et l''acheteur gardez le montant sous les yeux.',
  'Gift cards: show or hide the value',
  'Choose whether the value appears on your gift cards: always, never, or at the giver''s choice, with a checkbox on your mini-site. The recipient then discovers their session without knowing its price; you and the buyer still see the amount.',
  'Cadeaubonnen: de waarde tonen of verbergen',
  'Kies of de waarde op je cadeaubonnen staat: altijd, nooit, of naar keuze van de schenker, met een vinkje op je minisite. De ontvanger ontdekt dan de shoot zonder de prijs te kennen; jij en de koper zien het bedrag wel.',
  '#/bons-cadeaux',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
