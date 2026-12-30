# Holypixx

Galeries de visionnage protégées pour photographes : le client voit ses
photos avec un mot de passe, sans pouvoir les télécharger — et si une image
fuite malgré tout, on sait de quelle galerie elle vient.

---

## Ce que ça fait, et ce que ça ne fait pas

Commençons par là, parce que tout le reste en découle.

**La capture d'écran ne peut pas être bloquée dans un navigateur.** C'est le
système d'exploitation qui capture l'écran ; aucun JavaScript n'a autorité
là-dessus. Même le DRM matériel de Netflix n'obtient un écran noir que sur
certains couples navigateur/système — et un téléphone braqué sur l'écran gagne
toujours. Quiconque vend une « galerie anti-capture » sur le web se trompe ou
vous trompe.

Ce projet vise donc autre chose : **rendre le vol peu rentable et traçable.**

| | Résultat |
|---|---|
| Télécharger le fichier | **Empêché.** Les photos sont découpées en tuiles réassemblées dans un canvas : aucune URL ne renvoie une image entière, « enregistrer l'image sous » ne propose rien, un aspirateur de site ne trouve rien. |
| Capture d'écran | **Non empêchée** — impossible. Découragée (voile au moindre changement de focus, presse-papiers remplacé) et consignée au journal. Pour les raccourcis de capture sans ambiguïté (Impr. écran, capture clavier macOS), le photographe reçoit en plus un **e-mail immédiat avec la référence de la photo affichée**, et le client voit une fenêtre « Vous venez de faire une capture d'écran — un signalement a été envoyé à votre photographe ». |
| Qualité du butin | **Inexploitable.** 1600 px de large, filigranés : bon pour un écran, sans valeur pour un tirage. |
| Filigrane retiré par IA | **Coûteux.** Trame dense traversant tout le sujet, visages compris : l'IA doit reconstruire ce qu'elle ne voit pas, et ça se remarque. |
| Retrouver l'origine d'une fuite | **Oui.** Empreinte invisible propre à chaque galerie, lisible après capture d'écran, recadrage, redimensionnement, noir et blanc ou ré-encodage JPEG. |

La dernière ligne est le vrai changement : on passe de « j'espère que personne
ne vole » à « je sais de quelle galerie ça vient », ce qui est exploitable
juridiquement.

---

## Comment c'est fait

```
galerie/
├── worker/     API sur Cloudflare Workers (authentification, tuiles, journaux)
├── tools/      Outils photographe : ligne de commande, interface web, détection de fuite
└── web/        Page vue par le client
```

Deux façons d'envoyer une galerie, au choix — elles utilisent exactement le
même code de traitement (`tools/lib/pipeline.mjs`) et produisent des tuiles
identiques :

- **`prepare.mjs`**, en ligne de commande — pratique pour scripter ou traiter
  un gros lot d'un coup.
- **`admin-server.mjs`**, une interface web locale — glisser-déposer,
  suivi de progression par photo, tableau de bord des galeries, journal
  d'accès. Tourne sur votre machine (`http://127.0.0.1:4000`) : c'est elle qui
  a besoin de sharp pour traiter les images, donc elle ne peut pas être
  hébergée sur Cloudflare comme le reste. Le navigateur ne voit jamais le
  jeton d'administration ni la clé forensique — seul ce serveur local les
  porte.

Un déploiement par photographe. C'est gratuit dans les offres d'entrée de
Cloudflare, vos photos restent sur votre compte, et ça évite une base de
données partagée entre confrères.

### Ce qui se passe à la préparation

1. Réduction à la taille des épreuves choisie dans Paramètres › Protection des
   épreuves (`photographers.proof_size` : standard 1600 px, réduite 1200 px,
   petite 900 px ; pour les photos importées ensuite) et suppression des
   métadonnées (EXIF, GPS). Migration : `worker/migrations/2026-12-taille-epreuves.sql`.
2. **Empreinte invisible** gravée dans les pixels : ±3 niveaux de luminance en
   damier sur des blocs de 16 px, selon un motif dérivé de votre clé secrète.
   Invisible (PSNR ≈ 37 dB), et sans la clé on ne sait pas où elle est — donc
   pas comment l'effacer.
3. **Filigrane visible** (`tools/lib/watermark.mjs`) en deux couches, tracé
   sombre et clair superposés pour rester lisible sur une robe blanche comme
   sur un fond noir :
   - une trame diagonale studio + client sur toute la surface (opacité 0,16) ;
   - la **mention légale**, horizontale, sur **une seule ligne** qui tient
     dans la largeur de la photo, répétée de haut en bas, plus opaque, dans
     la langue de la galerie : « Retirer ce filigrane par IA viole le droit
     d'auteur et la loi » / « Removing this watermark with AI violates
     copyright and the law » / « Dit watermerk met AI verwijderen schendt het
     auteursrecht en de wet ». Sa taille vient de la largeur mesurée de
     chaque phrase avec la police la plus large (DejaVu Sans) : jamais coupée.
     Lisible par un assistant IA à qui l'on demanderait de l'effacer, et une
     preuve que quiconque a retouché l'image l'a vue.
4. Découpage en deux niveaux (vignette 500 px, plein écran) et envoi
   tuile par tuile.

Conditions de contrat par défaut : article « Épreuves et filigrane » (retrait
du filigrane interdit, y compris par IA ; photo utilisée facturée au tarif HD).
Test : `tools/tests/epreuves.test.mjs`.

L'original haute définition ne quitte jamais votre disque.

### Ce qui se passe côté client

Mot de passe → jeton de session signé, valable deux heures → les tuiles ne
partent qu'avec ce jeton, sans jamais être mises en cache. Les photos sont
peintes dans un `<canvas>`, jamais dans une balise `<img>`.

Le client peut aussi **marquer ses coups de cœur** — un cœur sur chaque
vignette et dans la visionneuse, une case « afficher uniquement ma sélection »
pour ne revoir que celles-là. C'est la vraie raison d'envoyer une galerie de
visionnage : le client choisit, vous ne retouchez et ne livrez que ce qu'il a
choisi. La sélection est partagée entre tous ceux qui ont le mot de passe
(le couple, la famille) plutôt que liée à un compte individuel, et elle
survit à une reconnexion — elle est enregistrée côté Worker, pas dans le
navigateur.

Et **laisser une remarque photo par photo** — « celle-ci plutôt en noir et
blanc », « peut-on la recadrer un peu ? » — depuis la visionneuse, sauvegardée
automatiquement pendant la frappe (pas de bouton « valider » à chercher).

Pour aller plus loin que le texte, la visionneuse propose aussi un **code
couleur** à trois valeurs — vert *validée*, jaune *à retoucher*, rouge *à
écarter* — indépendant du coup de cœur (c'est le cœur, et lui seul, qui
compte pour le forfait), et des **repères annotés** : le client touche la
photo à l'endroit précis à signaler, un repère numéroté s'y pose, et il
écrit en une ligne ce qu'il attend (« retirer ce reflet », « adoucir ici »).
Pas de dessin libre : un point et une note se relisent sans ambiguïté sur
n'importe quel écran, puisque les positions sont relatives à la photo. Le
photographe retrouve tout cela sur la fiche de la galerie, repères posés
sur la photo en grand.

Quand son choix est fait, le client le dit d'un clic : **« Valider ma
sélection »**, en tête de galerie. Le photographe reçoit aussitôt un e-mail
avec le nombre de photos choisies et le supplément éventuel, la fiche de la
galerie affiche la date de validation, et les relances automatiques
s'arrêtent. Le client peut encore changer d'avis et valider à nouveau
(l'e-mail n'est pas renvoyé plus d'une fois par heure).

**Boutique de tirages** : depuis la visionneuse, le bouton « Tirages »
propose les formats choisis par le photographe (tirages, tirages d'art,
toiles, cadres…) avec leur prix. Le client remplit son panier photo par
photo, indique son adresse et paie en ligne (Stripe, sur le compte du
photographe, comme les suppléments). La commande part alors toute seule au
laboratoire **Prodigi**, qui imprime et expédie directement chez le client ;
celui-ci reçoit un e-mail de confirmation avec sa facture, puis un autre
avec le lien de suivi à l'expédition, et retrouve ses commandes et leur
statut en tête de galerie. Le labo ne reçoit jamais les épreuves
filigranées : il télécharge, par un lien signé valable pour cette seule
commande, un fichier d'impression tiré de la **photo HD livrée**, conservé à
part et jamais montré au client. La boutique ne s'ouvre au client qu'avec
la livraison des photos HD (`galleries.delivery_open`, `shopState`), et ne
propose que les photos dont la HD est livrée et reliée (`isPrintable`) :
jamais une épreuve basse définition de la galerie. L'e-mail « Vos photos
sont prêtes » annonce alors les tirages (FR, EN, NL), et l'offre de
bienvenue sur les tirages démarre à la première connexion qui suit.

**Une adresse au nom du studio** : chaque photographe peut choisir un
sous-domaine dans Paramètres (`julie` → `julie.holypixx.com`), et tous ses
liens de galerie le portent aussitôt : `https://julie.holypixx.com/?g=…`.
Sous cette adresse, le Worker sert la page de galerie (relue depuis le site
principal, l'adresse d'API réécrite en « //julie.holypixx.com » pour suivre
le schéma de la page) et son API sur une même origine, affiche le nom du studio en
tête de galerie à la place de la marque de la plateforme, et ne connaît que
les galeries de ce studio — un lien vers la galerie d'un autre compte y
reste « introuvable ». Les noms réservés (`www`, `api`, `admin`…) sont
refusés, un sous-domaine ne peut appartenir qu'à un compte, et le vider
ramène les liens sur le site principal.

**Relances automatiques** : tant que la sélection n'est pas validée, une
passe quotidienne sur le Worker (déclencheur planifié, 08:00 UTC) envoie au
client un rappel à 7 jours puis à 2 jours de l'expiration de sa galerie
(s'il a un e-mail renseigné, avec le lien pour y revenir), et au
photographe un rappel à 2 jours. Chaque relance ne part qu'une fois, une
galerie sans date d'expiration n'en déclenche jamais, et le photographe
peut tout désactiver dans Paramètres. La propriétaire peut lancer la passe
à la demande depuis l'onglet Admin.

**Prolonger une galerie** (fiche de la galerie, bouton « Prolonger » sous
le badge d'expiration ; `POST /api/admin/galleries/:slug/expiry`,
`setExpiry` dans `admin.js`) : raccourcis + 7 jours, + 14 jours, + 1 mois,
+ 3 mois (à partir de la date actuelle, ou d'aujourd'hui si elle est
passée), date au choix ou « sans date d'expiration » ; 5 ans au plus. Les
rappels J-7 et J-2 déjà partis sont effacés : ils repartent pour la
nouvelle date. Une galerie expirée qu'on rouvre recompte dans le quota de
galeries actives de la formule (refus clair si la formule est pleine). Le
client peut être prévenu par e-mail, dans la langue de sa galerie, avec un
mot du photographe (`buildGalleryExtendedEmail`, `notify.js`).

### Comptes photographes

La plateforme est pensée pour plusieurs photographes, chacun avec son propre
compte (e-mail + mot de passe). Chaque compte ne voit, ne modifie et ne peut
même deviner l'existence que de ses propres galeries — jamais celles d'un
autre photographe. C'est vérifié explicitement par les tests (voir *Fiabilité
mesurée*), pas seulement supposé par construction.

Un compte se crée en libre-service, directement depuis l'écran de connexion
de l'interface web (« Créer un compte ») — pas besoin de terminal ni de
script pour commencer. `signup.mjs` reste utile pour scripter une création
de compte (mise en place automatisée, tests), mais n'est plus la seule voie.

Mot de passe de compte oublié ? Le lien « Mot de passe oublié ? » de l'écran
de connexion envoie un e-mail (via Resend) avec un lien de réinitialisation
valable trente minutes, à usage unique. Comme pour la connexion, la même
réponse générique est renvoyée que le compte existe ou non — impossible de
confirmer l'existence d'un compte par ce biais. (Ceci concerne le compte du
photographe ; le mot de passe d'une galerie, lui, se régénère directement
depuis son tableau de bord, voir plus loin.)

Aujourd'hui, la préparation des photos (traitement, filigrane, envoi) se fait
encore depuis l'ordinateur du photographe : `admin-server.mjs`, où chaque
photographe se connecte avec son propre compte depuis le navigateur (comme
il le ferait sur un vrai site), ou `prepare.mjs` en ligne de commande, qui
utilise ce même compte via `GALERIE_EMAIL`/`GALERIE_PASSWORD`. Le compte est
donc déjà celui qui servira le jour où cette interface sera hébergée en
ligne plutôt que lancée à la main (voir *Ce qu'il reste à faire*).

---

## Installation

### 1. Le Worker

```bash
cd worker
npm install
npx wrangler login

npx wrangler d1 create galerie-protegee     # recopiez l'identifiant dans wrangler.toml
npx wrangler r2 bucket create galerie-tuiles
npm run db:init

# Clés de signature des sessions : comptes photographes, et sessions client
# d'une galerie. Deux clés distinctes, pour qu'un jeton de l'une ne puisse
# jamais être rejoué comme jeton de l'autre.
npx wrangler secret put AUTH_SECRET         # openssl rand -hex 32
npx wrangler secret put TOKEN_SECRET        # openssl rand -hex 32

npm run deploy
```

Renseignez ensuite dans `wrangler.toml` la variable `ALLOWED_ORIGINS` avec
l'adresse du site qui héberge la page galerie, puis redéployez.

Pour l'onglet Admin (vue d'ensemble de toute la plateforme — voir plus bas),
renseignez aussi `OWNER_EMAIL` dans `wrangler.toml` avec l'adresse du compte
photographe qui doit y avoir accès (jamais un secret : elle ne fait que
désigner quel compte a ce droit, chaque route `/api/owner/*` revérifiant
elle-même l'identité de l'appelant côté serveur). Sans cette variable,
l'onglet reste simplement invisible pour tout le monde.

Pour les relances automatiques (voir plus bas), `PUBLIC_SITE_ORIGIN` doit
pointer vers le site qui héberge `galerie.html` (le lien « Revoir ma
galerie » des e-mails en dépend), et le déclencheur planifié déclaré sous
`[triggers]` est créé au déploiement — rien d'autre à faire côté Cloudflare.
Sans `RESEND_API_KEY`, la passe quotidienne tourne mais n'envoie rien.

Pour le sous-domaine par studio (`julie.holypixx.com`, voir plus bas), trois
choses : `STUDIO_DOMAIN` dans `wrangler.toml` (déjà `holypixx.com`), la
route `*.holypixx.com/*` déclarée sous `routes` (créée au déploiement — la
zone doit être sur le même compte Cloudflare, sinon commentez le bloc), et
un enregistrement DNS joker dans la zone : **DNS → Add record → type
`AAAA`, nom `*`, valeur `100::`, proxy activé (nuage orange)**. Cette
adresse « bidon » ne sert qu'à faire passer `*.holypixx.com` par Cloudflare,
où la route confie la requête au Worker. `www` et l'apex gardent leurs
enregistrements et leur hébergement : le Worker les laisse passer sans y
toucher.

La boutique de tirages ne demande rien de plus côté Cloudflare : chaque
photographe colle sa propre clé d'API Prodigi dans l'onglet Boutique (elle
est stockée chiffrée, avec une clé dérivée d'`AUTH_SECRET`), et c'est son
compte Prodigi qui est facturé par le labo. Le paiement réutilise Stripe
Connect et le webhook déjà en place. `PRODIGI_API_BASE` ne sert qu'aux tests
locaux (faux laboratoire, voir *Fiabilité mesurée*) : ne la définissez
jamais en production.

### 2. La page client

Copiez `web/galerie.html`, `web/gallery.css` et `web/gallery.js` à la racine de
votre site, et renseignez l'adresse du Worker dans `galerie.html` :

```js
window.GALERIE_CONFIG = {
  api: "https://galerie-protegee.votre-sous-domaine.workers.dev",
  clipboardGuard: true,   // remplace le presse-papiers après une capture
};
```

`web/index.html` (+ `web/home.css`) est la page d'accueil marketing du
produit : présentation du concept, fonctionnement en quatre étapes, liste des
fonctionnalités et section sécurité, avec dans le menu les liens Connexion /
Créer un compte vers l'interface d'administration. Renseignez l'adresse de
cette interface dans `index.html` :

```js
window.HOME_CONFIG = {
  adminUrl: "https://votre-interface-admin.example.com/",
};
```

C'est une page statique sans dépendance au Worker : elle se déploie avec les
mêmes outils que `galerie.html` (Cloudflare Pages, ou tout hébergement
statique).

#### Référencement

- **Site principal** (`web/`) :
  - Balises de la page d'accueil : titre, description, adresse de référence,
    `robots` (`max-image-preview:large`), aperçu de lien Open Graph / X avec
    `assets/og-holypixx.jpg` (1200×630).
  - Données structurées JSON-LD : Organization, WebSite, WebPage,
    SoftwareApplication avec les formules, et FAQPage.
  - Pages légales en adresses sans `.html` (Cloudflare Pages redirige
    `/conditions.html` vers `/conditions`) : liens, adresses de référence et
    `sitemap.xml` utilisent la forme courte.
  - Fichiers servis à la racine :
    - icônes `favicon.ico` / `favicon.svg` / `apple-touch-icon.png` /
      `icon-*.png`, manifeste `site.webmanifest` ;
    - `robots.txt` : tout est ouvert ; les moteurs et les robots des
      assistants d'IA (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…)
      sont nommés pour que Holypixx puisse être cité ;
    - `sitemap.xml` (avec date de mise à jour) ;
    - `llms.txt`, un résumé pour les moteurs de réponse, avec un paragraphe
      en anglais et un en néerlandais ;
    - `404.html`. Sans elle, Pages servirait l'accueil pour toute adresse
      inconnue (code 200).
  - FAQ des trois pages d'accueil : le JSON-LD `FAQPage` reprend mot pour
    mot les questions visibles (Google l'exige) ; à chaque question ajoutée,
    l'ajouter aux deux.
  - Guides (une page, un sujet cherché, un outil gratuit) : modèle de
    contrat, droit à l'image (générateur d'autorisation, même `guide.js`
    avec `<form data-doc="image">`, aussi en anglais
    `/en/image-rights-photographer` et en néerlandais
    `/nl/portretrecht-fotograaf` : la langue de la page choisit celle du
    document, pays Belgique, Pays-Bas, France), protéger ses photos (et l'IA),
    mini-séances et réservation, fidélisation, galerie de mariage, salle de
    presse. Chacun : `Article`, `BreadcrumbList`, `FAQPage`, lien dans tous
    les pieds de page et dans `sitemap.xml`.
  - Galerie client et espace famille : `noindex`, en balise et en en-tête
    `X-Robots-Tag` (`_headers`).
- **Portfolios** :
  - Sous l'adresse d'un studio, le Worker écrit dans la page (`studio.js` →
    `portfolioSeo` / `injectPortfolioSeo`) :
    - titre « Studio — Photographe à Ville » et description ;
    - adresse de référence ;
    - aperçu de lien avec la première photo ;
    - données structurées `ProfessionalService` : ville, téléphone, Instagram,
      site, prestations.
  - Chaque page de catégorie du mini-site a son adresse
    (`julie.holypixx.com/maternite`) et ses balises : titre « Catégorie —
    Studio », description, image de la carte, données structurées `Service`
    avec une `Offer` par forfait (prix quand c'est un nombre).
  - Chaque studio a aussi son `robots.txt` et son `sitemap.xml`. Le plan ne
    liste la racine et ses catégories que si un portfolio y est publié.
  - Sur `www…/portfolio.html?s=…`, la page ajoute l'adresse de référence
    (celle du studio en formule Pro) et les données structurées. Un
    portfolio absent passe en `noindex`.
- **À faire une fois** :
  - Déclarer le domaine dans Google Search Console (propriété « domaine »,
    vérification par enregistrement TXT dans le DNS Cloudflare : elle couvre
    aussi les adresses des studios).
  - Soumettre `https://www.holypixx.com/sitemap.xml`.
  - Importer le site dans Bing Webmaster Tools.
- **Après chaque mise en ligne du site** : `node tools/indexnow.mjs` (depuis
  `galerie/`) prévient Bing, Yandex, Seznam et Naver (IndexNow) que les
  pages du plan du site ont changé. La clé est publique
  (`web/294a7a29163bc17ea02c0cb78e2a830e.txt`). Google ne suit pas IndexNow :
  il relit le plan du site déclaré dans la Search Console. Mettre à jour la
  date `<lastmod>` d'une page dans `web/sitemap.xml` quand elle change.
- La page de réservation seule sans studio (`reserver.html` sans `?s=`)
  passe aussi en `noindex`.

### 3. Les outils

```bash
cd tools
npm install

export GALERIE_API=https://galerie-protegee.votre-sous-domaine.workers.dev

# Créez votre compte photographe une seule fois :
node signup.mjs --email vous@exemple.com --password "un-mot-de-passe-solide" --studio "Mon Studio"

# GALERIE_EMAIL / GALERIE_PASSWORD : uniquement pour la ligne de commande
# (prepare.mjs, detect.mjs), qui n'a pas de navigateur pour se connecter.
export GALERIE_EMAIL=vous@exemple.com
export GALERIE_PASSWORD=…
export GALERIE_FORENSIC_KEY=$(openssl rand -hex 32)

# Optionnel : adresse publique de web/galerie.html, pour que l'interface
# affiche un lien complet à donner au client plutôt qu'un simple « ?g=… ».
export GALERIE_SITE=https://www.littledreamphotos.com/galerie.html
```

> **`admin-server.mjs` n'a besoin ni de `GALERIE_EMAIL` ni de
> `GALERIE_PASSWORD`** : chaque photographe se connecte depuis le
> formulaire, dans le navigateur, avec son propre compte.

> **La clé forensique se génère une fois et ne change jamais.** Sans elle,
> aucune fuite passée n'est traçable. Conservez-la comme un mot de passe
> maître, hors du dépôt.

---

## Utilisation

### Interface web (recommandé pour l'usage courant)

```bash
node admin-server.mjs
# → http://127.0.0.1:4000
```

Contrairement aux autres réglages, aucun compte n'est à configurer ici par
variable d'environnement : chaque photographe se connecte depuis la page,
avec l'e-mail et le mot de passe créés via `signup.mjs`, et ne voit que ses
propres galeries. C'est ce qui rend cette même interface utilisable telle
quelle si elle est un jour hébergée pour plusieurs photographes — l'usage
local sur `127.0.0.1` n'est qu'un cas particulier, pas un système à part.

Le tableau de bord s'organise en trois onglets, chacun avec son propre lien
(rechargeable, partageable dans l'historique du navigateur) :

- **Galeries** — la liste des séances en cours, et la fiche de chacune.
- **Facturation** — statut Stripe Connect, suppléments encore dus et
  historique des factures émises, toutes galeries confondues.
- **Paramètres** — tout ce qui concerne le compte plutôt qu'une galerie en
  particulier : nom du studio, présentation par défaut des futures galeries,
  coordonnées fiscales, adresse e-mail et mot de passe de connexion.

#### Onglet Galeries

- **Bandeau de compteurs**, en aperçu au-dessus de la liste : galeries
  créées, ventes effectuées (suppléments réglés en ligne) et leur montant,
  suppléments en ordre (déjà réglés) et suppléments en attente (dus mais pas
  encore réglés — mis en évidence dès qu'il y en a). Purement informatif,
  toutes galeries confondues ; un coup d'œil sur l'activité du compte avant
  même d'en ouvrir une.
- **Nouvelle galerie** : titre, client, mot de passe (généré si laissé vide),
  date d'expiration. Le mot de passe n'est affiché qu'une seule fois, à la
  création — notez-le tout de suite. Perdu ? La fiche de la galerie propose
  d'en générer un nouveau (l'ancien cesse aussitôt de fonctionner) : il n'est
  jamais stocké autrement qu'en empreinte à sens unique, donc pas de
  « récupération » possible, seulement une rotation.
- **Arrière-plan de l'écran de mot de passe** : une couleur parmi une
  palette prédéfinie, une couleur personnalisée, ou une image importée par
  le photographe. Jamais une photo de la galerie elle-même — cet écran
  s'affiche avant que le client ait prouvé quoi que ce soit, donc rien qui y
  apparaît ne doit être une livraison protégée.
- **Mise en page de la galerie**, à choisir selon le type de séance : une
  section dédiée sur la fiche de chaque galerie propose *Grille* (vignettes
  régulières, le réglage historique — idéal pour parcourir beaucoup de
  photos), *Mosaïque* (colonnes façon presse, chaque photo garde son propre
  format — pratique quand portraits et paysages se mélangent) ou
  *Défilement* (une photo à la fois, en grand — rendu éditorial, pour
  raconter une séance plutôt que la survoler) ou *Récit* (un livre photo :
  paysages en pleine largeur, portraits par deux à la même hauteur, une
  respiration toutes les six photos environ). Purement visuel : tous les
  rendus s'appuient sur les mêmes tuiles, protégées de la même façon ; en
  Récit et en Défilement, les grandes vignettes passent au niveau de tuiles
  plein écran quand elles approchent de l'écran.
- **Style de la galerie** (`worker/src/presentation.js`) : neuf styles —
  Classique, Doux, Architectural, Moderne, Nuit (mode sombre), Éditorial,
  Romantique, Bohème, Galerie d'art — qui changent palette, typographie,
  en-tête et forme des vignettes (`gallery.css`, `body[data-theme]`).
  Survoler une carte de style ouvre un aperçu de la galerie avec ses vraies
  photos ; cliquer l'applique. Polices des titres et du texte au choix
  (Google Fonts, une feuille par police ; une police manuscrite ne sert
  qu'au grand titre), texte d'accompagnement sous le titre, et en-tête :
  photo de couverture (étoile ★ sur une photo, peinte en pleine définition
  dans un canvas) ou vidéo YouTube/Vimeo (lecteur sans cookies / sans suivi,
  chargé seulement quand le client clique « Voir le film », la couverture
  servant d'affiche) — pensé pour les mariages. Le style se choisit aussi à
  la création de la galerie, et un style par défaut se règle dans les
  paramètres. L'écran de mot de passe prend déjà le style et les polices.
  Sur une base existante : `npx wrangler d1 execute galerie-protegee --remote
  --file=migrations/2026-10-galeries-styles.sql` (depuis `worker/`).
- **Musique d'ambiance** : trois sources au choix sur la fiche galerie,
  une seule à la fois.
  - **Bibliothèque** commune de morceaux libres de droits, classés par
    ambiance (douce, joyeuse, romantique, piano, acoustique, cinématique,
    enfance), écoutés en un clic puis choisis. La propriétaire de la
    plateforme la remplit depuis l'onglet Admin (MP3, titre, artiste,
    ambiance, crédit de licence) ; le crédit est affiché discrètement au
    client. Retirer un morceau laisse sans musique les galeries qui
    l'utilisaient.
  - **Lien Spotify, Deezer, SoundCloud ou YouTube** (titre, album ou
    playlist), converti en lecteur officiel du service — la seule façon
    autorisée de diffuser leur catalogue sur un site. Le lecteur n'est
    chargé qu'au clic du client, dans un petit encart flottant (« Réduire »
    le cache sans couper la musique, « Fermer » l'arrête). Avec Spotify, un
    client sans compte Spotify n'entend qu'un extrait de 30 secondes.
  - **Fichier MP3** du photographe (15 Mo maximum), comme avant.

  Les morceaux de la bibliothèque et les MP3 sont servis avec lecture
  progressive ; un bouton « Lancer la musique » apparaît dans l'en-tête, en
  mise en page *Défilement* la lecture démarre d'elle-même quand le
  navigateur l'autorise, et le choix du client (coupée ou non) est retenu le
  temps de sa visite. Une galerie sans musique ne montre rien de plus.
- **Livraison des photos définitives** : sur la fiche galerie, le
  photographe dépose les fichiers finaux (haute définition, sans filigrane ;
  JPEG, PNG, TIFF, WebP ou HEIC, 80 Mo maximum chacun, 4 Go par galerie),
  puis ouvre la livraison — avec, au choix, un e-mail « Vos photos sont
  prêtes » au client. Le client voit alors un encart en tête de sa galerie
  et télécharge tout d'un coup (ZIP) ou une photo à la fois. Le ZIP est
  fabriqué au fil de l'eau par le Worker, sans compression ni relecture des
  fichiers : leur CRC-32 est calculé à l'envoi par l'admin et stocké avec
  eux, et la taille du ZIP est connue d'avance (vraie barre de progression).
  Les téléchargements passent par des liens signés valables 15 minutes,
  propres à un fichier (ou au ZIP) et signés avec une clé distincte des
  sessions ; fermer la livraison les coupe aussitôt. Chaque téléchargement
  est inscrit au journal d'accès. Les fichiers sont effacés avec la galerie.
  **Suivi des téléchargements** (`delivery.js` : `firstDownload`,
  `downloadsOf`) : le premier téléchargement HD (ZIP ou photo) est gardé sur
  la galerie (`galleries.hd_downloaded_at`, le journal n'étant conservé que
  13 mois) et le photographe reçoit un e-mail, une seule fois par galerie,
  dans la langue de son espace (`buildHdDownloadedEmail`). La Livraison de
  la fiche galerie montre le détail (premier et dernier téléchargement, ZIP
  lancés, photos une par une sur le total) ou « Pas encore téléchargées »
  avec « Renvoyer l'e-mail Vos photos sont prêtes » ; la liste des galeries,
  la fiche client et le suivi de séance portent un badge. Planning : tâche
  « Photos HD pas encore téléchargées » 7 jours après l'ouverture de la
  livraison (`hdl:`), qui disparaît au premier téléchargement. Mise en
  service : `npx wrangler d1 execute galerie-protegee --remote
  --file=migrations/2026-12-telechargements-hd.sql`, puis `npm run deploy`.
- **Envois de photos en arrière-plan** : l'envoi lancé dans une galerie
  continue pendant qu'on travaille ailleurs dans l'espace photographe (autre
  galerie, réservations…). Une seule file pour tout l'espace, deux photos à
  la fois, partagée équitablement entre galeries (un petit envoi n'attend
  pas la fin d'une grosse séance) ; un panneau en bas de l'écran suit chaque
  galerie (progression, échecs, « Réessayer », lien vers la fiche), la
  fiche retrouve ses lignes en cours quand on y revient, et le navigateur
  demande confirmation avant de fermer ou recharger la page tant qu'un
  envoi est en cours.
- **HD livrées reliées à leur épreuve (galerie et boutique de tirages)** :
  chaque HD déposée est rattachée à la photo de la galerie qu'elle
  remplace — d'après le nom du fichier (« DSC_3662.jpg » ↔
  « DSC_3662-Edit.jpg », « Client_DSC_3662 (retouche).tif ») ou, si le
  fichier a été renommé à l'export, d'après l'heure de prise de vue EXIF
  (enregistrée au chargement des épreuves) ; sinon, le photographe choisit
  la photo dans le menu de la ligne, ou clique « Relier automatiquement »
  pour les HD déposées avant cette fonction (`tools/lib/hdmatch.mjs`). Une
  HD reliée remplace l'épreuve : aperçus filigranés refaits à partir de la
  retouche (même identifiant, donc sélection, commentaires et empreinte
  gardés — `photos.delivery_file_id`), et fichier d'impression = la HD. La
  boutique ne propose que les photos reliées (`isPrintable`, shop.js), et
  seulement une fois la livraison ouverte : on n'imprime jamais une épreuve
  brute. Mise en service :
  `npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-hd-boutique.sql`.
- **Volet légal (RGPD)** : pages *Conditions d'utilisation*,
  *Politique de confidentialité* et *Mentions légales* (`web/conditions.html`,
  `web/confidentialite.html`, `web/mentions-legales.html`), liées depuis le
  pied de page du site, la page de connexion et le pied des galeries, et
  l'inscription. Les coordonnées de l'éditeur (nom, adresse, BCE, TVA,
  e-mail, tribunal) se renseignent à un seul endroit, `web/legal.js` ; tant
  qu'un champ est vide, il s'affiche surligné « à compléter ». L'inscription
  exige de cocher l'acceptation des conditions et de la politique
  (horodatée en base avec la version des textes). Dans *Paramètres →
  Mes données*, le photographe exporte toutes ses données (fichier JSON :
  compte, galeries, sélections et remarques de ses clients, paiements,
  commandes, journaux — jamais de mot de passe ni de clé) et peut supprimer
  définitivement son compte (mot de passe + « SUPPRIMER » tapé) : galeries,
  photos, fichiers livrés et données des clients sont effacés. Les journaux
  d'accès aux galeries sont purgés automatiquement après 13 mois (passe
  quotidienne du Worker). Ces textes sont des modèles sérieux mais ne
  remplacent pas l'avis d'un juriste.
- **Abonnements Holypixx** : trois formules (`worker/src/subscription.js`,
  prix à ajuster au même endroit et dans la section Tarifs de
  `web/index.html`). *Découverte* (gratuite) : 3 galeries actives ;
  *Essentiel* (15 €/mois ou 150 €/an) : 25 galeries actives, la boutique
  de tirages et le paiement en ligne des suppléments (`shop`, `extras`) ;
  *Pro* (29 €/mois ou 290 €/an) : galeries illimitées, réservation en ligne
  (`booking`), devis et contrats signés (`contracts`), campagnes de vente
  (`campaigns` : promotions, relances des paniers et des coups de cœur) et
  adresse à son nom (`subdomain`). Découverte garde le forfait de photos
  incluses : le montant dû s'affiche, sans paiement en ligne. La formule
  annuelle offre 2 mois.
  **Essai gratuit de 10 jours** au premier abonnement (`TRIAL_DAYS`) : carte
  enregistrée par Stripe, rien n'est prélevé avant la fin de l'essai.
  **Offre Fondateurs** (`FOUNDERS_LIMIT`, 50 places) : les premiers abonnés
  paient 12 € (Essentiel) ou 24 € (Pro) par mois pendant leur première année
  (120 € / 240 € la première année en annuel), puis le prix normal — un
  coupon Stripe créé au premier usage (`fondateurs-<formule>-<période>`). Essai
  et prix Fondateurs ne valent que pour un premier abonnement (résilier puis
  se réabonner ne les relance pas). Les places restantes sont publiques
  (`GET /api/public/plans`) et affichées sur la page d'accueil.
  Une galerie expirée ne compte plus. Onglet *Abonnement* de l'admin :
  formule actuelle, utilisation, bascule mensuel / annuel, souscription par
  une page de paiement Stripe (abonnement sur le compte plateforme, prix
  créé à la volée),
  puis « Gérer mon abonnement » ouvre le portail client Stripe (carte,
  changement de formule, factures, résiliation). La formule n'est accordée
  que tant que Stripe dit l'abonnement actif (ou en période de grâce après
  un échec de prélèvement) ; résilié, le compte repasse en gratuit : plus de
  nouvelle galerie au-delà de la limite, boutique fermée côté client,
  sous-domaine qui ne mène plus nulle part. Le compte propriétaire a tout,
  sans abonnement. **Réglages Stripe nécessaires** (une seule fois, dans le
  tableau de bord Stripe) : ajouter au webhook du compte plateforme
  (`STRIPE_WEBHOOK_SECRET_PLATFORM`) les évènements
  `customer.subscription.created`, `customer.subscription.updated` et
  `customer.subscription.deleted` (en plus de `checkout.session.completed`) ;
  enregistrer une configuration du *portail client* (Paramètres → Billing →
  Portail client), en y autorisant le changement de formule si souhaité.
  Au retour du paiement, le tableau de bord n'attend pas le webhook : il
  fait relire la session Checkout par le Worker (`POST
  /api/admin/subscription/sync`, adresse de retour portant
  `session_id={CHECKOUT_SESSION_ID}`), qui enregistre la formule, l'essai et
  la place Fondateurs. Avant d'ouvrir un nouveau paiement, le Worker cherche
  aussi chez Stripe un abonnement déjà en cours pour ce photographe (webhook
  manqué) et l'enregistre au lieu d'en créer un second. Les renouvellements
  et résiliations, eux, n'arrivent que par le webhook : un refus de
  signature est journalisé (`npx wrangler tail`, « signature invalide »).
- **Écoles, crèches et clubs** (`worker/src/school.js`, onglet « Écoles &
  clubs ») : module photo de groupe, ouvert à tous (décembre 2026).
  - *Organisation* : un établissement (école, crèche ou club sportif, le
    vocabulaire suit : classe, section, équipe ; année scolaire ou saison)
    se crée une fois ; chaque année reprend en un clic les groupes et leurs
    responsables de l'année précédente. Statut de l'année (en préparation,
    en vente, ventes closes, archivée), date de la commande groupée (livrée
    à l'établissement) et de la commande à domicile.
  - *Formules* :
    - **Scolaire** : sans abonnement, 5 % des ventes scolaires, frais
      bancaires compris ; galeries classiques comme Découverte ; activée d'un
      clic.
    - **Essentiel** et **Pro** : le module inclus, à la même commission de
      5 %.
    - **Studio** : 490 €/an, en paiement annuel seulement (la photo scolaire
      est saisonnière) ; tout Pro plus le scolaire sans commission ; offre
      Fondateurs à part, 30 places : 440 € la 1re année.
    
    Le module est ouvert avec `SCHOOL_LAUNCHED = "1"` (wrangler.toml) ; à
    "0", seule la propriétaire le voit. Les ventes scolaires paient toujours
    5 % (fees.js), même si le photographe a quitté sa formule en pleine
    campagne ; seul Studio actif ne paie que les frais de paiement.
    `schoolEnabled` (subscription.js) décide de l'accès.

    **Ouvrir le module scolaire**, une fois un premier envoi réel réussi
    chez BePhoto (compte de test) :
    1. `SCHOOL_LAUNCHED = "1"` dans `worker/wrangler.toml`, puis
       `npm run deploy`.
    2. Page d'accueil (`web/index.html`) :
       - section scolaire « Nouveau » au lieu de « Bientôt disponible » ;
       - boutons d'inscription sur les cartes Scolaire et Studio ;
       - lignes scolaires d'Essentiel et Pro, note des tarifs et FAQ (texte
         visible et JSON-LD), sans « bientôt » ni « prévu » ;
       - offres Scolaire et Studio ajoutées au JSON-LD `SoftwareApplication`.
       Le prix Fondateurs de Studio s'affiche alors tout seul (`home.js` lit
       `/api/public/plans`).
    3. `web/llms.txt` et `PRODUCT.md` : retirer « bientôt » et « prévu ».
  - *Photos d'un groupe* : on glisse les photos (ou le dossier) d'une
    classe ; chaque groupe a sa galerie protégée (`galleries.kind =
    'school'`, jamais listée avec les galeries classiques ni comptée dans
    leur quota), avec les mêmes tuiles, filigrane, empreinte et fichier
    d'impression. L'heure de prise de vue (EXIF, au centième) est lue à
    l'import (`tools/lib/exif.mjs`) ; les photos se regroupent ensuite par
    enfant en rafales (`splitIntoBursts`, school.js : première cassure nette
    entre « poses d'un même enfant » et « enfant suivant », jamais sous
    5 s). Grille de vérification : déplacer des photos vers un enfant, un
    nouvel enfant, la photo de groupe ou « à trier » ; fusionner deux
    cartes ; prénom facultatif. Les enfants sont numérotés dans l'ordre de
    la séance. Pas de reconnaissance faciale (données biométriques
    d'enfants).
  - *Fiches parents* (`tools/lib/coupons.mjs`) : un code d'accès par enfant
    (8 caractères sans 0/O ni 1/I, unique, stable une fois attribué) et une
    fiche avec son portrait en vignette (fichier d'impression, recadrage
    automatique), l'établissement, le groupe, la date limite de commande
    groupée, le code et un QR code vers l'espace famille (`/ecole?c=…`).
    Deux sorties, pour l'année entière ou un groupe : PDF A4 paysage,
    4 fiches par feuille (coupe en croix), chaque groupe précédé d'une
    feuille-paquet (enfants à cocher à la distribution, jamais les codes) ;
    ou ZIP d'images 10×15 à 300 dpi, rangées par groupe, à tirer au labo.
    PDF et ZIP sont écrits au fil de l'eau (`lib/pdf.mjs`, `lib/zip.mjs`).
    Polices : DejaVu, installée dans l'image Docker.
  - *Espace famille* (`web/ecole.html`, `worker/src/family.js`) : le parent
    entre son e-mail et le code de la fiche (ou scanne le QR, qui remplit le
    code) ; il retrouve tous ses enfants au même endroit — frères et sœurs,
    autres écoles, années suivantes — et en ajoute avec leur code. Pas de
    mot de passe : pour revenir sans fiche, un lien de connexion par e-mail
    (une demi-heure, usage unique, réponse neutre si l'adresse est
    inconnue). Une famille ne voit que les photos de ses enfants et la photo
    de groupe de leurs groupes, tant que l'année est « en vente » ou
    « ventes closes » ; tuiles servies une à une avec le jeton famille et
    dessinées en canvas, sans cache. Codes erronés limités (12 par quart
    d'heure et par IP). Espaces vides sans connexion depuis un an et liens
    périmés effacés chaque jour.
  - *Commande* (`worker/src/schoolshop.js`) : le photographe compose la
    gamme de chaque année (pochettes, tirages, fichiers numériques ; sur un
    portrait ou sur la photo de groupe), ses prix TTC et les frais de port à
    domicile ; une gamme type est proposée, et gamme et frais suivent dans
    l'année suivante. La famille remplit un seul panier pour tous ses
    enfants (navigateur), choisit la photo de chaque article, et paie par
    Stripe : charge de destination vers le photographe, une commande par
    établissement et par année, retenue `schoolFeeRule` (fees.js : 5 %
    pour Scolaire, Essentiel et Pro, frais de paiement ordinaires pour
    Studio). Livraison
    groupée à l'établissement, gratuite, jusqu'à la date de commande
    groupée ; ensuite, à domicile (adresse demandée par Stripe) jusqu'à la
    date de commande à domicile. Le serveur revérifie chaque article
    (enfant de la famille, produit en vente, photo de cet enfant ou photo
    de groupe). Commande payée par le webhook `checkout.session.completed`
    (`metadata.kind = "school"`) ou au retour de Stripe
    (`/api/family/checkout/sync`), une seule fois ; e-mail de confirmation
    à la famille ; fichiers numériques téléchargeables depuis l'espace
    famille (fichier d'impression, sans filigrane). Côté photographe : suivi
    par classe (enfants ayant commandé, montants) et *fichier de
    production* (admin-server, ZIP au fil de l'eau) : fichiers d'impression
    rangés par classe puis par enfant (`01_P2/007_Lea/2x_Pochette….jpg`),
    commandes à domicile à part avec leur adresse, `recapitulatif.csv` (une
    ligne par article) et `distribution.csv` (à cocher à la remise).
    Paniers jamais payés effacés après deux jours. Les fichiers numériques
    n'entrent ni dans la production ni dans les lots (rien à imprimer).
    Le photographe range sa gamme (flèches ↑ ↓, `POST …/products/order`) :
    les familles la voient dans cet ordre. *Pack « toutes les photos de
    l'enfant »* (`scope = 'all'`, fichiers numériques ou tirages, jamais une
    pochette) : ajouté d'un clic, sans choix de photo ; au paiement il
    devient une ligne par portrait de l'enfant (photo de groupe exclue),
    prix réparti au centime près, `pack_size` = nombre de photos. Un seul
    article chez Stripe, dans l'e-mail et chez la famille
    (`groupPackLines`), qui télécharge chaque photo une à une ; production,
    lots et labo le traitent comme des lignes ordinaires.
  - *Prénoms* : sur la page d'un groupe, « Coller la liste des prénoms »
    (`POST …/groups/:id/names`) nomme les enfants dans l'ordre de leurs
    numéros, une ligne par enfant (colonne copiée d'une liste ou d'un
    tableur ; « Prénom;Nom » ou tabulation deviennent « Prénom Nom »,
    ligne d'en-tête ignorée, ligne vide = prénom inchangé, lignes en trop
    signalées).

    Mise en service sur une base existante :
    `npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-pack-scolaire.sql`
    (colonne `school_order_lines.pack_size`), puis `npm run deploy`.
  - *Envois au labo* (`worker/src/schoollab.js`, `worker/src/bephoto.js`,
    API BePhoto documentée sur https://www.bephoto.be/fr/apiDocumentation) :
    le photographe regroupe les articles payés pas encore partis en *lots*
    (conseil du labo : une ou deux fois pendant la vente), un pour
    l'établissement, un pour les envois à domicile ; un article n'entre que
    dans un lot. Chaque lot a son fichier de production (`?batch=`), part à
    la main (« Marquer comme parti ») ou directement chez **BePhoto** si le
    photographe a connecté son compte : par **clé d'API** (recommandé,
    fournie par BePhoto sur demande, `/user/loginToken`) ou par e-mail et
    mot de passe. Clé ou mot de passe chiffrés comme la clé Prodigi ; le
    jeton de session (valable un an) est gardé chiffré et renouvelé seul
    quand il expire. Chaque produit de la gamme indique ce que le labo
    imprime pour un exemplaire (`lab_items` : produits et papiers du
    catalogue `/products?include=montage`, montages du compte compris, avec
    coût et marge affichés).
    - *Prix simulé* (`POST …/batches/:id/estimate`) : `/calculate` par
      commande (tirages additionnés par produit et papier, livraison du
      compte), sans rien créer chez BePhoto.
    - *Envoi* (`POST …/batches/:id/send`, rappelé par l'écran) : le lot
      devient un plan d'opérations figé (`lab_items`), exécuté par étapes
      (curseur `lab_cursor`, numéros et prix reçus dans `lab_state` : jamais
      une opération faite deux fois, reprise après coupure, une autre
      fenêtre qui envoie le même lot s'arrête). Lot *établissement* : une
      commande, livrée à l'établissement (adresse de sa fiche, texte libre
      « rue et numéro, code postal localité »), à l'adresse du compte
      BePhoto ou enlevée chez BePhoto (`lab_shipping`) ; une sous-commande
      par enfant (« P2 - 007 Léa », triées par classe puis par enfant : une
      enveloppe chacune, libellé sur l'étiquette et au dos des photos). Lot
      *à domicile* : une commande par famille, livrée à l'adresse donnée au
      paiement, nom de l'enfant au dos de chaque photo. Les produits partent
      par 10 par appel, avec un nom de fichier qui range par groupe et par
      enfant (`01_P2_007_Lea_Pochette-Classique_…jpg`) et l'adresse signée
      du fichier d'impression (`/api/school-lab-files/…?s=`, valable 60
      jours après l'envoi). Puis `/orders/:id/price` : le lot passe *à
      confirmer* (`priced`) avec le prix annoncé (tirages, frais des
      enveloppes sous le minimum du compte).
    - *Confirmation* (`POST …/batches/:id/confirm`, double clic à l'écran) :
      l'envoi reprend et ferme les commandes (`/close`) ; le total facturé
      s'affiche. Rien n'est imprimé avant. Un lot *à confirmer* peut encore
      être annulé : ses articles reviennent en attente, la commande jamais
      confirmée n'est pas produite.
    `BEPHOTO_API_BASE` ne sert qu'aux tests locaux (faux labo) : ne la
    définissez jamais en production.
    Mise en service : `npx wrangler d1 execute galerie-protegee --remote
    --file=migrations/2026-11-bephoto-api.sql`, puis `npm run deploy`.
  - *Planches et visuels* : les 26 planches de la grille publique BePhoto
    (`BEPHOTO_PLANCHES`, bephoto.js : numéro, description en français,
    format de feuille, prix par palier) se choisissent sans compte connecté,
    dans un menu déroulant illustré (le labo compose la planche à partir
    d'une seule photo). Leur visuel (schéma de composition) est recopié une
    fois du labo dans R2 et servi par `/api/lab-previews/bephoto/:id.jpg`
    (planches connues seulement) ; un produit prend le visuel de la première
    planche de sa composition. Côté famille : visuel sur la carte du produit
    et choix de l'article dans un menu déroulant illustré ; la composition
    labo n'est jamais envoyée aux familles. `BEPHOTO_PREVIEW_BASE` ne sert
    qu'aux tests locaux.
  - *Aperçu avec la photo de l'enfant* : les cases de 24 planches ont été
    relevées sur les schémas du labo (`BEPHOTO_LAYOUTS` : position, taille,
    teinte couleur / noir et blanc / sépia). L'espace famille compose dans
    le navigateur (canvas) la planche avec la photo de l'enfant — sur chaque
    carte produit, puis dans le choix de l'article avec la photo choisie —
    à partir de la vignette protégée déjà affichée (tuiles filigranées du
    niveau 0) : l'aperçu ne révèle rien de plus que la galerie.
  - *Rappels de commande* (`worker/src/schoolreminders.js`) : les familles
    qui ont ouvert leur espace sans rien payer pour l'année reçoivent un
    e-mail 7 jours puis 2 jours avant la date de commande groupée, et 2 jours
    avant la fin de la commande à domicile (un seul rappel à la fois, jamais
    deux fois le même : table `school_reminders`). Prénoms des enfants,
    réponse directe au photographe (reply-to), lien « Ne plus recevoir de
    rappels » (jeton signé, sans connexion) ; la famille peut aussi les
    couper ou les remettre depuis son espace, et le photographe les couper
    pour une année (`school_years.family_reminders`). Envoi par paquets de
    20 au déclencheur `*/30 7-18 * * *` (jamais la nuit) ; le tableau de
    bord compte les rappels envoyés. Les familles qui n'ont pas encore
    ouvert leur espace ne sont pas connues : la fiche papier reste le
    premier rappel.
  - *Part de l'établissement* (`worker/src/schoolshare.js`) : par année,
    aucune, un pourcentage des ventes (au plus 50 %) ou un montant par
    article vendu (au plus 50 €), repris sur l'année suivante. Calcul sur
    les commandes payées, hors frais de port (un pack compte pour un
    article) ; relevé PDF à remettre à l'établissement, en français,
    anglais ou néerlandais (`GET …/years/:id/share/statement?lang=`, relayé
    par `/local/…`) ; versement noté (date et montant). Mise en service :
    `npx wrangler d1 execute galerie-protegee --remote
    --file=migrations/2026-12-part-etablissement.sql`, puis `npm run deploy`.
  - *Marge scolaire* (onglet Ventes, `worker/src/sales.js`) : par
    établissement et au total, ventes des familles moins frais de paiement,
    part de l'établissement et coût du labo connu (total annoncé par
    BePhoto pour les lots partis par l'API ; un lot parti à la main est
    signalé, son coût est à déduire).
  - *À venir* : premier envoi réel chez BePhoto (compte de test).
- **Salle de presse** (`worker/src/press.js`, `worker/src/pressfile.js`,
  écran « Salle de presse », page publique `web/presse.html`, formule Pro) :
  événement, destinataires avec lien personnel et licence acceptée en ligne,
  validation photo par photo, embargo, crédit, légende, licence et refus de
  l'IA écrits dans chaque JPEG téléchargé (à l'unité ou en ZIP),
  accréditations, journal des téléchargements.
  - *Envoi en direct* : pendant l'événement, la photographe choisit le
    dossier où arrivent ses photos (appareil en Wi-Fi ou en prise de vue
    connectée, export Photo Mechanic ou Lightroom) ; Chrome et Edge sur
    ordinateur le relisent toutes les 4 s (`showDirectoryPicker`, deux
    niveaux de sous-dossiers) et chaque nouveau JPEG complet (même taille à
    deux passages, plus modifié depuis 2 s) entre dans la file d'envoi
    habituelle. Les fichiers déjà envoyés sont retenus par salle dans le
    navigateur : rouvrir le dossier ne renvoie rien. Ailleurs (téléphone,
    autres navigateurs), dépôt classique depuis la pellicule. Pas de FTP :
    Render n'accepte que le HTTP ; il faudrait un serveur TCP à part.
  - *Légende par défaut* (`press_events.default_caption`) pour les photos
    arrivées sans légende IPTC : `{date}`, `{lieu}`, `{ville}`, `{evenement}`,
    `{credit}` remplacés, séparateurs des champs vides retirés.
  - *Alertes « nouvelles photos »* (`press_events.live_alert_minutes` : 0,
    15, 30 ou 60) : déclencheur `*/15 * * * *` (`runPressAlerts`), un e-mail
    au plus par intervalle à chaque média, sponsor ou partenaire invité, dans
    sa langue, s'il y a des photos qu'il peut voir et qu'il n'avait pas
    encore (arrivées ou validées depuis son invitation ou sa dernière
    alerte, `press_recipients.alerted_at`).
  - *Salle des médias en direct* : pastille « En direct » (une photo arrivée
    depuis moins de 45 min), relecture toutes les 30 s quand la page est
    visible, nouvelles photos signalées puis affichées d'un clic, marquées
    « Nouveau », les plus récentes en premier côté médias.
  Mise en service : `npx wrangler d1 execute galerie-protegee --remote
  --file=migrations/2026-12-presse-direct.sql`, puis `npm run deploy` (le
  déclencheur planifié est ajouté par `wrangler.toml`).
- **Campagnes de vente des tirages** (`worker/src/campaigns.js`, formules
  Pro et Studio : ailleurs, aucune remise appliquée ni relance envoyée ;
  une promotion déjà lancée peut toujours être arrêtée) :
  - *Promotion à durée limitée* sur une galerie (−10 à −50 % jusqu'à une
    date, depuis la section boutique de la fiche) : bandeau et prix barrés
    chez le client, remise appliquée par le serveur au paiement, jamais en
    dessous du coût du labo connu. Bouton « Annoncer au client par
    e-mail » (une fois par promotion).
  - *Panier enregistré côté serveur* : le client le retrouve sur un autre
    appareil ; la fiche galerie indique le panier en cours.
  - *Relances automatiques* (passe quotidienne, réglage « Relances
    automatiques » du photographe, boutique réellement ouverte) : panier
    laissé 24 h sans commande (une fois par panier, rappel de la promotion
    en cours), et « Vos coups de cœur méritent d'être imprimés » 3 jours
    après la sélection validée si rien n'a été commandé (une fois par
    galerie). Le bouton « Lancer les relances maintenant » de l'onglet Admin
    lance aussi ces relances.
- **Forfait et suppléments** : le nombre de photos déjà payées par le
  client (optionnel — sans forfait défini, aucun supplément n'est jamais
  calculé) et le prix de chaque photo au-delà. Le supplément se calcule
  automatiquement à partir des coups de cœur du client, visible aussi bien
  sur sa page (« 3 / 2 photos incluses — +1 supplément (15,00 €) ») que sur
  la fiche de la galerie et la liste (badge 💶). Une fois le compte Stripe du
  photographe actif, le client peut régler ce supplément en ligne directement
  depuis sa galerie ; sinon le photographe règle ça de son côté.
- **Glisser-déposer** des photos sur la page de la galerie : chacune est
  traitée (réduction, empreinte, filigrane, découpage) et envoyée avec une
  barre de progression individuelle. Plusieurs photos partent en parallèle.
  Les vignettes affichées sont les vraies tuiles servies au client — pas un
  aperçu généré à part.
- **Sélection et remarques du client** visibles sur chaque vignette (cœur et
  pastille 💬, survolable pour lire la remarque) et sur le tableau de bord
  (badges ♥ N et 💬 N sur la carte de la galerie). Une case « Afficher
  uniquement la sélection du client (N) » filtre la grille de la fiche
  galerie pour ne garder que les photos choisies — pratique dès que la
  séance compte beaucoup de photos. Un bouton « Copier les notes du
  client » colle dans le presse-papiers la liste des photos choisies et
  commentées, par numéro (voir *Retrouver l'origine d'une fuite* pour la
  même convention), codes couleur et repères compris.
- **Codes couleur et repères annotés du client** : pastille verte, jaune ou
  rouge sur la vignette, compteur 📍 N de repères, et une légende qui résume
  la galerie (« 3 validées · 1 à retoucher · 2 à écarter »). Un clic sur une
  vignette ouvre la photo en grand avec les repères numérotés posés dessus
  et leurs notes listées en dessous — ce que le client a voulu dire se lit
  d'un coup d'œil, à l'endroit exact où il l'a dit.
- **Journal d'accès** intégré à la fiche de chaque galerie, coups de cœur et
  remarques compris.
- **Onglet Boutique** : la liste de ce qui manque avant d'ouvrir la
  boutique (clé Prodigi, paiement Stripe actif, au moins un produit), la clé
  d'API Prodigi (mode test « sandbox » où rien n'est imprimé, puis
  production) et les frais de port facturés au client : un forfait pour
  l'Europe, et un forfait **hors d'Europe** facultatif (vide = livraison en
  Europe seulement ; renseigné, le client peut aussi se faire livrer aux
  États-Unis, au Canada, en Australie, en Nouvelle-Zélande, au Japon, à
  Singapour, à Hong Kong, en Corée du Sud et aux Émirats — Prodigi imprime
  sur place ou au plus près, voir `worker/src/prodigi.js`). Ajouter un produit
  se fait **en menus déroulants** : catégorie (tirages photo, tirages d'art
  & posters dont Hahnemühle Photo Rag, toiles, cadres, plexiglas &
  aluminium, objets & cadeaux — panneau photo, mug, coussin —, cartes de
  vœux), produit, format en centimètres, puis finition, bords ou couleur du
  cadre selon le produit. Les menus ne montrent que les formats et options
  que Prodigi fabrique et livre dans le pays choisi (fiche de chaque
  référence lue chez le labo, gardée quelques heures en mémoire). Le coût
  réel chez Prodigi s'affiche aussitôt (produit et livraison), le
  photographe indique sa marge et le prix client se calcule tout seul ; un
  produit que le labo refuse malgré tout est signalé « indisponible » et ne
  peut pas être ajouté. Sur un mug, la photo est posée entière au centre
  (pas de recadrage en bandeau) ; partout ailleurs elle remplit le format.
  Côté client, chaque format est **illustré avec la photo elle-même** :
  toile (grain et châssis), cadre à la couleur choisie avec ou sans
  passe-partout, caisse américaine, plexiglas, aluminium, panneau, mug,
  coussin, carte — au recadrage que fera le labo. L'aperçu est dessiné
  depuis la vignette filigranée déjà affichée : aucune image du labo,
  aucun fichier supplémentaire téléchargé ni exportable.
  Aucune référence Prodigi n'est à connaître (un mode avancé permet encore
  d'en saisir une à la main). « Mes produits » les range par catégorie, avec
  coût labo, prix client et marge recalculée à la frappe ; « Mettre à jour
  les coûts labo » redemande les coûts à Prodigi. En bas, toutes les
  commandes, leur statut, le lien de suivi, et « Relancer au labo » pour une
  commande que le labo a refusée.
- **Boutique sur la fiche galerie** : « Proposer des tirages sur cette
  galerie », le nombre de photos HD commandables, et les commandes de cette
  galerie. Les tirages sont imprimés uniquement à partir des photos HD
  livrées ; tant que la livraison n'est pas ouverte, la fiche indique que
  la boutique est fermée pour le client. Plus de fichier d'impression tiré
  de l'épreuve importée.
- **Sélection validée** : badge « ✓ Validée » sur la carte de la galerie et
  date de validation sur sa fiche ; tant que le client n'a pas validé, la
  fiche rappelle où en sont les relances automatiques.
- **Suppression** d'une photo isolée ou de la galerie entière, avec
  confirmation.

#### Onglet Facturation

Propre au compte, pas à une galerie particulière — regroupe tout ce qui
touche à l'argent, toutes galeries confondues :

- **Paiement en ligne** : connexion d'un compte Stripe (Stripe Connect,
  comptes « Express ») pour recevoir directement le règlement des
  suppléments. Voir *Paiement en ligne des suppléments* plus bas pour la
  configuration côté Stripe.
- **Suppléments dus** : la liste des galeries où le client a sélectionné
  plus de photos que son forfait, avec le montant total à régler — un lien
  sur chaque ligne ramène directement à la fiche de la galerie concernée.
- **Historique des factures** : toutes les factures émises (toutes galeries
  confondues), avec un lien vers chaque PDF et l'adresse à laquelle elle a
  été envoyée. Une facture PDF est émise automatiquement dès qu'un
  supplément est réglé en ligne — numérotée en continu par année (ex.
  2026-0001), avec TVA belge (21 %) si un numéro de TVA est renseigné dans
  les Paramètres, ou mention d'exonération (régime de la franchise) sinon.

#### Onglet Ventes

Le chiffre d'affaires des douze derniers mois (mois du calendrier belge),
calculé sur les paiements réellement encaissés, la même source que les
factures :

- **Indicateurs** : chiffre d'affaires (suppléments et tirages), nombre de
  paiements et panier moyen, **marge estimée sur les tirages** (prix payé
  moins le dernier coût Prodigi connu du produit, hors port et frais Stripe ;
  la part des tirages couverte par l'estimation est indiquée), et part des
  galeries créées sur la période qui ont vendu au moins une fois.
- **Graphique mensuel** en colonnes empilées suppléments / tirages, avec le
  détail au survol (ou au clavier) et une **vue tableau** des mêmes chiffres.
- **Classements** : formats les plus vendus (exemplaires, montant) et
  galeries qui rapportent le plus (un clic ouvre la fiche).

#### Onglet Portfolio

Un mini-site public pour présenter son travail, inclus dans toutes les
formules, à l'adresse `www.holypixx.com/portfolio.html?s=<adresse>` — et, en
formule Pro, directement à la racine de son sous-domaine
(`julie.holypixx.com`, les liens de galerie `?g=…` y fonctionnant toujours).

- **Photos** (150 au plus, dans la limite du stockage) : réduites à 2000 px et
  converties en WebP par le serveur d'administration, **sans aucune
  métadonnée** (appareil, lieu GPS) ; c'est la photothèque du site, où
  l'éditeur puise couverture, cartes, catégories et travaux.
- **Mise en page du site** (« Personnaliser mon site », `tools/admin/site-editor.js`) :
  réglages à gauche, vrai site à droite en direct (ordinateur ou téléphone).
  - Style : palettes prêtes, 5 couleurs, polices des titres et du texte
    (celles des galeries), forme des boutons, langue des libellés (FR, EN, NL).
  - Couverture : 1 à 6 photos (diaporama en fondu), surtitre, titre, texte,
    deux boutons avec leur destination.
  - Catégories (Grossesse, Naissance…, à partir d'un modèle ou d'une page
    vide) : carte sur l'accueil avec sa photo et « Dès … € », page à elle
    (`?c=maternite`, ou `/maternite` sous l'adresse du studio) avec
    présentation, photos, forfaits (prix, « à partir de », badge, mise en
    avant, éléments compris ✓ ou barrés ✕, bouton Réserver ou Contact),
    options en supplément et note. Une catégorie se masque (brouillon).
  - Sections : ordre de l'accueil, présentation avec photo, travaux (choix
    des photos), avis de clients, textes du contact, pied de page.
  - `**gras**` est rendu dans les textes longs.
  - Formules : Découverte = 2 catégories et mention « Site créé avec
    Holypixx » imposée ; Essentiel et au-delà = catégories illimitées (16)
    et mention retirable ; Pro = en plus l'adresse du studio.
  - Le document est enregistré dans `portfolios.site` (JSON), relu par
    `worker/src/minisite.js` (longueurs, couleurs, polices connues, photos
    existantes, adresses uniques et non réservées). Vide : la mise en page
    par défaut reprend l'accroche, la ville et la présentation.
  - L'aperçu est `portfolio.html?preview=1` sur le site principal, rempli par
    `postMessage` (origines de l'espace photographe seulement) ; ses photos
    passent par `/api/portfolio/_preview/photo/…?t=` (jeton signé, 12 h).
- **Présentation** : adresse (mêmes règles qu'un sous-domaine, unique sur la
  plateforme), accroche, ville, à propos, prestations (une par ligne),
  téléphone, Instagram et site web (facultatifs), formulaire de contact
  activable, publication (impossible sans photo ; retirer la dernière photo
  dépublie).
- **Messages reçus** : chaque message du formulaire est envoyé par e-mail
  (répondre à l'e-mail répond au visiteur) et gardé ici un an. Un champ
  piège écarte les robots ; 3 messages par heure au plus depuis une même
  adresse, 50 par jour au plus par photographe.

La page publique (`web/portfolio.html`) : couverture plein écran (ou
diaporama), cartes des catégories, travaux en mosaïque, visionneuse
(flèches, Échap, glisser au doigt), à propos, avis, réservation, bons
cadeaux, contact, dans l'ordre choisi ; menu repliable sur téléphone. Le portfolio, ses photos et ses messages figurent dans
l'export RGPD et disparaissent avec le compte.

#### Formule offerte

Pour offrir une formule (une proche qui teste tout, par exemple) : la poser
à la main en base, sans passer par Stripe —
`UPDATE photographers SET plan = 'studio', plan_status = 'active' WHERE email = '…'`.
Une formule payante active **sans abonnement Stripe** est une formule
offerte (`isComped`, `subscription.js`) : elle ouvre toutes les
fonctionnalités de la formule, ne compte jamais dans le revenu mensuel ni
dans les « abonnés payants » de l'onglet Admin (badge « Offerte », filtre
Gratuits), et l'onglet Abonnement du compte l'annonce sans proposer aucun
paiement (le Worker refuse aussi d'en ouvrir un). Les frais de paiement sur
les ventes de ses clients restent ceux de tout le monde.

#### Espace de stockage (onglet Abonnement)

Chaque formule inclut un espace : **5 Go** (Découverte), **200 Go**
(Essentiel), **1 To** (Pro) ; la propriétaire n'a pas de limite. L'onglet
Abonnement affiche une jauge (espace utilisé sur l'espace inclus). La mesure
additionne ce que la base connaît déjà, sans relire R2 : fichiers livrés en
HD et fichiers d'impression (tailles exactes), photos du portfolio, et une
estimation de 0,6 Mo de tuiles par photo de galerie (`worker/src/storage.js`).

- **Espace plein** : tout nouvel envoi (photo de galerie, fichier HD,
  fichier d'impression, photo de portfolio) est refusé avec un message
  clair ; rien de ce qui est déjà en ligne n'est retiré.
- **Purge automatique** : les fichiers HD livrés et les fichiers
  d'impression d'une galerie **expirée depuis 90 jours** sont effacés par la
  passe quotidienne (les tuiles, légères, restent : la galerie peut être
  prolongée). Le photographe reçoit un e-mail de rappel **14 jours avant** ;
  prolonger la galerie repousse la purge d'autant. Les fichiers d'impression
  d'une commande payée pas encore partie au labo ne sont jamais effacés.
  La propriétaire peut lancer la passe à la main :
  `POST /api/owner/storage/purge`.

#### Onglet Paramètres

Tout ce qui concerne le compte plutôt qu'une galerie en particulier :

- **Studio** : le nom affiché dans la barre du tableau de bord et sur le
  filigrane des photos.
- **Votre identité** (prénom, nom) : jamais affichée à vos clients,
  contrairement au nom de studio — facultative, sert uniquement à vous
  identifier sur l'onglet Admin (voir plus bas) si vous êtes la propriétaire
  de la plateforme.
- **Présentation par défaut** : la mise en page (*Grille*, *Mosaïque*,
  *Défilement* ou *Récit* — voir plus haut) et le style proposés à la
  création d'une nouvelle galerie. Une simple valeur de départ, jamais imposée : chaque galerie reste
  modifiable au cas par cas depuis sa propre fiche, comme avant.
- **Coordonnées fiscales** : raison sociale, adresse et n° de TVA à faire
  figurer sur les factures émises pour vos clients (voir l'onglet
  Facturation).
- **Adresse e-mail** : redemande le mot de passe actuel, et ne prend jamais
  effet immédiatement — un lien de confirmation est envoyé à la *nouvelle*
  adresse (jamais l'ancienne), valable trente minutes, à usage unique.
  Ouvrir ce lien est ce qui applique réellement le changement. Cette
  confirmation par lien, comme pour la réinitialisation de mot de passe,
  empêche qu'un jeton de session volé suffise à lui seul à rediriger
  silencieusement les notifications futures du compte (dont les prochaines
  réinitialisations de mot de passe) vers une adresse contrôlée par un
  attaquant.
- **Mot de passe** : changement directement depuis le tableau de bord,
  sans passer par « Mot de passe oublié ? ». Redemande lui aussi le mot de
  passe actuel — un jeton de session volé ne doit jamais, à lui seul,
  suffire à changer le mot de passe du compte.

#### Onglet Admin (réservé à la propriétaire de la plateforme)

Invisible pour tout le monde sauf un seul compte, celui dont l'adresse
e-mail correspond à `OWNER_EMAIL` (variable du Worker, voir
`wrangler.toml` — jamais un secret puisqu'elle ne fait que désigner QUEL
compte a ce droit, jamais l'accorder par elle-même). Chaque route
`/api/owner/*` revérifie elle-même, côté serveur, que l'appelant correspond
bien à cette adresse — `isOwner` dans le profil renvoyé au client n'est
qu'un indicateur d'affichage pour savoir s'il faut montrer l'onglet, jamais
une autorisation en soi. Un compte ordinaire qui devinerait ces URL se
verrait toujours refuser l'accès (403).

Vue d'ensemble de **toute la plateforme**, tous comptes et galeries
confondus — à ne pas confondre avec les compteurs de l'onglet Galeries, qui
restent propres à chaque photographe :

- **Compteurs plateforme** : nombre de photographes inscrits, de galeries
  créées, de photos envoyées, de ventes effectuées et leur montant total,
  suppléments en ordre et en attente — même calcul que les compteurs par
  compte, simplement sans filtrer par photographe.
- **Inscriptions par mois** : un simple décompte des nouveaux comptes,
  douze derniers mois, pour voir la croissance d'un coup d'œil.
- **Comptes photographes** : en tête, abonnés payants, essais en cours,
  revenu mensuel récurrent (annuels ramenés au mois, prix Fondateurs la
  1re année), places Fondateurs prises et comptes à surveiller (paiement en
  retard, résiliation programmée, pas de connexion depuis 30 jours). Puis
  la liste complète, filtrable (payants, essai, gratuits, à surveiller) et
  cherchable : studio, nom, e-mail, date d'inscription ; formule, statut,
  mensuel ou annuel, Fondateur ; début de l'abonnement et prochaine
  échéance (fin d'essai, renouvellement ou fin programmée) ; revenu ;
  galeries, photos et dernière connexion ; stockage utilisé sur le quota ;
  ventes encaissées ; statut Stripe Connect et lien vers la fiche client
  Stripe. Jamais les mots de passe, bien sûr, ni rien que vous n'ayez pas
  déjà le droit de voir sur votre propre compte.
- **Trafic du site et sources de visiteurs** : ce Worker ne suit pas le
  trafic du site marketing (ce n'est pas son rôle) — l'onglet explique
  comment brancher **Cloudflare Web Analytics**, gratuit et déjà disponible
  puisque le site est hébergé chez Cloudflare, plutôt que d'inventer un
  système de suivi maison qui referait moins bien ce qui existe déjà. Le
  référencement (mots-clés, position sur Google…) suit la même logique avec
  **Google Search Console**, à connecter séparément avec votre propre
  compte Google.

Ce serveur n'écoute que sur `127.0.0.1` : il n'est joignable que depuis votre
propre machine, jamais depuis le réseau.

### Ligne de commande (pour scripter, ou traiter un gros lot)

```bash
node prepare.mjs \
  --slug dupont-mai --title "Séance famille Dupont" \
  --client "Famille Dupont" --password "un-mot-de-passe-solide" \
  --expires 2026-12-31 \
  ~/photos/dupont/*.jpg
```

Le client reçoit `https://votre-site.com/galerie.html?g=dupont-mai` et le mot de
passe. Un fichier `galerie-dupont-mai.json` est écrit en local : c'est le
registre des empreintes, à garder.

### Vérifier avant d'envoyer

```bash
node prepare.mjs --slug essai --client "Famille Dupont" --dry-run ~/photos/*.jpg
node preview-server.mjs --slug essai
# → http://localhost:8787/galerie.html?g=essai  (mot de passe : apercu)
```

Réglez `--opacity` (0,06 à 0,20) jusqu'à trouver votre équilibre entre discrétion
et protection. C'est le seul arbitrage esthétique du projet.

### Retrouver l'origine d'une fuite

En ligne de commande :

```bash
node detect.mjs capture-trouvee-sur-instagram.jpg
```

```
── capture-trouvee-sur-instagram.jpg
   ORIGINE IDENTIFIÉE
   galerie   : Séance famille Dupont (dupont-mai)
   client    : Famille Dupont
   photo     : pho_5FFKZm-mXjzI (n° 1)
   fiabilité : signal/bruit 5.63, 32/32 bits concordants
```

Ou directement depuis l'interface web : bouton **« 🔍 Vérifier une photo »**
dans la barre du tableau de bord (pas besoin de savoir à l'avance de quelle
galerie l'image pourrait venir). Le fichier est analysé localement par
`admin-server.mjs` — comparé aux empreintes de vos propres galeries
uniquement, jamais envoyé ni conservé au-delà de cette vérification.

### Consulter le journal d'accès

```bash
TOKEN=$(curl -s -X POST "$GALERIE_API/api/auth/login" \
  -H "content-type: application/json" \
  -d "{\"email\":\"$GALERIE_EMAIL\",\"password\":\"$GALERIE_PASSWORD\"}" | jq -r .token)

curl -H "Authorization: Bearer $TOKEN" \
  "$GALERIE_API/api/admin/galleries/dupont-mai/log"
```

Connexions, tentatives ratées, photos ouvertes, captures suspectées — avec,
quand une photo était ouverte en plein écran au moment de la capture, sa
référence (« Photo n° 7 »). Les adresses IP ne sont jamais stockées en
clair, seulement une empreinte salée. La même chose est visible directement
sur la fiche de la galerie dans l'interface web.

### Alerte e-mail sur capture d'écran

Quand un client déclenche un signal de capture, le Worker envoie un e-mail
au photographe via [Resend](https://resend.com), avec le titre de la
galerie et la référence de la photo affichée à ce moment. Trois signaux
déclenchent cet e-mail :

- la touche « Impr. écran » sous Windows ;
- `Cmd+Maj+3/4/5` sous macOS — sauf que ce raccourci est intercepté par le
  système *avant* d'atteindre le navigateur (comme `Cmd+Espace`) : le
  navigateur ne le voit jamais passer comme un raccourci clavier ;
- c'est pourquoi, sur macOS, le vrai signal utilisé est indirect : une
  **absence très brève** (moins de 1,5 s) de la fenêtre ou de l'onglet —
  l'éclair d'une capture ressemble à ça, un vrai changement d'application
  dure plus longtemps. Un changement de fenêtre plus long, lui, ne
  déclenche jamais l'e-mail (juste une trace dans le journal) : ce serait
  trop de faux positifs pour un simple coup d'œil à un autre onglet.

Pas plus d'un e-mail toutes les deux minutes par galerie, pour éviter une
rafale si plusieurs signaux se déclenchent d'affilée.

C'est entièrement optionnel : sans les secrets ci-dessous, tout continue de
fonctionner normalement, la capture reste simplement consignée dans le
journal sans e-mail.

```bash
cd worker
npx wrangler secret put RESEND_API_KEY   # clé API Resend
npx wrangler secret put RESEND_FROM      # adresse d'expédition vérifiée sur Resend, ex. "Holypixx <alertes@votredomaine.com>"
```

`ADMIN_URL` (dans `wrangler.toml`, pas un secret) est l'adresse de
l'interface d'administration, insérée en lien dans l'e-mail.

### Réservation en ligne (séances et mini-séances)

Onglet **Réservations** du tableau de bord (formules Pro et Studio) :

1. **Formules de séance** : nom, durée, prix, acompte payé en ligne (0 =
   sans acompte), lieu, description. Une formule se retire du mini-site
   sans être supprimée (case « Proposée »). Au lieu d'un prix unique, une
   formule peut proposer **plusieurs tarifs selon le nombre de photos**
   (jusqu'à 6 : « 5 photos 90 € · 10 photos 120 € », nom facultatif) : le
   client choisit le sien en réservant, la réservation garde le nombre de
   photos et le prix, repris dans les e-mails et le tableau de bord.
   L'acompte vaut pour tous les tarifs et ne dépasse pas le moins cher.
   Chaque formule peut aussi porter une **image d'illustration** (réduite
   à 1600 px en WebP par le serveur d'administration, stockée dans R2 sous
   `booking/{photographe}/{image}.webp`, servie publiquement tant qu'une
   formule proposée l'utilise), un texte **« Compris dans votre forfait »**
   (une ligne par élément, affiché en liste sur le mini-site) et un
   **conseil vestimentaire** (affiché avant la réservation, sur l'écran de
   confirmation, dans l'e-mail de confirmation et dans le rappel de la
   veille ; la réservation en garde une copie).
   **Prestations enregistrées** : la case « Sauvegarder le réglage de cette
   prestation » (cochée par défaut) garde tous les réglages de la formule,
   image comprise, dans `booking_templates` (un par nom, mis à jour s'il
   existe déjà ; 40 au plus). Le menu « Type de séance » les propose pour
   recréer une formule pré-remplie, même après la suppression de la formule
   d'origine ; « Créer une nouvelle prestation » ouvre un formulaire vide.
   Une image que plus aucune formule ni prestation n'utilise est effacée ;
   celles envoyées sans être enregistrées le sont au bout d'un jour.
2. **Créneaux** : des horaires précis (« 10:00, 14:30 ») ou une série pour
   les mini-séances (« de 10 h à 16 h toutes les 20 min »), à l'heure de
   Bruxelles. Un créneau réservé ne peut pas être supprimé.
3. Le client réserve depuis la section **Réserver** du portfolio publié
   (qui devient l'appel principal de la couverture). Avec acompte, il paie
   par Stripe sur le compte du photographe (frais de paiement habituels) ;
   le créneau est bloqué 32 minutes le temps du paiement, puis confirmé par
   le webhook `checkout.session.completed` (ou au retour du client). Un
   même créneau ne peut jamais être réservé deux fois (index unique).
4. E-mails : confirmation au client et au photographe, chacun avec
   l'invitation `.ics` pour son agenda ; rappel au client la veille
   (déclencheur planifié) ; e-mail d'annulation si le photographe annule.
   L'acompte d'une séance annulée se rembourse depuis Stripe.

Une formule avec acompte n'apparaît sur le mini-site qu'une fois le
paiement en ligne actif (onglet Facturation). Sans portfolio publié, rien
n'est proposé.

**Mise en service sur une base existante** : les trois tables
(`booking_offers`, `booking_slots`, `bookings`) sont à la fin de
`worker/schema.sql`, et seules dans une migration à part (sans effet si
elle a déjà été appliquée) :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-reservations.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-reservations-tarifs.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-reservations-prestations.sql
npm run deploy
```

### Bons cadeaux (mini-site)

Le photographe (formule Pro, comme la réservation) ouvre la vente dans
l'onglet **Bons cadeaux** : valeur minimum, validité (3 à 36 mois),
conditions courtes imprimées sur le bon. Sur son mini-site, une section
« Offrir une séance » (`#offrir`) propose ses formules actives avec leurs
forfaits, ou un montant libre : le client choisit, ajuste la valeur (au
moins le minimum), remplit « de la part de », « pour », un petit mot, son
e-mail (et, s'il veut, celui de la personne gâtée), puis paie par Stripe,
en charge de destination vers le photographe, aux frais des acomptes
(`worker/src/giftcards.js`, webhook `metadata.kind = "giftcard"`, ou
relecture de la session au retour).

Le bon recopie la séance offerte (titre, description, durée, forfait,
compris, image) et porte un code de 8 caractères sans 0/O ni 1/I. Il part
aussitôt en PDF (A5 paysage, `pdf-lib`, QR code dessiné à partir de
`qrcode`) à l'acheteur, au bénéficiaire éventuel, et le photographe est
prévenu. Le QR code mène à la page privée du bon
(`web/bon-cadeau.html`, jamais indexée) : sur l'adresse du studio quand il
en a une (`julie.holypixx.com/bon-cadeau?c=…`), sinon sur
`www.holypixx.com/bon-cadeau` ; l'adresse imprimée se tape aussi à la main,
le code se saisit sur la page. Elle montre pour qui, de la part de qui, le
petit mot, la séance (durée, photos, valeur, compris, image), la validité,
comment réserver (contact du studio, lien vers son mini-site), le QR code
et le PDF. Codes erronés limités (12 par quart d'heure et par IP) ; sous
l'adresse d'un studio, seuls ses propres bons existent.

Côté photographe : bons à utiliser et montant en circulation, « Utilisé »
à la séance (annulable), « Annuler » (le remboursement d'un paiement en
ligne se fait depuis Stripe), PDF et page de chaque bon, et bon émis à la
main (vendu au studio, offert) : valable de suite, sans frais, envoyé par
e-mail si une adresse est donnée. Achats jamais payés effacés après deux
jours.

**Bon ouvert, séance réservée avec le bon.** L'acheteur et le bénéficiaire
ont leur fiche client dès la vente (le bon y figure, avec son suivi). La
page du bon compte les ouvertures (`first_opened_at`, `open_count`) ;
l'aperçu du photographe (`?apercu=1`) et le lien de l'e-mail de l'acheteur
(`?de=acheteur`) ne comptent pas. À la première ouverture d'un bon encore
à utiliser, le photographe reçoit un e-mail dans sa langue, et le Planning
affiche « Bon cadeau ouvert : séance à réserver » (aussi « bientôt
expiré » un mois avant la fin d'un bon jamais réservé). La page du bon
propose « Réserver ma séance » : la page de réservation (ou la section du
mini-site) avec `?cadeau=CODE` (`?bon=` sert au retour d'un achat). Seule
la séance du bon est proposée, son forfait est imposé, nom et e-mail sont
préremplis, et la séance est confirmée sans acompte (`bookings.gift_card_id`,
`gift_cards.booking_id`, un seul lien actif par bon). Le photographe peut
aussi noter la date convenue (« Réserver une date » dans Bons cadeaux,
`POST /api/admin/giftcards/:id/book`) : un créneau privé est ouvert à
cette heure puis réservé, et le client reçoit sa confirmation. Ensuite tout
suit comme une réservation (agenda, rappel la veille, galerie à créer) ;
une séance annulée libère le bon, et la passe quotidienne marque le bon
« Utilisé » une fois la séance passée.

**Valeur affichée ou non.** Réglage « Valeur du bon » : toujours affichée
(par défaut), jamais, ou au choix de l'acheteur (case « Ne pas indiquer le
montant sur le bon » sur le mini-site). Un bon émis à la main a sa case
« Afficher la valeur sur le bon », et « Mise en page » la change sur un bon
déjà émis (`gift_cards.hide_value`). Valeur masquée : absente du PDF (champ
`{value}` vide dans un modèle), de la page du bon (non envoyée), de l'e-mail
du bénéficiaire et des e-mails d'une séance réservée avec le bon ;
l'acheteur la voit dans son e-mail (« n'apparaît pas sur le bon »), le
photographe dans sa liste.

**Modèles de mise en page (éditeur).** Dans Bons cadeaux, « Modèles de
bon » : le photographe crée ses mises en page dans un éditeur
(`tools/admin/gift-editor.js`) à partir de cinq départs (Élégant, Bandeau,
Minimal, Douceur en portrait, page blanche) : page A5 paysage ou portrait,
fond (couleur, image), textes (7 familles de polices libres, graisse,
taille, couleur, alignement, interligne, espacement, majuscules), champs du
bon dans les textes (`{to}`, `{from}`, `{message}`, `{session}`, `{package}`,
`{duration}`, `{value}`, `{code}`, `{validity}`, `{studio}`, `{website}`,
`{email}`, `{phone}`, affichés dans la langue de l'espace : `{pour}`,
`{voor}`…), images et logo (JPEG/PNG préparés par l'espace photographe),
rectangles, cercles, traits, QR code ; glisser, poignées, magnétisme,
annuler/rétablir, clavier. Le modèle est un JSON validé par
`worker/src/giftdesign.js` (table `gift_designs`) ; le premier enregistré
devient le modèle par défaut, utilisé pour les bons vendus en ligne ; à la
main, on choisit le modèle (ou la présentation classique), et « Mise en
page » change celui d'un bon déjà émis (avec renvoi possible). Le modèle
est recopié dans le bon (`gift_cards.design_json`) : le modifier ensuite ne
change pas les bons envoyés. Le PDF (pdf-lib + `@pdf-lib/fontkit`) et la
page du bon (SVG préparé par le Worker) suivent exactement l'éditeur : la
coupure des lignes, la réduction des textes trop longs et la position de
chaque ligne se calculent avec les largeurs des caractères des polices
embarquées (`src/giftfonts.js`, généré par `scripts/build-giftfonts.py`
depuis les polices Google Fonts, licence SIL OFL dans
`assets/giftfonts/OFL.txt`), par le même code des deux côtés (bloc
« CALCUL PARTAGÉ », vérifié identique par `tests/giftdesign.test.mjs`).
Polices servies par `/api/giftfonts/:fichier.ttf`, images des modèles sous
`giftdesign/<photographe>/` dans R2 (effacées avec le compte).

**Mise en service sur une base existante** :

```bash
cd worker
npm install
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-bons-cadeaux.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-bons-reservation.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-bons-modeles.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-bons-valeur.sql
npm run deploy
```

(`npm install` une fois : le Worker utilise désormais `qrcode` et `@pdf-lib/fontkit`.)


### Cagnottes de séance

Un bon cadeau que les proches remplissent à plusieurs (`worker/src/pools.js`,
formule Pro comme les bons cadeaux). Une cagnotte s'ouvre :

- par le photographe, dans l'onglet **Bons cadeaux** (section Cagnottes) ;
- ou par un client sur le mini-site, sous « Offrir une séance » (« Faites-vous
  offrir votre séance à plusieurs ») : l'e-mail de l'organisateur est alors
  obligatoire, 4 ouvertures par heure au plus depuis une même adresse, et le
  photographe est prévenu.

On y indique pour qui, la séance et son forfait (ou une séance au choix), un
objectif (le prix du forfait par défaut, facultatif), une date de fin (30
jours proposés, un an au plus), un mot, et le mode **surprise**.

La page publique (`web/cagnotte.html?t=…`, jamais indexée, sur l'adresse du
studio quand il en a une) montre la séance, la jauge, la date de fin et les
mots des proches. « Participer » : montant libre (10 € au moins, montants
proposés), nom affiché, e-mail pour le reçu, petit mot, montant masquable ;
paiement Stripe vers le compte du photographe, aux frais des bons cadeaux
(webhook `metadata.kind = "giftpool"`, ou relecture au retour). Le
participant reçoit son reçu ; l'organisateur est prévenu de chaque
participation, et une fois quand l'objectif est atteint. Son lien privé
(`&k=…`, reçu par e-mail) affiche le lien à partager et « Clôturer ».

À la clôture (organisateur, photographe, ou passe quotidienne à la date de
fin), le total devient un bon cadeau `source = 'pool'` au nom de la personne
gâtée (séance et forfait recopiés, « de la part de » l'organisateur, mot
suivi des prénoms des participants), envoyé à l'organisateur et à la
personne gâtée, ou à l'organisateur seul en mode surprise. Une participation
confirmée juste après la clôture s'ajoute au bon ; une cagnotte sans
participation se ferme sans bon. Participants, organisateur et personne
gâtée ont leur fiche client.

La personne réserve avec le code du bon, comme pour tout bon cadeau. Sur la
**facture de séance** (brouillon automatique), un bon ou une cagnotte est
déduit en ligne négative (« Cagnotte ABCD-2345 déduit ») et le client règle
le solde ; une séance entièrement couverte n'a pas de facture à préparer.

### Factures libres, échéanciers et relances de paiement

Dans l'onglet **Facturation** (formule Pro, comme les devis et contrats),
le photographe rédige une facture ligne par ligne
(`worker/src/clientinvoices.js`) : description, quantité, prix TTC et taux
de TVA (21, 12, 6 ou 0 % ; 6 % pour une cession de droits d'auteur). Par
taux, le TTC fait foi ; la base et la TVA s'en déduisent. Sans numéro de
TVA (régime de la franchise), tout est à 0 % et la mention de l'article
56bis est imprimée. Paiement en une fois, ou **échéancier** (acompte 30 % +
solde en un clic, ou échéances libres) dont la somme doit faire le total.

Un brouillon se corrige ; émise, la facture prend son numéro dans la même
série que les factures automatiques (`nextInvoiceNumber`), fige les
coordonnées du photographe (avec son **IBAN**, à renseigner dans
Paramètres) et ne se modifie plus : elle s'annule par une **note de
crédit** (numéro suivant, montants négatifs). Le client reçoit un lien
secret (`web/facture.html?t=…`, jamais indexé) : lignes, TVA par taux,
échéancier, PDF (A4, `pdf-lib`), paiement en ligne de l'échéance suivante
(Stripe, charge de destination, webhook `metadata.kind = "invoice"`) et
virement (IBAN, communication « facture n° »). Le photographe peut noter
une échéance reçue à la main (virement, espèces), et l'annuler.

**Facturer** d'un clic depuis un contrat signé, une réservation ou un bon
cadeau : lignes, client et paiements déjà reçus repris (marqués
`carried`, pour n'être comptés qu'une fois dans les ventes).

**Relances** (passe quotidienne `runPaymentReminders`) : chaque échéance
non réglée d'une facture émise est rappelée au client 3 jours avant, le
lendemain, puis une semaine après — une fois par étape, jamais un rappel
« avant l'échéance » une fois celle-ci passée ; coupables facture par
facture. L'acompte d'un contrat signé mais pas réglé est rappelé à 3 puis
8 jours (`contracts.deposit_reminded`).


**Facture de chaque séance réservée.** Toute séance confirmée avec un prix
(réservée en ligne ou ajoutée à la main, depuis le 23 décembre 2026) reçoit
sa facture de base **en brouillon** : prix de la formule (ou lignes du contrat
signé), acompte déjà réglé repris, solde le jour de la séance. Rien ne part
au client et rien n'est compté « à encaisser » tant qu'elle n'est pas émise.
Avant de l'émettre, le photographe la modifie : « + Appliquer une remise »
(en % ou en €, ligne négative ; le solde est recalculé), ligne en plus, autre
échéancier. La carte de la séance (Réservations) suit la facture : « Facturer »,
« Facture à valider · 300 € », puis « Facture n° … · 270 € · reste 180 € ».
« Facturer » rouvre la facture existante (jamais de second brouillon) ; une
séance annulée perd son brouillon. `ensureBookingDrafts` et
`bookingInvoicesOf` (`worker/src/clientinvoices.js`).
### Fiches clients : tags et prospects

Chaque fiche peut porter des **tags** (12 au plus : « mariage », « salon
2027 »…), qui filtrent la liste. Une demande reçue par le formulaire du
portfolio crée un **prospect** : un contact sans séance, contrat signé ni
achat, avec sa demande dans l'historique (filtre « Prospects »). Les bons
cadeaux (acheteur et bénéficiaire) et les factures libres rejoignent aussi
la fiche et son historique ; l'onglet **Ventes** compte désormais les
acomptes de séance et de contrat, les échéances de factures et les bons
cadeaux.

**Mise en service sur une base existante** :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-facturation.sql
npm run deploy
```

### Suppléments réglés en espèces ou par virement

En plus du paiement en ligne (Stripe), le photographe peut laisser ses
clients régler leurs **photos supplémentaires** de la main à la main —
uniquement les suppléments : les tirages restent payés en ligne, puisqu'ils
partent au labo dès le paiement. Disponible dans toutes les formules (rien
ne passe par Stripe).

- **Paramètres → Suppléments : espèces et virement** : deux cases.
  « Espèces » demande l'adresse où passer (et les horaires si besoin) ;
  « Virement » ne demande rien : le numéro de compte est communiqué par le
  photographe lui-même.
- **Galerie du client** : sous le montant dû, « Payer en espèces » et/ou
  « Payer par virement » (après « Régler le supplément » s'il est proposé).
  Un clic enregistre une **demande** (`payments.status = 'awaiting'`,
  `method = 'cash' | 'transfer'`) et affiche la suite : l'adresse pour les
  espèces, ou l'annonce du numéro de compte à venir. Le photographe reçoit
  un e-mail (y répondre écrit directement au client, pratique pour envoyer
  l'IBAN) ; le client reçoit un récapitulatif. Une seule demande en cours
  par galerie : un autre moyen ou une sélection qui change la remplace, un
  paiement par carte confirmé l'efface.
- **Fiche de la galerie** : la demande apparaît « À recevoir en espèces /
  par virement » dans l'historique des paiements, avec **Marquer comme
  reçu** (le supplément passe en réglé, la facture — « Réglé en espèces »
  ou « Réglé par virement bancaire » — part au client, et la vente compte
  dans l'onglet Ventes, sans frais de paiement) ou **Annuler la demande**.
  Tant que rien n'est marqué reçu, le supplément reste dû.

**Mise en service sur une base existante** :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-paiement-hors-ligne.sql
npm run deploy
```

### Suppléments réglés hors galerie (onglet Facturation)

**Facturation → Suppléments en attente de règlement** liste toutes les
galeries où le client doit encore quelque chose (suppléments et options
cochées) : montant, où en est le client (demande de virement ou
d'espèces, carte commencée, sélection validée), date de la dernière
relance. Pour les clients qui paient directement sur le compte du studio,
**Réglé par virement** / **Réglé en espèces** passe tout en réglé et envoie
la facture (`POST /api/admin/galleries/:slug/supplement/settle`, aussi
dans la fiche de la galerie). Un montant qui a changé depuis l'affichage
est refusé (409) ; une page de paiement Stripe encore ouverte est fermée.
**Relancer maintenant** envoie le rappel décrit plus bas.

### Options payantes à cocher

Le studio définit ses options (**Paramètres → Options payantes à
cocher** : nom, description, prix, « à l'unité » si le client choisit une
quantité — idées prêtes : retouche avancée, livraison express, clé USB,
coffret de tirages, diaporama). Dans sa galerie, le client ouvre **Ajouter
des options**, coche, règle la quantité ; c'est ajouté au montant à
régler, avec les suppléments, par le même chemin (carte, espèces,
virement, ou « Réglé par… » côté photographe). Fonctionne aussi sur une
galerie sans forfait.

- Tant qu'une option n'est pas réglée, elle compte au prix actuel du
  catalogue (désactivée ou supprimée : plus due). Au paiement, ce qui est
  payé est figé (`payments.options_json`), puis recopié sur chaque choix
  (`gallery_option_choices`) une fois le paiement confirmé — facture
  détaillée ligne par ligne, page Stripe à plusieurs lignes.
- Fiche de la galerie : options cochées (« À régler » / « Réglée ») et
  case **Proposer vos options payantes dans cette galerie**.

### Relance des suppléments non réglés

Chaque matin (déclencheur planifié), un client qui a validé sa sélection
depuis 3 jours, puis 7 jours, et doit encore des suppléments ou des
options reçoit un rappel aimable : montant, détail, et toutes les façons
de régler proposées par le studio — carte, virement **avec l'IBAN** des
coordonnées fiscales (si le virement est proposé), espèces avec l'adresse.
Une seule fois par étape et par validation (`reminders_sent`, clés
`unpaid_d3_<validation>` / `unpaid_d7_<validation>`), rien au-delà de
14 jours ni si une relance manuelle est partie dans les 2 derniers jours.
Désactivable dans **Paramètres → Relances automatiques**.

**Mise en service sur une base existante** :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-options-relances.sql
npm run deploy
```

### Textes d'accompagnement enregistrés

Dans **Style de la galerie**, sous le titre : la case **Enregistrer ce texte
pour mes prochaines galeries** (avec un nom facultatif, « Noël 2026 »)
garde le texte en cours au moment d'enregistrer. Le menu **Mes textes
enregistrés** apparaît alors dans toutes les galeries : choisir un texte
l'affiche et l'applique aussitôt à la galerie. Le dernier utilisé vient en
premier ; **Retirer du menu** ne touche pas aux galeries qui l'utilisent.
50 textes au maximum par photographe (`intro_texts`, `introtexts.js`).

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-textes-accompagnement.sql
```

### Créneaux privés et réservation pour un client

Onglet **Réservations** : la case **Créneau privé** (horaires précis) ouvre
un créneau absent du mini-site, réservable seulement par son lien secret
(`?creneau=…`). Sur chaque créneau libre, le bouton **lien** le rend privé et
affiche son lien : **Copier le lien**, ou **Envoyer le lien** par e-mail à un
client choisi dans ses fiches. Le client ne voit que ce créneau (même d'une
formule retirée du mini-site), ses coordonnées pré-remplies, et réserve
comme d'habitude (tarif, acompte) ; une fois réservé, le lien ne sert plus.
**Nouveau lien** invalide l'ancien, **Rendre public** remet le créneau sur
le mini-site. Le bouton **+** réserve directement un créneau libre au nom
d'un client, sans acompte en ligne.

La migration passe **avant** `npm run deploy` (le Worker lit les nouvelles
colonnes de `booking_slots`) :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-creneaux-prives.sql
```

### Séance déjà réservée, rendez-vous qui bloquent l'agenda

**+ Séance déjà réservée** (Réservations › Prochaines séances, et Planning)
ajoute une séance réservée ailleurs (téléphone, autre agenda, salon) à
n'importe quelle date et heure, sans créneau ouvert d'avance : le Worker
(`bookDirect`, `POST /api/admin/booking/bookings/direct`) ouvre un créneau
privé pour l'occasion puis le réserve. Durée propre, e-mail facultatif, date
passée acceptée (historique), acompte déjà reçu (noté réglé), confirmation
au client seulement s'il a un e-mail et que la séance est à venir. Sans
e-mail, contrat et infos de séance sont refusés jusqu'à « + Ajouter
l'e-mail » (`POST …/bookings/:id/client`).

Un rendez-vous du Planning avec une heure et une **durée** occupe l'agenda :
`OVERLAP_SQL` et `clashAt` comptent les séances réservées **et** ces
rendez-vous (`planning_items.starts_at`, `duration_min`). Les créneaux qui
les chevauchent ne sont plus proposés en ligne.

La migration passe **avant** `npm run deploy` (le Worker lit les nouvelles
colonnes de `planning_items` dès qu'il calcule les créneaux libres) :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-seance-deja-reservee.sql
```

Test : `node tests/seancereservee.test.mjs` (depuis `tools/`).

### Stand photo (vente sur place)

Pour les ventes sur place (Saint-Nicolas en magasin, marchés, salons) :
`worker/src/stands.js`, onglet « Stand photo » (`#/stand`), page famille
`web/stand.html` (`/stand?t=CODE`, `noindex`). Formules Essentiel, Pro et
Studio (`features.stand`). Les galeries des familles ne comptent pas dans
la limite de galeries actives de la formule.

- Un stand (`stands`) et ses tickets (`stand_tickets`) : un numéro, un code
  de 8 caractères (alphabet sans 0/O/1/I), imprimés avec un QR vers la page
  famille. Planche A4 de 8 tickets : `GET /local/stands/:id/tickets.html`
  (`tools/lib/standtickets.mjs`).
- La famille scanne son ticket et laisse son e-mail (`POST
  /api/stand/:code/register`) : fiche client, accord marketing si coché.
- Import : l'espace photographe lit l'ordre de prise de vue (EXIF) et le QR
  de chaque photo (`tools/admin/vendor/jsQR.js`, Apache 2.0) ; chaque photo
  de ticket ouvre la série suivante. `POST
  /local/stands/:id/tickets/:n/photos` crée au besoin la galerie du ticket
  (`galleries.stand_ticket_id`, mot de passe = code), fait l'épreuve et garde
  le fichier HD (tirages + livraison, relié à la photo).
- Livraison : dans une galerie de stand, le client ne télécharge que les
  fichiers des photos qu'il a choisies (`clientFiles`, `delivery.js`). Elle
  s'ouvre d'elle-même (`standAutoDeliver`) dès que la sélection est validée
  et que rien ne reste à payer : à la validation, après un paiement en
  ligne, en espèces ou par virement, ou un « payé sur place ».
- Les galeries de stand sont exclues de la liste des galeries.
- Le lien envoyé (`…#acces=CODE`) ouvre la galerie sans retaper le code
  (`gallery.js`).

La migration passe **avant** `npm run deploy` :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-stand-photo.sql
```

Test : `node tests/standphoto.test.mjs` (depuis `tools/`, 32 vérifications).

### Suggestions des photographes

Onglet **Suggestions** (Compte) : un photographe envoie une idée, une
amélioration, une option qui manque ou un souci (type, une phrase, les
détails), et suit ses demandes avec leur statut (Reçue, À l'étude, Prévue,
Faite, Pas pour l'instant) et la réponse. La propriétaire (OWNER_EMAIL) est
prévenue par e-mail ; dans l'onglet **Admin**, la section « Suggestions des
photographes » les liste toutes (filtre par statut, pastille sur l'onglet
pour les nouvelles), où elle change le statut et répond — la réponse part
par e-mail et s'affiche dans l'onglet du photographe (pastille tant qu'elle
n'est pas lue). Table `feedback`, `worker/src/feedback.js`.

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-suggestions.sql
```

### Jarvis, l'assistant personnel du studio

Onglet **Jarvis** (`#/jarvis`, `worker/src/jarvis.js`), inclus dans les
formules Pro et Studio (fonction `assistant` de `subscription.js`) et
toujours ouvert à la fondatrice (`OWNER_EMAIL`). Ailleurs, l'onglet présente
Jarvis et mène à l'abonnement (la route répond `upgrade: true`, et 402 à une
question). La variable `JARVIS_PAUSED = "1"` le coupe à tous les
photographes sauf la fondatrice (coût, incident). Clé : le secret `ANTHROPIC_API_KEY` déjà
utilisé par Lumi. Modèle : `JARVIS_MODEL` (`claude-opus-5-6` par défaut,
qui demande la conservation des données à 30 jours chez Anthropic ; sinon
`claude-opus-5-5`), effort `medium`, repli automatique en cas de refus.

- **Ce qu'il lit**, par les routes de l'espace photographe elles-mêmes
  (même session, mêmes droits) : planning, réservations, clients et fiche
  d'un client, galeries, ventes, factures, contrats, bons cadeaux et
  cagnottes, statistiques ; pour la fondatrice, les chiffres de la
  plateforme, les photographes inscrits et les suggestions.
- **Ce qu'il fait**, toujours après confirmation à l'écran (carte « Je
  propose… », Confirmer / Refuser) : ajouter une tâche ou un rendez-vous au
  planning, terminer une tâche ; pour la fondatrice, changer le statut d'une
  suggestion et y répondre (la photographe reçoit la réponse par e-mail).
  Il n'envoie rien aux clients et ne touche ni aux galeries, ni aux
  factures, ni aux réservations.
- **Boucle** : Messages API avec outils, boucle manuelle (8 tours au plus par
  question). Les lectures s'exécutent aussitôt ; dès qu'un appel est une
  action, la boucle s'arrête et renvoie la conversation au navigateur avec
  l'action à confirmer ; la décision revient avec la conversation, et tous
  les appels du message reçoivent leur résultat dans un seul message.
- **Conversation** : gardée dans le navigateur (`localStorage`) et renvoyée
  entière, jamais réécrite (les blocs de réflexion du modèle sont liés à la
  conversation) ; au-delà de ~450 Ko, « Nouvelle conversation ».
- Briefing du jour et questions rapides d'un clic ; voix de Lumi (micro et
  lecture à voix haute, Workers AI, voix du navigateur en secours) ; 20
  questions par jour par photographe, 150 pour la fondatrice
  (`assistant_usage`, jour `AAAA-MM-JJ#jarvis`). Les outils « plateforme »
  et la réponse aux suggestions ne sont donnés qu'à la fondatrice.
- Tests : `worker/tests/jarvis.test.mjs` (faux Claude, vraie base),
  `tools/tests/jarvis-ui.test.mjs` (écran, réponses simulées).

### Connecteur privé « Little Dream Stats » (appli Jarvis de la fondatrice)

`worker/src/jarvismcp.js`, à l'adresse `POST /mcp/<JARVIS_MCP_TOKEN>` : un
petit serveur MCP (« Streamable HTTP », réponses JSON, sans session) que
l'appli Jarvis personnelle de la fondatrice (un artefact Claude) appelle comme
un connecteur claude.ai. Il lit, **en lecture seule**, les statistiques de la
Page Facebook et du compte Instagram de Little Dream dans l'API Graph de Meta :
`ld_verifier_connexion`, `ld_instagram_compte` (période et période
précédente), `ld_instagram_publications`, `ld_facebook_page`,
`ld_facebook_publications`. Chaque métrique est demandée à part : si Meta en
retire une, elle renvoie son erreur sans bloquer les autres.

Il sert aussi les comptes Instagram de **Holypixx** et **Yuniid** (paramètre
`marque`) : `ig_compte` et `ig_publications` (lecture), puis la publication,
que l'appli ne lance qu'après la confirmation de la fondatrice :
`jarvis_televerser_image` (un JPEG en base64, 1 Mo de base64 au plus, rangé
dans R2 sous `jarvis-media/`, servi par `GET /jarvis-media/<id>.jpg` pour que
Meta le récupère) puis `ig_publier` (une image ou un carrousel de 2 à 10,
seulement des adresses `jarvis-media` du worker ; images effacées de R2 après
publication). Little Dream reste en lecture seule : toute publication pour
elle est refusée. Voix : `jarvis_transcrire` (Whisper) et `jarvis_voix`
(MeloTTS), via Workers AI.

- Secrets : `JARVIS_MCP_TOKEN` (longue chaîne aléatoire, sert d'adresse : sans
  elle, 404) et `META_PAGE_TOKEN` (jeton de Page longue durée, Page reliée au
  compte Instagram professionnel). Variable facultative `META_GRAPH_VERSION`
  (`v25.0` par défaut).
- Pour Holypixx et Yuniid : `META_PAGE_TOKEN_HOLYPIXX` et
  `META_PAGE_TOKEN_YUNIID`, jetons de leur propre Page Facebook reliée à leur
  compte Instagram professionnel, avec en plus la permission
  `instagram_content_publish`. Sans jeton, l'outil répond que la marque n'est
  pas encore branchée.
- Dans claude.ai : connecteur personnalisé nommé exactement « Little Dream
  Stats », adresse `https://galerie-protegee.littledreamphotos-be.workers.dev/mcp/<JARVIS_MCP_TOKEN>`.
- Test : `worker/tests/jarvismcp.test.mjs` (fausse API Graph).

### Récap des nouveautés par e-mail

Chaque photographe inscrit, quelle que soit sa formule, reçoit un e-mail avec
les nouveautés publiées depuis le dernier envoi (type, titre, texte, bouton
« Essayer », suggestion créditée), dans la langue de son espace, puis un grand
encart « Une idée ? On la réalise. » qui renvoie vers l'onglet Nouveautés &
suggestions. Rythme réglé dans l'onglet **Admin** › « Récap des nouveautés par
e-mail » : toutes les semaines (par défaut), tous les 3 jours ou désactivé ;
rien ne part sans nouveauté, sauf si la case « Envoyer aussi sans nouveauté »
est cochée. La même section donne un aperçu (FR/EN/NL), un e-mail de test et
« Envoyer maintenant à tous », sur la période choisie (depuis le dernier récap, 1 à 4 semaines ou depuis une date ; 15 nouveautés au plus dans l'e-mail, puis « Et N autres »). Passe quotidienne de 8 h UTC ; envoi groupé
(Resend, 100 par appel) avec en-tête de désinscription en un clic. Chacun
peut se désinscrire (lien de l'e-mail, ou Paramètres › « Nouveautés Holypixx
par e-mail »). `worker/src/digest.js`, table `platform_settings`, colonnes
`photographers.digest_opt_out` et `digest_sent_at`.

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-12-recap-nouveautes.sql
```

### Espace photographe sur l'écran d'accueil

L'espace photographe s'installe comme une appli (`tools/admin/manifest.webmanifest`,
icônes, `sw.js` avec une page « hors connexion », rien d'autre en cache) :
une icône Holypixx sur l'écran d'accueil, ouverture en plein écran. Le bouton
**Installer l'appli** (barre latérale) ouvre l'invitation d'Android, Chrome
ou Edge ; sur iPhone et iPad, il explique les trois gestes de Safari.

### Agenda de réservation et créneaux par période

Vos clients voient un **agenda mensuel** (mini-site et page de réservation) :
les jours libres sont cliquables, un point par créneau ; un clic sur une date
montre ses horaires, séance par séance. Avec plusieurs formules, l'agenda les
montre toutes ; cliquer sur une formule le filtre.

Onglet **Réservations**, section **Créneaux** : 1. une ou plusieurs séances,
2. une date ou une période (« Au », six mois au plus ; « Période rapide » :
1, 2, 3 ou 6 mois) avec les jours de la semaine voulus, 3. des horaires
précis ou une plage découpée ; un aperçu annonce le nombre de créneaux avant
de les ouvrir (1 500 au plus d'un coup). Les clients réservent jusqu'à un an
à l'avance. Le **Planning** résume les disponibilités en ligne : créneaux
libres et publics, du premier au dernier, mois par mois sur six mois (un mois
vide avant le dernier créneau est signalé), avec « Ouvrir des
disponibilités » qui mène au formulaire.
« Ouvrir des créneaux » sur une formule prépare le formulaire pour elle. Un
même horaire peut être ouvert pour plusieurs séances : dès que l'une est
réservée, les créneaux qui la chevauchent (toutes formules) disparaissent de
l'agenda et s'affichent « pris » côté photographe. Les créneaux sont rangés
par mois ; « Retirer les créneaux libres » vide une journée.

### Page de réservation seule (sans mini-site)

Onglet **Réservations**, section **Où vos clients réservent** : la case
**Page de réservation** ouvre une page qui ne montre que l'agenda du studio
(`reserver.html?s=<identifiant>`, ou `<studio>.holypixx.com/reserver` avec
la formule Pro) — pour le photographe qui a déjà son propre site. La case
**Mini-site** affiche (ou retire) la section « Réserver » du mini-site
publié ; les deux peuvent être ouvertes en même temps. Une fois la page
ouverte : son lien et son QR code, un **bouton** à coller sur son site, et
l'**agenda intégré** (`reserver-integre.js` : un bloc
`data-holypixx-reservation` dont le cadre prend la hauteur de son contenu ;
`data-langue="en"` ou `"nl"` pour la langue ; le paiement de l'acompte
s'ouvre en pleine page). Pour les éditeurs qui refusent les scripts : un
code **sans script** (`<iframe>` de 900 px vers `reserver.html?s=…&integre=1`)
et l'adresse seule (blocs « Intégrer un site » de Wix, Google Sites…). Une
liste « Langue de l'agenda sur votre site » règle la langue de tous les
codes, et « Où coller le code sur votre site ? » donne la marche à suivre
pour WordPress, Wix, Squarespace, Webflow, Jimdo, Shopify et Google Sites. Un studio sans mini-site
reçoit une ligne `portfolios` non publiée pour son identifiant. Le parcours
de réservation est partagé par le mini-site et la page
(`web/booking-flow.js`) ; les liens des créneaux privés et des relances
mènent à la page quand elle est ouverte.

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-11-page-reservation.sql
```

### Devis et contrats signés en ligne

Onglet **Devis & contrats** (formules Pro et Studio) :

1. **Nouveau devis** : client, e-mail, titre, date prévue, prestations
   (montants TTC, total calculé), acompte à la signature, date de
   validité, conditions. Les conditions par défaut du studio pré-remplissent
   chaque devis (modèle Holypixx modifiable, à adapter : ce n'est pas un
   conseil juridique).
2. **Envoi** : le client reçoit un lien secret (`contrat.html?t=…`) ; il
   lit le devis, coche l'acceptation et tape son nom : c'est une signature
   électronique simple, enregistrée avec la date, l'empreinte SHA-256 du
   document signé, une trace chiffrée de connexion et le navigateur.
   Il peut aussi refuser, avec un mot pour le photographe.
3. **Acompte** : s'il y en a un et que le paiement en ligne est actif, le
   client est envoyé vers Stripe (compte du photographe, frais de paiement
   habituels). La signature est acquise même si le paiement échoue : le
   client règle l'acompte plus tard depuis le même lien. Confirmation par
   le webhook `checkout.session.completed` (`metadata.kind = "contract"`)
   ou au retour du client.
4. **PDF signé** envoyé aux deux parties et rangé dans R2
   (`contracts/{id}.pdf`), téléchargeable depuis l'admin et par le client.

Un devis envoyé puis modifié repasse en brouillon : il faut le renvoyer.
Un contrat signé ne se modifie plus.

**Mise en service sur une base existante** :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-contrats.sql
npm run deploy
```

### Galerie en anglais pour le client

`worker/src/i18n.js`. Chaque galerie a sa langue (`galleries.language`,
`fr` par défaut) : menu « Langue pour votre client » à la création, et
bascule Français / English dans la section Style de la galerie. En anglais :
l'écran de mot de passe (avant même la connexion), toute la page de la
galerie et la visionneuse, les messages d'erreur, la boutique (formats du
catalogue en pouces et centimètres, pays traduits, page de paiement Stripe
en anglais), la facture PDF (intitulés anglais, mention légale de franchise
gardée en français et traduite) et tous les e-mails que reçoit le client
(relances, livraison, promotion, panier, commande et expédition de
tirages). Un libellé de format que le photographe a réécrit lui-même, son
texte d'accompagnement et les e-mails qu'il reçoit restent tels quels. Les
prix restent en euros. Migration :
`worker/migrations/2026-10-langue-international.sql`.

### Page d'accueil en anglais et liste d'attente

`web/en/index.html` (servie sur `/en/`, liée à la page française par
`hreflang` et un bouton FR / EN) : la même vitrine en anglais, sans le
chapitre scolaire. Ses boutons mènent à l'inscription en anglais
(`#/inscription?lang=en`) ; la **liste d'attente** qui reste en bas de page
sert aux photographes qui attendent la réservation et les contrats en
anglais (voir ci-dessous). Le formulaire
envoie e-mail, pays et spécialité à `POST /api/public/waitlist`
(`worker/src/waitlist.js`) : même réponse qu'une adresse soit nouvelle ou
déjà inscrite, champ piège contre les robots. L'onglet **Admin** de la
propriétaire affiche l'effectif, la répartition par pays et par spécialité,
et permet de retirer une adresse sur demande. Migration :
`worker/migrations/2026-10-liste-attente.sql`.

### Planning du photographe

`worker/src/planning.js`, onglet **Planning** (juste sous Galeries) : tout ce
qui a une date ou une action à faire, au même endroit. Rien n'est recopié :
tout est relu depuis les tables d'origine à chaque affichage.

- **Agenda** (quatre mois devant, groupé par jour, filtres Séances /
  Rappels / Mes rendez-vous) : séances réservées et confirmées (heure, durée,
  lieu, acompte, appeler, fiche client) ; séances sous contrat datées
  (signées, ou devis envoyé « pas encore signé ») ; dates à retenir des clients
  (anniversaires, étapes d'un bébé…), un clic mène à la **fiche du client** ;
  temps forts du studio ; rendez-vous ajoutés à la main.
- **À faire** : sélection reçue à retoucher (faite d'elle-même quand la
  livraison HD est ouverte) ; séance passée du dernier mois sans galerie
  créée depuis pour ce client, réservée ou sous contrat signé (« Nouvelle
  galerie » s'ouvre pré-remplie) ;
  client à recontacter dès le jour du rappel d'une date ; tâches perso
  (date, heure, client facultatifs). Une case à cocher pour chacune ; la
  pastille de l'onglet compte ce qui reste.
- Pas dedans, à dessein : les expirations de galerie ; les contrats d'avant
  le sélecteur de date, qui n'ont qu'un texte libre.
- **Date de séance des contrats** : sélecteur de jour et d'heure
  (`contracts.session_day`, `session_time`) ; le contrat l'écrit en toutes
  lettres (« samedi 14 novembre 2026 à 10 h », `sessionDateText`). Un ancien
  contrat garde son texte jusqu'à ce qu'un jour soit choisi. Migration :
  `worker/migrations/2026-10-contrat-date.sql`.

Tables : `planning_items` (tâches perso), `planning_done` (tâches
calculées faites). Test : `tools/tests/planning.test.mjs`. Migration :
`worker/migrations/2026-10-planning.sql`.

### Droit à l'image : autorisation de diffusion

`worker/src/imageconsent.js`. Le client autorise (ou non) le studio à utiliser
des photos de sa séance pour présenter son travail, **usage par usage** :
réseaux sociaux, site web et portfolio, supports imprimés (salons,
expositions, cartes), concours et publications, publicité payante (annonces
sponsorisées), presse et médias. Trois portes :

- **Signature du contrat** (`contrat.html`) : bloc « Droit à l'image
  (facultatif) », rien de coché par défaut ; un usage coché fait apparaître
  la mention « enfants » (accord donné en tant que parent, avec l'accord de
  l'autre parent), obligatoire pour accorder. Le choix est figé sur le
  contrat (`contracts.image_consent`) et écrit dans son PDF signé.
- **Galerie** (`gallery.js`) : « Partager vos photos ? » ; une ligne
  discrète avant la validation, la question ouverte après ; « Enregistrer
  mon choix » ou « Je préfère ne rien partager », modifiable à tout moment.
  Réglage Paramètres › Droit à l'image (`photographers.consent_in_gallery`,
  activé par défaut).
- **Studio** : fiche client › « Noter un accord papier ou un retrait »
  (origine obligatoire pour un accord).

Chaque décision est une ligne `image_consents` (usages, mention enfants,
**texte exact montré au client**, langue, source, date, empreinte d'IP) :
la plus récente fait foi, l'historique sert de preuve (« Preuves » sur la
fiche client). Badge « 📷 Diffusion OK » sur la carte de la galerie, ligne
sur sa fiche. Paramètres › Droit à l'image › « Ce que dit la loi » : RGPD
(art. 6, 7), Belgique (CDE art. XI.174, loi du 30 juillet 2018), France
(C. civ. art. 9 et 372-1, C. pén. art. 226-1, loi n° 2024-120). Conditions
par défaut, article 7 « Droit à l'image » réécrit en conséquence.

Migration : `worker/migrations/2026-12-droit-image.sql`. Test :
`tools/tests/droitimage.test.mjs`.

### Parcours d'une séance réservée : contrat, infos, catalogue, galerie

Du moment où un client réserve (mini-site, page de réservation, agenda
intégré à son site, ou réservation faite par le studio) jusqu'à la
livraison :

1. **Fiche client** créée à la réservation ; le créneau est bloqué (et les
   créneaux qui le chevauchent).
2. **Planning** : la case de la séance dit où en est la préparation
   (`sessionFlow` : contrat à envoyer / envoyé / signé, acompte réglé /
   attendu / sans acompte, infos envoyées, catalogue et choix reçus), avec
   « Suivi ». Tâche `bkp:` « Nouvelle réservation : contrat et infos à
   envoyer » tant que l'un des deux manque ; ses boutons ouvrent la bonne
   fenêtre dans Réservations, sur la carte de la séance.
3. **Contrat** : la fenêtre d'envoi montre le **texte du contrat**
   (modèle de la formule, sinon conditions par défaut), modifiable pour ce
   client avant l'envoi (`body.terms` de `createContractForBooking`). Le
   client signe en ligne, règle l'acompte s'il y en a un (0 = aucun) ; la
   carte et le Planning passent à « Contrat signé », PDF signé à télécharger.
4. **Infos de séance** : liste « à prévoir » + **catalogues** joints
   (`worker/src/catalogs.js`). Le studio prépare ses catalogues dans
   Réservations › Catalogues (robes de grossesse, accessoires nouveau-né,
   décors, fonds…) : nom, mot d'introduction, articles avec photo (plusieurs
   photos d'un coup : un article par photo, nommé d'après le fichier), nom et
   note. Une formule propose d'office ses catalogues (`booking_offers.catalog_ids`).
   L'e-mail au client porte un bouton vers `catalogue.html?t=…` (lien
   secret, `bookings.catalog_token`) : il touche ce qui lui plaît, ajoute un
   mot et envoie ; il peut modifier jusqu'à la séance. Le studio reçoit un
   e-mail (`sendCatalogPicks`, langue de son espace) et voit les choix sur
   la carte de la séance et dans le Planning.
5. **Galerie créée d'office** (`worker/src/sessiongallery.js`, passe
   `*/30 7-18`) : une demi-heure après la fin de la séance, la galerie
   « Formule — Client » est créée (client, e-mail, langue, photos comprises
   du tarif ; mot de passe provisoire, « Envoyer au client » en crée un
   nouveau) et rattachée à la réservation ; une galerie déjà créée à la main
   pour ce client depuis la séance est rattachée à la place. Quota atteint :
   rien n'est créé (la tâche « créer la galerie » reste). Réglage dans
   Réservations › Prochaines séances (`photographers.auto_session_gallery`,
   désactivé par défaut : le photographe l'active). Tâche `gla:` « Galerie prête : personnalisez-la et
   ajoutez les photos », faite d'elle-même à la première photo.
6. Puis, comme avant : sélection reçue (tâche), envoi de la galerie,
   livraison HD, téléchargements suivis.

Migration : `worker/migrations/2026-12-catalogues-seances.sql`. Tests :
`tools/tests/parcours.test.mjs` (navigateur, de bout en bout),
`worker/tests/parcours.test.mjs` (e-mails, préparation, nom de galerie).

### Galerie de démonstration à l'inscription

`tools/lib/demo.mjs`. Juste après l'inscription, l'espace photographe crée
une galerie « Séance famille Martin (démo) » et l'ouvre en premier écran.

- **Photos** : 11 photos libres de droits (Unsplash, `tools/demo/*.json`),
  traitées comme de vraies photos (tuiles, filigrane « studio · Famille
  Martin », empreinte invisible), en arrière-plan : la fiche suit leur
  arrivée sur une ligne de progression et ne se recharge qu'une fois, sans
  jamais interrompre une saisie.
- **Cliente simulée** : une fois les photos prêtes, elle ouvre la galerie
  par l'API publique, comme un vrai client, et fait sa sélection : 7 coups
  de cœur pour un forfait de 5 (2 suppléments à 15 €), 3 codes couleur, un
  commentaire. Ce sont de vraies lignes du journal d'accès.
- **Guide** en tête de fiche : lien et mot de passe pour l'ouvrir comme un
  client (`galleries.demo_password`, gardé en clair pour la seule démo et
  effacé dès qu'un nouveau mot de passe est généré), essai de capture
  d'écran (l'alerte e-mail part vraiment), lecture de la sélection,
  changement de style ; « Créer ma première vraie galerie » et « Supprimer
  la démo ».
- **Règles** (`galleries.demo`) : une seule à la fois par compte, hors quota
  de galeries actives, exclue du bandeau de chiffres du photographe et des
  statistiques de l'onglet Admin. Sans galerie, l'écran vide propose d'en
  revoir une (`POST /local/demo`). Si `tools/demo/` manque, pas de démo,
  et l'inscription n'est jamais bloquée.

Test : `tools/tests/demo.test.mjs`. Migration :
`worker/migrations/2026-10-galerie-demo.sql`.

### Statistiques des séances

Onglet « Statistiques » (`worker/src/insights.js`, `GET /api/admin/insights?period=3m|6m|12m|year|all`) :
séances de la période (galeries client créées, démo et photo de groupe à
part), photos choisies et livrées, séances avec suppléments, panier moyen,
encaissé par séance ; points à retenir (type le plus demandé, le moins
pratiqué, meilleur panier, le plus de suppléments, forfait le plus
fréquent) ; séances par type, forfaits (10, 15, 20 photos…), réservations
en ligne par prestation.

- **Type de séance** (`galleries.session_type`) : grossesse, naissance,
  bébé, smash cake, enfant, famille, couple, mariage, baptême, portrait,
  mini-séance, événement, autre. Choisi à la création ou sur la fiche de la
  galerie ; à défaut, deviné d'après le titre (« Naissance de Léo ») et
  proposé dans « Séances à classer », à valider d'un clic.
- **Argent** : paiements réglés uniquement (suppléments et tirages), comme
  l'onglet Ventes et les factures.

Tests : `worker/tests/insights.test.mjs`, `tools/tests/insights.test.mjs`.
Migration : `worker/migrations/2026-10-type-seance.sql`.

### Aperçu client et filtres de la galerie

- **Aperçu client** : bouton « Aperçu client ↗ » sur la fiche d'une galerie.
  Clé de 10 minutes (`POST /api/admin/galleries/:slug/preview`) ajoutée au
  lien du client après le `#`, retirée de l'adresse à l'ouverture. La
  session d'aperçu (`pv` dans le jeton) n'écrit rien : pas de ligne au
  journal, sélection, couleurs, commentaires, validation, panier, paiements
  et téléchargements refusés par le Worker ; dans la page, cœurs, couleurs
  et filtres fonctionnent (réponses simulées), sous un bandeau « Aperçu ».
- **Filtres** (page client) : Toutes, Mes favoris, Vertes, Oranges, Rouges,
  Commentées, avec leur nombre de photos ; les filtres de couleur et
  « Commentées » n'apparaissent qu'une fois utiles. La visionneuse suit le
  filtre.

Tests : `tools/tests/preview.test.mjs`, `tools/tests/selection.test.mjs`.

### Parcours d'inscription (mesure)

Onglet Admin → « Parcours d'inscription » : de la visite du site au premier
client, sur 7 jours, 30 jours, 90 jours ou un an, avec le plus gros
décrochage mis en avant et la répartition par source et par page.

- **Haut du parcours** (`worker/src/funnel.js`, table `funnel_daily`) :
  compteurs anonymes par jour, étape, page et source — une visite par
  session (page d'arrivée), chaque clic « Créer un compte », l'écran
  d'inscription ouvert. Envoyés par `web/funnel.js` (balise `sendBeacon`
  vers `POST /api/public/funnel`) et par l'espace photographe
  (`POST /local/funnel`). Ni IP, ni navigateur, ni identifiant ; robots
  écartés ; 50 000 lignes au plus.
- **Source** : `utm_source` du lien, sinon le site d'où vient le visiteur
  (Google, Instagram, ChatGPT…), sinon « accès direct » ; gardée le temps
  de l'onglet (`sessionStorage`) et transmise au lien d'inscription
  (`#/inscription?from=page&src=source`).
- **Suite du parcours** : lue sur les comptes créés pendant la période
  (`photographers.signup_page` / `signup_source`, enregistrés à
  l'inscription) — première vraie galerie, photos, galerie ouverte par un
  client, formule payante choisie (essai compris) et comptes payants
  aujourd'hui. Les comptes créés avant la mesure (sans source) n'y entrent
  pas.

Tests : `worker/tests/funnel.test.mjs`, `tools/tests/funnel.test.mjs`.
Migration : `worker/migrations/2026-10-parcours.sql`.

### Espace photographe en anglais (parcours de base)

Langue propre à chaque compte (`photographers.ui_language`, `fr` par
défaut) : choisie à l'inscription (`language`, `en` depuis la page
anglaise), modifiable dans **Paramètres → Dashboard language**
(`POST /api/admin/account/language`), renvoyée par `/api/auth/me`
(`uiLanguage`). Avant connexion, l'écran reste en français sauf choix
explicite (`?lang=en`, bouton **English**, dernière langue utilisée dans ce
navigateur) : la langue du navigateur ne suffit pas, pour qu'aucun compte ne
naisse en anglais sans qu'on l'ait voulu.

- **Traduit** : connexion, inscription, mot de passe oublié ; galeries
  (liste, création, fiche : partage, forfait et suppléments, fond d'écran,
  style, mise en page, musique, livraison HD, boutique de la galerie,
  photos, journal) ; Boutique (catalogue Prodigi, pays, commandes) ;
  Facturation ; Abonnement et parrainage ; Paramètres ; « Vérifier une
  photo ». Une nouvelle galerie propose la langue de l'espace pour le client.
- **E-mails du photographe** en anglais : alerte de capture, mot de passe,
  changement d'adresse, rappel de sélection, sélection validée, commande de
  tirages, purge du stockage. Le paiement d'abonnement Stripe s'ouvre en
  anglais.
- **Messages du serveur** : rédigés en français, traduits à l'affichage par
  `SERVER_EN` (et quelques motifs pour les messages composés : formule,
  quota, stockage) dans `tools/admin/admin.js` ; un message inconnu reste
  en français, plus précis qu'un texte générique.
- **Pas encore traduit** (bandeau « This section is still in French ») :
  Clients, Réservations, Devis et contrats, Ventes, Portfolio, Scolaire et
  l'onglet Admin, avec leurs e-mails. Les prix restent en euros.

Côté code : `L("français", "English")` dans `admin.js`, attributs
`data-en*` dans `index.html` (réversibles, le français est gardé dans
`data-fr*`). Test : `tools/tests/dashboard-english.test.mjs`. Migration :
`worker/migrations/2026-10-interface-anglais.sql`.

### Parrainage entre photographes

`worker/src/referral.js`. Onglet **Abonnement** : lien de parrainage
(`https://www.holypixx.com/?parrain=CODE`, code de 8 caractères créé au
premier affichage), message prêt à envoyer, carte de parrain et liste des
filleuls.

- **Inscription** : la page d'accueil garde le code (`localStorage`) et le
  transmet au formulaire d'inscription (`#/inscription?parrain=CODE`), qui
  affiche « … vous parraine ». Un code inconnu est ignoré ; on ne peut pas
  se parrainer soi-même.
- **Déclencheur** : le premier paiement du filleul (abonnement « active »,
  après l'essai), vu par le webhook ou rattrapé par la passe quotidienne.
  Rien à l'inscription.
- **Filleul** : −50 % sur le mois suivant, crédit égal à la moitié d'un mois
  de sa formule (Fondateurs compris ; en annuel, du prix mensuel normal).
- **Parrain** : une case par filleul payant ; trois cases = un mois offert
  (un mois de sa formule), deux au plus sur douze mois glissants. Au-delà,
  ou sans abonnement payant, le mois offert attend (`referral_rewards`,
  `waiting`) et la passe quotidienne le crédite dès que possible.
- **Crédits** : solde client Stripe du compte plateforme
  (`balance_transactions`), déduit tout seul de la facture suivante, même
  avec un coupon (offre Fondateurs). Clé d'idempotence par récompense : un
  crédit ne part jamais deux fois ; un crédit refusé est réessayé.
- **Mise en service sur une base existante** :
  `migrations/2026-10-parrainage.sql`. Conditions d'utilisation, article 7.

### Fiches clients et relances

Onglet **Clients** (toutes les formules) : une fiche par adresse e-mail,
construite toute seule à partir des galeries, réservations, contrats et
paiements (les établissements scolaires restent à part).

- **Langue du client** (fiche → Coordonnées, « Langue de ses e-mails ») :
  réservations, contrats, factures libres et bons cadeaux lui sont écrits
  en français, anglais ou néerlandais (`notify.js`, `lang` des e-mails),
  et la page ouverte depuis l'e-mail (contrat, facture, bon cadeau) suit la
  même langue (`web/client-i18n.js`). Ordre : langue choisie sur la page
  de réservation ou d'achat (`bookings.lang`, `gift_cards.lang`, via
  `?lang=` dans les liens envoyés au client), puis celle de la fiche, puis
  celle de sa dernière galerie, sinon le français (`languageForClient`,
  `mailing.js`). Le navigateur n'est pas suivi : le mini-site reste dans la
  langue du photographe. Le texte écrit par le photographe (clauses,
  prestations) n'est pas traduit ; les e-mails au photographe restent en
  français. Mise en service : `npx wrangler d1 execute galerie-protegee
  --remote --file=migrations/2026-12-langue-clients.sql`, puis
  `npm run deploy`.

- **Liste** : séances, montants encaissés, dernière activité, prochaine
  date à retenir ; recherche par nom, e-mail ou téléphone (touche `/`,
  `Échap` pour vider), filtres « Séance prévue » et « Avec date à retenir ».
- **À relancer**, en tête de liste : les dates des trois prochaines
  semaines (« Léa aura 1 an », « 10 ans de mariage : Julie & Thomas ») et
  les clients sans séance depuis plus de onze mois. « Proposer une
  séance » ouvre la messagerie avec un message déjà rédigé, lien de
  réservation compris. La pastille du menu compte les relances proches.
- **Fiche** (`#/clients/<e-mail>`) : historique, téléphone, notes
  enregistrées automatiquement, dates à retenir (naissance d'un enfant,
  mariage, autre), boutons « Nouveau devis » et « Nouvelle galerie »
  préremplis. Les noms de clients des galeries, réservations et contrats
  mènent à leur fiche.
- **Dates à retenir**, chacune avec son rappel par e-mail au délai choisi
  (2 semaines à 2 mois avant ; tâche planifiée quotidienne, désactivable
  date par date) :
  - **Suivi bébé** : prénom et âge à la séance (« 6 mois, séance du
    5 octobre ») ou date de naissance ; Holypixx estime la naissance et
    propose les étapes cochées : 3, 6, 9 mois, 1 an, 18 mois, puis chaque
    anniversaire. Rappel un mois avant par défaut : aux 11 mois pour le
    premier anniversaire. Les étapes passées sont grisées.
  - **Naissance d'un enfant**, **mariage**, **autre date** : chaque année.
  - **Séance de saison** (Noël, Saint-Valentin, Pâques, fête des mères,
    fête des pères, rentrée, Halloween) : rappel six semaines avant la
    date de la séance, chaque année.
- **Temps forts du studio** : vos séances de Noël, de fête des mères…
  sans client attaché. À l'approche (six semaines par défaut), elles
  remontent dans « À relancer » avec « Écrire à tous » (copie cachée,
  message prêt) et « Copier les adresses », et un e-mail vous le rappelle.
- Un aperçu en direct montre, avant d'ajouter une date, la prochaine
  occasion et le jour du rappel.

Effacer ses notes sur un client retire le téléphone, les notes et les
dates ; l'historique (galeries, réservations, contrats) reste.

**Mise en service sur une base existante** :

```bash
cd worker
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-clients.sql
npx wrangler d1 execute galerie-protegee --remote --file=migrations/2026-10-clients-etapes.sql
npm run deploy
```

### Passer Stripe en mode réel

Le Worker ne connaît que des secrets : passer du mode test au mode réel
consiste à les remplacer, sans redéployer le code.

1. Dans le Dashboard Stripe **en mode réel** : compte activé (identité,
   IBAN), Connect activé, webhook(s) vers
   `https://<votre-worker>.workers.dev/api/stripe/webhook` (« Votre compte » :
   `checkout.session.completed` et `customer.subscription.*` ; « Comptes
   connectés » : `account.updated`), portail client enregistré.
2. Depuis `worker/` :
   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY               # sk_live_…
   npx wrangler secret put STRIPE_WEBHOOK_SECRET_PLATFORM  # whsec_… du webhook « Votre compte »
   npx wrangler secret put STRIPE_WEBHOOK_SECRET           # whsec_… du webhook « Comptes connectés »
   ```
3. Effacer en base les identifiants Stripe de test (comptes connectés,
   clients, abonnements) : ils n'existent pas en mode réel. Chaque
   photographe reconnecte ensuite Stripe depuis l'onglet Facturation.
4. Vérifier dans l'onglet **Admin → Paiements Stripe** : « Mode réel » et
   les deux secrets de webhook cochés. Faire un vrai paiement d'un euro, puis
   le rembourser depuis le Dashboard.

### Paiement en ligne des suppléments (Stripe Connect)

**Frais de paiement.** Avec une charge de destination, c'est le compte
Stripe de la *plateforme* qui paie les frais Stripe de chaque vente (carte,
virement vers le photographe, forfait mensuel par compte connecté). Pour que
chaque vente ne coûte rien à Holypixx, un montant forfaitaire est retenu sur
le paiement (`application_fee_amount`, voir `worker/src/fees.js`) :
**2 % + 0,30 €** par défaut, réglable sans toucher au code avec
`PAYMENT_FEE_PERCENT` et `PAYMENT_FEE_FIXED_CENTS` dans `wrangler.toml` (le
montant est figé à la création du paiement : un changement ne vaut que pour
les ventes suivantes ; pensez à mettre à jour la mention de la page
d'accueil). Ce n'est pas une commission : seulement le coût du paiement. Le
photographe le voit avant de connecter Stripe (onglet Facturation), sur
chaque paiement (« dont x € de frais de paiement »), dans l'onglet Ventes
(montant reçu après frais), et ses marges de tirages sont affichées nettes
de ces frais ; l'outil d'ajout de produit calcule le prix client pour que la
marge saisie arrive entière. La propriétaire de la plateforme n'en paie pas.


Chaque photographe connecte son propre compte [Stripe](https://stripe.com)
(comptes « Express », [Stripe Connect](https://stripe.com/connect)) depuis
l'onglet Facturation du tableau de bord, et renseigne ses coordonnées de
facturation (raison sociale, adresse, n° de TVA) depuis l'onglet Paramètres.
Le règlement d'un
supplément passe par une **charge de destination** (`transfer_data.destination`) :
la session de paiement est créée sur la plateforme, qui règle les frais
Stripe, puis le montant est automatiquement transféré au photographe, sans
commission de plateforme. (Les charges directes,
utilisées au tout début de cette fonctionnalité, ne sont plus autorisées par
Stripe pour les nouvelles plateformes Connect — voir Dashboard Stripe →
Santé → Indicateurs si ce message réapparaît un jour.)

Une fois le compte Stripe actif, le client voit un bouton « Régler le
supplément » dans sa galerie dès qu'il a sélectionné plus de photos que son
forfait n'en inclut. Il est redirigé vers une page de paiement Stripe
hébergée (carte, Apple Pay, PayPal — tous proposés par une même intégration,
sans configuration séparée), puis ramené à sa galerie. Le montant réglé est
toujours celui **réellement dû à cet instant** : un supplément déjà payé
n'est jamais recompté si le client sélectionne encore d'autres photos par la
suite. Le tableau de bord affiche l'historique des paiements de chaque
galerie (date, nombre de suppléments, montant, statut, lien vers la facture).

Dès que le webhook confirme le paiement, une facture PDF est générée
automatiquement (numérotation continue par photographe, en séries annuelles :
2026-0001, 2026-0002, …) et rangée dans R2. Si le photographe a renseigné un
numéro de TVA (onglet Paramètres), la TVA belge à 21 % est calculée sur le
montant déjà encaissé (TTC) ; sinon la facture porte la mention d'exonération
du régime de la franchise. Le client la télécharge directement depuis sa
galerie (bouton « Télécharger ma facture ») et la reçoit aussi par e-mail
(pièce jointe, via Resend) si un e-mail a été renseigné pour cette galerie à
la création. **La mention légale d'exonération de TVA (`invoices.js`,
fonction `buildInvoicePdf`) a été rédigée du mieux possible mais mérite
d'être relue par une comptable avant un usage à grande échelle** — ce n'est
pas un domaine où je peux garantir l'exactitude réglementaire à 100 %.

Préalable côté Stripe, avant de configurer quoi que ce soit ici :
**Connect doit être activé** sur le compte Stripe qui servira de plateforme
(Dashboard Stripe → Paramètres → Connect).

```bash
cd worker
npx wrangler secret put STRIPE_SECRET_KEY               # clé secrète Stripe (sk_live_… ou sk_test_… en développement)
npx wrangler secret put STRIPE_WEBHOOK_SECRET           # signature du webhook « Comptes connectés » (whsec_…)
npx wrangler secret put STRIPE_WEBHOOK_SECRET_PLATFORM  # signature du webhook « Votre compte » (whsec_…)
```

Les deux évènements utilisés n'ont pas la même origine, donc **deux points
de terminaison Stripe distincts** sont nécessaires, tous les deux vers la
même URL (`https://<votre-worker>.workers.dev/api/stripe/webhook`) — le
Worker essaie chaque secret configuré tour à tour pour vérifier la
signature, peu importe lequel des deux a réellement livré l'évènement :

1. Un premier point de terminaison, périmètre **Comptes connectés** (ce sont
   les comptes Stripe des photographes), écoutant `account.updated` (état de
   l'inscription Connect) — sa clé de signature va dans `STRIPE_WEBHOOK_SECRET`.
2. Un second, périmètre **Votre compte** (la plateforme elle-même, puisque
   les sessions de paiement des suppléments y sont créées — charge de
   destination), écoutant `checkout.session.completed` — sa clé va dans
   `STRIPE_WEBHOOK_SECRET_PLATFORM`.

Attention à ne pas confondre `account.updated` avec les évènements
« Accounts v2 » regroupés sous `v2.core.account.updated` (chercher dans
l'onglet « Tous les évènements » plutôt que la recherche par défaut).

Sans ces secrets, l'écran « Facturation » et le bouton de règlement
affichent un message clair plutôt que d'échouer silencieusement — rien
d'autre n'est affecté.

---

## Fiabilité mesurée

Tout est vérifiable en relançant les tests (`tools/tests/`).

**Empreinte invisible** — 77 photos réelles confrontées à 2 000 empreintes émises :

| | photos marquées | photos vierges |
|---|---|---|
| signal/bruit | 5,58 au minimum | 1,63 au maximum |
| bits concordants | 32/32 partout | 30/32 au maximum |

Les seuils de décision (2,5 et 31/32) sont placés dans cet écart, volontairement
près du haut : **un faux positif accuserait un client à tort**, ce qui est bien
plus grave qu'une fuite non attribuée.

Survit à : JPEG qualité 45, capture d'écran redimensionnée de 75 % à 140 %,
recadrage à 60 %, passage en noir et blanc, luminosité +10 %.

Ne survit pas à : une photo de l'écran prise au téléphone (rotation et
perspective), un recadrage très serré, une image republiée en dessous de
600 px. `detect.mjs` affiche alors les mesures brutes plutôt que de conclure.

**Filigrane visible** — force et couverture mesurées par plage tonale sur les
mêmes 77 photos, parce qu'un filigrane d'une seule couleur s'effondre sur les
photos claires :

| plage | force | couverture |
|---|---|---|
| ombres | 9,9 à 14,5 niveaux | 8,9 à 16,2 % |
| tons moyens | 7,5 à 8,3 niveaux | 9,3 à 16,9 % |
| hautes lumières | 10,0 à 14,5 niveaux | 6,3 à 15,7 % |

**Interface client** — 15 vérifications dans un vrai navigateur : recomposition
des tuiles, refus du mauvais mot de passe, absence de toute balise `<img>`,
neutralisation du menu contextuel et de la copie, voile sur « Impr. écran » et
sur perte de focus, consignation au journal.

**API du Worker** — 368 vérifications contre le vrai moteur Cloudflare (D1 et R2
émulés localement par `wrangler dev`) : comptes photographes (inscription,
connexion, session, mot de passe oublié — même réponse générique qu'un
compte existe ou non), cloisonnement strict entre comptes (un photographe ne
peut ni lister, ni lire, ni modifier, ni même deviner l'existence des
galeries, photos et tuiles d'un autre compte), création et cloisonnement des
galeries d'un même compte, authentification client, expiration, limitation
des tentatives de mot de passe, suppression en cascade (galerie et photo
isolée), sélection et commentaire posés et retirés, code couleur et repères
annotés (valeurs et positions hors bornes refusées, au plus 12 repères par
photo, notes nettoyées et bornées, relus côté administration et à la
reconnexion du client, consignés au journal), régénération du mot de
passe d'une galerie (l'ancien cesse aussitôt de fonctionner), arrière-plan
personnalisé de l'écran de connexion (couleur ou image, cloisonné par
compte, et une galerie inconnue ne se distingue jamais d'une galerie sans
arrière-plan personnalisé), mise en page de la galerie (grille par défaut,
cloisonnée par compte, valeur inconnue refusée, transmise telle quelle au
client à la connexion), forfait et suppléments (aucun forfait par défaut,
supplément calculé à partir des coups de cœur du client et recalculé après
modification, cloisonné par compte, valeurs invalides refusées), Stripe
Connect et facturation (aucun compte connecté par défaut, connexion refusée
proprement quand la plateforme n'est pas configurée, statut jamais recontacté
Stripe sans compte connecté, coordonnées de facturation cloisonnées par
compte, webhook refusé sans configuration), règlement en ligne d'un
supplément (refusé sans session, refusé proprement quand le photographe n'a
pas encore activé Stripe, refusé quand la galerie n'a aucun forfait défini),
e-mail client (accepté et relu, mal formé refusé à la création), téléchargement
de facture (refusé sans session, identifiant inconnu refusé côté admin comme
côté galerie cliente), référence de photo sur un évènement de capture
(un identifiant inconnu n'est jamais enregistré), journal sans IP en clair.
Paramètres du compte : nom du studio modifiable (vide refusé), présentation
par défaut modifiable (valeur inconnue refusée) et bien héritée par les
nouvelles galeries créées ensuite, changement de mot de passe et changement
d'adresse e-mail exigeant tous deux le mot de passe **actuel** — refusés avec
un 400, jamais un 401, pour qu'une simple faute de frappe ne déconnecte
jamais la session en cours (un bug réel, introduit puis corrigé pendant ce
développement — voir ce test), ancien mot de passe rejeté et nouveau
fonctionnel après un changement réussi, nouvelle adresse refusée si mal
formée, déjà prise par un autre compte ou égale à l'adresse actuelle,
adresse du compte inchangée tant que le lien de confirmation n'a pas été
ouvert, lien de confirmation absent ou invalide refusé (le jeton lui-même,
comme pour la réinitialisation de mot de passe, ne transite jamais par
l'API), facturation agrégée (liste vide par défaut, jamais les factures
d'un autre compte). Compteurs globaux (galeries créées, ventes et montant,
suppléments en ordre et en attente), testés en différentiel plutôt qu'en
valeur absolue : créer une galerie incrémente aussitôt le compteur de
galeries sans toucher aux ventes ni aux suppléments, un supplément non réglé
n'apparaît que dans « en attente » — jamais « en ordre » —, invisible chez
un autre compte, et supprimer la galerie ramène tout à l'état de départ.
Prénom/nom du compte (facultatifs, vides par défaut, bien relus une fois
enregistrés). Page Admin : un compte ordinaire se voit toujours refuser les
routes `/api/owner/*` (403, ou 401 sans session du tout) — y compris un
second compte, pour confirmer que ce n'est pas un cas particulier du
premier —, le compte dont l'e-mail correspond à `OWNER_EMAIL` s'y voit
reconnaître `isOwner`, peut lire les compteurs plateforme et la liste
complète des comptes (avec le prénom/nom de chacun, jamais leur mot de
passe). Musique d'ambiance : dépôt refusé depuis un autre compte, piste
annoncée au client à la connexion puis servie octet pour octet en
`audio/mpeg`, lecture progressive par morceaux (`Range` → 206), retrait
refusé depuis un autre compte, et plus rien de servi ni d'annoncé une fois
la piste retirée. Livraison : dépôt refusé depuis un autre compte, sans
CRC ou hors format photo, ouverture impossible à vide, fichiers et poids
listés sur la fiche, rien de visible ni de téléchargeable côté client tant
que c'est fermé, e-mail au client à l'ouverture, ZIP valide (CRC vérifiés
par Python `zipfile`) à la taille annoncée et nommé d'après la galerie,
photo seule identique en pièce jointe, lien qui ne vaut ni pour un autre
fichier, ni falsifié, ni comme session, ni sur une autre galerie,
téléchargements au journal, liens coupés à la fermeture, retrait d'un
fichier. RGPD : export complet (compte, galeries, photos, clients,
acceptation des conditions horodatée et versionnée) sans aucun secret,
aucune acceptation enregistrée sans case cochée, suppression du compte
refusée sans confirmation ou avec un mauvais mot de passe, puis compte,
galeries, photos et accès clients effacés. Abonnements : nouveau compte en
formule gratuite avec les 3 formules proposées, 4e galerie active refusée
(402) avec la marche à suivre, place libérée par une suppression, boutique
et adresse à son nom refusées (402), souscription refusée pour une formule
inconnue ou sans Stripe configuré (503), rien à gérer sans abonnement ;
Essentiel actif : galeries et boutique débloquées mais pas l'adresse à son
nom, formule conservée en `past_due`, retour au gratuit une fois résilié ;
compte propriétaire illimité. Campagnes de vente : remise hors liste ou date
passée refusées, autre compte refusé ; prix barrés et date de fin chez le
client, format jamais vendu sous son coût labo ; annonce par e-mail exigeant
un e-mail client, envoyée une seule fois et indiquée sur la fiche ; panier
enregistré (lignes invalides écartées) et retrouvé à la connexion ; panier
oublié 24 h rappelé une seule fois ; coups de cœur imprimables relancés une
fois 3 jours après la sélection ; arrêt de la promotion et panier vidé. Bibliothèque musicale : ajout réservé à la propriétaire
(403 sinon), titre et ambiance obligatoires, liste visible de chaque
photographe, écoute d'un morceau (lecture partielle comprise), morceau
inconnu non servi ; choix d'un morceau (refusé depuis un autre compte) qui
remplace le MP3 importé et que le client entend avec titre et crédit ; lien
d'un autre site refusé avec explication ; lien Spotify transmis au client
comme lecteur officiel (plus de MP3 servi) ; morceau retiré par la
propriétaire seulement, galeries concernées repassées sans musique ;
« aucune musique ». « Valider ma sélection » : refusé sans jeton, horodaté et
e-mail au photographe à la première validation mais pas à une seconde dans
l'heure, relu sur la fiche, dans la liste, au journal et à la reconnexion
du client. Relances automatiques (passe lancée par la propriétaire, refusée
à un compte ordinaire) : première relance client à J-5, seconde relance
client et relance photographe à J-1, rien sans e-mail client, sans date
d'expiration ou une fois la sélection validée, jamais deux fois la même
relance d'une passe à l'autre, plus rien pour un compte qui a désactivé les
relances. Boutique de tirages, contre un faux laboratoire Prodigi local :
clé Prodigi enregistrée mais jamais renvoyée (seuls ses quatre derniers
caractères), réglages et catalogue cloisonnés par compte, formats suggérés
sans doublon, SKU, options et prix invalides refusés, devis avec coût réel
et marge, coût mémorisé sur chaque produit, format refusé par le labo avec
sa raison ; catalogue en menus envoyé à l'admin, produits rangés par
catégorie, devis instantané d'un choix de menus, format hors catalogue
refusé avant d'interroger le labo, formats et couleurs filtrés d'après la
fiche produit du labo (format non livré dans le pays écarté, fiche lue une
seule fois), ajout depuis les menus avec la
référence déduite par le serveur (jamais celle envoyée par la page) ; côté client, boutique
invisible tant qu'elle n'est pas ouverte sur la galerie, que Stripe n'est
pas actif ou que la photo n'a pas de fichier d'impression, références
Prodigi jamais exposées, fichier d'impression inatteignable par la route
des tuiles ; commande refusée sans session, avec une adresse invalide, un
panier vide ou une photo indisponible, et refus net sans rien enregistrer
quand Stripe n'est pas configuré ; commande payée transmise au labo avec la
clé du photographe, notre référence, le SKU, la quantité et l'adresse au
format Prodigi, jamais deux fois ; fichier d'impression téléchargé octet
pour octet par son URL signée, URL falsifiée ou détournée vers une autre
photo refusée ; notification de suivi non signée refusée, notification
signée suivie d'une relecture chez Prodigi (son contenu n'est jamais cru) :
commande expédiée avec son lien de suivi, visible du client ; refus du labo
passé « à relancer » avec la raison, présenté au client comme « en
préparation » ; fichier inaccessible une fois la galerie supprimée. Sous-domaine par studio : caractères, longueur et noms réservés
refusés, mis en minuscules, relu dans le profil, refusé à un autre compte
(409), et — en rejouant les requêtes avec l'en-tête `Host` du studio, tel
que le Worker le reçoit en production — 404 lisible pour un studio inconnu,
galerie du studio ouverte avec son nom, même galerie introuvable sous
l'adresse d'un autre studio, page de galerie servie avec l'API pointée sur
ce même hôte, sans schéma (feuille de style comprise, rien d'autre), plus
rien une fois le sous-domaine retiré.
Le trajet complet de réinitialisation de mot de passe (jeton reçu par
e-mail → nouveau mot de passe → ancien mot de passe rejeté → lien à usage
unique) est vérifié manuellement plutôt qu'automatiquement : le jeton ne
transite jamais par l'API, seulement par l'e-mail, et l'y exposer pour les
tests reviendrait à affaiblir la sécurité qu'il apporte.

**Alertes e-mail** — 30 vérifications sans réseau ni `wrangler dev`
(`buildCaptureAlertEmail`, `buildPasswordResetEmail`,
`buildEmailChangeConfirmationEmail` et les trois bâtisseurs de relances et
de sélection validée sont des fonctions pures) : sujet et
corps référençant la bonne galerie et la bonne photo, message générique
quand aucune photo n'est identifiée, raisons connues traduites en texte
lisible, lien et durée de validité présents dans l'e-mail de réinitialisation
comme dans celui de confirmation d'un changement d'adresse (envoyé
exclusivement à la nouvelle adresse), et surtout échappement HTML du nom de
studio, du titre de galerie et du nom de client — autant de champs saisis
par le photographe, jamais dignes de confiance tels quels dans un e-mail.
Relances : échéance en jours (« demain » à J-1), coups de cœur déjà posés
ou invitation à choisir, lien vers la galerie présent dans le HTML et le
texte — ou aucun bouton du tout sans adresse publique configurée —, e-mail
de sélection validée avec nombre de photos et supplément dû.

**Boutique de tirages (logique)** — 54 vérifications sans réseau ni D1 :
clé Prodigi chiffrée (jamais en clair, illisible avec un autre secret, IV
aléatoire), URLs signées propres à une commande et une photo, adresse de
livraison nettoyée et validée (e-mail, ville, pays proposé), lignes figées
au prix du catalogue et jamais à celui envoyé par la page, photo sans
fichier d'impression, format désactivé ou quantité hors limites refusés,
commande et devis au format exact de l'API Prodigi v4 (référence,
idempotence par tentative, `postalOrZipCode`, `fillPrintArea`, options),
coût d'un devis lu en centimes, statuts Prodigi traduits (en fabrication,
expédiée avec suivi, annulée), erreurs Prodigi rendues lisibles quel que soit leur format (clé du
mauvais environnement expliquée), finition précisée sur les tirages photo
suggérés ; catalogue en menus (7 catégories, formats en centimètres ou en
ml, clés uniques), choix traduit en référence Prodigi et options (options
imposées comprises, nouveaux produits : plexiglas, aluminium, Photo Rag,
mug, coussin, cartes), mug imprimé sans recadrage, produit, format ou
option hors catalogue refusés, catégorie retrouvée même pour une référence
saisie à la main ; lecture d'une fiche produit Prodigi (options livrables
dans le pays, produit à plusieurs images ou non livré écarté).

**Boutique de tirages (page client)** — 22 vérifications dans un vrai
navigateur, contre le faux laboratoire : boutique annoncée, bouton
« Tirages » seulement sur une photo commandable, formats et prix, chaque
format illustré avec la photo du client (cadre à sa couleur avec
passe-partout, grand aperçu du format survolé, aperçu dans le panier),
ajout au panier confirmé, compteur, détail du panier, total tirages +
livraison, quantité modifiée et ligne retirée, Belgique par défaut, refus
propre sans Stripe local avec panier conservé, panier qui survit à un
rechargement et se retrouve sur un autre appareil (navigateur vierge),
bandeau et prix barrés pendant une promotion, message de confirmation au retour du paiement (panier vidé,
paramètre retiré de l'adresse), commandes passées avec statut et suivi.

**Décision des relances** — 11 vérifications sans réseau ni D1
(`remindersDue` est une fonction pure) : rien à 10 jours, première relance
client de J-7 à J-3, seconde relance client et relance photographe à J-2 et
J-1, plus rien une fois expirée, seule la relance photographe sans e-mail
client, jamais deux fois la même relance, pas de rattrapage d'une relance
manquée le jour d'une autre, et lien de galerie construit (slug encodé)
seulement si `PUBLIC_SITE_ORIGIN` est renseigné.

**Signature de webhook Stripe et sessions de paiement** — 24 vérifications
sans réseau (fetch intercepté, jamais appelé pour de vrai) :
`verifyStripeSignature` est une fonction pure — signature valide acceptée,
mauvais secret refusé, corps modifié après signature refusé, évènement trop
ancien (rejeu) refusé, en-tête absent ou malformé refusé sans exception ;
et l'encodage exact des appels Stripe — la session de paiement d'un
supplément est bien créée sur la plateforme et non sur le compte du
photographe (charge de destination, `transfer_data.destination` correctement
adressé), `managed_payments` désactivé (incompatible avec ce schéma), le
tableau `line_items` et les métadonnées imbriquées correctement indexés,
aucun `payment_method_types` ni `automatic_payment_methods` imposé (réservé
aux PaymentIntents), et la création d'un compte Connect qui ne porte jamais
l'en-tête d'une charge directe.

**Facturation automatique** — 9 vérifications sans réseau ni D1
(`computeVat` et `buildInvoicePdf` sont des fonctions pures) : aucune TVA
calculée en régime de la franchise (pas de numéro de TVA), taux belge à 21 %
appliqué sinon, HT + TVA se recomposant exactement au centime près en TTC
même sur un montant qui ne se divise pas rond, et un vrai PDF valide généré
aussi bien avec des coordonnées complètes qu'avec des champs vides.

**Interface d'administration** — 134 vérifications dans un vrai navigateur,
contre le vrai Worker local : demande de lien de réinitialisation de mot de
passe (message générique affiché), création de compte et connexion depuis
le formulaire (pas de session présupposée), menu latéral Galeries /
Facturation / Paramètres visible avec l'onglet Galeries actif par défaut,
bandeau de compteurs affiché dès l'arrivée et tout à zéro pour un compte
tout neuf (aucune tuile en alerte ni en succès), création d'une galerie,
régénération de son mot de passe,
choix d'une couleur ou d'une image pour l'écran de connexion client, choix
d'une mise en page pour la galerie, réglage d'un forfait de photos incluses,
sélection du client retrouvée sur sa vignette (cœur) et filtrable en un
clic, historique des paiements affiché sur la fiche galerie une fois un
règlement confirmé (date, nombre de suppléments, montant, statut « Réglé »,
numéro et adresse d'envoi de la facture émise, lien de téléchargement), et
le bandeau de compteurs qui reflète aussitôt ce règlement (ventes, montant,
suppléments « en ordre » en évidence, aucun « en attente » puisque le
forfait a été relevé au-dessus de la sélection du client), glisser-déposer
de photos avec suivi de progression, vraies vignettes affichées, suppression
d'une photo, navigation vers l'écran « Vérifier une photo » et retour à la
liste. Onglet Facturation : bouton de connexion
Stripe proposé, résumé des suppléments dus, la facture émise plus haut bien
présente dans l'historique agrégé, et un clic sur sa ligne ramène à la bonne
galerie. Onglet Paramètres : nom du studio modifié aussitôt reflété dans la
tête du menu, présentation par défaut choisie et relue après
rechargement, coordonnées fiscales enregistrées et relues après
rechargement, mauvais mot de passe actuel rejeté **sans déconnecter la
session en cours** (le bug corrigé pendant ce développement — voir
*Fiabilité mesurée* côté API), changement de mot de passe réussi avec le mot
de passe actuel, demande de changement d'e-mail rejetée avec un mauvais mot
de passe puis acceptée avec le bon (message de confirmation affiché, rien
changé tout de suite), prénom/nom saisis à l'inscription bien relus puis
modifiables, persistant après rechargement. Puis suppression de la galerie,
déconnexion qui tient après un rechargement de page, et reconnexion avec le
mot de passe modifié en cours de test — et un second compte, connecté dans
un second contexte navigateur, qui ne voit jamais les galeries du premier
dans son propre tableau de bord, ni l'onglet Admin (masqué par défaut pour
tout compte qui n'est pas la propriétaire). Page Admin, elle, testée dans
un troisième contexte navigateur connecté avec le compte dont l'e-mail
correspond à `OWNER_EMAIL` : onglet visible et accessible (avec son propre
lien dans l'URL), compteurs plateforme affichés, le compte créé plus tôt
dans ce test apparaît dans la liste complète avec son prénom et son nom, et
la section trafic explique comment brancher Cloudflare Web Analytics.
Musique d'ambiance sur la fiche galerie : « aucune musique » au départ,
import d'un MP3 qui devient la piste actuelle, refus d'un fichier qui n'en
est pas un (la piste existante est conservée), retrait après confirmation ;
la propriétaire ajoute un morceau à la bibliothèque musicale depuis l'onglet
Admin (titre, ambiance et crédit affichés), le photographe le retrouve dans
sa fiche avec un bouton d'écoute et le choisit, un lien d'un autre site est
refusé, un lien Spotify devient le lecteur de la galerie. Livraison : rien
à ouvrir sans fichier, deux photos ajoutées avec leur poids, ouverture
après confirmation, fermeture d'un clic. Promotion : proposée une fois la
boutique ouverte, lancée (remise et date de fin affichées), arrêtée d'un
clic. Inscription refusée sans
acceptation des conditions ; export de « Mes données » téléchargé sans
aucun secret ; suppression du compte refusée avec un mauvais mot de passe,
puis compte supprimé (reconnexion impossible). Onglet Abonnement : 3 formules,
formule actuelle, utilisation et lien propre dans l'URL.
Codes couleur et repères posés par le client (via l'API, comme le ferait sa
page) : pastille jaune et compteur de repères sur la vignette, légende de
la galerie, photo ouverte en grand avec le repère dessus, sa note listée et
le code couleur rappelé, fermeture de la fiche. Sélection validée : fiche
qui rappelle d'abord que rien n'est validé, puis date de validation après
le clic du client (via l'API), badge « Validée » sur la carte ; case des
relances automatiques cochée par défaut dans Paramètres, décochée et relue
après rechargement ; passe de relances lancée depuis l'onglet Admin par la
propriétaire, avec son résumé. Adresse du studio : « aucun sous-domaine »
au départ, sous-domaine enregistré et rappelé avec l'adresse complète, nom
réservé refusé avec son message, lien de la galerie qui porte aussitôt
l'adresse du studio. Boutique : onglet avec son propre lien, étape « clé
Prodigi » à faire puis cochée après enregistrement (clé jamais réaffichée),
frais de port relus, formats suggérés rangés par catégorie sans aucune
référence Prodigi affichée, ajout en menus (option masquée quand le
produit n'en a pas, coût du labo affiché aussitôt, marge proposée, prix
client recalculé, produit ajouté avec son coût et sa marge, 7 catégories,
couleurs de cadre limitées à celles du labo, format non livré masqué,
produit absent du labo signalé et impossible à ajouter, mug proposé en
330 ml), référence ajoutée en mode avancé, mise à jour des coûts labo avec
la raison d'un refus, marge recalculée à la frappe et prix enregistré, aucune commande au départ, et boutique ouverte depuis la
fiche galerie avec l'explication des photos commandables.

**Vérifier une photo (empreinte invisible)** — 8 vérifications contre le vrai
Worker local : une image reconstituée tuile par tuile — exactement comme le
client la voit, pas le fichier d'origine — est reconnue, avec la bonne
galerie et la bonne photo ; une image jamais envoyée n'est jamais présentée
comme une correspondance ; un second compte ne peut jamais identifier une
photo d'un autre (l'outil ne corrèle qu'avec les empreintes du compte
connecté) ; refusé sans session.

**Sélection client** — 18 vérifications dans un vrai navigateur, contre le
vrai Worker local (galerie créée par le test lui-même, nettoyée à la fin) :
coup de cœur posé depuis la grille et depuis la visionneuse, compteur à jour,
filtre « ma sélection » qui masque sans retélécharger et borne la navigation
de la visionneuse, sélection qui survit à une reconnexion complète, cohérence
entre ce que voit le client et ce que lit l'administration, bouton
« Valider ma sélection » proposé dès qu'il y a des coups de cœur, validation
confirmée à l'écran avec sa date et enregistrée côté Worker.

**Commentaires client** — 16 vérifications dans un vrai navigateur, même
principe (galerie autonome, nettoyée à la fin) : remarque laissée depuis la
visionneuse, sauvegarde automatique après un court délai de frappe, texte en
cours de saisie jamais perdu si on change de photo avant que ce délai
s'écoule, remarque effacée qui retire bien sa pastille, cohérence avec ce que
lit l'administration.

**Codes couleur et repères client** — 22 vérifications dans un vrai
navigateur, même principe (galerie autonome, nettoyée à la fin) : couleur
posée, retirée en re-cliquant dessus, remplacée par une autre ; mode
« placer un repère » qui pose un point là où le client touche la photo
(position relative vérifiée au centre, à 5 % près) et ouvre aussitôt la
note ; note relue en cliquant sur le repère ; « Annuler » qui conserve un
repère existant mais retire un repère tout juste posé sans rien envoyer ;
pastille et compteur dans la grille ; tout retrouvé après une reconnexion
complète ; suppression répercutée côté Worker.

**Musique côté client** — 10 vérifications dans un vrai navigateur, contre
le vrai Worker local : morceau de la bibliothèque annoncé avec son titre et
son crédit puis servi par le Worker, lien Spotify annoncé sans rien charger
chez Spotify avant le clic, lecteur officiel ouvert sur la bonne playlist,
« Réduire » qui le garde, « Fermer » qui le retire, aucun bouton sans
musique, aucune exception.

**Campagnes de vente (logique)** — 11 vérifications sans réseau ni D1 :
période de promotion, remises proposées, arrondi, plancher au coût du labo,
prix barré conservé, prix remisé encaissé à la commande, panier nettoyé,
contenu des e-mails (promotion, panier, coups de cœur).

**Abonnements (logique)** — 21 vérifications sans réseau ni D1 : grille
(mensuel, annuel), essai de 10 jours, coupons Fondateurs (12 mois en
mensuel, 1re échéance en annuel), essai et prix Fondateurs réservés au
premier abonnement, données publiques ; formule
effective selon le statut Stripe (active, essai, période de grâce ; tout le
reste retombe en gratuit), formule inconnue ignorée, propriétaire illimitée,
fonctionnalités par formule, formule retrouvée par métadonnées ou par prix,
et traitement des évènements Stripe sur une base factice (paiement de
l'abonnement, paiement d'autre chose ignoré, mise à jour, résiliation, ancien
abonnement qui n'écrase pas un plus récent).

**Livraison côté client** — 5 vérifications dans un vrai navigateur :
aucun encart tant que la livraison est fermée, encart « Vos photos sont
prêtes » avec nombre et poids une fois ouverte, ZIP enregistré sous le nom
de la galerie, photo seule téléchargée à l'identique, aucune exception.

**ZIP de livraison (logique)** — 7 vérifications sans réseau ni D1 : CRC-32
de référence, taille annoncée égale au ZIP produit, archive ouverte et
vérifiée par un lecteur standard (Python `zipfile`), noms accentués et
tailles conservés, contenu identique, doublons de noms renommés, noms de
fichiers nettoyés (chemin, guillemets, caractères de contrôle).

**Musique (logique)** — 22 vérifications sans réseau ni D1 : liens
Spotify (titre, playlist, album, adresse `intl-fr`, URI `spotify:`),
Deezer, SoundCloud (morceau, playlist) et YouTube (vidéo, `youtu.be`, YouTube
Music, playlist) convertis en lecteur officiel ; liens raccourcis refusés
avec la marche à suivre ; tout autre site, identifiant invalide ou domaine
piège refusé ; rien du lien collé recopié tel quel ; ce que reçoit la page
client pour chaque source.

**Tableau de bord des ventes (logique)** — 13 vérifications sans réseau
ni D1 : douze mois calendaires (passage d'année, heure belge et non UTC),
paiement rangé dans son mois et sa catégorie, paiements hors période
ignorés, totaux et panier moyen, marge estimée limitée aux produits au coût
connu (avec la part couverte) et nette des frais de paiement, frais
totalisés et montant reçu après frais, classements des formats et des
galeries, conversion, et aucune division par zéro sans vente.

**Onglet Ventes** — 16 vérifications dans un vrai navigateur, contre le vrai
Worker local : seuls les paiements réglés des douze derniers mois comptent,
marge, conversion, cloisonnement entre photographes, indicateurs affichés,
douze colonnes de 24 px au plus avec légende, détail au survol, vue
tableau, classements, lien vers la fiche d'une galerie, page tenant dans la
largeur d'un téléphone, aucune exception.

**Frais de paiement (logique)** — 9 vérifications sans réseau : règle par
défaut (2 % + 0,30 €, qui couvre une carte européenne et le virement),
arrondi, plafond (jamais tout le paiement), réglage par variables, valeur
absurde ignorée, frais désactivables, propriétaire exemptée, libellé.

**Stockage (logique)** — 6 vérifications sans réseau : unités affichées,
espace par formule, quota selon la formule effective, propriétaire
illimitée, dates de purge et de préavis, e-mail de préavis.

**Stockage** — 15 vérifications contre le vrai Worker local : mesure
(tuiles estimées, fichiers HD, fichier d'impression), espace plein (fichier
HD et photo refusés, rien retiré), propriétaire illimitée, envois acceptés à
nouveau après suppression, préavis à 76 jours (une seule fois), purge à 90
jours (HD et impression effacés, livraison refermée, photos et tuiles
conservées).

**Portfolio (logique)** — 8 vérifications sans réseau ni D1 : règles de
l'adresse, adresse proposée, prestations, Instagram, site (https ajouté,
schémas dangereux refusés), téléphone, adresse du studio réservée à la
formule Pro, e-mail de contact échappé.

**Grille tarifaire** — 11 vérifications dans un vrai navigateur, contre le
vrai Worker local : onglet Abonnement d'un compte gratuit (offre Fondateurs
et places restantes, prix barrés, essai de 10 jours, bascule annuelle,
période transmise à la demande de paiement, boutons désactivés sans Stripe)
et section Tarifs de la page d'accueil (prix, essai, places Fondateurs lues
sur l'API publique).

**Portfolio** — 33 vérifications dans un vrai navigateur, contre le vrai
Worker local : adresse proposée, publication refusée sans photo, envoi de
trois photos (réduites à 2000 px, WebP sans bloc EXIF), ordre, champs
nettoyés (prestations, Instagram, site), adresse unique ; page publique
(titre, ville, accroche, couverture, grille, à propos, prestations, liens,
visionneuse et clavier, largeur de téléphone) ; formulaire de contact
(adresse invalide, envoi, champ piège, message trop court, plafond de 3 par
heure) ; messages dans l'admin, nouveaux signalés, suppression ; racine du
sous-domaine d'un studio Pro, galerie toujours servie avec `?g=`, portfolio
d'un autre studio introuvable, adresse protégée comme sous-domaine ;
dépublication ; export RGPD ; effacement avec le compte.

**Sous-domaine par studio** — 8 vérifications dans un vrai navigateur, où
Playwright rejoue toute requête vers `<studio>.holypixx.com` sur le Worker
local avec l'en-tête `Host` du studio (ce que le Worker recevra derrière la
route de production) : page de galerie affichée à l'adresse du studio, API
inscrite dans la page sur cette même origine, feuille de style et script
servis par elle, connexion et tuiles passées par l'API du studio, nom du
studio en tête de galerie, galerie d'un autre studio introuvable, aucune
exception.

```bash
cd tools
node tests/forensic.test.mjs 1600     # robustesse de l'empreinte
node tests/watermark.test.mjs         # lisibilité du filigrane visible
node tests/calibration.mjs            # seuils de détection (≈ 6 min)
node tests/viewer.test.mjs            # interface cliente, serveur d'aperçu lancé
node tests/admin.test.mjs             # interface d'administration, admin-server.mjs lancé
node tests/detect.test.mjs            # vérifier une photo, autonome (crée ses propres comptes)
node tests/selection.test.mjs         # sélection client, autonome (crée sa propre galerie)
node tests/comments.test.mjs          # commentaires client, autonome (crée sa propre galerie)
node tests/marks.test.mjs             # codes couleur + repères client, autonome (crée sa propre galerie)
node tests/subdomain.test.mjs         # sous-domaine par studio, autonome (PUBLIC_SITE_ORIGIN=http://localhost:8000 dans worker/.dev.vars)
node tests/shop.test.mjs              # boutique de tirages côté client, autonome (PRODIGI_API_BASE=http://127.0.0.1:8790/v4.0 dans worker/.dev.vars)
node tests/english.test.mjs           # galerie client en anglais : mot de passe, galerie, visionneuse, boutique, port hors d'Europe, autonome
node tests/schoolshop.test.mjs        # commande des photos scolaires (gamme, panier famille, suivi, production), autonome
node tests/invoicing.test.mjs         # factures libres (TVA par ligne, échéancier, note de crédit, depuis un contrat), prospects et tags, ventes, autonome (admin-server.mjs lancé)
node tests/offlinepay.test.mjs        # suppléments réglés en espèces ou par virement : réglages, demande du client, « Marquer comme reçu », autonome (admin-server.mjs lancé)
node tests/settlesupplement.test.mjs  # Facturation : suppléments en attente de règlement, « Réglé par virement » / « Réglé en espèces » hors galerie, autonome (admin-server.mjs lancé)
node tests/introtexts.test.mjs        # textes d'accompagnement enregistrés : case, menu déroulant, retrait, autonome (admin-server.mjs lancé)
node tests/clientpicker.test.mjs       # « Choisir dans mes fiches clients » (facture, devis, galerie, planning) et créneau réservé pour un client (admin-server.mjs lancé)
node tests/clients-i18n.test.mjs       # Clients et Devis & contrats en anglais et en néerlandais : aucun reste de français, erreurs du serveur traduites, téléphone (admin-server.mjs lancé)
node tests/privateslot.test.mjs        # créneau privé : lien secret, envoi au client, réservation par le lien, lien à usage unique (admin-server.mjs lancé)
node tests/bookingpage.test.mjs        # page de réservation seule : ouverture, lien, QR, bouton, agenda intégré, lien privé, fermeture (admin-server.mjs lancé)
node tests/agenda.test.mjs             # agenda : période et jours de la semaine, deux séances, agenda mensuel, chevauchement, journée retirée (admin-server.mjs lancé)
node tests/booking-i18n.test.mjs       # Réservations et Bons cadeaux en anglais et en néerlandais : libellés, aucun reste de français, erreur du serveur traduite (admin-server.mjs lancé)
node tests/feedback.test.mjs           # suggestions (envoi, réponse de la propriétaire, pastilles) et installation sur l'écran d'accueil (admin-server.mjs lancé)
node tests/options.test.mjs           # options payantes : catalogue, cases à cocher dans la galerie, virement, relance, « Marquer comme reçu », autonome (admin-server.mjs lancé)
node tests/giftcards.test.mjs         # bons cadeaux : vente sur le mini-site, page du bon, suivi et bon à la main, autonome (admin-server.mjs lancé)
node tests/giftvalue.test.mjs         # valeur du bon affichée ou non : réglage, case de l'acheteur, bon à la main, page du bon, EN/NL (admin-server.mjs lancé)
node tests/giftdesign.test.mjs        # éditeur des modèles de bons : modifier, glisser, annuler, images, même mise en page que le PDF, bon émis et sa page, EN/NL, téléphone (admin-server.mjs lancé)
node tests/giftbooking.test.mjs       # bon ouvert (Bons cadeaux, Planning), réservation en ligne avec le bon, « Réserver une date », EN/NL, téléphone (admin-server.mjs lancé)
node tests/schoolpack.test.mjs        # pack « toutes les photos », ordre de la gamme, liste de prénoms collée, autonome
node tests/schoolreminders.test.mjs   # rappels de commande aux familles, autonome (npm run dev:local -- --test-scheduled)
node tests/schoollab.test.mjs         # lots, planches et envoi à un faux BePhoto, autonome (BEPHOTO_API_BASE et BEPHOTO_PREVIEW_BASE=http://127.0.0.1:8791 dans worker/.dev.vars)
node tests/schoolshare.test.mjs       # part de l'établissement : réglage, calcul, relevé PDF, versement, autonome
node tests/pressedirect.test.mjs      # salle de presse en direct : dossier surveillé, légende par défaut, alertes, salle des médias (Worker en --test-scheduled, site sur le port 8000)
node tests/music.test.mjs             # musique côté client (bibliothèque, lien Spotify), autonome
node tests/delivery.test.mjs          # livraison des photos définitives côté client, autonome
node tests/capturenotice.test.mjs     # fenêtre « Vous venez de faire une capture d'écran » côté client, autonome
node tests/backgroundupload.test.mjs  # envois de photos en arrière-plan : changer de galerie pendant un envoi, panneau de suivi, file partagée entre galeries, autonome (admin-server.mjs lancé)
node tests/hdmatch.test.mjs           # HD livrée ↔ épreuve : nom de fichier, heure de prise de vue
node tests/hddelivery.test.mjs        # HD livrées reliées à leur épreuve : dépôt, menu, boutique sur les retouches, autonome (admin-server.mjs lancé)
node tests/sales.test.mjs             # onglet Ventes, autonome (admin-server.mjs lancé)
node tests/portfolio.test.mjs         # portfolio (admin, page publique, contact, sous-domaine), autonome (admin-server.mjs lancé)
node tests/storage.test.mjs           # espace de stockage, quota et purge, autonome
node tests/pricing.test.mjs           # grille tarifaire (admin et page d'accueil), autonome (admin-server.mjs lancé)

cd ../worker
node tests/notify.test.mjs            # e-mails (alerte de capture, relances…), sans réseau
node tests/reminders.test.mjs         # décision des relances automatiques, sans réseau
node tests/prodigi.test.mjs           # boutique de tirages (Prodigi), sans réseau
node tests/music.test.mjs             # liens Spotify / Deezer / SoundCloud / YouTube, sans réseau
node tests/delivery.test.mjs          # ZIP de livraison (en-têtes, CRC, noms), sans réseau
node tests/subscription.test.mjs      # formules d'abonnement et webhook Stripe, sans réseau
node tests/referral.test.mjs          # parrainage : carte, plafond, crédits Stripe (SQLite + faux Stripe), sans réseau
node tests/campaigns.test.mjs         # promotion, panier enregistré, e-mails de relance, sans réseau
node tests/sales.test.mjs             # tableau de bord des ventes (mois, marge, classements), sans réseau
node tests/portfolio.test.mjs         # règles du portfolio et e-mail de contact, sans réseau
node tests/fees.test.mjs              # frais de paiement retenus sur les ventes, sans réseau
node tests/storage.test.mjs           # unités, espace par formule, purge, e-mail de préavis, sans réseau
node tests/stripe.test.mjs            # signature de webhook + encodage des sessions Stripe, sans réseau
node tests/invoices.test.mjs          # calcul de TVA + génération du PDF de facture, sans réseau
npm run dev:local                     # dans un autre terminal (Worker local sur le port 8788)
BASE=http://127.0.0.1:8788 node tests/api.test.mjs
```

---

## Ce qu'il reste à faire

- **Héberger l'admin pour de vrai** — l'interface elle-même est déjà prête
  pour plusieurs photographes : chacun se connecte depuis le navigateur avec
  son propre compte (cookie de session, pas de jeton partagé), et
  `tools/Dockerfile` construit une image prête à déployer (voir son en-tête
  pour `docker build`/`docker run`). Ce qui manque : un hébergeur qui fait
  tourner ce conteneur en continu (Fly.io, Railway, Render… — pas Cloudflare
  Workers, qui ne sait pas exécuter `sharp`) et une adresse publique, pour
  qu'un photographe puisse s'en servir sans installer Node ni ouvrir un
  terminal. Le Dockerfile n'a pas pu être testé en conditions réelles depuis
  cet environnement (pas de démon Docker disponible ici) — à vérifier avec
  un vrai `docker build` avant de déployer.
- **Site public + inscription en libre-service** — page de présentation,
  création de compte sans intervention manuelle.
- **Volet légal** — conditions d'utilisation et politique de confidentialité
  avant d'ouvrir à des photographes tiers : dès qu'on héberge les photos de
  clients d'un autre photographe, on devient responsable de données
  personnelles de tiers (RGPD).
- **Application mobile** — la seule voie qui bloque réellement la capture
  d'écran (`FLAG_SECURE` sur Android, détection sur iOS). À mettre en face du
  fait qu'il faut alors convaincre le client d'installer une application.
- **Empreinte résistante à la photo d'écran** — demande de corriger la
  perspective avant lecture.

---

## Le volet non technique

Il fait la moitié du travail, et il ne coûte rien à mettre en place :

- **Dites-le.** La page prévient le client que ses photos portent une marque
  invisible. La dissuasion ne fonctionne que si elle est connue — et c'est la
  seule façon loyale de tracer des images.
- **Écrivez-le au contrat.** Une clause qui rappelle que les épreuves de
  visionnage ne sont ni diffusables ni publiables, et que chaque galerie est
  identifiable.
- **Livrez vite les fichiers définitifs.** La plupart des captures d'écran sont
  faites par des clients impatients de montrer leurs photos, pas par des
  voleurs. Un lien de téléchargement rapide supprime le motif.
