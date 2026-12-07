-- Nouveautés : disponibilités sur six mois, résumé dans le Planning,
-- agenda à intégrer sur son propre site (avec ou sans script).
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_disponibilites_6_mois',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Vos disponibilités sur six mois, réservables depuis votre site',
  'Ouvrez jusqu''à six mois de créneaux d''un coup (boutons 1, 2, 3 ou 6 mois) : vos clients réservent des semaines ou des mois à l''avance. Le Planning montre vos disponibilités mois par mois et signale les mois vides. Votre agenda s''intègre à votre propre site (WordPress, Wix, Squarespace…), en français, anglais ou néerlandais, même si votre éditeur refuse les scripts.',
  'Your availability six months ahead, bookable from your website',
  'Open up to six months of slots at once (1, 2, 3 or 6 month buttons): your clients book weeks or months ahead. Planning shows your availability month by month and flags empty months. Your calendar fits into your own website (WordPress, Wix, Squarespace…), in French, English or Dutch, even if your website builder refuses scripts.',
  'Je beschikbaarheid zes maanden vooruit, te boeken op je eigen website',
  'Open tot zes maanden aan momenten in één keer (knoppen 1, 2, 3 of 6 maanden): je klanten boeken weken of maanden op voorhand. De planning toont je beschikbaarheid maand per maand en signaleert lege maanden. Je agenda past in je eigen website (WordPress, Wix, Squarespace…), in het Frans, Engels of Nederlands, ook als je website-editor geen scripts toelaat.',
  '#/reservations',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
