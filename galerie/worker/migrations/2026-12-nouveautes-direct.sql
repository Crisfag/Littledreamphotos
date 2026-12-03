-- Nouveautés : annonce de l'envoi en direct de la salle de presse.
-- À exécuter après le déploiement du Worker (et la migration 2026-12-presse-direct.sql).
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_presse_direct',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Salle de presse : envoi en direct',
  'Pendant l''événement, choisissez le dossier où arrivent vos photos : chaque nouvelle photo part toute seule dans la salle de presse. Les médias sont prévenus par e-mail, leur salle se met à jour sans recharger, et une légende par défaut complète les photos sans légende.',
  'Press room: live sending',
  'During the event, choose the folder where your photos land: every new photo is sent to the press room on its own. The media get an email alert, their room updates without reloading, and a default caption fills in photos without one.',
  'Perskamer: live verzenden',
  'Kies tijdens het evenement de map waar je foto''s binnenkomen: elke nieuwe foto gaat vanzelf naar de perskamer. De media krijgen een e-mail, hun perskamer werkt zichzelf bij zonder herladen, en een standaardbijschrift vult foto''s zonder bijschrift aan.',
  '#/presse',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
