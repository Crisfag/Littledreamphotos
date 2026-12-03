-- Nouveautés : éditeur de mise en page des bons cadeaux.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_bons_modeles',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Bons cadeaux : créez votre propre mise en page',
  'Un éditeur pour dessiner vos bons cadeaux : fond, photo ou logo, polices, couleurs, formes et QR code, à partir de mises en page prêtes. Enregistrez-les comme modèles : les noms, la valeur et le code se remplissent tout seuls pour chaque bon, en PDF comme sur sa page en ligne.',
  'Gift cards: design your own layout',
  'An editor to design your gift cards: background, photo or logo, fonts, colours, shapes and QR code, starting from ready-made layouts. Save them as designs: names, value and code fill in on their own for each card, in the PDF and on its online page.',
  'Cadeaubonnen: maak je eigen lay-out',
  'Een editor om je cadeaubonnen te ontwerpen: achtergrond, foto of logo, lettertypes, kleuren, vormen en QR-code, vertrekkend van kant-en-klare lay-outs. Sla ze op als ontwerp: namen, waarde en code vullen zich per bon vanzelf in, in de pdf en op de onlinepagina.',
  '#/bons-cadeaux',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
