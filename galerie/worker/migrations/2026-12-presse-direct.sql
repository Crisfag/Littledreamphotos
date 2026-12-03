-- Salle de presse, envoi en direct (press.js) : légende par défaut des
-- photos arrivées sans légende, alertes « nouvelles photos » aux médias
-- (minutes entre deux, 0 = aucune) et date de la dernière alerte reçue.
ALTER TABLE press_events ADD COLUMN live_alert_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE press_events ADD COLUMN default_caption TEXT NOT NULL DEFAULT '';
ALTER TABLE press_recipients ADD COLUMN alerted_at INTEGER;
