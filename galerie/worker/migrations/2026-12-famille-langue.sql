-- Migration : langue de l'espace famille du module scolaire (family.js,
-- schoolshop.js, schoolreminders.js). La page famille existe en français,
-- anglais et néerlandais ; la langue choisie par la famille est retenue à la
-- connexion, au paiement et au changement de langue, et les e-mails qu'elle
-- reçoit (confirmation de commande, rappels) partent dans cette langue.
-- '' : pas encore précisée (français).
-- À appliquer une seule fois.

ALTER TABLE families ADD COLUMN language TEXT NOT NULL DEFAULT '';
