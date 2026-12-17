-- Séance déjà réservée et rendez-vous du Planning qui occupent l'agenda.
-- Un rendez-vous avec une heure et une durée bloque la réservation en ligne
-- sur ces heures (starts_at : début en secondes UTC, calculé à
-- l'enregistrement ; duration_min : 0 = ne bloque rien).
ALTER TABLE planning_items ADD COLUMN duration_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE planning_items ADD COLUMN starts_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_planning_items_starts ON planning_items(photographer_id, starts_at);
