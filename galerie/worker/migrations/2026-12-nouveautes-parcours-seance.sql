-- Nouveautés : le parcours d'une séance réservée (catalogues, contrat
-- retouché, statuts dans le Planning, galerie créée d'office).
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_parcours_seance',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Catalogues, contrat sur mesure et galerie prête après la séance',
  'Créez vos catalogues (robes de grossesse, accessoires nouveau-né, décors, fonds) et joignez-les aux infos de séance : votre client coche ses préférences, vous recevez ses choix. Le texte du contrat se retouche pour chaque client avant l''envoi. Dans le Planning, chaque séance montre contrat, acompte, infos et choix. Et si vous activez l''option, le soir de la séance sa galerie est déjà créée, prête à personnaliser.',
  'Catalogues, tailored contracts and a gallery ready after the session',
  'Create your catalogues (maternity dresses, newborn props, sets, backdrops) and attach them to the session info: your client ticks their favourites and you get their choices. Edit the contract text for each client before sending. In Planning, each session shows contract, deposit, info and choices. And if you turn on the option, on the evening of the session its gallery is already created, ready to customise.',
  'Catalogi, contract op maat en een galerij klaar na de shoot',
  'Maak je catalogi (zwangerschapsjurken, newborn-accessoires, decors, achtergronden) en voeg ze toe aan de shootinfo: je klant vinkt zijn favorieten aan en jij krijgt de keuze. Pas de tekst van het contract aan voor elke klant voor je het verstuurt. In de planning toont elke shoot contract, voorschot, info en keuze. En als je de optie aanzet, is de galerij op de avond van de shoot al aangemaakt, klaar om aan te passen.',
  '#/reservations',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
