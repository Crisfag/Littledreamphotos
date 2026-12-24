-- Schéma D1 (SQLite) — une base partagée par toute la plateforme : chaque
-- photographe a un compte, et ne voit que ses propres galeries.

CREATE TABLE IF NOT EXISTS photographers (
  id             TEXT PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  password_salt  TEXT NOT NULL,
  studio_name    TEXT NOT NULL DEFAULT '',
  -- Identité de la personne (jamais affichée au client, contrairement au nom
  -- de studio) — sert à la page propriétaire (voir owner.js) pour identifier
  -- qui est derrière chaque compte. Facultatif, jamais exigé à l'inscription :
  -- les comptes créés avant cette fonctionnalité restent vides tant que le
  -- photographe ne les renseigne pas depuis Paramètres.
  first_name     TEXT NOT NULL DEFAULT '',
  last_name      TEXT NOT NULL DEFAULT '',
  -- Acceptation des conditions d'utilisation et de la politique de
  -- confidentialité à l'inscription (epoch secondes) et version des textes.
  terms_accepted_at INTEGER,
  terms_version  TEXT NOT NULL DEFAULT '',
  -- Abonnement Holypixx (voir worker/src/subscription.js) : formule
  -- souscrite (free, essentiel, pro), statut Stripe de l'abonnement, fin de
  -- la période en cours, résiliation programmée, identifiants Stripe.
  plan           TEXT NOT NULL DEFAULT 'free',
  plan_status    TEXT NOT NULL DEFAULT '',
  plan_renews_at INTEGER,
  plan_cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  stripe_customer_id     TEXT NOT NULL DEFAULT '',
  stripe_subscription_id TEXT NOT NULL DEFAULT '',
  plan_interval  TEXT NOT NULL DEFAULT '',   -- 'month' ou 'year' (facturation de l'abonnement)
  trial_used_at  INTEGER,                    -- essai gratuit consommé (une fois par compte)
  founder_at     INTEGER,                    -- place prise dans l'offre Fondateurs
  referral_code  TEXT NOT NULL DEFAULT '',   -- code de parrainage (src/referral.js), créé au premier affichage
  plan_started_at INTEGER,                   -- début de l'abonnement en cours (start_date Stripe)
  last_login_at  INTEGER,                    -- dernière connexion au tableau de bord
  founder_plan   TEXT NOT NULL DEFAULT '',   -- formule souscrite au prix Fondateurs (offre galeries ou Studio)
  -- Paiement en ligne des suppléments (Stripe Connect, comptes « Express ») :
  -- chaque photographe connecte son propre compte, l'argent lui arrive
  -- directement, jamais via un compte pivot. stripe_charges_enabled reflète
  -- l'état réel côté Stripe (mis à jour par le webhook account.updated, ou
  -- relu manuellement) : un identifiant seul ne veut pas dire que
  -- l'inscription est terminée.
  stripe_account_id       TEXT NOT NULL DEFAULT '',
  stripe_charges_enabled  INTEGER NOT NULL DEFAULT 0,
  -- Mentions à faire figurer sur les factures — jamais déduites d'ailleurs
  -- (le nom de studio sert à l'affichage, pas à la facturation).
  billing_company_name    TEXT NOT NULL DEFAULT '',
  billing_address         TEXT NOT NULL DEFAULT '',
  billing_vat_number      TEXT NOT NULL DEFAULT '',
  billing_iban            TEXT NOT NULL DEFAULT '',  -- imprimé sur les factures libres (virement)
  -- Suppléments réglés sans carte (offlinepay.js) : en espèces à cette
  -- adresse, et/ou par virement (numéro de compte communiqué par le
  -- photographe lui-même, prévenu par e-mail).
  offline_cash            INTEGER NOT NULL DEFAULT 0,
  offline_cash_address    TEXT NOT NULL DEFAULT '',
  offline_transfer        INTEGER NOT NULL DEFAULT 0,
  -- Relance du client quand un supplément (ou une option) reste à régler,
  -- 3 puis 7 jours après la validation de sa sélection (unpaidreminders.js).
  unpaid_reminders_enabled INTEGER NOT NULL DEFAULT 1,
  -- Numérotation des factures : continue et sans trou par photographe, en
  -- séries annuelles (ex. 2026-0001) — remise à zéro dès le premier
  -- règlement d'une nouvelle année civile, jamais en cours d'année.
  invoice_counter_year    INTEGER NOT NULL DEFAULT 0,
  invoice_counter         INTEGER NOT NULL DEFAULT 0,
  -- Mise en page proposée par défaut à la création d'une nouvelle galerie
  -- (le photographe peut toujours la changer au cas par cas ensuite — une
  -- valeur de départ, jamais imposée). Le filigrane, lui, se déduit déjà du
  -- nom de studio ci-dessus (voir admin-server.mjs, brandFor) : pas besoin
  -- d'un réglage séparé qui ferait doublon.
  default_layout          TEXT NOT NULL DEFAULT 'grille',
  default_theme           TEXT NOT NULL DEFAULT '',   -- style de départ des nouvelles galeries (presentation.js)
  -- Relances automatiques (client à J-7 et J-2 de l'expiration, photographe
  -- à J-2) tant que la sélection n'est pas validée. 1 = actives (défaut).
  reminders_enabled INTEGER NOT NULL DEFAULT 1,
  -- Sous-domaine du studio (ex. « julie » pour julie.holypixx.com) : les
  -- liens de galerie envoyés aux clients portent alors l'adresse du studio.
  -- Vide = pas de sous-domaine (liens sur le site principal). Unique entre
  -- comptes quand renseigné (voir l'index partiel ci-dessous) ; les noms
  -- réservés (www, api, admin…) sont refusés côté Worker (studio.js).
  subdomain      TEXT NOT NULL DEFAULT '',
  -- Boutique de tirages (Prodigi) : clé d'API du compte Prodigi DU
  -- photographe (c'est lui qui est facturé par le labo), chiffrée avec une
  -- clé dérivée d'AUTH_SECRET — jamais renvoyée en clair, ni au client ni à
  -- l'admin. Environnement « sandbox » (tests, rien n'est imprimé) ou
  -- « live ». Frais de port forfaitaires facturés au client, en centimes.
  prodigi_api_key_enc  TEXT NOT NULL DEFAULT '',
  prodigi_environment  TEXT NOT NULL DEFAULT 'sandbox',
  shop_shipping_cents  INTEGER NOT NULL DEFAULT 0,
  -- Livraison hors d'Europe (États-Unis, Canada, Australie…) : forfait de
  -- port en centimes, ou NULL tant que le photographe ne l'a pas ouverte
  -- (voir prodigi.js, WORLD_COUNTRIES).
  shop_shipping_world_cents INTEGER,
  -- Langue de l'espace photographe et des e-mails qu'il reçoit ('fr'/'en').
  ui_language          TEXT NOT NULL DEFAULT 'fr',
  -- Compte BePhoto du photographe (labo des photos scolaires, schoollab.js) :
  -- l'API ne connaît que l'e-mail et le mot de passe du compte, chiffré
  -- comme la clé Prodigi ; le jeton de session obtenu est gardé (chiffré)
  -- pour ne pas se reconnecter à chaque appel.
  bephoto_email        TEXT NOT NULL DEFAULT '',
  bephoto_password_enc TEXT NOT NULL DEFAULT '',
  bephoto_token_enc    TEXT NOT NULL DEFAULT '',
  -- Clé d'API BePhoto (chiffrée), à la place de l'e-mail et du mot de passe.
  bephoto_key_enc      TEXT NOT NULL DEFAULT '',
  -- Parcours d'inscription (funnel.js) : page du site et source (Google,
  -- Instagram, accès direct…) d'où le photographe est arrivé. Vide pour les
  -- comptes créés avant la mesure ou sans passer par le site.
  signup_page          TEXT NOT NULL DEFAULT '',
  signup_source        TEXT NOT NULL DEFAULT '',
  -- Dernière visite des nouveautés de la plateforme (changelog.js).
  changelog_seen_at    INTEGER,
  -- Récap des nouveautés par e-mail (digest.js) : désinscrit (1), dernier envoi.
  digest_opt_out       INTEGER NOT NULL DEFAULT 0,
  digest_sent_at       INTEGER,
  -- Réservations : galerie créée d'office une fois la séance passée (1 : oui ;
  -- désactivé par défaut, le photographe l'active).
  auto_session_gallery INTEGER NOT NULL DEFAULT 0,
  -- Taille des épreuves en ligne : standard (1600 px), reduced (1200), small (900).
  proof_size     TEXT NOT NULL DEFAULT 'standard',
  -- Droit à l'image : proposer l'autorisation de diffusion dans les galeries.
  consent_in_gallery INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_photographers_subdomain
  ON photographers(subdomain) WHERE subdomain != '';

CREATE TABLE IF NOT EXISTS galleries (
  id                     TEXT PRIMARY KEY,
  photographer_id        TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  slug                   TEXT NOT NULL UNIQUE,
  title                  TEXT NOT NULL,
  client_name            TEXT NOT NULL DEFAULT '',
  -- Facultatif : sert uniquement à envoyer sa facture après un règlement de
  -- supplément — jamais utilisé pour se connecter (toujours le mot de passe).
  client_email           TEXT NOT NULL DEFAULT '',
  password_hash          TEXT NOT NULL,
  password_salt          TEXT NOT NULL,
  watermark_text         TEXT NOT NULL DEFAULT '',
  expires_at             INTEGER,              -- epoch secondes ; NULL = pas d'expiration
  -- Arrière-plan de l'écran de mot de passe client : 'color' (défaut, palette
  -- de la marque) ou 'image' (photo importée par le photographe — jamais une
  -- des photos protégées de la galerie, pour ne rien exposer avant
  -- authentification). L'image elle-même vit dans R2 sous backgrounds/{id}.jpg.
  login_background_type  TEXT NOT NULL DEFAULT 'color',
  login_background_color TEXT NOT NULL DEFAULT '',
  -- Mise en page proposée au client : 'grille' (vignettes régulières, défaut),
  -- 'mosaique' (colonnes façon presse, chaque photo garde son format) ou
  -- 'defilement' (une photo à la fois, en grand) ou 'recit' (paysages en
  -- pleine largeur, portraits par deux, respirations). Purement visuel — ne
  -- change rien à la protection des images (les grandes vignettes chargent
  -- simplement le niveau de tuiles plein écran).
  layout                 TEXT NOT NULL DEFAULT 'grille',
  -- Présentation (presentation.js) : style ('' = classique), polices
  -- choisies ('' = celles du style), texte d'accompagnement, en-tête (photo
  -- de couverture prise dans la galerie, ou vidéo YouTube/Vimeo).
  theme                  TEXT NOT NULL DEFAULT '',
  title_font             TEXT NOT NULL DEFAULT '',
  body_font              TEXT NOT NULL DEFAULT '',
  intro                  TEXT NOT NULL DEFAULT '',
  cover_photo_id         TEXT NOT NULL DEFAULT '',
  header_video           TEXT NOT NULL DEFAULT '',
  -- Langue de la galerie côté client : page, e-mails, boutique, facture
  -- ('fr' ou 'en', voir i18n.js).
  language               TEXT NOT NULL DEFAULT 'fr',
  -- Galerie de démonstration créée à l'inscription (photos libres de
  -- droits, cliente simulée) : une au plus par compte, hors quota de
  -- galeries actives. Son mot de passe est gardé en clair pour que
  -- l'espace photographe l'affiche (rien de personnel dedans) ; effacé dès
  -- que le photographe en génère un nouveau.
  demo                   INTEGER NOT NULL DEFAULT 0,
  -- Options payantes du studio proposées dans cette galerie (options.js).
  options_enabled        INTEGER NOT NULL DEFAULT 1,
  demo_password          TEXT,
  -- Forfait : nombre de photos incluses dans ce que le client a déjà payé.
  -- NULL = pas de forfait défini (comportement d'avant cette fonctionnalité :
  -- aucun supplément calculé, quel que soit le nombre de coups de cœur).
  included_photos        INTEGER,
  -- Prix d'une photo au-delà du forfait, en centimes (évite les erreurs
  -- d'arrondi d'un flottant, et c'est l'unité qu'utilisera le paiement en
  -- ligne le jour où il sera branché). 0 tant que le photographe n'a rien
  -- réglé.
  extra_photo_price_cents INTEGER NOT NULL DEFAULT 0,
  -- Musique d'ambiance importée par le photographe (nom du fichier d'origine,
  -- juste pour l'affichage) ; vide = aucune. Le fichier lui-même vit dans R2
  -- sous music/{id}.mp3. Jouée côté client en mise en page « défilement »,
  -- proposée en pause dans les autres — jamais imposée.
  music_name             TEXT NOT NULL DEFAULT '',
  -- Ou bien une piste de la bibliothèque commune (music_tracks.id), ou bien
  -- un lien Spotify / Deezer / SoundCloud / YouTube déjà converti en adresse
  -- de lecteur intégré officiel. Une seule source à la fois : choisir l'une
  -- vide les deux autres (voir worker/src/music.js).
  music_track_id         TEXT NOT NULL DEFAULT '',
  music_embed            TEXT NOT NULL DEFAULT '',
  -- Livraison des photos définitives (fichiers dans R2 sous
  -- {galleryId}/delivery/{fileId}, liste dans delivery_files) : ouverte au
  -- client ou non, quand, et quand il a été prévenu par e-mail.
  delivery_open          INTEGER NOT NULL DEFAULT 0,
  delivery_opened_at     INTEGER,
  delivery_notified_at   INTEGER,
  hd_downloaded_at       INTEGER,                    -- premier téléchargement HD par le client (photo ou ZIP)
  -- Lien et mot de passe envoyés au client par e-mail depuis Holypixx.
  invite_sent_at         INTEGER,
  -- Promotion sur les tirages : remise en % (0 = aucune), date de fin, et
  -- quand elle a été annoncée au client par e-mail (voir campaigns.js).
  promo_percent          INTEGER NOT NULL DEFAULT 0,
  promo_ends_at          INTEGER,
  promo_sent_at          INTEGER,
  -- Moment où le client a cliqué « Valider ma sélection » (epoch secondes) ;
  -- NULL tant qu'il ne l'a pas fait. Arrête les relances automatiques.
  selection_done_at      INTEGER,
  -- Boutique de tirages ouverte au client sur cette galerie (0/1). Les
  -- photos importées tant qu'elle est ouverte gardent un fichier
  -- d'impression (R2, originals/{photoId}.jpg), jamais servi au client.
  shop_enabled           INTEGER NOT NULL DEFAULT 0,
  -- 'client' (galerie classique) ou 'school' : galerie protégée qui porte
  -- les photos d'un groupe scolaire (school_groups.gallery_id), jamais
  -- listée avec les galeries classiques ni comptée dans leur quota.
  kind                   TEXT NOT NULL DEFAULT 'client',
  -- Type de séance (grossesse, naissance, famille…, voir insights.js) pour
  -- les statistiques ; vide = deviné d'après le titre.
  session_type           TEXT NOT NULL DEFAULT '',
  created_at             INTEGER NOT NULL,
  -- Galerie d'un ticket de stand photo (stand_tickets.id) ; '' = galerie ordinaire.
  stand_ticket_id        TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_galleries_photographer ON galleries(photographer_id, created_at);

CREATE TABLE IF NOT EXISTS photos (
  id           TEXT PRIMARY KEY,
  gallery_id   TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  position     INTEGER NOT NULL DEFAULT 0,
  width        INTEGER NOT NULL,
  height       INTEGER NOT NULL,
  cols         INTEGER NOT NULL,        -- grille du niveau plein écran
  rows         INTEGER NOT NULL,
  preview_width  INTEGER NOT NULL DEFAULT 0,  -- niveau vignette (grille 2 × 2)
  preview_height INTEGER NOT NULL DEFAULT 0,
  forensic_id  TEXT NOT NULL DEFAULT '', -- empreinte invisible gravée dans les pixels
  selected     INTEGER NOT NULL DEFAULT 0,  -- coup de cœur du client (0/1)
  selected_at  INTEGER,                     -- epoch secondes ; NULL = pas sélectionnée
  comment      TEXT NOT NULL DEFAULT '',    -- note laissée par le client sur cette photo
  comment_at   INTEGER,                     -- epoch secondes ; NULL = pas de commentaire
  tag          TEXT NOT NULL DEFAULT '',    -- code couleur posé par le client : '' | green | yellow | red
  marks        TEXT NOT NULL DEFAULT '[]',  -- repères annotés : JSON [{x, y, note}], x/y entre 0 et 1
  has_original INTEGER NOT NULL DEFAULT 0,  -- 1 = fichier d'impression en R2 (originals/{id}.jpg)
  original_bytes INTEGER NOT NULL DEFAULT 0, -- taille de ce fichier (espace de stockage, voir storage.js)
  -- Photo de groupe scolaire (voir school.js) : heure de prise de vue (ms,
  -- EXIF, à l'heure de l'appareil), nom du fichier d'origine, enfant auquel
  -- elle appartient (school_children.id, '' = à trier) et rôle ('' ou
  -- 'group' pour la photo de classe, vue par toutes les familles du groupe).
  taken_at     INTEGER,
  source_name  TEXT NOT NULL DEFAULT '',
  child_id     TEXT NOT NULL DEFAULT '',
  school_role  TEXT NOT NULL DEFAULT '',
  -- Fichier HD livré (delivery_files.id) qui remplace cette épreuve : ses
  -- aperçus sont refaits à partir de la retouche, et c'est lui que le labo
  -- imprime (voir delivery.js, linkDeliveredFile). '' = pas encore livrée.
  delivery_file_id TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL
);

-- Migration vers la mesure de l'espace de stockage (bases créées avant) :
--   ALTER TABLE photos ADD COLUMN original_bytes INTEGER NOT NULL DEFAULT 0;

-- Si une base existe déjà (galeries déjà envoyées) sans ces colonnes :
--   ALTER TABLE photos ADD COLUMN selected INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE photos ADD COLUMN selected_at INTEGER;
--   ALTER TABLE photos ADD COLUMN comment TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photos ADD COLUMN comment_at INTEGER;
--   ALTER TABLE photos ADD COLUMN tag TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photos ADD COLUMN marks TEXT NOT NULL DEFAULT '[]';

-- Migration vers les comptes photographes (bases créées avant cette
-- fonctionnalité, où `galleries` n'a pas encore `photographer_id`) :
--   1. Créer la table :
--        CREATE TABLE IF NOT EXISTS photographers (
--          id             TEXT PRIMARY KEY,
--          email          TEXT NOT NULL UNIQUE,
--          password_hash  TEXT NOT NULL,
--          password_salt  TEXT NOT NULL,
--          studio_name    TEXT NOT NULL DEFAULT '',
--          created_at     INTEGER NOT NULL
--        );
--   2. Créer votre propre compte via POST /api/auth/signup (voir README),
--      noter l'identifiant `id` renvoyé (ex. pho_XXXXXXXX).
--   3. Ajouter la colonne, puis rattacher toutes les galeries existantes à
--      ce compte (elle est NOT NULL, donc les deux étapes suivantes doivent
--      s'enchaîner sans qu'une galerie reste orpheline) :
--        ALTER TABLE galleries ADD COLUMN photographer_id TEXT REFERENCES photographers(id);
--        UPDATE galleries SET photographer_id = '<id renvoyé à l'étape 2>';
--   4. CREATE INDEX IF NOT EXISTS idx_galleries_photographer ON galleries(photographer_id, created_at);
--   5. CREATE TABLE IF NOT EXISTS auth_log ( ... ) -- voir plus bas, même définition
--      CREATE INDEX IF NOT EXISTS idx_auth_log ON auth_log(email_hash, ts);
-- (SQLite/D1 ne sait pas ajouter une contrainte NOT NULL après coup sur une
-- colonne existante : elle reste nullable en pratique, mais le Worker refuse
-- déjà toute galerie sans photographer_id via les requêtes applicatives.)

-- Migration vers l'arrière-plan personnalisable (bases créées avant) :
--   ALTER TABLE galleries ADD COLUMN login_background_type TEXT NOT NULL DEFAULT 'color';
--   ALTER TABLE galleries ADD COLUMN login_background_color TEXT NOT NULL DEFAULT '';

-- Migration vers la mise en page personnalisable (bases créées avant) :
--   ALTER TABLE galleries ADD COLUMN layout TEXT NOT NULL DEFAULT 'grille';

-- Migration vers le forfait et les suppléments (bases créées avant) :
--   ALTER TABLE galleries ADD COLUMN included_photos INTEGER;
--   ALTER TABLE galleries ADD COLUMN extra_photo_price_cents INTEGER NOT NULL DEFAULT 0;

-- Migration vers Stripe Connect et le profil de facturation (bases créées avant) :
--   ALTER TABLE photographers ADD COLUMN stripe_account_id TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN stripe_charges_enabled INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE photographers ADD COLUMN billing_company_name TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN billing_address TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN billing_vat_number TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_photos_gallery ON photos(gallery_id, position);

CREATE TABLE IF NOT EXISTS access_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  gallery_id TEXT NOT NULL,
  viewer_id  TEXT NOT NULL DEFAULT '',
  event      TEXT NOT NULL,   -- login, login_failed, view, select, deselect, comment, tag, mark, validate, capture_suspected, blur, print
  detail     TEXT NOT NULL DEFAULT '',
  -- Photo affichée au moment de l'évènement (capture_suspected, print,
  -- devtools) : permet d'alerter le photographe sur LA photo concernée,
  -- pas seulement « une capture a eu lieu ». Vide si aucune photo n'était
  -- ouverte en plein écran (ex. capture depuis la grille de vignettes).
  photo_id   TEXT NOT NULL DEFAULT '',
  ip_hash    TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  ts         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_log_gallery ON access_log(gallery_id, ts);

-- Migration vers la référence de photo sur les évènements de capture
-- (bases créées avant cette fonctionnalité) :
--   ALTER TABLE access_log ADD COLUMN photo_id TEXT NOT NULL DEFAULT '';

-- Tentatives de connexion aux comptes photographes (distinct de access_log,
-- qui journalise les visites des galeries clients). email_hash et ip_hash
-- sont des empreintes salées, jamais l'adresse ou l'IP en clair.
CREATE TABLE IF NOT EXISTS auth_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email_hash TEXT NOT NULL DEFAULT '',
  event      TEXT NOT NULL,   -- login, login_failed
  ip_hash    TEXT NOT NULL DEFAULT '',
  ts         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_log ON auth_log(email_hash, ts);

-- Réinitialisation du mot de passe d'un compte photographe (celui de
-- connexion à l'interface, pas celui d'une galerie — qui se régénère déjà
-- directement depuis le tableau de bord). token_hash est une empreinte, la
-- valeur brute part uniquement dans le lien envoyé par e-mail.
CREATE TABLE IF NOT EXISTS password_resets (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      INTEGER NOT NULL,
  used_at         INTEGER,
  created_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_resets_photographer ON password_resets(photographer_id, created_at);

-- Migration (bases créées avant cette fonctionnalité) :
--   CREATE TABLE IF NOT EXISTS password_resets (
--     id              TEXT PRIMARY KEY,
--     photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
--     token_hash      TEXT NOT NULL UNIQUE,
--     expires_at      INTEGER NOT NULL,
--     used_at         INTEGER,
--     created_at      INTEGER NOT NULL
--   );
--   CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);
--   CREATE INDEX IF NOT EXISTS idx_password_resets_photographer ON password_resets(photographer_id, created_at);

-- Règlement en ligne des suppléments (Stripe Checkout, paiement direct sur le
-- compte Connect du photographe). Une ligne par session de paiement créée —
-- « pending » tant que le client n'a pas terminé, « paid » une fois confirmé
-- par le webhook Stripe (jamais par le simple retour du navigateur, qui peut
-- mentir ou ne jamais arriver). extra_count fige le nombre de suppléments
-- couverts par CE règlement : la somme des lignes « paid » d'une galerie dit
-- combien ont déjà été payés, pour ne jamais faire payer deux fois la même
-- photo si le client en sélectionne encore plus ensuite.
CREATE TABLE IF NOT EXISTS payments (
  id                          TEXT PRIMARY KEY,
  gallery_id                  TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  stripe_checkout_session_id  TEXT NOT NULL UNIQUE,
  stripe_payment_intent_id    TEXT NOT NULL DEFAULT '',
  extra_count                 INTEGER NOT NULL,
  amount_cents                INTEGER NOT NULL,
  -- pending (Stripe pas terminé), awaiting (demande de règlement en
  -- espèces ou par virement, en attente du photographe), paid.
  status                      TEXT NOT NULL DEFAULT 'pending',
  -- card (Stripe), cash ou transfer (confirmés à la main, voir offlinepay.js).
  -- stripe_checkout_session_id vaut alors « offline_<id> ».
  method                      TEXT NOT NULL DEFAULT 'card',
  -- 'supplement' (photos au-delà du forfait) ou 'print' (commande de
  -- tirages, détaillée dans print_orders). extra_count vaut 0 pour 'print' :
  -- une commande de tirages ne change jamais le décompte des suppléments.
  kind                        TEXT NOT NULL DEFAULT 'supplement',
  -- Frais de paiement retenus sur la vente (application_fee_amount Stripe)
  -- pour couvrir les frais Stripe payés par la plateforme (voir fees.js).
  -- Le photographe reçoit amount_cents - fee_cents.
  fee_cents                   INTEGER NOT NULL DEFAULT 0,
  -- Options payantes réglées avec ce paiement (JSON, instantané au moment
  -- du paiement : [{choiceId, optionId, label, unitCents, quantity}]).
  -- '' : aucune (voir options.js).
  options_json                TEXT NOT NULL DEFAULT '',
  created_at                  INTEGER NOT NULL,
  paid_at                     INTEGER
);

-- Migration vers les frais de paiement refacturés (bases créées avant) :
--   ALTER TABLE payments ADD COLUMN fee_cents INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_payments_gallery ON payments(gallery_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_session ON payments(stripe_checkout_session_id);

-- Migration vers le règlement en ligne des suppléments (bases créées avant) :
--   CREATE TABLE IF NOT EXISTS payments (
--     id                          TEXT PRIMARY KEY,
--     gallery_id                  TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
--     stripe_checkout_session_id  TEXT NOT NULL UNIQUE,
--     stripe_payment_intent_id    TEXT NOT NULL DEFAULT '',
--     extra_count                 INTEGER NOT NULL,
--     amount_cents                INTEGER NOT NULL,
--     status                      TEXT NOT NULL DEFAULT 'pending',
--     created_at                  INTEGER NOT NULL,
--     paid_at                     INTEGER
--   );
--   CREATE INDEX IF NOT EXISTS idx_payments_gallery ON payments(gallery_id, status);
--   CREATE INDEX IF NOT EXISTS idx_payments_session ON payments(stripe_checkout_session_id);

-- Migration vers l'e-mail client et la numérotation des factures (bases créées avant) :
--   ALTER TABLE galleries ADD COLUMN client_email TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN invoice_counter_year INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE photographers ADD COLUMN invoice_counter INTEGER NOT NULL DEFAULT 0;

-- Facture émise automatiquement dès qu'un paiement passe à "paid" (voir
-- billing.js). Toujours un seul montant total (TTC) : reprend exactement
-- amount_cents du paiement réglé, jamais recalculé. Les colonnes seller_*
-- sont un instantané des coordonnées de facturation du photographe AU
-- MOMENT de l'émission — une facture déjà émise ne doit jamais changer si le
-- photographe modifie ensuite son profil. vat_rate_percent à 0 signifie
-- régime de la franchise (aucun numéro de TVA renseigné à l'émission) :
-- vat_amount_cents vaut alors 0 et net_amount_cents == amount_cents. Le PDF
-- lui-même vit dans R2, sous invoices/{id}.pdf.
CREATE TABLE IF NOT EXISTS invoices (
  id                   TEXT PRIMARY KEY,
  photographer_id      TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  gallery_id           TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  payment_id           TEXT NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
  number               TEXT NOT NULL,
  issued_at            INTEGER NOT NULL,
  amount_cents         INTEGER NOT NULL,
  vat_rate_percent     INTEGER NOT NULL DEFAULT 0,
  vat_amount_cents     INTEGER NOT NULL DEFAULT 0,
  net_amount_cents     INTEGER NOT NULL,
  client_name          TEXT NOT NULL DEFAULT '',
  seller_company_name  TEXT NOT NULL DEFAULT '',
  seller_address       TEXT NOT NULL DEFAULT '',
  seller_vat_number    TEXT NOT NULL DEFAULT '',
  emailed_to           TEXT NOT NULL DEFAULT '',
  created_at           INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_photographer ON invoices(photographer_id, number);

-- Migration (bases créées avant cette fonctionnalité) :
--   CREATE TABLE IF NOT EXISTS invoices (
--     id                   TEXT PRIMARY KEY,
--     photographer_id      TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
--     gallery_id           TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
--     payment_id           TEXT NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
--     number               TEXT NOT NULL,
--     issued_at            INTEGER NOT NULL,
--     amount_cents         INTEGER NOT NULL,
--     vat_rate_percent     INTEGER NOT NULL DEFAULT 0,
--     vat_amount_cents     INTEGER NOT NULL DEFAULT 0,
--     net_amount_cents     INTEGER NOT NULL,
--     client_name          TEXT NOT NULL DEFAULT '',
--     seller_company_name  TEXT NOT NULL DEFAULT '',
--     seller_address       TEXT NOT NULL DEFAULT '',
--     seller_vat_number    TEXT NOT NULL DEFAULT '',
--     emailed_to           TEXT NOT NULL DEFAULT '',
--     created_at           INTEGER NOT NULL
--   );
--   CREATE INDEX IF NOT EXISTS idx_invoices_photographer ON invoices(photographer_id, number);

-- Migration vers le tableau de bord réorganisé (compte, présentation par
-- défaut) — bases créées avant :
--   ALTER TABLE photographers ADD COLUMN default_layout TEXT NOT NULL DEFAULT 'grille';

-- Changement d'adresse e-mail du compte : jamais immédiat, toujours confirmé
-- par un lien envoyé sur la NOUVELLE adresse (même logique que
-- password_resets) — ça évite qu'une session volée suffise à détourner
-- silencieusement les notifications d'un compte. new_email est en clair (on
-- en a besoin pour l'appliquer une fois confirmé) ; token_hash est une
-- empreinte, comme partout ailleurs.
CREATE TABLE IF NOT EXISTS email_changes (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  new_email       TEXT NOT NULL,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      INTEGER NOT NULL,
  used_at         INTEGER,
  created_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_changes_token ON email_changes(token_hash);
CREATE INDEX IF NOT EXISTS idx_email_changes_photographer ON email_changes(photographer_id, created_at);

-- Migration (bases créées avant cette fonctionnalité) :
--   CREATE TABLE IF NOT EXISTS email_changes (
--     id              TEXT PRIMARY KEY,
--     photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
--     new_email       TEXT NOT NULL,
--     token_hash      TEXT NOT NULL UNIQUE,
--     expires_at      INTEGER NOT NULL,
--     used_at         INTEGER,
--     created_at      INTEGER NOT NULL
--   );
--   CREATE INDEX IF NOT EXISTS idx_email_changes_token ON email_changes(token_hash);
--   CREATE INDEX IF NOT EXISTS idx_email_changes_photographer ON email_changes(photographer_id, created_at);

-- Migration vers la page propriétaire (prénom/nom des comptes) — bases créées avant :
--   ALTER TABLE photographers ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN last_name TEXT NOT NULL DEFAULT '';

-- Migration vers la musique d'ambiance (bases créées avant) :
--   ALTER TABLE galleries ADD COLUMN music_name TEXT NOT NULL DEFAULT '';
--   ALTER TABLE galleries ADD COLUMN selection_done_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN reminders_enabled INTEGER NOT NULL DEFAULT 1;
--   ALTER TABLE photographers ADD COLUMN subdomain TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN prodigi_api_key_enc TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN prodigi_environment TEXT NOT NULL DEFAULT 'sandbox';
--   ALTER TABLE photographers ADD COLUMN shop_shipping_cents INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE galleries ADD COLUMN shop_enabled INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE photos ADD COLUMN has_original INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'supplement';
--   puis les tables print_products et print_orders (fin de ce fichier).
--   ALTER TABLE print_products ADD COLUMN catalog_ref TEXT NOT NULL DEFAULT '';
--   ALTER TABLE print_products ADD COLUMN cost_cents INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE print_products ADD COLUMN ship_cost_cents INTEGER NOT NULL DEFAULT 0;
--   CREATE UNIQUE INDEX IF NOT EXISTS idx_photographers_subdomain ON photographers(subdomain) WHERE subdomain != '';
--   ALTER TABLE galleries ADD COLUMN music_track_id TEXT NOT NULL DEFAULT '';
--   ALTER TABLE galleries ADD COLUMN music_embed TEXT NOT NULL DEFAULT '';
--   puis la table music_tracks (fin de ce fichier).
--   ALTER TABLE galleries ADD COLUMN delivery_open INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE galleries ADD COLUMN delivery_opened_at INTEGER;
--   ALTER TABLE galleries ADD COLUMN delivery_notified_at INTEGER;
--   puis la table delivery_files (fin de ce fichier).
--   ALTER TABLE photographers ADD COLUMN terms_accepted_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN terms_version TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';
--   ALTER TABLE photographers ADD COLUMN plan_status TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN plan_renews_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN plan_cancel_at_period_end INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE photographers ADD COLUMN stripe_customer_id TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN stripe_subscription_id TEXT NOT NULL DEFAULT '';
-- Migration vers la formule annuelle, l'essai et l'offre Fondateurs :
--   ALTER TABLE photographers ADD COLUMN plan_interval TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN trial_used_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN founder_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN plan_started_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN last_login_at INTEGER;
--   ALTER TABLE photographers ADD COLUMN founder_plan TEXT NOT NULL DEFAULT '';
--   ALTER TABLE galleries ADD COLUMN promo_percent INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE galleries ADD COLUMN promo_ends_at INTEGER;
--   ALTER TABLE galleries ADD COLUMN promo_sent_at INTEGER;
--   puis la table print_carts (fin de ce fichier).

-- Relances déjà envoyées, pour ne jamais relancer deux fois pour la même
-- échéance : une ligne par galerie et par type (client_j7, client_j2,
-- photographer_j2). Alimentée par le déclencheur planifié (voir
-- worker/src/reminders.js) ; purgée avec la galerie.
CREATE TABLE IF NOT EXISTS reminders_sent (
  gallery_id TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  sent_at    INTEGER NOT NULL,
  PRIMARY KEY (gallery_id, kind)
);

-- Boutique de tirages : catalogue propre à chaque photographe. `sku` et
-- `attributes` (JSON) sont ceux du catalogue Prodigi ; `price_cents` est le
-- prix TTC payé par le client (la marge du photographe = ce prix moins le
-- coût facturé par Prodigi, que l'admin permet d'estimer par un devis).
CREATE TABLE IF NOT EXISTS print_products (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  sku             TEXT NOT NULL,
  attributes      TEXT NOT NULL DEFAULT '{}',
  price_cents     INTEGER NOT NULL,
  -- Produit choisi dans le catalogue intégré (printCatalogue.js) :
  -- « produit|format|option », vide pour une référence saisie à la main.
  catalog_ref     TEXT NOT NULL DEFAULT '',
  -- Dernier coût connu chez Prodigi (produit seul, et livraison pour une
  -- unité), en centimes — pour afficher la marge sans redemander un devis.
  cost_cents      INTEGER NOT NULL DEFAULT 0,
  ship_cost_cents INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_print_products_photographer ON print_products(photographer_id, position);

-- Commandes de tirages. Le paiement passe par `payments` (kind = 'print') :
-- même session Stripe, même webhook, même facture que les suppléments. Les
-- lignes commandées sont figées en JSON au moment de la commande (libellé,
-- SKU, prix) : changer ensuite le catalogue ne modifie jamais une commande.
-- status : pending_payment, paid, submitted, in_production, shipped,
--          cancelled, failed (envoi au labo refusé — à relancer depuis l'admin).
CREATE TABLE IF NOT EXISTS print_orders (
  id                 TEXT PRIMARY KEY,
  gallery_id         TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  photographer_id    TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  payment_id         TEXT NOT NULL UNIQUE,
  status             TEXT NOT NULL DEFAULT 'pending_payment',
  items              TEXT NOT NULL,
  recipient          TEXT NOT NULL,
  client_email       TEXT NOT NULL,
  items_cents        INTEGER NOT NULL,
  shipping_cents     INTEGER NOT NULL,
  total_cents        INTEGER NOT NULL,
  prodigi_order_id   TEXT NOT NULL DEFAULT '',
  prodigi_stage      TEXT NOT NULL DEFAULT '',
  tracking_url       TEXT NOT NULL DEFAULT '',
  error              TEXT NOT NULL DEFAULT '',
  submit_attempts    INTEGER NOT NULL DEFAULT 0,
  created_at         INTEGER NOT NULL,
  paid_at            INTEGER,
  submitted_at       INTEGER,
  updated_at         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_print_orders_gallery ON print_orders(gallery_id, created_at);
CREATE INDEX IF NOT EXISTS idx_print_orders_photographer ON print_orders(photographer_id, created_at);

-- Bibliothèque musicale commune : morceaux libres de droits ajoutés par la
-- propriétaire de la plateforme (onglet Admin), que chaque photographe peut
-- choisir pour ses galeries. Le fichier vit dans R2 sous
-- library/music/{id}.mp3 ; `credit` est la mention exigée par la licence
-- (ex. « Kevin MacLeod — CC BY 4.0 »), affichée discrètement au client.
CREATE TABLE IF NOT EXISTS music_tracks (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  artist      TEXT NOT NULL DEFAULT '',
  mood        TEXT NOT NULL DEFAULT '',
  credit      TEXT NOT NULL DEFAULT '',
  duration_s  INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

-- Photos définitives livrées au client (haute définition, sans filigrane).
-- `crc32` est calculé à l'envoi par l'outil d'administration : il permet au
-- Worker de fabriquer le ZIP de téléchargement au fil de l'eau, sans relire
-- les fichiers (voir worker/src/delivery.js).
CREATE TABLE IF NOT EXISTS delivery_files (
  id           TEXT PRIMARY KEY,
  gallery_id   TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  size         INTEGER NOT NULL,
  crc32        INTEGER NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'image/jpeg',
  position     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_delivery_files_gallery ON delivery_files(gallery_id, position);

-- Panier de tirages du client, enregistré côté serveur (une ligne par
-- galerie) : retrouvé sur un autre appareil, et rappelé par e-mail s'il est
-- laissé 24 h sans commande (reminded_at, remis à zéro quand il change).
CREATE TABLE IF NOT EXISTS print_carts (
  gallery_id  TEXT PRIMARY KEY REFERENCES galleries(id) ON DELETE CASCADE,
  lines       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL,
  reminded_at INTEGER
);

-- Mini-site portfolio du photographe (voir worker/src/portfolio.js) : une
-- ligne par compte. `handle` est l'identifiant de l'adresse publique
-- (www.holypixx.com/portfolio.html?s=<handle>) ; les photos de vitrine
-- vivent dans R2 sous portfolio/{photographer_id}/{id}.webp.
CREATE TABLE IF NOT EXISTS portfolios (
  photographer_id TEXT PRIMARY KEY REFERENCES photographers(id) ON DELETE CASCADE,
  handle          TEXT NOT NULL UNIQUE,
  published       INTEGER NOT NULL DEFAULT 0,
  headline        TEXT NOT NULL DEFAULT '',
  bio             TEXT NOT NULL DEFAULT '',
  city            TEXT NOT NULL DEFAULT '',
  services        TEXT NOT NULL DEFAULT '[]',
  phone           TEXT NOT NULL DEFAULT '',
  instagram       TEXT NOT NULL DEFAULT '',
  website         TEXT NOT NULL DEFAULT '',
  contact_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at      INTEGER NOT NULL,
  -- Réservation en ligne : page de réservation seule (reserver.html, même
  -- sans mini-site publié) et/ou section « Réserver » du mini-site.
  booking_page    INTEGER NOT NULL DEFAULT 0,
  booking_on_site INTEGER NOT NULL DEFAULT 1,
  -- Mise en page du mini-site (minisite.js) : document JSON, vide = défaut.
  site            TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS portfolio_photos (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  position        INTEGER NOT NULL DEFAULT 0,
  width           INTEGER NOT NULL,
  height          INTEGER NOT NULL,
  bytes           INTEGER NOT NULL,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_photos ON portfolio_photos(photographer_id, position);

-- Messages reçus par le formulaire de contact du portfolio, conservés un an.
-- ip_hash (empreinte salée, jamais l'IP) sert seulement à plafonner les envois.
CREATE TABLE IF NOT EXISTS portfolio_messages (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  phone           TEXT NOT NULL DEFAULT '',
  event_date      TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL,
  ip_hash         TEXT NOT NULL,
  read_at         INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_messages ON portfolio_messages(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_portfolio_messages_ip ON portfolio_messages(ip_hash, created_at);

-- Module photo de groupe (écoles, crèches, clubs sportifs) : voir school.js.
-- Un établissement se crée une fois ; chaque année (ou saison) reprend ses
-- groupes (classes, sections, équipes). Les enfants et leurs photos se
-- rattachent aux groupes.
CREATE TABLE IF NOT EXISTS schools (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL DEFAULT 'ecole',   -- ecole, creche, club
  name            TEXT NOT NULL,
  address         TEXT NOT NULL DEFAULT '',
  contact_name    TEXT NOT NULL DEFAULT '',
  contact_email   TEXT NOT NULL DEFAULT '',
  contact_phone   TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_schools_photographer ON schools(photographer_id, created_at);

CREATE TABLE IF NOT EXISTS school_years (
  id             TEXT PRIMARY KEY,
  school_id      TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  label          TEXT NOT NULL,                    -- « 2026-2027 »
  -- Commande groupée (livrée à l'établissement) jusqu'à order_deadline, puis
  -- commande à domicile jusqu'à late_deadline (epoch secondes, NULL = non fixée).
  order_deadline INTEGER,
  late_deadline  INTEGER,
  status         TEXT NOT NULL DEFAULT 'draft',    -- draft, open, closed, archived
  -- Frais de port d'une commande livrée à domicile (après la commande
  -- groupée), en centimes.
  home_shipping_cents INTEGER NOT NULL DEFAULT 0,
  -- Rappels par e-mail aux familles sans commande (schoolreminders.js),
  -- 7 et 2 jours avant la date limite : 1 oui, 0 non.
  family_reminders INTEGER NOT NULL DEFAULT 1,
  -- Part de l'établissement (schoolshare.js) : '' aucune, percent (share_value
  -- en points de base, 1000 = 10 %) ou per_item (share_value en centimes par
  -- article vendu) ; versement noté par le photographe.
  share_mode     TEXT NOT NULL DEFAULT '',
  share_value    INTEGER NOT NULL DEFAULT 0,
  share_paid_at  INTEGER,
  share_paid_cents INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_school_years_school ON school_years(school_id, created_at);

CREATE TABLE IF NOT EXISTS school_groups (
  id         TEXT PRIMARY KEY,
  year_id    TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,                        -- « P3 », « Section des grands », « U9 »
  leader     TEXT NOT NULL DEFAULT '',             -- enseignant, puéricultrice, entraîneur
  sort       INTEGER NOT NULL DEFAULT 0,
  -- Galerie protégée (kind = 'school') qui porte les photos du groupe,
  -- créée au premier import ; '' tant qu'aucune photo n'a été envoyée.
  gallery_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_school_groups_year ON school_groups(year_id, sort);

-- Enfants d'un groupe, nés du regroupement des photos par rafale : un
-- numéro d'ordre (« Enfant 7 ») et un prénom facultatif — la fiche parent
-- porte le portrait, le nom n'est jamais exigé.
CREATE TABLE IF NOT EXISTS school_children (
  id         TEXT PRIMARY KEY,
  group_id   TEXT NOT NULL REFERENCES school_groups(id) ON DELETE CASCADE,
  number     INTEGER NOT NULL,
  first_name TEXT NOT NULL DEFAULT '',
  -- Code d'accès de la famille (fiche parent) : 8 caractères sans
  -- ambiguïté (ni 0/O ni 1/I), unique sur la plateforme ; '' tant que les
  -- fiches n'ont pas été préparées. Stable une fois attribué.
  access_code TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_school_children_group ON school_children(group_id, number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_school_children_code ON school_children(access_code) WHERE access_code != '';

-- Migration (bases créées avant le module) : les CREATE TABLE ci-dessus,
-- plus :
--   ALTER TABLE photographers ADD COLUMN founder_plan TEXT NOT NULL DEFAULT '';
--   ALTER TABLE galleries ADD COLUMN kind TEXT NOT NULL DEFAULT 'client';
--   ALTER TABLE school_groups ADD COLUMN gallery_id TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photos ADD COLUMN taken_at INTEGER;
--   ALTER TABLE photos ADD COLUMN source_name TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photos ADD COLUMN child_id TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photos ADD COLUMN school_role TEXT NOT NULL DEFAULT '';
--   ALTER TABLE school_children ADD COLUMN access_code TEXT NOT NULL DEFAULT '';
--   ALTER TABLE school_years ADD COLUMN home_shipping_cents INTEGER NOT NULL DEFAULT 0;
--   puis migrations/2026-12-part-etablissement.sql (part de l'établissement).

-- Espace famille (family.js, page ecole.html) : une famille = une adresse
-- e-mail ; ses enfants y sont rattachés par le code de leur fiche. Pas de
-- mot de passe : le code ouvre l'accès, un lien de connexion envoyé par
-- e-mail permet de revenir (family_links : empreinte du jeton, une demi-
-- heure, usage unique).
CREATE TABLE IF NOT EXISTS families (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER,
  reminders_off INTEGER NOT NULL DEFAULT 0, -- 1 : ne veut plus de rappels de commande
  language      TEXT NOT NULL DEFAULT ''    -- fr, en ou nl : langue de l'espace famille et des e-mails ('' : français)
);

CREATE TABLE IF NOT EXISTS family_children (
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id  TEXT NOT NULL REFERENCES school_children(id) ON DELETE CASCADE,
  added_at  INTEGER NOT NULL,
  PRIMARY KEY (family_id, child_id)
);
CREATE INDEX IF NOT EXISTS idx_family_children_child ON family_children(child_id);

CREATE TABLE IF NOT EXISTS family_links (
  token_hash TEXT PRIMARY KEY,
  family_id  TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_family_links_family ON family_links(family_id, created_at);

-- Commande des familles (schoolshop.js) : la gamme et les prix d'une année
-- (pochettes, tirages, fichiers numériques ; sur un portrait ou sur la
-- photo de groupe), puis les commandes payées par Stripe (charge de
-- destination vers le photographe), une ligne par article.
CREATE TABLE IF NOT EXISTS school_products (
  id          TEXT PRIMARY KEY,
  year_id     TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'pochette',   -- pochette, tirage, numerique
  scope       TEXT NOT NULL DEFAULT 'portrait',   -- portrait, group
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',           -- contenu d'une pochette, format…
  price_cents INTEGER NOT NULL,
  sort        INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  -- Ce que le labo imprime pour un exemplaire : JSON
  -- [{ idproduct, idpaper, quantity, label }] (produits BePhoto). Vide = pas
  -- encore composé (ou fichier numérique, rien à imprimer).
  lab_items   TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_school_products_year ON school_products(year_id, sort);

CREATE TABLE IF NOT EXISTS school_orders (
  id                TEXT PRIMARY KEY,
  year_id           TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  family_id         TEXT NOT NULL,
  email             TEXT NOT NULL,
  delivery          TEXT NOT NULL DEFAULT 'school',  -- school, home
  shipping_cents    INTEGER NOT NULL DEFAULT 0,
  amount_cents      INTEGER NOT NULL,
  fee_cents         INTEGER NOT NULL DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'pending', -- pending, paid
  shipping_name     TEXT NOT NULL DEFAULT '',
  shipping_address  TEXT NOT NULL DEFAULT '',        -- JSON (adresse Stripe), commande à domicile
  stripe_session_id TEXT NOT NULL DEFAULT '',
  created_at        INTEGER NOT NULL,
  paid_at           INTEGER
);
CREATE INDEX IF NOT EXISTS idx_school_orders_year ON school_orders(year_id, status);
CREATE INDEX IF NOT EXISTS idx_school_orders_family ON school_orders(family_id, created_at);
CREATE INDEX IF NOT EXISTS idx_school_orders_session ON school_orders(stripe_session_id);

CREATE TABLE IF NOT EXISTS school_order_lines (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL REFERENCES school_orders(id) ON DELETE CASCADE,
  child_id    TEXT NOT NULL,
  group_id    TEXT NOT NULL,
  product_id  TEXT NOT NULL,
  photo_id    TEXT NOT NULL,
  kind        TEXT NOT NULL,
  name        TEXT NOT NULL,           -- nom du produit au moment de la commande
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  quantity    INTEGER NOT NULL,
  batch_id    TEXT NOT NULL DEFAULT '', -- lot d'envoi au labo ('' = pas encore parti)
  -- Pack « toutes les photos de l'enfant » : une ligne par photo, chacune
  -- marquée du nombre de photos du pack (0 = article ordinaire).
  pack_size   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_school_order_lines_order ON school_order_lines(order_id);
CREATE INDEX IF NOT EXISTS idx_school_order_lines_group ON school_order_lines(group_id);
CREATE INDEX IF NOT EXISTS idx_school_order_lines_batch ON school_order_lines(batch_id);

-- Lots d'envoi au labo (schoollab.js) : le photographe regroupe les articles
-- payés pas encore partis, une ou deux fois pendant la vente (conseil du
-- labo), soit pour l'établissement, soit pour les envois à domicile. Un
-- article n'appartient qu'à un lot : il ne part jamais deux fois. Envoi à
-- BePhoto pas à pas : lab_items = plan d'opérations figé au départ,
-- lab_cursor = opérations faites, lab_state = numéros BePhoto et prix
-- reçus ; pour rester sous les limites d'un appel et reprendre après une
-- coupure. Le lot attend la confirmation du photographe (priced) une fois
-- le prix annoncé.
CREATE TABLE IF NOT EXISTS school_lab_batches (
  id               TEXT PRIMARY KEY,
  year_id          TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  number           INTEGER NOT NULL,
  delivery         TEXT NOT NULL DEFAULT 'school',  -- school, home
  status           TEXT NOT NULL DEFAULT 'ready',   -- ready, sending, priced, sent
  lab              TEXT NOT NULL DEFAULT '',        -- '' (fichier envoyé à la main), bephoto
  lab_order_id     TEXT NOT NULL DEFAULT '',
  lab_items        TEXT NOT NULL DEFAULT '',        -- JSON figé au début de l'envoi
  lab_cursor       INTEGER NOT NULL DEFAULT 0,
  lab_total        TEXT NOT NULL DEFAULT '',        -- prix annoncé par le labo (JSON)
  lab_state        TEXT NOT NULL DEFAULT '',        -- JSON : numéros BePhoto, prix par commande
  lab_shipping     TEXT NOT NULL DEFAULT '',        -- school, account, pickup (lot établissement), home
  error            TEXT NOT NULL DEFAULT '',
  created_at       INTEGER NOT NULL,
  sent_at          INTEGER
);
CREATE INDEX IF NOT EXISTS idx_school_lab_batches_year ON school_lab_batches(year_id, number);
-- Migration (base existante) :
--   ALTER TABLE photographers ADD COLUMN bephoto_email TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN bephoto_password_enc TEXT NOT NULL DEFAULT '';
--   ALTER TABLE photographers ADD COLUMN bephoto_token_enc TEXT NOT NULL DEFAULT '';
--   ALTER TABLE school_products ADD COLUMN lab_items TEXT NOT NULL DEFAULT '';
--   ALTER TABLE school_order_lines ADD COLUMN batch_id TEXT NOT NULL DEFAULT '';
-- Puis migrations/2026-11-bephoto-api.sql (clé d'API, lab_state, lab_shipping).

-- Rappels de commande envoyés aux familles (schoolreminders.js) : une ligne
-- par année, famille et rappel (j7, j2, late2) ; jamais deux fois le même.
CREATE TABLE IF NOT EXISTS school_reminders (
  year_id   TEXT NOT NULL REFERENCES school_years(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL,
  kind      TEXT NOT NULL,
  sent_at   INTEGER NOT NULL,
  PRIMARY KEY (year_id, family_id, kind)
);
-- Migration (base existante) :
--   ALTER TABLE school_years ADD COLUMN family_reminders INTEGER NOT NULL DEFAULT 1;
--   ALTER TABLE families ADD COLUMN reminders_off INTEGER NOT NULL DEFAULT 0;

-- =====================================================================
-- Réservation en ligne (voir booking.js) : formules de séance proposées
-- sur le mini-site, créneaux ouverts par le photographe, et réservations
-- des clients (acompte réglé par Stripe sur le compte du photographe).
-- Nouvelles tables : il suffit de relancer ce fichier sur une base
-- existante (npm run db:init), tout est en « IF NOT EXISTS ».
-- =====================================================================

CREATE TABLE IF NOT EXISTS booking_offers (
  id              TEXT PRIMARY KEY,           -- bko_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  duration_min    INTEGER NOT NULL,
  price_cents     INTEGER NOT NULL DEFAULT 0, -- prix de la séance (indicatif, réglé avec le photographe)
  deposit_cents   INTEGER NOT NULL DEFAULT 0, -- acompte payé en ligne à la réservation (0 = sans acompte)
  tiers           TEXT NOT NULL DEFAULT '',   -- tarifs selon le nombre de photos (JSON [{label, photos, priceCents}]), vide = prix unique
  location        TEXT NOT NULL DEFAULT '',
  included        TEXT NOT NULL DEFAULT '',   -- « compris dans votre forfait », une ligne par élément
  dress_code      TEXT NOT NULL DEFAULT '',   -- conseil vestimentaire
  contract_template_id TEXT NOT NULL DEFAULT '', -- modèle de contrat proposé (contract_templates.id), vide : conditions par défaut
  prep            TEXT NOT NULL DEFAULT '',   -- liste récapitulative envoyée avant la séance (tenues, ambiance…), une ligne par point
  image_id        TEXT NOT NULL DEFAULT '',   -- image d'illustration (R2 booking/{photographer}/{image}.webp)
  catalog_ids     TEXT NOT NULL DEFAULT '',   -- catalogues proposés d'office avec les infos de séance (booking_catalogs.id, séparés par des virgules)
  active          INTEGER NOT NULL DEFAULT 1,
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_offers_photographer ON booking_offers(photographer_id, position);

-- Bons cadeaux (giftcards.js) : réglages de vente du photographe (valeur
-- minimum, validité en mois, conditions imprimées sur le bon) et bons émis.
-- Un bon recopie la séance offerte (titre, durée, forfait, compris, image)
-- pour rester lisible même si la formule change ensuite.
-- status : pending (paiement en cours) | paid (valable, ou périmé une fois
-- valid_until passé) | redeemed (utilisé) | cancelled ; source : online | manual.
-- code : 8 caractères sans 0/O ni 1/I, unique, clé de la page privée du bon.
CREATE TABLE IF NOT EXISTS gift_settings (
  photographer_id TEXT PRIMARY KEY REFERENCES photographers(id) ON DELETE CASCADE,
  enabled         INTEGER NOT NULL DEFAULT 0,
  min_cents       INTEGER NOT NULL DEFAULT 5000,
  validity_months INTEGER NOT NULL DEFAULT 12,
  terms           TEXT NOT NULL DEFAULT '',
  value_display   TEXT NOT NULL DEFAULT 'show', -- valeur sur le bon : show (toujours), hide (jamais), buyer (au choix de l'acheteur)
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gift_cards (
  id                TEXT PRIMARY KEY,
  photographer_id   TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  code              TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'pending',
  source            TEXT NOT NULL DEFAULT 'online',
  amount_cents      INTEGER NOT NULL,
  fee_cents         INTEGER NOT NULL DEFAULT 0,
  offer_id          TEXT NOT NULL DEFAULT '',
  offer_title       TEXT NOT NULL DEFAULT '',
  offer_description TEXT NOT NULL DEFAULT '',
  duration_min      INTEGER,
  tier_label        TEXT NOT NULL DEFAULT '',
  tier_photos       INTEGER,
  included          TEXT NOT NULL DEFAULT '',
  image_id          TEXT NOT NULL DEFAULT '',
  from_name         TEXT NOT NULL DEFAULT '',
  to_name           TEXT NOT NULL DEFAULT '',
  message           TEXT NOT NULL DEFAULT '',
  buyer_email       TEXT NOT NULL DEFAULT '',
  recipient_email   TEXT NOT NULL DEFAULT '',
  terms             TEXT NOT NULL DEFAULT '',
  valid_until       INTEGER NOT NULL,
  stripe_session_id TEXT NOT NULL DEFAULT '',
  stripe_payment_intent_id TEXT NOT NULL DEFAULT '',
  paid_at           INTEGER,
  redeemed_at       INTEGER,
  redeemed_note     TEXT NOT NULL DEFAULT '',
  cancelled_at      INTEGER,
  ip_hash           TEXT NOT NULL DEFAULT '',
  -- Bon ouvert par le bénéficiaire (page du bon, QR code) : la première
  -- ouverture prévient le photographe (Planning, e-mail).
  first_opened_at   INTEGER,
  last_opened_at    INTEGER,
  open_count        INTEGER NOT NULL DEFAULT 0,
  -- Séance réservée avec le bon (en ligne ou par le photographe) ; le bon
  -- est marqué utilisé après la séance, libéré si elle est annulée.
  booking_id        TEXT NOT NULL DEFAULT '',
  booked_at         INTEGER,
  holder_email      TEXT NOT NULL DEFAULT '',   -- qui l'utilise, si ce n'est pas l'adresse du bénéficiaire
  hide_value        INTEGER NOT NULL DEFAULT 0, -- valeur absente du bon (PDF, page, e-mail du bénéficiaire)
  design_json       TEXT NOT NULL DEFAULT '',   -- modèle de mise en page recopié à l'émission (giftdesign.js) ; vide : présentation classique
  created_at        INTEGER NOT NULL,
  lang              TEXT NOT NULL DEFAULT ''   -- fr | en | nl (vide : langue de la fiche client)
);
-- Modèles de mise en page des bons cadeaux (éditeur de l'onglet Bons cadeaux).
-- Cagnottes de séance (pools.js) : un bon cadeau rempli à plusieurs.
CREATE TABLE IF NOT EXISTS gift_pools (
  id              TEXT PRIMARY KEY,                -- pool_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  token           TEXT NOT NULL UNIQUE,            -- adresse publique de la cagnotte
  manage_token    TEXT NOT NULL UNIQUE,            -- lien privé de l'organisateur
  status          TEXT NOT NULL DEFAULT 'open',    -- open | closed | cancelled
  source          TEXT NOT NULL DEFAULT 'studio',  -- studio (photographe) | client (mini-site)
  for_name        TEXT NOT NULL,
  for_email       TEXT NOT NULL DEFAULT '',
  organizer_name  TEXT NOT NULL DEFAULT '',
  organizer_email TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  offer_json      TEXT NOT NULL DEFAULT '{}',      -- séance visée (titre, forfait, image…)
  goal_cents      INTEGER NOT NULL DEFAULT 0,      -- 0 : sans objectif
  surprise        INTEGER NOT NULL DEFAULT 0,      -- le bon part à l'organisateur seulement
  deadline        INTEGER NOT NULL,
  lang            TEXT NOT NULL DEFAULT '',
  gift_card_id    TEXT NOT NULL DEFAULT '',        -- bon créé à la clôture
  goal_reached_at INTEGER,
  ip_hash         TEXT NOT NULL DEFAULT '',
  closed_at       INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_pools_photographer ON gift_pools(photographer_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_gift_pools_deadline ON gift_pools(status, deadline);

CREATE TABLE IF NOT EXISTS gift_pool_contributions (
  id              TEXT PRIMARY KEY,                -- pgc_…
  pool_id         TEXT NOT NULL REFERENCES gift_pools(id) ON DELETE CASCADE,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  message         TEXT NOT NULL DEFAULT '',
  amount_cents    INTEGER NOT NULL,
  fee_cents       INTEGER NOT NULL DEFAULT 0,
  hide_amount     INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending', -- pending | paid
  lang            TEXT NOT NULL DEFAULT '',
  stripe_session_id TEXT NOT NULL DEFAULT '',
  stripe_payment_intent_id TEXT NOT NULL DEFAULT '',
  paid_at         INTEGER,
  ip_hash         TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_pool_contrib_pool ON gift_pool_contributions(pool_id, status);
CREATE INDEX IF NOT EXISTS idx_gift_pool_contrib_ip ON gift_pool_contributions(ip_hash, created_at);

CREATE TABLE IF NOT EXISTS gift_designs (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  doc             TEXT NOT NULL,                -- page, fond et éléments (JSON normalisé)
  is_default      INTEGER NOT NULL DEFAULT 0,   -- modèle des bons vendus en ligne
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gift_designs_photographer ON gift_designs(photographer_id);
CREATE INDEX IF NOT EXISTS idx_gift_cards_photographer ON gift_cards(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_gift_cards_ip ON gift_cards(ip_hash, created_at);

-- Prestations enregistrées : le réglage complet d'une formule (JSON des
-- champs, image comprise), gardé pour la recréer d'un clic la fois suivante,
-- même après la suppression de la formule. Un nom par prestation.
CREATE TABLE IF NOT EXISTS booking_templates (
  id              TEXT PRIMARY KEY,           -- bkt_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  data            TEXT NOT NULL,              -- JSON {title, description, included, dressCode, durationMin, priceCents, depositCents, tiers, location}
  image_id        TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_templates_photographer ON booking_templates(photographer_id, title);

CREATE TABLE IF NOT EXISTS booking_slots (
  id              TEXT PRIMARY KEY,           -- bks_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  offer_id        TEXT NOT NULL REFERENCES booking_offers(id) ON DELETE CASCADE,
  starts_at       INTEGER NOT NULL,           -- epoch secondes (UTC)
  created_at      INTEGER NOT NULL,
  -- Créneau privé : absent du mini-site, réservable par son lien secret.
  private_token   TEXT NOT NULL DEFAULT '',
  private_name    TEXT NOT NULL DEFAULT '',   -- client invité (pré-remplissage)
  private_email   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_booking_slots_offer ON booking_slots(offer_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_booking_slots_private ON booking_slots(private_token);
CREATE INDEX IF NOT EXISTS idx_booking_slots_photographer ON booking_slots(photographer_id, starts_at);

-- Une réservation garde une copie de la formule et de l'horaire : elle reste
-- lisible même si la formule ou le créneau sont modifiés ensuite.
-- status : pending (paiement de l'acompte en cours, créneau bloqué jusqu'à
-- hold_until) | confirmed | cancelled | expired (paiement abandonné) |
-- conflict (acompte payé après expiration, créneau repris entre-temps : à
-- rembourser par le photographe).
CREATE TABLE IF NOT EXISTS bookings (
  id                TEXT PRIMARY KEY,         -- bkg_…
  photographer_id   TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  slot_id           TEXT NOT NULL,
  offer_id          TEXT NOT NULL,
  offer_title       TEXT NOT NULL,
  location          TEXT NOT NULL DEFAULT '',
  starts_at         INTEGER NOT NULL,
  duration_min      INTEGER NOT NULL,
  price_cents       INTEGER NOT NULL DEFAULT 0,
  deposit_cents     INTEGER NOT NULL DEFAULT 0,
  fee_cents         INTEGER NOT NULL DEFAULT 0,
  photos            INTEGER,                  -- tarif choisi : nombre de photos (formule à plusieurs tarifs)
  tier_label        TEXT NOT NULL DEFAULT '', -- tarif choisi : nom facultatif
  included          TEXT NOT NULL DEFAULT '', -- copie de la formule : compris dans le forfait
  dress_code        TEXT NOT NULL DEFAULT '', -- copie de la formule : conseil vestimentaire (e-mails)
  client_name       TEXT NOT NULL,
  client_email      TEXT NOT NULL,
  client_phone      TEXT NOT NULL DEFAULT '',
  message           TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL,
  hold_until        INTEGER,
  stripe_session_id TEXT NOT NULL DEFAULT '',
  stripe_payment_intent_id TEXT NOT NULL DEFAULT '',
  paid_at           INTEGER,
  cancelled_at      INTEGER,
  reminded_at       INTEGER,
  ip_hash           TEXT NOT NULL DEFAULT '',
  -- Suivi de la séance : contrat envoyé depuis la réservation (et dernière
  -- relance), liste récapitulative envoyée, galerie associée.
  contract_id       TEXT NOT NULL DEFAULT '',
  contract_reminded_at INTEGER,
  prep_sent_at      INTEGER,
  gallery_id        TEXT NOT NULL DEFAULT '',
  gift_card_id      TEXT NOT NULL DEFAULT '', -- séance réservée avec un bon cadeau (sans acompte)
  created_at        INTEGER NOT NULL,
  lang              TEXT NOT NULL DEFAULT '',  -- fr | en | nl (vide : langue de la fiche client)
  catalog_ids       TEXT NOT NULL DEFAULT '',  -- catalogues envoyés avec les infos de séance
  catalog_token     TEXT NOT NULL DEFAULT '',  -- lien du client vers ces catalogues (catalogue.html?t=…)
  catalog_picks     TEXT NOT NULL DEFAULT '',  -- choix du client, JSON [{id, title, catalog}]
  catalog_note      TEXT NOT NULL DEFAULT '',  -- mot du client avec ses choix (taille…)
  catalog_picked_at INTEGER,
  gallery_auto_at   INTEGER                    -- galerie créée automatiquement après la séance
);
CREATE INDEX IF NOT EXISTS idx_bookings_catalog_token ON bookings(catalog_token);

-- Catalogues du studio (robes de grossesse, accessoires nouveau-né, décors,
-- fonds) : joints aux infos de séance, le client y coche ses préférences.
CREATE TABLE IF NOT EXISTS booking_catalogs (
  id              TEXT PRIMARY KEY,           -- bkc_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  intro           TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_catalogs_photographer ON booking_catalogs(photographer_id, title);
CREATE TABLE IF NOT EXISTS booking_catalog_items (
  id              TEXT PRIMARY KEY,           -- bci_…
  catalog_id      TEXT NOT NULL REFERENCES booking_catalogs(id) ON DELETE CASCADE,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  note            TEXT NOT NULL DEFAULT '',
  image_id        TEXT NOT NULL DEFAULT '',   -- R2 catalog/{photographer}/{image}.webp
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_catalog_items_catalog ON booking_catalog_items(catalog_id, position);
-- Un créneau ne peut porter qu'une réservation en cours ou confirmée : deux
-- clients qui valident en même temps, le second est refusé par la base.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_slot_active ON bookings(slot_id) WHERE status IN ('pending', 'confirmed');
CREATE INDEX IF NOT EXISTS idx_bookings_photographer ON bookings(photographer_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_bookings_session ON bookings(stripe_session_id);

-- =====================================================================
-- Devis et contrats signés en ligne (voir contracts.js). Chaque contrat
-- fige les coordonnées du studio et le texte signé ; `token` est le lien
-- secret envoyé au client. status : draft | sent | viewed | signed (signé,
-- acompte éventuel pas encore réglé) | paid | declined | cancelled.
-- =====================================================================

CREATE TABLE IF NOT EXISTS contracts (
  id               TEXT PRIMARY KEY,          -- ctr_…
  photographer_id  TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  token            TEXT NOT NULL UNIQUE,
  number           TEXT NOT NULL,             -- 2026-001, par photographe
  status           TEXT NOT NULL,
  studio_name      TEXT NOT NULL,
  studio_email     TEXT NOT NULL DEFAULT '',
  seller_name      TEXT NOT NULL DEFAULT '',
  seller_address   TEXT NOT NULL DEFAULT '',
  seller_vat       TEXT NOT NULL DEFAULT '',
  client_name      TEXT NOT NULL,
  client_email     TEXT NOT NULL,
  title            TEXT NOT NULL,
  session_date     TEXT NOT NULL DEFAULT '',
  session_day      TEXT NOT NULL DEFAULT '',  -- AAAA-MM-JJ (sélecteur ; vide : ancien texte libre seul)
  session_time     TEXT NOT NULL DEFAULT '',  -- HH:MM, facultatif
  lines            TEXT NOT NULL DEFAULT '[]', -- JSON [{label, amountCents}]
  total_cents      INTEGER NOT NULL DEFAULT 0,
  deposit_cents    INTEGER NOT NULL DEFAULT 0,
  deposit_fee_cents INTEGER NOT NULL DEFAULT 0,
  terms            TEXT NOT NULL DEFAULT '',
  valid_until      INTEGER,
  sent_at          INTEGER,
  viewed_at        INTEGER,
  signed_at        INTEGER,
  signer_name      TEXT NOT NULL DEFAULT '',
  signer_ip_hash   TEXT NOT NULL DEFAULT '',
  signer_agent     TEXT NOT NULL DEFAULT '',
  document_hash    TEXT NOT NULL DEFAULT '',  -- SHA-256 du contenu signé
  declined_at      INTEGER,
  decline_reason   TEXT NOT NULL DEFAULT '',
  stripe_session_id TEXT NOT NULL DEFAULT '',
  stripe_payment_intent_id TEXT NOT NULL DEFAULT '',
  paid_at          INTEGER,
  pdf_key          TEXT NOT NULL DEFAULT '',  -- PDF signé dans R2 (TILES, contracts/{id}.pdf)
  deposit_reminded INTEGER NOT NULL DEFAULT 0, -- relances d'acompte non réglé envoyées (0, 1, 2)
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  image_consent    TEXT NOT NULL DEFAULT ''   -- droit à l'image choisi à la signature (JSON {scopes, minors})
);
CREATE INDEX IF NOT EXISTS idx_contracts_photographer ON contracts(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contracts_session ON contracts(stripe_session_id);

-- Conditions par défaut de chaque studio (reprises dans chaque nouveau devis).
CREATE TABLE IF NOT EXISTS contract_settings (
  photographer_id TEXT PRIMARY KEY REFERENCES photographers(id) ON DELETE CASCADE,
  terms           TEXT NOT NULL,
  updated_at      INTEGER NOT NULL
);

-- Modèles de contrat : plusieurs jeux de conditions par studio (« Séance
-- grossesse », « Mariage »…), avec un acompte suggéré en % du prix.
CREATE TABLE IF NOT EXISTS contract_templates (
  id              TEXT PRIMARY KEY,           -- ctt_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  terms           TEXT NOT NULL,
  deposit_percent INTEGER NOT NULL DEFAULT 0, -- acompte suggéré, en % du prix (0 = aucun)
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contract_templates_photographer ON contract_templates(photographer_id, name);

-- =====================================================================
-- Fiches clients (voir clients.js). Une fiche par e-mail et par
-- photographe ; elle complète ce que Holypixx sait déjà (galeries,
-- réservations, contrats, paiements) par le téléphone, les notes et les
-- dates à retenir, dont le rappel part au photographe trois semaines avant.
-- =====================================================================

CREATE TABLE IF NOT EXISTS clients (
  id              TEXT PRIMARY KEY,           -- cli_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  email           TEXT NOT NULL,              -- en minuscules
  name            TEXT NOT NULL DEFAULT '',
  phone           TEXT NOT NULL DEFAULT '',
  notes           TEXT NOT NULL DEFAULT '',
  tags            TEXT NOT NULL DEFAULT '',   -- JSON ["mariage", "fidèle"…], posés par le photographe
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  -- Consentement aux offres du studio (case jamais pré-cochée : galerie,
  -- réservation, commande, ou noté par le photographe) et désinscription.
  marketing_consent INTEGER NOT NULL DEFAULT 0,
  consent_at      INTEGER,
  consent_source  TEXT NOT NULL DEFAULT '',   -- gallery | booking | checkout | photographer
  unsubscribed_at INTEGER,
  lang            TEXT NOT NULL DEFAULT '',   -- fr | en | nl (vide : langue de sa dernière galerie)
  UNIQUE (photographer_id, email)
);

-- kind : birthday (date de naissance) | baby (naissance, étapes 3 mois, 1 an…)
-- | wedding (date du mariage) | season (séance de Noël… : label = occasion)
-- | other. client_email vide : temps fort du studio, pour tous les clients.
-- notified_year : dernière occurrence déjà rappelée (année, ou AAAAMMJJ pour
-- les étapes d'un bébé).
CREATE TABLE IF NOT EXISTS client_dates (
  id              TEXT PRIMARY KEY,           -- cld_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  client_email    TEXT NOT NULL,              -- vide : temps fort du studio
  label           TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'other',
  date            TEXT NOT NULL,              -- AAAA-MM-JJ
  remind          INTEGER NOT NULL DEFAULT 1,
  lead_days       INTEGER,                    -- délai du rappel (vide : selon le type)
  plan            TEXT NOT NULL DEFAULT '',   -- bébé : étapes en mois, « y » chaque anniversaire
  approx          INTEGER NOT NULL DEFAULT 0, -- naissance estimée d'après l'âge à la séance
  notified_year   INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_dates_client ON client_dates(photographer_id, client_email);
CREATE INDEX IF NOT EXISTS idx_client_dates_remind ON client_dates(remind);

-- ---------------------------------------------------------------------
-- Parrainage entre photographes (src/referral.js). Un filleul par compte
-- créé avec un lien de parrainage ; converted_at : premier paiement du
-- filleul (−50 % pour lui, une case pour son parrain). referral_rewards :
-- un mois offert par carte de trois cases, crédité sur le solde Stripe du
-- parrain (deux au plus sur douze mois glissants, sinon « waiting »).
--   Base existante : migrations/2026-10-parrainage.sql
-- ---------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_photographers_referral_code ON photographers(referral_code) WHERE referral_code != '';
CREATE TABLE IF NOT EXISTS referrals (
  filleul_id           TEXT PRIMARY KEY,
  parrain_id           TEXT NOT NULL,
  created_at           INTEGER NOT NULL,
  converted_at         INTEGER,
  filleul_credit_cents INTEGER NOT NULL DEFAULT 0,
  filleul_txn_id       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_referrals_parrain ON referrals(parrain_id, converted_at);
CREATE TABLE IF NOT EXISTS referral_rewards (
  parrain_id    TEXT NOT NULL,
  card          INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'waiting',
  created_at    INTEGER NOT NULL,
  granted_at    INTEGER,
  amount_cents  INTEGER NOT NULL DEFAULT 0,
  stripe_txn_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (parrain_id, card)
);

-- Liste d'attente « Holypixx in English » (page d'accueil /en/, voir
-- worker/src/waitlist.js) : photographes anglophones à prévenir du
-- lancement. Une adresse n'y figure qu'une fois ; jamais confirmée au
-- visiteur. Supprimable depuis l'espace propriétaire.
CREATE TABLE IF NOT EXISTS waitlist (
  email      TEXT PRIMARY KEY,
  country    TEXT NOT NULL DEFAULT '',
  specialty  TEXT NOT NULL DEFAULT '',
  lang       TEXT NOT NULL DEFAULT 'en',
  created_at INTEGER NOT NULL
);

-- Newsletter Holypixx (voir worker/src/newsletter.js) : consentement
-- explicite (date de la case cochée), langue et origine de l'inscription.
-- Jamais confirmée au visiteur ; export CSV et retrait depuis l'espace
-- propriétaire.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  email      TEXT PRIMARY KEY,
  lang       TEXT NOT NULL DEFAULT 'fr',
  source     TEXT NOT NULL DEFAULT '',
  consent_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Planning du photographe (planning.js) : tâches et rendez-vous ajoutés à
-- la main (date facultative, heure facultative, client facultatif), et
-- tâches calculées (sélection à retoucher, galerie à créer, client à
-- recontacter) marquées « faites ».
CREATE TABLE IF NOT EXISTS planning_items (
  id              TEXT PRIMARY KEY,           -- pli_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  date            TEXT NOT NULL DEFAULT '',   -- AAAA-MM-JJ, vide : sans date
  time            TEXT NOT NULL DEFAULT '',   -- HH:MM, vide : journée
  note            TEXT NOT NULL DEFAULT '',
  client_email    TEXT NOT NULL DEFAULT '',
  done_at         INTEGER,
  created_at      INTEGER NOT NULL,
  -- Rendez-vous avec une heure et une durée : occupe l'agenda, ces heures
  -- ne sont plus proposées à la réservation en ligne.
  duration_min    INTEGER NOT NULL DEFAULT 0,
  starts_at       INTEGER                     -- début, epoch secondes (UTC)
);
CREATE INDEX IF NOT EXISTS idx_planning_items_photographer ON planning_items(photographer_id, date);
CREATE INDEX IF NOT EXISTS idx_planning_items_starts ON planning_items(photographer_id, starts_at);

CREATE TABLE IF NOT EXISTS planning_done (
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  item_key        TEXT NOT NULL,              -- sel:{galerie}, gal:{réservation}, cld:{date}:{AAAA-MM-JJ}
  done_at         INTEGER NOT NULL,
  PRIMARY KEY (photographer_id, item_key)
);

-- Parcours d'inscription (funnel.js) : compteurs anonymes du haut du
-- parcours (visite du site, clic « Créer un compte », écran d'inscription),
-- par jour, page et source. Ni IP, ni navigateur, ni identifiant.
CREATE TABLE IF NOT EXISTS funnel_daily (
  day    TEXT NOT NULL,                 -- AAAA-MM-JJ (UTC)
  step   TEXT NOT NULL,                 -- visit, signup_click, signup_view
  page   TEXT NOT NULL DEFAULT '',      -- accueil, mariage, contrat…
  source TEXT NOT NULL DEFAULT '',      -- direct, google, instagram…
  count  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, step, page, source)
);

-- Factures libres (clientinvoices.js) : rédigées par le photographe, ou
-- préparées depuis un contrat, une réservation ou un bon cadeau. Numéro tiré
-- à l'émission dans la même série que les factures automatiques
-- (nextInvoiceNumber) ; un brouillon n'en a pas. Une facture émise ne se
-- modifie plus : elle s'annule par une note de crédit (kind = 'credit',
-- credit_of = la facture annulée, montants négatifs).
-- lines : JSON [{description, quantity, unitCents (TTC), vatRate (21|12|6|0)}].
-- schedule : échéancier JSON [{label, dueDate (AAAA-MM-JJ), amountCents,
-- paidAt, method ('online'|'manual'), reminded (0…3)}] ; une seule échéance
-- pour une facture payable en une fois.
-- status : draft | issued | paid | credited.
CREATE TABLE IF NOT EXISTS client_invoices (
  id               TEXT PRIMARY KEY,
  photographer_id  TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  token            TEXT NOT NULL UNIQUE,
  kind             TEXT NOT NULL DEFAULT 'invoice',
  number           TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'draft',
  credit_of        TEXT NOT NULL DEFAULT '',
  source           TEXT NOT NULL DEFAULT 'manual',
  source_id        TEXT NOT NULL DEFAULT '',
  client_name      TEXT NOT NULL DEFAULT '',
  client_email     TEXT NOT NULL DEFAULT '',
  client_address   TEXT NOT NULL DEFAULT '',
  client_vat       TEXT NOT NULL DEFAULT '',
  title            TEXT NOT NULL DEFAULT '',
  lines            TEXT NOT NULL DEFAULT '[]',
  schedule         TEXT NOT NULL DEFAULT '[]',
  net_cents        INTEGER NOT NULL DEFAULT 0,
  vat_cents        INTEGER NOT NULL DEFAULT 0,
  total_cents      INTEGER NOT NULL DEFAULT 0,
  notes            TEXT NOT NULL DEFAULT '',
  seller_name      TEXT NOT NULL DEFAULT '',
  seller_address   TEXT NOT NULL DEFAULT '',
  seller_vat       TEXT NOT NULL DEFAULT '',
  seller_iban      TEXT NOT NULL DEFAULT '',
  reminders        INTEGER NOT NULL DEFAULT 1,
  issued_at        INTEGER,
  paid_at          INTEGER,
  viewed_at        INTEGER,
  stripe_session_id TEXT NOT NULL DEFAULT '',
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_client_invoices_photographer ON client_invoices(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_client_invoices_session ON client_invoices(stripe_session_id);

-- Options payantes que le studio propose dans ses galeries : le client les
-- coche (retouche avancée, livraison express, clé USB…) et les règle avec
-- ses suppléments — en ligne, en espèces ou par virement (options.js).
-- per_unit = 1 : le client choisit une quantité (ex. « par photo »).
CREATE TABLE IF NOT EXISTS gallery_options (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  price_cents     INTEGER NOT NULL,
  per_unit        INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gallery_options_photographer ON gallery_options(photographer_id, position);

-- Ce que le client a coché. Tant que payment_id est vide, le prix est celui
-- de l'option (catalogue) ; une fois réglée, label, prix et quantité sont
-- figés tels que payés. Pas de clé étrangère vers gallery_options : une
-- option retirée du catalogue reste lisible sur ce qui a été payé.
CREATE TABLE IF NOT EXISTS gallery_option_choices (
  id               TEXT PRIMARY KEY,
  gallery_id       TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  option_id        TEXT NOT NULL,
  quantity         INTEGER NOT NULL DEFAULT 1,
  label            TEXT NOT NULL DEFAULT '',
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  payment_id       TEXT NOT NULL DEFAULT '',
  created_at       INTEGER NOT NULL,
  paid_at          INTEGER
);
CREATE INDEX IF NOT EXISTS idx_option_choices_gallery ON gallery_option_choices(gallery_id, payment_id);

-- Textes d'accompagnement enregistrés par le photographe, à réutiliser
-- d'une galerie à l'autre depuis un menu déroulant (introtexts.js). Retirer
-- un texte du menu ne touche pas aux galeries qui l'utilisent déjà.
CREATE TABLE IF NOT EXISTS intro_texts (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  body            TEXT NOT NULL,
  created_at      INTEGER NOT NULL,
  used_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intro_texts_photographer ON intro_texts(photographer_id, used_at);

-- Suggestions des photographes (feedback.js) : idées, améliorations, soucis,
-- avec le statut et la réponse du propriétaire de la plateforme.
CREATE TABLE IF NOT EXISTS feedback (
  id              TEXT PRIMARY KEY,
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL DEFAULT 'idea',
  title           TEXT NOT NULL,
  body            TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'new',
  reply           TEXT NOT NULL DEFAULT '',
  replied_at      INTEGER,
  reply_seen      INTEGER NOT NULL DEFAULT 1,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_photographer ON feedback(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at);

-- Lumi, l'assistante de l'espace photographe (assistant.js) : questions
-- posées par photographe et par jour. La conversation reste dans le navigateur.
CREATE TABLE IF NOT EXISTS assistant_usage (
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  day             TEXT NOT NULL,              -- AAAA-MM-JJ (UTC)
  count           INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (photographer_id, day)
);

-- Relances, campagnes, consentement, adresse d'envoi (migration 2026-11-relances).
-- Réglages des relances : interrupteur, délai, textes personnalisés (JSON
-- { fr: {subject, body}, en: …, nl: … }), valeur libre (lien d'avis Google…).
CREATE TABLE IF NOT EXISTS automation_settings (
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  key             TEXT NOT NULL,
  enabled         INTEGER NOT NULL DEFAULT 1,
  delay_days      INTEGER,
  value           TEXT NOT NULL DEFAULT '',
  texts           TEXT NOT NULL DEFAULT '',
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (photographer_id, key)
);

-- Campagnes e-mail du photographe vers ses clients.
CREATE TABLE IF NOT EXISTS broadcasts (
  id               TEXT PRIMARY KEY,           -- cmp_…
  photographer_id  TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  name             TEXT NOT NULL DEFAULT '',
  template         TEXT NOT NULL DEFAULT '',
  texts            TEXT NOT NULL DEFAULT '',   -- JSON { fr: {subject, body}, en: …, nl: … }
  cta              TEXT NOT NULL DEFAULT 'booking', -- booking | gallery | url | none
  cta_url          TEXT NOT NULL DEFAULT '',
  cta_label        TEXT NOT NULL DEFAULT '',
  print_promo      INTEGER NOT NULL DEFAULT 0, -- remise tirages (%) sur ses galeries ouvertes
  promo_days       INTEGER NOT NULL DEFAULT 7,
  segment          TEXT NOT NULL DEFAULT '{}', -- JSON (types de séance, tags, langues, inactivité, dépense)
  status           TEXT NOT NULL DEFAULT 'draft', -- draft | scheduled | sending | sent
  scheduled_at     INTEGER,
  started_at       INTEGER,
  sent_at          INTEGER,
  recipients       INTEGER NOT NULL DEFAULT 0,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_broadcasts_photographer ON broadcasts(photographer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_broadcasts_due ON broadcasts(status, scheduled_at);

-- Journal des e-mails de relance et de campagne : un par destinataire,
-- jeton de désinscription et de suivi des clics. sent_at NULL : en file.
CREATE TABLE IF NOT EXISTS email_sends (
  id               TEXT PRIMARY KEY,           -- snd_…
  photographer_id  TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  client_email     TEXT NOT NULL,
  kind             TEXT NOT NULL,              -- auto:<clé> | campaign
  ref_id           TEXT NOT NULL DEFAULT '',   -- campagne, galerie…
  lang             TEXT NOT NULL DEFAULT 'fr',
  subject          TEXT NOT NULL DEFAULT '',
  token            TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL DEFAULT 'queued', -- queued | sent | skipped | failed
  created_at       INTEGER NOT NULL,
  sent_at          INTEGER,
  clicked_at       INTEGER,
  clicks           INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_email_sends_photographer ON email_sends(photographer_id, kind, created_at);
CREATE INDEX IF NOT EXISTS idx_email_sends_ref ON email_sends(ref_id, status);
CREATE INDEX IF NOT EXISTS idx_email_sends_client ON email_sends(photographer_id, client_email, sent_at);

-- Adresse d'envoi au nom du studio (domaine vérifié chez Resend).
CREATE TABLE IF NOT EXISTS sender_domains (
  photographer_id  TEXT PRIMARY KEY REFERENCES photographers(id) ON DELETE CASCADE,
  domain           TEXT NOT NULL,
  local_part       TEXT NOT NULL DEFAULT 'bonjour',
  resend_id        TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'pending', -- pending | verified | failed
  records          TEXT NOT NULL DEFAULT '[]',
  checked_at       INTEGER,
  verified_at      INTEGER,
  created_at       INTEGER NOT NULL
);

-- Nouveautés de la plateforme (onglet Suggestions, voir changelog.js) :
-- publiées par le propriétaire, une suggestion réalisée peut y être créditée.
CREATE TABLE IF NOT EXISTS changelog (
  id           TEXT PRIMARY KEY,               -- chg_…
  published_at INTEGER NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'feature', -- feature | improvement | shortcut | fix
  title_fr     TEXT NOT NULL,
  body_fr      TEXT NOT NULL DEFAULT '',
  title_en     TEXT NOT NULL DEFAULT '',
  body_en      TEXT NOT NULL DEFAULT '',
  title_nl     TEXT NOT NULL DEFAULT '',
  body_nl      TEXT NOT NULL DEFAULT '',
  link         TEXT NOT NULL DEFAULT '',        -- écran à essayer (#/relances…)
  feedback_id  TEXT NOT NULL DEFAULT '',        -- suggestion réalisée
  credit       INTEGER NOT NULL DEFAULT 1,      -- nommer son auteur
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_changelog_published ON changelog(published_at);

-- Réglages de la plateforme (propriétaire) : rythme du récap des nouveautés…
CREATE TABLE IF NOT EXISTS platform_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Salle de presse : galeries d'événement partagées avec le commanditaire,
-- l'artiste ou son management, les médias et les sponsors, chacun avec sa
-- licence. Une salle de presse est une galerie de type 'press' (voir
-- worker/src/press.js) : elle réutilise l'envoi des photos, les aperçus en
-- tuiles filigranées et l'empreinte invisible.

-- Réglages de l'événement (un par galerie de type 'press').
CREATE TABLE IF NOT EXISTS press_events (
  gallery_id         TEXT PRIMARY KEY REFERENCES galleries(id) ON DELETE CASCADE,
  photographer_id    TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  event_date         TEXT NOT NULL DEFAULT '',      -- AAAA-MM-JJ
  venue              TEXT NOT NULL DEFAULT '',
  city               TEXT NOT NULL DEFAULT '',
  organiser          TEXT NOT NULL DEFAULT '',
  description        TEXT NOT NULL DEFAULT '',
  -- Crédit imposé, écrit dans chaque fichier livré (ex. « Studio X / Festival Y »).
  credit_line        TEXT NOT NULL DEFAULT '',
  -- Validation des photos par le commanditaire ou l'artiste avant diffusion (0/1).
  approval_required  INTEGER NOT NULL DEFAULT 1,
  -- Heure avant laquelle médias et sponsors ne voient rien (epoch secondes).
  embargo_at         INTEGER,
  -- Demandes d'accréditation ouvertes sur la page publique de l'événement (0/1).
  accreditation_open INTEGER NOT NULL DEFAULT 0,
  -- Refus de l'entraînement d'IA écrit dans les fichiers (0/1).
  ai_reservation     INTEGER NOT NULL DEFAULT 1,
  -- Envoi en direct : alertes « nouvelles photos » aux médias toutes les N
  -- minutes (0 = aucune) ; légende des photos arrivées sans légende IPTC
  -- ({date}, {lieu}, {ville}, {evenement}, {credit} remplacés).
  live_alert_minutes INTEGER NOT NULL DEFAULT 0,
  default_caption    TEXT NOT NULL DEFAULT '',
  review_opened_at   INTEGER,                      -- validation ouverte au commanditaire
  published_at       INTEGER,                      -- ouvert aux médias et sponsors
  closed_at          INTEGER,                      -- plus aucun téléchargement
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_press_events_photographer ON press_events(photographer_id);

-- Une ligne par photo d'une salle de presse : légendes, droit à l'image,
-- validation, et la « carte » de l'en-tête JPEG du fichier HD, calculée à
-- l'envoi, qui permet d'y écrire crédit et licence au téléchargement sans
-- relire le fichier (voir worker/src/pressfile.js).
CREATE TABLE IF NOT EXISTS press_photos (
  photo_id      TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
  gallery_id    TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  headline      TEXT NOT NULL DEFAULT '',
  caption       TEXT NOT NULL DEFAULT '',
  byline        TEXT NOT NULL DEFAULT '',
  keywords      TEXT NOT NULL DEFAULT '',
  -- Droit à l'image : unknown, none (personne d'identifiable), release
  -- (autorisation signée), editorial (usage éditorial seulement), minor.
  people        TEXT NOT NULL DEFAULT 'unknown',
  -- Sponsors ou thèmes, séparés par des virgules (filtre des destinataires).
  tags          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending, approved, rejected
  decided_by    TEXT NOT NULL DEFAULT '',         -- 'studio' ou id du destinataire
  decided_at    INTEGER,
  note          TEXT NOT NULL DEFAULT '',          -- motif d'un refus
  -- Fichier haute définition (R2 : {galleryId}/{photoId}/hd).
  hd_name       TEXT NOT NULL DEFAULT '',
  hd_size       INTEGER NOT NULL DEFAULT 0,
  hd_type       TEXT NOT NULL DEFAULT '',
  -- Carte de l'en-tête JPEG : fin de la zone d'en-tête relue au téléchargement,
  -- CRC-32 de tout ce qui suit, position d'insertion du XMP et segments XMP
  -- d'origine à retirer (JSON [[début, fin], …]).
  head_end      INTEGER NOT NULL DEFAULT 0,
  tail_crc      INTEGER NOT NULL DEFAULT 0,
  insert_at     INTEGER NOT NULL DEFAULT 0,
  strip         TEXT NOT NULL DEFAULT '[]',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_press_photos_gallery ON press_photos(gallery_id, status);

-- Modèles de licence du studio, versionnés : modifier un modèle crée une
-- nouvelle version (même `family`), l'ancienne reste telle qu'acceptée.
CREATE TABLE IF NOT EXISTS press_licence_templates (
  id               TEXT PRIMARY KEY,
  family           TEXT NOT NULL,
  photographer_id  TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  version          INTEGER NOT NULL DEFAULT 1,
  kind             TEXT NOT NULL,                  -- editorial, communication, advertising
  name             TEXT NOT NULL,
  -- Usages permis (JSON : ["print","web","social","tv","advertising",…]).
  usages           TEXT NOT NULL DEFAULT '[]',
  territory        TEXT NOT NULL DEFAULT 'world',  -- world, europe, benelux, belgium, france, netherlands
  duration_months  INTEGER NOT NULL DEFAULT 0,     -- 0 = sans limite de durée
  exclusive        INTEGER NOT NULL DEFAULT 0,
  price_cents      INTEGER NOT NULL DEFAULT 0,     -- prix indicatif, 0 = inclus
  extra_fr         TEXT NOT NULL DEFAULT '',       -- clause libre du studio
  extra_en         TEXT NOT NULL DEFAULT '',
  extra_nl         TEXT NOT NULL DEFAULT '',
  created_at       INTEGER NOT NULL,
  superseded_at    INTEGER                         -- remplacée par une version plus récente
);
CREATE INDEX IF NOT EXISTS idx_press_tpl_photographer ON press_licence_templates(photographer_id, family);

-- Destinataires d'une salle de presse (et demandes d'accréditation).
CREATE TABLE IF NOT EXISTS press_recipients (
  id               TEXT PRIMARY KEY,
  gallery_id       TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  photographer_id  TEXT NOT NULL,
  role             TEXT NOT NULL,                  -- client, validator, press, sponsor, partner
  name             TEXT NOT NULL DEFAULT '',
  organisation     TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  lang             TEXT NOT NULL DEFAULT 'fr',
  template_family  TEXT NOT NULL DEFAULT '',       -- licence proposée
  tag_filter       TEXT NOT NULL DEFAULT '',       -- ne voit que ces photos (sponsors)
  press_card       TEXT NOT NULL DEFAULT '',
  message          TEXT NOT NULL DEFAULT '',       -- mot joint à une demande d'accréditation
  -- active ; pending / refused pour une demande d'accréditation.
  status           TEXT NOT NULL DEFAULT 'active',
  source           TEXT NOT NULL DEFAULT 'studio', -- studio, accreditation
  ip_hash          TEXT NOT NULL DEFAULT '',
  invited_at       INTEGER,
  last_seen_at     INTEGER,
  alerted_at       INTEGER,                        -- dernière alerte « nouvelles photos »
  revoked_at       INTEGER,
  created_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_press_recipients_gallery ON press_recipients(gallery_id, status);

-- Licences acceptées : jamais modifiées ni supprimées (preuve). Le texte exact
-- accepté est conservé, avec son empreinte SHA-256.
CREATE TABLE IF NOT EXISTS press_licences (
  id             TEXT PRIMARY KEY,
  gallery_id     TEXT NOT NULL,
  photographer_id TEXT NOT NULL,
  recipient_id   TEXT NOT NULL,
  template_id    TEXT NOT NULL,
  kind           TEXT NOT NULL,
  lang           TEXT NOT NULL,
  text           TEXT NOT NULL,
  text_sha256    TEXT NOT NULL,
  signer_name    TEXT NOT NULL,
  signer_email   TEXT NOT NULL DEFAULT '',
  organisation   TEXT NOT NULL DEFAULT '',
  ip_hash        TEXT NOT NULL DEFAULT '',
  user_agent     TEXT NOT NULL DEFAULT '',
  expires_at     INTEGER,
  accepted_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_press_licences_recipient ON press_licences(recipient_id, accepted_at);
CREATE INDEX IF NOT EXISTS idx_press_licences_gallery ON press_licences(gallery_id, accepted_at);

-- Journal des téléchargements : une ligne par photo téléchargée.
CREATE TABLE IF NOT EXISTS press_downloads (
  id            TEXT PRIMARY KEY,
  gallery_id    TEXT NOT NULL,
  recipient_id  TEXT NOT NULL,
  photo_id      TEXT NOT NULL,
  licence_id    TEXT NOT NULL,
  batch         TEXT NOT NULL DEFAULT '',          -- même valeur pour un ZIP
  bytes         INTEGER NOT NULL DEFAULT 0,
  ip_hash       TEXT NOT NULL DEFAULT '',
  ts            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_press_downloads_gallery ON press_downloads(gallery_id, ts);
CREATE INDEX IF NOT EXISTS idx_press_downloads_recipient ON press_downloads(recipient_id, ts);

-- Droit à l'image : autorisations de diffusion des clients (imageconsent.js).
-- Une ligne par décision ; la plus récente fait foi, l'historique sert de preuve.
CREATE TABLE IF NOT EXISTS image_consents (
  id              TEXT PRIMARY KEY,           -- icn_…
  photographer_id TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  client_email    TEXT NOT NULL DEFAULT '',
  client_name     TEXT NOT NULL DEFAULT '',
  gallery_id      TEXT NOT NULL DEFAULT '',
  contract_id     TEXT NOT NULL DEFAULT '',
  source          TEXT NOT NULL,              -- contract | gallery | studio
  scopes          TEXT NOT NULL DEFAULT '',   -- social,website,print,contest,ads,press (vide : refus ou retrait)
  minors          INTEGER NOT NULL DEFAULT 0,
  statement       TEXT NOT NULL DEFAULT '',
  note            TEXT NOT NULL DEFAULT '',
  lang            TEXT NOT NULL DEFAULT 'fr',
  ip_hash         TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_image_consents_client ON image_consents(photographer_id, client_email, created_at);
CREATE INDEX IF NOT EXISTS idx_image_consents_gallery ON image_consents(gallery_id, created_at);

-- Stand photo : vente sur place (Saint-Nicolas en magasin, marchés, salons).
-- Un stand, ses tickets numérotés (code secret imprimé avec le QR), et une
-- galerie client par ticket (galleries.stand_ticket_id), créée à la
-- première photo importée. Voir worker/src/stands.js.
CREATE TABLE IF NOT EXISTS stands (
  id                      TEXT PRIMARY KEY,          -- std_…
  photographer_id         TEXT NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title                   TEXT NOT NULL,
  event_date              TEXT NOT NULL DEFAULT '',  -- AAAA-MM-JJ
  place                   TEXT NOT NULL DEFAULT '',
  print_on_site           INTEGER NOT NULL DEFAULT 1, -- une photo imprimée remise sur place
  included_photos         INTEGER NOT NULL DEFAULT 0, -- photos numériques comprises dans le ticket
  extra_photo_price_cents INTEGER NOT NULL DEFAULT 0,
  language                TEXT NOT NULL DEFAULT 'fr',
  expires_days            INTEGER NOT NULL DEFAULT 30,
  intro                   TEXT NOT NULL DEFAULT '',
  status                  TEXT NOT NULL DEFAULT 'open',
  published_at            INTEGER,                   -- galeries envoyées aux familles
  created_at              INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stands_photographer ON stands(photographer_id, created_at);

CREATE TABLE IF NOT EXISTS stand_tickets (
  id                  TEXT PRIMARY KEY,              -- stt_…
  stand_id            TEXT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
  photographer_id     TEXT NOT NULL,
  number              INTEGER NOT NULL,
  code                TEXT NOT NULL UNIQUE,          -- 8 caractères, mot de passe de la galerie
  gallery_id          TEXT NOT NULL DEFAULT '',
  client_name         TEXT NOT NULL DEFAULT '',
  client_email        TEXT NOT NULL DEFAULT '',
  lang                TEXT NOT NULL DEFAULT '',
  marketing           INTEGER NOT NULL DEFAULT 0,
  registered_at       INTEGER,                       -- fiche remplie par la famille
  paid_on_site_cents  INTEGER NOT NULL DEFAULT 0,
  paid_on_site_photos INTEGER NOT NULL DEFAULT 0,    -- photos réglées au stand, ajoutées au forfait
  invited_at          INTEGER,
  created_at          INTEGER NOT NULL,
  UNIQUE (stand_id, number)
);
CREATE INDEX IF NOT EXISTS idx_stand_tickets_gallery ON stand_tickets(gallery_id);
CREATE INDEX IF NOT EXISTS idx_galleries_stand_ticket ON galleries(stand_ticket_id);
