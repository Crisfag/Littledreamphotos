-- Part de l'établissement (schoolshare.js) : pourcentage des ventes ou
-- montant par article, réglé par année ; date et montant du versement.
ALTER TABLE school_years ADD COLUMN share_mode TEXT NOT NULL DEFAULT '';
ALTER TABLE school_years ADD COLUMN share_value INTEGER NOT NULL DEFAULT 0;
ALTER TABLE school_years ADD COLUMN share_paid_at INTEGER;
ALTER TABLE school_years ADD COLUMN share_paid_cents INTEGER NOT NULL DEFAULT 0;
