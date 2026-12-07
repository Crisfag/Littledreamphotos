-- Nouveautés : savoir si le client a téléchargé ses photos HD.
-- Sans effet si elle a déjà été publiée.
INSERT OR IGNORE INTO changelog (id, published_at, kind, title_fr, body_fr, title_en, body_en, title_nl, body_nl, link, feedback_id, credit, created_at, updated_at)
VALUES (
  'chg_telechargements_hd',
  CAST(strftime('%s', 'now') AS INTEGER),
  'feature',
  'Photos HD téléchargées : vous êtes prévenu',
  'Dès que votre client télécharge ses photos HD, vous recevez un e-mail. Dans la galerie, la Livraison montre quand et comment (ZIP complet ou photo par photo) ; un badge le dit dans vos galeries. Rien après une semaine ? Le Planning vous le rappelle, avec un bouton pour renvoyer l''e-mail « Vos photos sont prêtes ».',
  'HD photos downloaded: you''re notified',
  'As soon as your client downloads their HD photos, you get an email. In the gallery, Delivery shows when and how (full ZIP or photo by photo); a badge shows it in your galleries. Nothing after a week? Planning reminds you, with a button to resend the “Your photos are ready” email.',
  'HD-foto''s gedownload: je wordt verwittigd',
  'Zodra je klant de HD-foto''s downloadt, krijg je een e-mail. In de galerij toont Levering wanneer en hoe (volledige ZIP of foto per foto); een badge toont het bij je galerijen. Na een week nog niets? De planning herinnert je eraan, met een knop om de e-mail ‘Je foto''s zijn klaar’ opnieuw te sturen.',
  '#/',
  '',
  0,
  CAST(strftime('%s', 'now') AS INTEGER),
  CAST(strftime('%s', 'now') AS INTEGER)
);
