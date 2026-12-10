-- Nouveautés : droit à l'image, autorisation de diffusion par les clients.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_droit_image',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Droit à l''image : vos clients vous autorisent à partager leurs photos',
  'En signant le contrat ou depuis leur galerie, vos clients cochent ce qu''ils vous autorisent : réseaux sociaux, site et portfolio, supports imprimés, concours, publicité payante, presse. Chaque réponse est gardée comme preuve sur leur fiche, un badge « Diffusion OK » s''affiche sur la galerie, et ils peuvent changer d''avis à tout moment. Ce que dit la loi (Belgique, France, RGPD) est résumé dans Paramètres.',
  'Image rights: your clients allow you to share their photos',
  'When signing the contract or from their gallery, your clients tick what they allow: social media, website and portfolio, printed materials, contests, paid advertising, press. Each answer is kept as proof on their record, a “Can share” badge shows on the gallery, and they can change their mind at any time. What the law says (Belgium, France, GDPR) is summed up in Settings.',
  'Portretrecht: je klanten geven toestemming om hun foto''s te delen',
  'Bij het ondertekenen van het contract of vanuit hun galerij vinken je klanten aan waarvoor ze toestemming geven: sociale media, website en portfolio, drukwerk, wedstrijden, betaalde advertenties, pers. Elk antwoord wordt als bewijs bewaard op hun fiche, een badge ‘Delen OK’ verschijnt bij de galerij, en ze kunnen op elk moment van gedachten veranderen. Wat de wet zegt (België, Frankrijk, AVG) vind je samengevat in Instellingen.',
  '#/parametres',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
