-- Nouveautés : la boutique de tirages s'ouvre avec la livraison HD.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_tirages_hd',
  CAST(strftime('%s', 'now') AS INTEGER),
  'improvement',
  'Tirages imprimés uniquement à partir de vos photos HD',
  'La boutique de tirages s''ouvre pour votre client au moment où vous livrez les photos HD, et ne propose que celles-ci : jamais une épreuve basse définition de la galerie. L''e-mail « Vos photos sont prêtes » lui annonce qu''il peut commander tirages, toiles et cadres.',
  'Prints made only from your HD photos',
  'The print shop opens for your client when you deliver the HD photos, and offers only those: never a low-resolution proof from the gallery. The “Your photos are ready” email tells them they can order prints, canvases and frames.',
  'Afdrukken alleen op basis van je HD-foto''s',
  'De afdrukwinkel gaat voor je klant open op het moment dat je de HD-foto''s levert, en biedt alleen die aan: nooit een proefbeeld in lage resolutie uit de galerij. De e-mail ‘Je foto''s zijn klaar’ laat weten dat afdrukken, canvassen en kaders besteld kunnen worden.',
  '#/',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
