/* =====================================================================
   Interface d'administration — logique client
   Parle uniquement à ce serveur local (même origine, /local/…), qui
   porte les secrets et fait tourner sharp. Aucun jeton n'atteint jamais
   ce fichier.
   ===================================================================== */

(function () {
  "use strict";

  var UPLOAD_CONCURRENCY = 2;
  var EVENT_LABELS = {
    login: "Connexion",
    login_failed: "Mot de passe erroné",
    login_expired: "Tentative après expiration",
    view: "Photo ouverte",
    select: "Coup de cœur",
    deselect: "Coup de cœur retiré",
    comment: "Remarque laissée",
    tag: "Code couleur posé",
    mark: "Repères annotés",
    validate: "Sélection validée par le client",
    capture_suspected: "Capture suspectée",
    blur: "Photo floutée",
    print: "Tentative d'impression",
    devtools: "Outils de développement ouverts",
  };

  var BACKGROUND_PRESETS = [
    { color: "", label: "Défaut" },
    { color: "#e5dbd0", label: "Sable" },
    { color: "#b98a7a", label: "Rose" },
    { color: "#dce3e0", label: "Sauge" },
    { color: "#e3dce8", label: "Lavande" },
    { color: "#3a332e", label: "Charbon" },
  ];

  var LAYOUT_OPTIONS = [
    { value: "grille", label: "Grille", hint: "Vignettes régulières — pour parcourir beaucoup de photos rapidement." },
    { value: "mosaique", label: "Mosaïque", hint: "Colonnes façon presse, chaque photo garde son format — portraits et paysages mélangés." },
    { value: "defilement", label: "Défilement", hint: "Une photo à la fois, en grand — effet éditorial, pour une séance à raconter." },
    { value: "recit", label: "Récit", hint: "Comme un livre photo : paysages en grand, portraits par deux, des respirations — idéal pour un mariage." },
  ];

  // Styles de galerie (palette et polices de l'aperçu ; la page cliente
  // applique les mêmes dans gallery.css et gallery.js, data-theme).
  var GALLERY_STYLES = [
    { key: "classique", label: "Classique", ideal: "Toutes les séances", bg: "#fdfbf8", head: "linear-gradient(180deg, #f7f2ec, #fdfbf8)", ink: "#2b2521", muted: "#7c716a", accent: "#b98a7a", tile: "#efe6db", radius: 6, fonts: ["cormorant", "jost"] },
    { key: "doux", label: "Doux", ideal: "Naissance, bébé, famille", bg: "#fffaf8", head: "radial-gradient(90% 120% at 50% 0%, #f9e3de, #fffaf8 70%)", ink: "#3b2f2c", muted: "#8c7b76", accent: "#c99a92", tile: "#f5e4df", radius: 12, fonts: ["cormorant", "nunito"] },
    { key: "architectural", label: "Architectural", ideal: "Portrait, entreprise, architecture", bg: "#ffffff", head: "#ffffff", ink: "#0e0e0e", muted: "#6b6b6b", accent: "#111111", tile: "#e4e4e2", radius: 0, fonts: ["josefin", "worksans"] },
    { key: "moderne", label: "Moderne", ideal: "Lifestyle, événement, marque", bg: "#f7f7f5", head: "#f7f7f5", ink: "#141414", muted: "#6e6e69", accent: "#2f5d50", tile: "#e3e3de", radius: 5, fonts: ["manrope", "manrope"] },
    { key: "nuit", label: "Nuit", ideal: "Boudoir, soirée, concert", bg: "#111110", head: "linear-gradient(180deg, #1d1b19, #111110)", ink: "#f3ede4", muted: "#9a9086", accent: "#c8a46e", tile: "#2a2724", radius: 3, fonts: ["cormorant", "jost"] },
    { key: "editorial", label: "Éditorial", ideal: "Mariage, reportage", bg: "#faf8f4", head: "#faf8f4", ink: "#191714", muted: "#7a7368", accent: "#8a7356", tile: "#e6dfd3", radius: 1, fonts: ["bodoni", "karla"] },
    { key: "romantique", label: "Romantique", ideal: "Mariage, fiançailles, couple", bg: "#fffdfb", head: "radial-gradient(80% 120% at 50% 0%, #f7e9df, #fffdfb 72%)", ink: "#2e2622", muted: "#8a7d72", accent: "#b8916b", tile: "#f0e2d7", radius: 5, fonts: ["greatvibes", "lora"] },
    { key: "boheme", label: "Bohème", ideal: "Grossesse, famille en extérieur", bg: "#f8f3ec", head: "linear-gradient(180deg, #efe3d3, #f8f3ec)", ink: "#2f271f", muted: "#857766", accent: "#b4694a", tile: "#e6d8c5", radius: 3, fonts: ["fraunces", "karla"] },
    { key: "galerie", label: "Galerie d'art", ideal: "Portfolio, fine art, mode", bg: "#ffffff", head: "#ffffff", ink: "#111111", muted: "#8a8a8a", accent: "#3c3c3c", tile: "#ededed", radius: 0, fonts: ["marcellus", "worksans"] },
  ];
  // [famille, paramètres Google Fonts, repli, catégorie]
  var GALLERY_FONTS = {
    cormorant: ["Cormorant Garamond", "Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500", "Georgia, serif", "serif"],
    playfair: ["Playfair Display", "Playfair+Display:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif", "serif"],
    bodoni: ["Bodoni Moda", "Bodoni+Moda:ital,wght@0,400;0,500;0,600;1,400", "Didot, Georgia, serif", "serif"],
    fraunces: ["Fraunces", "Fraunces:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif", "serif"],
    dmserif: ["DM Serif Display", "DM+Serif+Display:ital@0;1", "Georgia, serif", "serif"],
    marcellus: ["Marcellus", "Marcellus", "Georgia, serif", "serif"],
    italiana: ["Italiana", "Italiana", "Georgia, serif", "serif"],
    josefin: ["Josefin Sans", "Josefin+Sans:ital,wght@0,300;0,400;0,600;1,400", "sans-serif", "sans"],
    manrope: ["Manrope", "Manrope:wght@300;400;500;600;700", "sans-serif", "sans"],
    montserrat: ["Montserrat", "Montserrat:ital,wght@0,300;0,400;0,500;0,600;1,400", "sans-serif", "sans"],
    syne: ["Syne", "Syne:wght@400;500;600;700", "sans-serif", "sans"],
    greatvibes: ["Great Vibes", "Great+Vibes", "cursive", "script"],
    parisienne: ["Parisienne", "Parisienne", "cursive", "script"],
    jost: ["Jost", "Jost:ital,wght@0,300;0,400;0,500;1,300;1,400", "sans-serif", "sans"],
    nunito: ["Nunito Sans", "Nunito+Sans:ital,wght@0,300;0,400;0,600;1,400", "sans-serif", "sans"],
    worksans: ["Work Sans", "Work+Sans:ital,wght@0,300;0,400;0,500;1,400", "sans-serif", "sans"],
    karla: ["Karla", "Karla:ital,wght@0,300;0,400;0,500;1,400", "sans-serif", "sans"],
    lato: ["Lato", "Lato:ital,wght@0,300;0,400;0,700;1,400", "sans-serif", "sans"],
    inter: ["Inter", "Inter:wght@300;400;500;600", "sans-serif", "sans"],
    lora: ["Lora", "Lora:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif", "serif"],
    ebgaramond: ["EB Garamond", "EB+Garamond:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif", "serif"],
  };
  var TITLE_FONT_KEYS = ["cormorant", "playfair", "bodoni", "fraunces", "dmserif", "marcellus", "italiana", "josefin", "manrope", "montserrat", "syne", "greatvibes", "parisienne"];
  var BODY_FONT_KEYS = ["jost", "nunito", "worksans", "manrope", "karla", "lato", "inter", "lora", "ebgaramond", "montserrat"];

  var state = { view: "list", galleries: [], current: null, config: { previewCols: 2, previewRows: 2 } };
  var el = {
    view: document.getElementById("ad-view"),
    toast: document.getElementById("ad-toast"),
    login: document.getElementById("ad-login"),
    app: document.getElementById("ad-app"),
    account: document.getElementById("ad-current-account"),
    tabs: document.getElementById("ad-tabs"),
    tabOwner: document.getElementById("ad-tab-owner"),
    tabSchool: document.getElementById("ad-tab-school"),
  };

  /* ---------- Langue de l'espace photographe (français / anglais) ---------- */
  // Choisie à l'inscription (?lang=en depuis la page anglaise), modifiable
  // dans Paramètres ; avant connexion : bouton English / Français, puis la
  // dernière langue utilisée dans ce navigateur. L("…", "…") rend le texte
  // dans la langue en cours. Les sections pas encore traduites (réservation,
  // contrats, clients, ventes, portfolio, scolaire) restent en français,
  // avec un bandeau qui le dit.

  var LANG = "fr";
  var LANG_KEY = "holypixx-admin-lang";

  // Néerlandais : dictionnaire indexé par le texte anglais (i18n-nl.js).
  // Une chaîne sans traduction néerlandaise retombe sur le français.
  var NL = window.HOLYPIXX_NL || {};
  var LANGS = ["fr", "en", "nl"];

  // L(fr, en, nl) : nl n'est donné que pour les phrases composées avec des
  // variables (elles ne peuvent pas être une clé du dictionnaire).
  function L(fr, en, nl) {
    if (LANG === "en") return en;
    if (LANG === "nl") return nl !== undefined ? nl : NL[en] || fr;
    return fr;
  }

  // Texte d'une table anglaise (*_EN) dans la langue en cours, hors français.
  function T(en, fr) {
    if (LANG === "nl") return NL[en] || fr || en;
    return en;
  }

  function locale() {
    return LANG === "en" ? "en-GB" : LANG === "nl" ? "nl-BE" : "fr-BE";
  }

  function initialLanguage() {
    var match = /[?&]lang=(en|fr|nl)\b/.exec(location.search + "&" + location.hash);
    if (match) return match[1];
    try {
      var saved = localStorage.getItem(LANG_KEY);
      if (LANGS.indexOf(saved) >= 0) return saved;
    } catch (err) { /* navigation privée */ }
    // Français par défaut, même si le navigateur est en anglais : l'anglais
    // se choisit (page anglaise ?lang=en, bouton « English », Paramètres),
    // pour qu'aucun compte ne naisse en anglais sans qu'on l'ait voulu.
    return "fr";
  }

  // Textes des constantes ci-dessus, en anglais (le français reste la valeur
  // d'origine, gardée à côté pour pouvoir revenir en arrière).
  var EVENT_LABELS_EN = {
    login: "Sign-in", login_failed: "Wrong password", login_expired: "Attempt after expiry", view: "Photo opened",
    select: "Favourite", deselect: "Favourite removed", comment: "Note left", tag: "Colour code set", mark: "Annotated markers",
    validate: "Selection confirmed by the client", capture_suspected: "Screenshot suspected", blur: "Photo blurred",
    print: "Print attempt", devtools: "Developer tools opened",
  };
  var BACKGROUND_PRESETS_EN = ["Default", "Sand", "Rose", "Sage", "Lavender", "Charcoal"];
  var LAYOUT_OPTIONS_EN = {
    grille: ["Grid", "Regular thumbnails — to browse many photos quickly."],
    mosaique: ["Mosaic", "Press-style columns, each photo keeps its shape — portraits and landscapes mixed."],
    defilement: ["Scroll", "One photo at a time, large — an editorial feel, for a session that tells a story."],
    recit: ["Story", "Like a photo book: big landscapes, portraits in pairs, breathing space — ideal for a wedding."],
  };
  var GALLERY_STYLES_EN = {
    classique: ["Classic", "Every session"], doux: ["Soft", "Newborn, baby, family"],
    architectural: ["Architectural", "Portrait, corporate, architecture"], moderne: ["Modern", "Lifestyle, events, brands"],
    nuit: ["Night", "Boudoir, party, concert"], editorial: ["Editorial", "Wedding, documentary"],
    romantique: ["Romantic", "Wedding, engagement, couple"], boheme: ["Boho", "Maternity, outdoor family"],
    galerie: ["Art gallery", "Portfolio, fine art, fashion"],
  };

  function swapTexts() {
    Object.keys(EVENT_LABELS).forEach(function (key) {
      if (!swapTexts.events) swapTexts.events = Object.assign({}, EVENT_LABELS);
      var en = EVENT_LABELS_EN[key];
      EVENT_LABELS[key] = LANG !== "fr" && en ? T(en, swapTexts.events[key]) : swapTexts.events[key];
    });
    BACKGROUND_PRESETS.forEach(function (p, i) {
      if (p.labelFr === undefined) p.labelFr = p.label;
      p.label = LANG !== "fr" ? T(BACKGROUND_PRESETS_EN[i], p.labelFr) : p.labelFr;
    });
    LAYOUT_OPTIONS.forEach(function (o) {
      if (o.labelFr === undefined) { o.labelFr = o.label; o.hintFr = o.hint; }
      var en = LAYOUT_OPTIONS_EN[o.value];
      o.label = LANG !== "fr" && en ? T(en[0], o.labelFr) : o.labelFr;
      o.hint = LANG !== "fr" && en ? T(en[1], o.hintFr) : o.hintFr;
    });
    GALLERY_STYLES.forEach(function (st) {
      if (st.labelFr === undefined) { st.labelFr = st.label; st.idealFr = st.ideal; }
      var en = GALLERY_STYLES_EN[st.key];
      st.label = LANG !== "fr" && en ? T(en[0], st.labelFr) : st.labelFr;
      st.ideal = LANG !== "fr" && en ? T(en[1], st.idealFr) : st.idealFr;
    });
  }

  // Textes fixes de index.html : data-en, data-en-html, data-en-label,
  // data-en-title, data-en-placeholder (le français d'origine est gardé
  // dans data-fr-*, pour revenir en arrière sans recharger).
  function applyStaticLanguage() {
    var pairs = [["data-en", null], ["data-en-html", "html"], ["data-en-label", "aria-label"], ["data-en-title", "title"], ["data-en-placeholder", "placeholder"]];
    pairs.forEach(function (pair) {
      document.querySelectorAll("[" + pair[0] + "]").forEach(function (node) {
        var frKey = pair[0].replace("data-en", "data-fr");
        if (!node.hasAttribute(frKey)) {
          node.setAttribute(frKey, pair[1] === null ? node.textContent : pair[1] === "html" ? node.innerHTML : node.getAttribute(pair[1]) || "");
        }
        var value = LANG === "fr" ? node.getAttribute(frKey) : T(node.getAttribute(pair[0]), node.getAttribute(frKey));
        if (pair[1] === null) node.textContent = value;
        else if (pair[1] === "html") node.innerHTML = value;
        else node.setAttribute(pair[1], value);
      });
    });
    document.querySelectorAll(".ad-lang-switch [data-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-lang") === LANG));
    });
    document.title = L("Espace photographe — Holypixx", "Photographer dashboard — Holypixx");
  }

  function setLanguage(lang, remember) {
    LANG = LANGS.indexOf(lang) >= 0 ? lang : "fr";
    document.documentElement.lang = LANG;
    swapTexts();
    applyStaticLanguage();
    if (remember) {
      try { localStorage.setItem(LANG_KEY, LANG); } catch (err) { /* navigation privée */ }
    }
  }

  // Messages d'erreur du serveur (rédigés en français) : leur traduction
  // quand elle est connue ; sinon le message d'origine, plus précis qu'un
  // message générique.
  var SERVER_EN = {
    "Adresse de retour invalide": "Invalid return URL",
    "Adresse e-mail invalide": "Invalid email address",
    "Ambiance inconnue": "Unknown mood",
    "Au moins 3 caractères": "At least 3 characters",
    "Aucun abonnement à gérer": "No subscription to manage",
    "Aucun fichier reçu": "No file received",
    "Aucune livraison": "No delivery",
    "Aucune musique": "No music",
    "C'est déjà votre adresse actuelle": "That is already your current address",
    "C'est un lien raccourci : ouvrez-le dans votre navigateur, puis copiez l'adresse complète qui s'affiche.": "This is a short link: open it in your browser, then copy the full address that appears.",
    "Ce lien n'est pas valide": "This link is not valid",
    "Ce nom est réservé": "This name is reserved",
    "Ce slug est déjà utilisé": "This link name is already taken",
    "Ce sous-domaine est déjà pris": "This subdomain is already taken",
    "Cette adresse est déjà utilisée par un autre compte": "This address is already used by another account",
    "Cette commande a déjà été transmise au laboratoire": "This order has already been sent to the lab",
    "Cette formule n'est pas encore ouverte.": "This plan is not open yet.",
    "Cette formule s'active sans paiement, depuis l'onglet Abonnement.": "This plan is activated without payment, from the Subscription tab.",
    "Cette photo n'est pas dans la galerie": "This photo is not in the gallery",
    "Cette session de paiement ne vous appartient pas": "This payment session does not belong to you",
    "Clé Prodigi invalide": "Invalid Prodigi key",
    "Clé forensique non configurée sur ce serveur": "Forensic key not configured on this server",
    "Code de parrainage inconnu": "Unknown referral code",
    "Collez le lien d'un morceau ou d'une playlist": "Paste the link of a track or a playlist",
    "Commande introuvable": "Order not found",
    "Compte introuvable": "Account not found",
    "Couleur invalide (format #rrggbb)": "Invalid colour (#rrggbb format)",
    "Date d'expiration illisible": "Unreadable expiry date",
    "Dimensions invalides": "Invalid dimensions",
    "Déposez d'abord les photos à livrer": "Upload the photos to deliver first",
    "E-mail du client invalide": "Invalid client email",
    "E-mail et mot de passe requis": "Email and password required",
    "E-mail ou mot de passe incorrect": "Incorrect email or password",
    "Empreinte CRC-32 manquante (envoyez le fichier depuis l'interface d'administration)": "Missing CRC-32 checksum (upload the file from the dashboard)",
    "Enregistrez d'abord votre clé Prodigi": "Save your Prodigi key first",
    "Erreur interne": "Internal error",
    "Facture introuvable": "Invoice not found",
    "Fichier d'impression introuvable": "Print file not found",
    "Fichier d'impression trop volumineux": "Print file too large",
    "Fichier indisponible": "File unavailable",
    "Fichier introuvable": "File not found",
    "Fichier trop volumineux": "File too large",
    "Fichier trop volumineux (15 Mo maximum)": "File too large (15 MB maximum)",
    "Fichier trop volumineux (80 Mo maximum)": "File too large (80 MB maximum)",
    "Fichier vide": "Empty file",
    "Format introuvable": "Product not found",
    "Formats acceptés : JPEG, PNG, TIFF, WebP, HEIC": "Accepted formats: JPEG, PNG, TIFF, WebP, HEIC",
    "Formule inconnue": "Unknown plan",
    "Frais de port hors Europe invalides": "Invalid shipping cost outside Europe",
    "Frais de port invalides": "Invalid shipping cost",
    "Galerie introuvable": "Gallery not found",
    "Identifiant de photo déjà utilisé": "Photo ID already used",
    "Identifiant de photo invalide": "Invalid photo ID",
    "Image illisible (JPEG, PNG ou WebP attendu)": "Unreadable image (JPEG, PNG or WebP expected)",
    "Image introuvable": "Image not found",
    "Image trop lourde (40 Mo maximum)": "Image too large (40 MB maximum)",
    "Interdit": "Forbidden",
    "Introuvable": "Not found",
    "La boutique de tirages n'est pas ouverte sur cette galerie": "The print shop is not open on this gallery",
    "Langue inconnue": "Unknown language",
    "Le compte propriétaire a déjà toutes les fonctionnalités.": "The owner account already has every feature.",
    "Le libellé est requis": "A label is required",
    "Le nom du studio est requis": "Studio name is required",
    "Le paiement des abonnements n'est pas encore configuré sur la plateforme.": "Subscription payments are not configured on the platform yet.",
    "Le paiement en ligne n'est pas encore activé": "Online payment is not enabled yet",
    "Le paiement en ligne n'est pas encore configuré sur cette plateforme": "Online payment is not configured on this platform yet",
    "Le titre est requis": "A title is required",
    "Lettres minuscules, chiffres et tirets seulement (30 caractères maximum, sans tiret au début ni à la fin)": "Lowercase letters, digits and hyphens only (30 characters maximum, no hyphen at the start or end)",
    "Lien Deezer non reconnu : copiez le lien d'un titre, d'un album ou d'une playlist.": "Deezer link not recognised: copy the link of a track, an album or a playlist.",
    "Lien SoundCloud non reconnu : copiez le lien d'un morceau ou d'une playlist.": "SoundCloud link not recognised: copy the link of a track or a playlist.",
    "Impossible d'ouvrir l'aperçu": "Couldn't open the preview",
    "Lien Spotify non reconnu : copiez le lien d'un titre, d'un album ou d'une playlist (Partager → Copier le lien).": "Spotify link not recognised: copy the link of a track, an album or a playlist (Share → Copy link).",
    "Lien Vimeo non reconnu : copiez le lien de la vidéo.": "Vimeo link not recognised: copy the link of the video.",
    "Lien YouTube non reconnu : copiez le lien d'une vidéo ou d'une playlist.": "YouTube link not recognised: copy the link of a video or a playlist.",
    "Lien YouTube non reconnu : copiez le lien de la vidéo (Partager → Copier le lien).": "YouTube link not recognised: copy the link of the video (Share → Copy link).",
    "Lien et mot de passe requis": "Link and password required",
    "Lien invalide": "Invalid link",
    "Lien invalide ou expiré": "Invalid or expired link",
    "Lien de confirmation invalide ou expiré.": "Invalid or expired confirmation link.",
    "Livraison trop volumineuse (4 Go maximum par galerie)": "Delivery too large (4 GB maximum per gallery)",
    "Merci d'accepter les conditions d'utilisation et la politique de confidentialité": "Please accept the terms of use and the privacy policy",
    "Mise en page inconnue": "Unknown layout",
    "Morceau inconnu": "Unknown track",
    "Morceau introuvable dans la bibliothèque": "Track not found in the library",
    "Mot de passe actuel incorrect": "Current password is incorrect",
    "Mot de passe incorrect": "Incorrect password",
    "Mot de passe trop court (10 caractères minimum)": "Password too short (10 characters minimum)",
    "Mot de passe trop court (8 caractères minimum)": "Password too short (8 characters minimum)",
    "Nombre de photos incluses invalide": "Invalid number of included photos",
    "Non connecté": "Not signed in",
    "Nouveau mot de passe trop court (10 caractères minimum)": "New password too short (10 characters minimum)",
    "Options (attributs) invalides": "Invalid options (attributes)",
    "Options (attributs) invalides : un objet JSON est attendu": "Invalid options (attributes): a JSON object is expected",
    "Pays de livraison non proposé": "Shipping country not offered",
    "Photo introuvable": "Photo not found",
    "Photo trop lourde (40 Mo maximum)": "Photo too large (40 MB maximum)",
    "Police de texte inconnue": "Unknown body font",
    "Police de titre inconnue": "Unknown title font",
    "Prix du supplément invalide": "Invalid extra photo price",
    "Prix invalide": "Invalid price",
    "Produit inconnu": "Unknown product",
    "Requête invalide": "Invalid request",
    "Référence (SKU) Prodigi invalide": "Invalid Prodigi SKU",
    "Session invalide": "Invalid session",
    "Session invalide ou expirée": "Invalid or expired session",
    "Seul le format MP3 est accepté": "Only MP3 files are accepted",
    "Seuls les liens Spotify, Deezer, SoundCloud et YouTube sont acceptés.": "Only Spotify, Deezer, SoundCloud and YouTube links are accepted.",
    "Seuls les liens YouTube et Vimeo sont acceptés pour la vidéo d'en-tête.": "Only YouTube and Vimeo links are accepted for the header video.",
    "Si un compte existe avec cette adresse, un lien vient d'être envoyé.": "If an account exists with this address, a link has just been sent.",
    "Slug invalide (minuscules, chiffres et tirets, 2 à 61 caractères)": "Invalid link name (lowercase letters, digits and hyphens, 2 to 61 characters)",
    "Source de musique inconnue": "Unknown music source",
    "Stripe a refusé la demande de paiement": "Stripe declined the payment request",
    "Style inconnu": "Unknown style",
    "Titre requis": "Title required",
    "Trop de tentatives. Réessayez dans quelques minutes.": "Too many attempts. Try again in a few minutes.",
    "Un compte existe déjà avec cette adresse e-mail": "An account already exists with this email address",
    "Vous avez déjà un abonnement : changez de formule depuis « Gérer mon abonnement ».": "You already have a subscription: change plan from “Manage my subscription”.",
    "Vous avez déjà un abonnement en cours : il vient d'être enregistré, rechargez la page.": "You already have an active subscription: it has just been recorded, reload the page.",
    "Vous avez un abonnement en cours : résiliez-le d'abord depuis « Gérer mon abonnement », ou passez à Studio qui comprend déjà le scolaire.": "You have an active subscription: cancel it first from “Manage my subscription”, or switch to Studio, which already includes schools.",
    "Worker injoignable": "Server unreachable",
    "Inscription refusée": "Sign-up refused",
    "Connexion refusée": "Sign-in refused",
    "Réinitialisation refusée": "Reset refused",
    "Confirmation refusée": "Confirmation refused",
    "Vous avez déjà une galerie de démonstration": "You already have a demo gallery",
    "Votre formule vous est offerte : aucun abonnement à prendre.": "Your plan is offered to you: no subscription needed.",
    "Échec de l'analyse de l'image": "Image analysis failed",
    "Impossible de démarrer la connexion à Stripe": "Could not start the Stripe connection",
    "Impossible de générer un identifiant unique": "Could not generate a unique ID",
  };
  // Messages composés côté serveur (formule, quota, stockage).
  var FEATURE_LABELS_EN = {
    "La boutique de tirages": "The print shop",
    "Le paiement en ligne des suppléments": "Online payment for extra photos",
    "Les campagnes de vente": "Sales campaigns",
    "L'adresse à votre nom": "A gallery address in your name",
    "Le module écoles, crèches et clubs": "The schools, nurseries and clubs module",
    "La réservation en ligne": "Online booking",
    "Les devis et contrats signés en ligne": "Quotes and contracts signed online",
    "Cette fonctionnalité": "This feature",
  };
  var PLAN_LABELS_FR_EN = { "Découverte": "Free", "Essentiel": "Essentials", "Pro": "Pro", "Scolaire": "School", "Studio": "Studio", "payante": "paid" };
  function sizeEn(text) {
    return text.replace(",", ".").replace(/ To$/, " TB").replace(/ Go$/, " GB").replace(/ Mo$/, " MB");
  }
  var SERVER_EN_PATTERNS = [
    [/^(.+?) (?:est incluse|est inclus|sont inclus|sont incluses) à partir de la formule (\S+) \(onglet Abonnement\)\.$/, function (m) {
      return (FEATURE_LABELS_EN[m[1]] || m[1]) + " is included from the " + (PLAN_LABELS_FR_EN[m[2]] || m[2]) + " plan (Subscription tab).";
    }],
    [/^Votre formule (\S+) permet (\d+) galeries actives\./, function (m) {
      return "Your " + (PLAN_LABELS_FR_EN[m[1]] || m[1]) + " plan allows " + m[2] + " active galleries. Delete a gallery or let one expire, or upgrade your plan (Subscription tab).";
    }],
    [/^Votre espace de stockage est plein \((.+?) avec la formule (\S+)\)\./, function (m) {
      return "Your storage is full (" + sizeEn(m[1]) + " with the " + (PLAN_LABELS_FR_EN[m[2]] || m[2]) + " plan). Delete old galleries or deliveries, or upgrade your plan (Subscription tab).";
    }],
    [/^Au plus (\d+) formats$/, function (m) { return "At most " + m[1] + " products"; }],
    [/^(\d+) fichiers maximum par galerie$/, function (m) { return m[1] + " files maximum per gallery"; }],
    [/^Erreur HTTP (\d+)$/, function (m) { return "HTTP error " + m[1]; }],
  ];
  // Mêmes messages, en néerlandais (même ordre que SERVER_EN_PATTERNS).
  var PLAN_LABELS_FR_NL = { "Découverte": "Ontdekken", "Essentiel": "Essentieel", "Pro": "Pro", "Scolaire": "School", "Studio": "Studio", "payante": "betalende" };
  function featureNl(fr) { return FEATURE_LABELS_EN[fr] ? T(FEATURE_LABELS_EN[fr], fr) : fr; }
  var SERVER_NL_PATTERNS = [
    function (m) { return featureNl(m[1]) + " zit in de formule " + (PLAN_LABELS_FR_NL[m[2]] || m[2]) + " en hoger (tabblad Abonnement)."; },
    function (m) { return "Met je formule " + (PLAN_LABELS_FR_NL[m[1]] || m[1]) + " heb je " + m[2] + " actieve galerijen. Verwijder een galerij of laat er een verlopen, of kies een hogere formule (tabblad Abonnement)."; },
    function (m) { return "Je opslagruimte is vol (" + m[1].replace(/ To$/, " TB").replace(/ Go$/, " GB").replace(/ Mo$/, " MB") + " met de formule " + (PLAN_LABELS_FR_NL[m[2]] || m[2]) + "). Verwijder oude galerijen of leveringen, of kies een hogere formule (tabblad Abonnement)."; },
    function (m) { return "Maximaal " + m[1] + " formaten"; },
    function (m) { return "Maximaal " + m[1] + " bestanden per galerij"; },
    function (m) { return "HTTP-fout " + m[1]; },
  ];
  function serverText(message) {
    if (LANG === "fr" || !message) return message;
    if (SERVER_EN[message]) return T(SERVER_EN[message], message);
    for (var i = 0; i < SERVER_EN_PATTERNS.length; i++) {
      var m = SERVER_EN_PATTERNS[i][0].exec(message);
      if (m) return LANG === "en" ? SERVER_EN_PATTERNS[i][1](m) : SERVER_NL_PATTERNS[i](m);
    }
    return message;
  }

  // Sections pas encore traduites : un bandeau le dit, en anglais.
  var UNTRANSLATED_TABS = { clients: 1, mailing: 1, booking: 1, giftcards: 1, contracts: 1, sales: 1, portfolio: 1, school: 1, owner: 1 };

  // En néerlandais, les sections encore en français portent un bandeau
  // d'inscription à la newsletter (POST /local/newsletter → newsletter.js).
  // Le bandeau est remis en tête de #ad-view après chaque rendu.
  var NL_NEWS_KEY = "holypixx-nl-news";
  var nlNewsWanted = false;
  var nlNewsObserver = null;

  function nlNewsJoined() {
    try { return localStorage.getItem(NL_NEWS_KEY) === "1"; } catch (err) { return false; }
  }

  function nlNewsHtml() {
    var lead = "<strong>Dit gedeelte is nog in het Frans.</strong> ";
    if (nlNewsJoined()) {
      return '<p class="ad-nl-news-lead">' + lead + "Je staat op de lijst voor de nieuwsbrief: we laten je weten zodra er meer in het Nederlands klaarstaat.</p>";
    }
    var email = (state && state.me && state.me.email) || "";
    return '<p class="ad-nl-news-lead">' + lead + "Wil je meer in het Nederlands? Schrijf je in op de nieuwsbrief: we laten je weten zodra er nieuwe vertalingen klaarstaan.</p>" +
      '<form class="ad-nl-news-form" novalidate>' +
      '<label class="ad-nl-news-email"><span class="ad-visually-hidden">E-mailadres</span>' +
      '<input type="email" name="email" required autocomplete="email" placeholder="jij@jouwstudio.be" value="' + esc(email) + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary">Inschrijven</button>' +
      '<label class="ad-nl-news-consent"><input type="checkbox" name="consent" /> <span>Ik wil de nieuwsbrief van Holypixx in het Nederlands ontvangen. Uitschrijven kan altijd.</span></label>' +
      "</form>" +
      '<p class="ad-nl-news-status" role="status" aria-live="polite"></p>';
  }

  function placeNlNews() {
    if (!el.view) return;
    var banner = document.getElementById("ad-nl-news");
    if (!nlNewsWanted) { if (banner) banner.remove(); return; }
    if (banner && el.view.firstElementChild === banner) return;
    if (!banner) {
      banner = document.createElement("aside");
      banner.id = "ad-nl-news";
      banner.className = "ad-nl-news";
      banner.setAttribute("lang", "nl");
      banner.setAttribute("aria-label", "Nieuwsbrief");
      banner.innerHTML = nlNewsHtml();
      banner.addEventListener("submit", submitNlNews);
    }
    el.view.insertBefore(banner, el.view.firstChild);
  }

  async function submitNlNews(event) {
    event.preventDefault();
    var form = event.target;
    var status = form.parentNode.querySelector(".ad-nl-news-status");
    var email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status.textContent = "Vul een geldig e-mailadres in."; form.email.focus(); return; }
    if (!form.consent.checked) { status.textContent = "Vink het vakje aan om de nieuwsbrief te ontvangen."; form.consent.focus(); return; }
    var button = form.querySelector("button");
    button.disabled = true;
    try {
      await api("POST", "/newsletter", { email: email, lang: "nl", consent: true });
      try { localStorage.setItem(NL_NEWS_KEY, "1"); } catch (err) { /* navigation privée */ }
      var banner = document.getElementById("ad-nl-news");
      banner.innerHTML = '<p class="ad-nl-news-lead"><strong>Bedankt, je bent ingeschreven!</strong> We laten je weten zodra er meer in het Nederlands klaarstaat.</p>';
    } catch (err) {
      status.textContent = err.message || "Inschrijven lukt niet. Probeer het later opnieuw.";
      button.disabled = false;
    }
  }

  function showDutchNewsletter(on) {
    nlNewsWanted = !!on;
    var banner = document.getElementById("ad-nl-news");
    if (banner && !nlNewsWanted) banner.remove();
    if (!nlNewsObserver && el.view && typeof MutationObserver !== "undefined") {
      nlNewsObserver = new MutationObserver(placeNlNews);
      nlNewsObserver.observe(el.view, { childList: true });
    }
    placeNlNews();
  }

  setLanguage(initialLanguage(), false);
  var langSwitch = document.getElementById("ad-lang-switch");
  if (langSwitch) {
    langSwitch.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-lang]");
      if (btn) setLanguage(btn.getAttribute("data-lang"), true);
    });
  }

  /* ---------- Onglets (Galeries / Facturation / Paramètres) ---------- */
  // Purement visuel : chaque écran reste atteignable par son propre lien de
  // hachage (#/facturation, #/parametres…) — les onglets ne sont qu'un
  // raccourci qui reflète, et met à jour, ce même état.

  function setActiveTab(name) {
    stopTrackPreview();
    if (el.view) {
      if (LANG === "en" && UNTRANSLATED_TABS[name]) el.view.setAttribute("data-untranslated", "This section is still in French — its English version is on its way.");
      else el.view.removeAttribute("data-untranslated");
      showDutchNewsletter(LANG === "nl" && UNTRANSLATED_TABS[name]);
    }
    if (!el.tabs) return;
    el.tabs.querySelectorAll(".ad-tab").forEach(function (btn) {
      var active = btn.getAttribute("data-tab") === name;
      btn.classList.toggle("ad-tab-active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
  }

  if (el.tabs) {
    el.tabs.addEventListener("click", function (event) {
      var btn = event.target.closest(".ad-tab");
      if (!btn) return;
      var tab = btn.getAttribute("data-tab");
      if (tab === "galleries") renderList();
      else if (tab === "planning") renderPlanning();
      else if (tab === "sales") renderSales();
      else if (tab === "insights") renderInsights();
      else if (tab === "booking") renderBooking();
      else if (tab === "giftcards") renderGiftCards();
      else if (tab === "clients") renderClients();
      else if (tab === "mailing") renderMailing();
      else if (tab === "contracts") renderContracts();
      else if (tab === "press") renderPress();
      else if (tab === "portfolio") renderPortfolio();
      else if (tab === "billing") renderBilling();
      else if (tab === "shop") renderShop();
      else if (tab === "subscription") renderSubscription();
      else if (tab === "settings") renderSettings();
      else if (tab === "owner") renderOwner();
      else if (tab === "feedback") renderFeedback();
      else if (tab === "school") renderSchool();
    });
  }

  /* ---------- Session ---------- */

  var LOGIN_CARD_IDS = ["ad-login-card", "ad-signup-card", "ad-forgot-card", "ad-reset-card"];

  function showLoginCard(visibleId) {
    if (typeof lumi !== "undefined") lumi.stop();
    var helpSheet = document.getElementById("ad-help");
    if (helpSheet) helpSheet.hidden = true;
    el.app.hidden = true;
    el.login.hidden = false;
    LOGIN_CARD_IDS.forEach(function (id) {
      document.getElementById(id).hidden = id !== visibleId;
    });
  }

  function showLogin() {
    // Le bouton « Créer un compte » du site mène à #/inscription.
    var signup = location.hash.indexOf("#/inscription") === 0;
    showLoginCard(signup ? "ad-signup-card" : "ad-login-card");
    if (signup) trackSignupView();
  }

  // Parcours d'inscription (worker/src/funnel.js) : page du site et source
  // d'arrivée (#/inscription?from=mariage&src=google), gardées le temps de
  // s'inscrire puis enregistrées sur le compte. L'ouverture de l'écran
  // d'inscription est comptée une fois par session, sans donnée personnelle.
  var ARRIVAL_KEY = "holypixx-arrivee";
  function signupArrival() {
    var from = /[?&]from=([a-z0-9-]{1,40})/.exec(location.hash);
    var src = /[?&]src=([a-z0-9-]{1,40})/.exec(location.hash);
    var arrival = { page: from ? from[1] : "", source: src ? src[1] : "" };
    try {
      if (arrival.page || arrival.source) sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify(arrival));
      else arrival = JSON.parse(sessionStorage.getItem(ARRIVAL_KEY) || "null") || arrival;
    } catch (err) { /* navigation privée : l'adresse suffit */ }
    return arrival;
  }
  function trackSignupView() {
    var seen = false;
    try { seen = sessionStorage.getItem("holypixx-inscription-vue") === "1"; sessionStorage.setItem("holypixx-inscription-vue", "1"); } catch (err) { seen = false; }
    if (seen || navigator.webdriver) return;
    var arrival = signupArrival();
    fetch("/local/funnel", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ step: "signup_view", page: arrival.page, source: arrival.source || "direct" }),
    }).catch(function () { /* mesure perdue, sans conséquence */ });
  }

  // Lien de parrainage (holypixx.com/?parrain=CODE → #/inscription?parrain=CODE) :
  // le code est gardé dans le navigateur le temps de s'inscrire.
  var REFERRAL_KEY = "holypixx-parrain";
  function referralCode() {
    var match = /[?&]parrain=([A-Za-z0-9-]{6,20})/.exec(location.hash + "&" + location.search);
    var code = match ? match[1].toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
    try {
      if (code) localStorage.setItem(REFERRAL_KEY, code);
      else code = localStorage.getItem(REFERRAL_KEY) || "";
    } catch (err) { /* navigation privée : le code de l'adresse suffit */ }
    return code;
  }
  async function showReferralBanner() {
    var code = referralCode();
    var banner = document.getElementById("ad-signup-referral");
    if (!code || !banner) return;
    try {
      var response = await fetch("/local/referral/" + encodeURIComponent(code));
      if (!response.ok) return;
      var data = await response.json();
      banner.innerHTML = L(
        "<strong>" + esc(data.studio) + "</strong> vous parraine : −" + Number(data.discountPercent) + " % sur votre mois suivant, dès votre premier paiement.",
        "<strong>" + esc(data.studio) + "</strong> referred you: " + Number(data.discountPercent) + "% off your following month, from your first payment.",
        "<strong>" + esc(data.studio) + "</strong> heeft je doorverwezen: " + Number(data.discountPercent) + "% korting op je volgende maand, vanaf je eerste betaling."
      );
      banner.hidden = false;
    } catch (err) { /* sans bandeau, l'inscription garde le code */ }
  }
  showReferralBanner();

  function showApp(photographer) {
    setLanguage(photographer.uiLanguage, true);
    el.login.hidden = true;
    el.app.hidden = false;
    if (el.account) {
      el.account.textContent = (photographer.studioName || photographer.email) + L(" · Galeries protégées", " · Protected galleries");
      el.account.title = el.account.textContent;
    }
    state.isOwner = Boolean(photographer.isOwner);
    state.me = photographer;
    if (el.tabOwner) el.tabOwner.hidden = !state.isOwner;
    if (el.tabSchool) el.tabSchool.hidden = !photographer.schoolTab;
    if (typeof lumi !== "undefined") lumi.start(photographer);
  }

  /* ---------- Requêtes ---------- */

  async function api(method, path, body) {
    var response = await fetch("/local" + path, {
      method: method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    // La session a expiré, ou a été révoquée entre-temps : plutôt que de
    // laisser chaque appelant deviner pourquoi sa requête échoue, on montre
    // l'écran de connexion directement.
    if (response.status === 401) {
      showLogin();
      throw new Error(L("Session expirée — reconnectez-vous.", "Session expired — please sign in again."));
    }
    var data = null;
    try {
      data = await response.json();
    } catch (err) {
      /* réponse vide, sans conséquence */
    }
    if (!response.ok) {
      var message = serverText((data && data.error) || ("Erreur HTTP " + response.status));
      var error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function uploadPhoto(slug, file, position, onProgress) {
    return new Promise(function (resolve, reject) {
      var form = new FormData();
      form.append("file", file, file.name);
      form.append("position", String(position));

      var xhr = new XMLHttpRequest();
      xhr.open("POST", "/local/galleries/" + encodeURIComponent(slug) + "/photos");
      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
      };
      xhr.onload = function () {
        var data = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch (err) {
          /* réponse illisible : traité ci-dessous comme une erreur */
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else if (xhr.status === 408) reject(Object.assign(new Error(L("Envoi trop lent : délai dépassé (408). Vérifiez la connexion puis réessayez.", "Upload too slow: timed out (408). Check your connection and retry.")), { status: 408 }));
        else reject(Object.assign(new Error(serverText(data && data.error) || L("Échec de l'envoi (", "Upload failed (") + xhr.status + ")"), { status: xhr.status }));
      };
      xhr.onerror = function () {
        reject(Object.assign(new Error(L("Connexion au serveur d'administration perdue", "Lost connection to the dashboard server")), { status: 0 }));
      };
      xhr.send(form);
    });
  }

  // Serveur momentanément indisponible (redémarrage, mise à jour : connexion
  // coupée, 502, 503, 504), délai dépassé (408) ou trop de requêtes (429) :
  // la photo est renvoyée d'elle-même, quatre fois au
  // plus, sur près d'une minute et demie — le temps qu'un serveur redémarré
  // réponde à nouveau —, plutôt que de rester en échec. Une photo refusée
  // (fichier illisible, quota) ne l'est pas.
  var UPLOAD_RETRY_DELAYS = [5000, 15000, 30000, 45000];
  var TRANSIENT_UPLOAD_STATUSES = [0, 408, 429, 502, 503, 504];
  function uploadPhotoWithRetry(slug, file, position, onProgress, onRetry) {
    var attempt = 0;
    function tryOnce() {
      return uploadPhoto(slug, file, position, onProgress).catch(function (err) {
        var transient = TRANSIENT_UPLOAD_STATUSES.indexOf(err.status) !== -1;
        if (!transient || attempt >= UPLOAD_RETRY_DELAYS.length) throw err;
        var wait = UPLOAD_RETRY_DELAYS[attempt];
        attempt++;
        if (onRetry) onRetry(attempt);
        return new Promise(function (resolve) { setTimeout(resolve, wait); }).then(tryOnce);
      });
    }
    return tryOnce();
  }

  /* ---------- Utilitaires d'interface ---------- */

  function toast(message, isError) {
    el.toast.textContent = message;
    el.toast.className = "ad-toast ad-toast-visible" + (isError ? " ad-toast-error" : "");
    el.toast.hidden = false;
    clearTimeout(toast._t);
    // Un message long (mode d'emploi) reste affiché le temps d'être lu.
    toast._t = setTimeout(function () {
      el.toast.hidden = true;
    }, Math.max(4200, message.length * 60));
  }

  // Échappement générique : sûr aussi bien dans un nœud texte que dans la
  // valeur d'un attribut (guillemets compris), pour ne pas dépendre du
  // contexte à chaque site d'appel.
  function esc(str) {
    var div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function formatDate(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  }

  function formatDateTime(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function openModal(id) {
    document.getElementById(id).hidden = false;
  }
  function closeModal(id) {
    document.getElementById(id).hidden = true;
  }

  function confirmAction(text, onConfirm) {
    document.getElementById("ad-confirm-text").textContent = text;
    openModal("ad-confirm-modal");
    var okBtn = document.getElementById("ad-confirm-ok");
    var handler = function () {
      closeModal("ad-confirm-modal");
      okBtn.removeEventListener("click", handler);
      onConfirm();
    };
    okBtn.addEventListener("click", handler);
  }

  // Échap ferme la fenêtre ouverte, comme un clic sur le fond.
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    var open = document.querySelectorAll(".ad-modal-backdrop:not([hidden])");
    if (open.length) open[open.length - 1].hidden = true;
  });

  document.addEventListener("click", function (event) {
    if (event.target.matches("[data-close-modal]")) {
      var backdrop = event.target.closest(".ad-modal-backdrop");
      if (backdrop) backdrop.hidden = true;
    }
    if (event.target.matches(".ad-modal-backdrop")) event.target.hidden = true;
    var copyBtn = event.target.closest("[data-copy]");
    if (copyBtn) {
      var input = document.getElementById(copyBtn.getAttribute("data-copy"));
      navigator.clipboard.writeText(input.value).then(function () {
        toast(L("Copié dans le presse-papiers.", "Copied to the clipboard."));
      }).catch(function () {
        input.select();
        toast(L("Sélectionné — copiez avec Ctrl/Cmd + C.", "Selected — copy with Ctrl/Cmd + C."));
      });
    }
  });

  /* ---------- Vue : liste des galeries ---------- */

  function galleryStatus(gallery) {
    if (gallery.expires_at && gallery.expires_at * 1000 < Date.now()) {
      return { label: L("Expirée", "Expired"), cls: "ad-badge-expired" };
    }
    if (gallery.expires_at) {
      return { label: L("Expire le ", "Expires on ") + formatDate(gallery.expires_at), cls: "ad-badge-soon" };
    }
    return { label: L("Sans expiration", "No expiry"), cls: "" };
  }

  // Types de séance (même liste que worker/src/insights.js, SESSION_TYPES).
  // Vide = deviné d'après le titre de la galerie dans les statistiques.
  var SESSION_TYPES = [
    ["grossesse", "Grossesse", "Maternity"], ["naissance", "Naissance", "Newborn"], ["bebe", "Bébé", "Baby"],
    ["smash", "Smash cake · anniversaire", "Cake smash · birthday"], ["enfant", "Enfant", "Child"], ["famille", "Famille", "Family"],
    ["couple", "Couple", "Couple"], ["mariage", "Mariage", "Wedding"], ["bapteme", "Baptême · communion", "Christening · communion"],
    ["portrait", "Portrait · pro", "Portrait · business"], ["mini", "Mini-séance", "Mini session"], ["evenement", "Événement", "Event"],
    ["autre", "Autre", "Other"],
  ];
  function sessionTypeLabel(key) {
    var t = SESSION_TYPES.find(function (x) { return x[0] === key; });
    return t ? L(t[1], t[2]) : L("Non classée", "Not classified");
  }
  function sessionTypeOptions(selected, emptyLabel) {
    return '<option value="">' + esc(emptyLabel) + "</option>" + SESSION_TYPES.map(function (t) {
      return '<option value="' + t[0] + '"' + (t[0] === selected ? " selected" : "") + ">" + esc(L(t[1], t[2])) + "</option>";
    }).join("");
  }

  function openCreateModal() {
    galleryForBooking = "";
    var form = document.getElementById("ad-create-form");
    form.reset();
    form.sessionType.innerHTML = sessionTypeOptions("", L("Deviné d'après le titre", "Guessed from the title"));
    // Style de départ : celui des paramètres, modifiable ici et ensuite.
    var preferred = (state.me && state.me.defaultTheme) || "classique";
    form.theme.innerHTML = GALLERY_STYLES.map(function (s) {
      return '<option value="' + s.key + '"' + (s.key === preferred ? " selected" : "") + ">" + esc(s.label) + " — " + esc(s.ideal.toLowerCase()) + "</option>";
    }).join("");
    // Langue du client : celle de l'espace photographe, au départ.
    form.language.value = LANG;
    mountClientPicker(document.getElementById("ad-create-cpick"), { form: form, fields: { name: "clientName", email: "clientEmail" } });
    document.getElementById("ad-create-error").hidden = true;
    openModal("ad-create-modal");
  }

  // Bandeau de compteurs en aperçu sur l'onglet Galeries : un coup d'œil sur
  // l'activité du compte avant même d'ouvrir une galerie. Purement affiché —
  // aucune de ces valeurs n'est modifiable ici.
  function statTile(label, value, sub, cls) {
    return (
      '<div class="ad-stat' + (cls ? " " + cls : "") + '">' +
      '<p class="ad-stat-value">' + esc(value) + "</p>" +
      '<p class="ad-stat-label">' + esc(label) + "</p>" +
      (sub ? '<p class="ad-stat-sub">' + esc(sub) + "</p>" : "") +
      "</div>"
    );
  }

  function statsHtml(stats) {
    return (
      '<div class="ad-stats">' +
      statTile(L("Galeries créées", "Galleries created"), stats.galleriesCount) +
      statTile(L("Ventes effectuées", "Sales made"), stats.salesCount) +
      statTile(L("Montant encaissé", "Amount received"), formatEuros(stats.salesAmountCents)) +
      statTile(L("Suppléments en ordre", "Extras paid"), stats.extrasPaidCount, "", stats.extrasPaidCount > 0 ? "ad-stat-success" : "") +
      statTile(
        L("Suppléments en attente", "Extras pending"),
        stats.extrasDueCount,
        stats.extrasDueCount > 0 ? formatEuros(stats.extrasDueAmountCents) + L(" à régler", " due") : "",
        stats.extrasDueCount > 0 ? "ad-stat-warn" : ""
      ) +
      "</div>"
    );
  }

  async function renderList(skipHash) {
    if (!skipHash && location.hash) history.pushState(null, "", location.pathname);
    setActiveTab("galleries");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement des galeries…", "Loading galleries…") + "</p>";
    var data;
    try {
      data = await api("GET", "/galleries");
    } catch (err) {
      el.view.innerHTML =
        '<div class="ad-error-panel"><h2>' + L("Impossible de joindre le Worker", "Can't reach the server") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    state.galleries = data.galleries;

    // Purement informatif : un échec ici ne doit jamais empêcher de voir ou
    // gérer ses galeries, donc on se contente de masquer le bandeau plutôt
    // que de faire échouer toute la vue.
    var stats = null;
    try {
      stats = await api("GET", "/stats");
    } catch (err) {
      stats = null;
    }
    var statsBar = stats ? statsHtml(stats) : "";

    var header =
      '<div class="ad-section-header">' +
      "<h2>" + L("Vos galeries", "Your galleries") + "</h2>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-new-gallery">' + L("+ Nouvelle galerie", "+ New gallery") + "</button>" +
      "</div>";

    if (state.galleries.length === 0) {
      el.view.innerHTML =
        statsBar +
        header +
        '<div class="ad-empty"><h2>' + L("Aucune galerie pour le moment", "No galleries yet") + "</h2>" +
        "<p>" + L("Cliquez sur « Nouvelle galerie » pour envoyer votre première séance — ou voyez d'abord ce que vit votre client, avec une galerie de démonstration toute prête.",
          "Click “New gallery” to send your first session — or first see what your client experiences, with a ready-made demo gallery.") + "</p>" +
        '<button type="button" class="ad-btn" id="ad-start-demo">' + L("Voir une galerie de démonstration", "See a demo gallery") + "</button></div>";
      document.getElementById("ad-new-gallery").addEventListener("click", openCreateModal);
      document.getElementById("ad-start-demo").addEventListener("click", async function () {
        this.disabled = true;
        try {
          var demo = await api("POST", "/demo");
          renderDetail(demo.slug);
        } catch (err) {
          this.disabled = false;
          toast(err.message, true);
        }
      });
      return;
    }

    var rows = state.galleries.map(function (g) {
      var status = galleryStatus(g);
      return (
        '<article class="ad-card" data-slug="' + esc(g.slug) + '" tabindex="0" role="button">' +
        '<div class="ad-card-main">' +
        "<h3>" + esc(g.title) + "</h3>" +
        '<p class="ad-card-sub">' + (g.client_name ? esc(g.client_name) + " · " : "") + esc(g.slug) + "</p>" +
        "</div>" +
        '<div class="ad-card-meta">' +
        "<span>" + g.photo_count + (g.photo_count === 1 ? " photo" : " photos") + "</span>" +
        (g.selected_count > 0
          ? '<span class="ad-badge ad-badge-selected">♥ ' + g.selected_count + "</span>"
          : "") +
        (g.comment_count > 0
          ? '<span class="ad-badge ad-badge-comment">💬 ' + g.comment_count + "</span>"
          : "") +
        (g.due_total_cents > 0
          ? '<span class="ad-badge ad-badge-due">💶 ' + formatEuros(g.due_total_cents) + "</span>"
          : "") +
        (g.selection_done_at
          ? '<span class="ad-badge ad-badge-validated" title="' + L("Sélection validée le ", "Selection confirmed on ") + formatDate(g.selection_done_at) + '">' + L("✓ Validée", "✓ Confirmed") + "</span>"
          : "") +
        (g.demo ? '<span class="ad-badge ad-badge-demo">' + L("Démo", "Demo") + "</span>" : "") +
        (status.label ? '<span class="ad-badge ' + status.cls + '">' + esc(status.label) + "</span>" : "") +
        "</div>" +
        "</article>"
      );
    });

    el.view.innerHTML = statsBar + header + '<div class="ad-grid">' + rows.join("") + "</div>";
    document.getElementById("ad-new-gallery").addEventListener("click", openCreateModal);
    el.view.querySelectorAll(".ad-card").forEach(function (card) {
      var open = function () {
        renderDetail(card.getAttribute("data-slug"));
      };
      card.addEventListener("click", open);
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  /* ---------- Vue : facturation (Stripe Connect + coordonnées) ---------- */
  // Propre au compte, pas à une galerie : paiement en ligne des suppléments
  // (chaque photographe connecte son propre compte Stripe, l'argent lui
  // arrive directement) et coordonnées à faire figurer sur les factures.

  // Frais de paiement retenus sur chaque vente : jamais une commission, le
  // seul coût du paiement (carte, virement), annoncé avant de connecter Stripe.
  function paymentFeeHintHtml(photographer) {
    var fee = photographer.paymentFee;
    if (!fee || (!fee.percent && !fee.fixedCents)) return "";
    return '<p class="ad-hint ad-fee-hint">' + L("Frais de paiement : <strong>", "Payment fees: <strong>") + esc(feeText(fee.label)) + "</strong>" +
      L(" par vente (carte bancaire et virement vers votre compte). Aucune commission Holypixx sur vos ventes.",
        " per sale (card and transfer to your account). No Holypixx commission on your sales.") + "</p>";
  }

  function stripeStatusHtml(photographer) {
    if (photographer.stripeChargesEnabled) {
      return (
        '<p class="ad-stripe-badge ad-stripe-badge-ok">' + L("✓ Compte Stripe actif", "✓ Stripe account active") + "</p>" +
        '<p class="ad-hint">' + L("Les suppléments et tirages payés par vos clients (carte, Apple Pay, Bancontact…) arrivent directement sur votre compte.",
          "Extras and prints paid by your clients (card, Apple Pay, Bancontact…) go straight to your account.") + "</p>" +
        paymentFeeHintHtml(photographer)
      );
    }
    if (photographer.stripeConnected) {
      return (
        '<p class="ad-stripe-badge">' + L("Configuration Stripe incomplète", "Stripe setup incomplete") + "</p>" +
        '<p class="ad-hint">' + L("Le compte a été créé, mais Stripe attend encore quelques informations (identité, coordonnées bancaires) avant d'activer les paiements.",
          "The account exists, but Stripe still needs some details (identity, bank account) before enabling payments.") + "</p>" +
        '<div class="ad-stripe-actions">' +
        '<button type="button" class="ad-btn ad-btn-primary" id="ad-stripe-connect">' + L("Continuer la configuration", "Continue setup") + "</button>" +
        '<button type="button" class="ad-btn" id="ad-stripe-refresh">' + L("Vérifier le statut", "Check status") + "</button>" +
        "</div>"
      );
    }
    return (
      '<p class="ad-hint">' + L("Connectez un compte Stripe pour que vos clients puissent régler leurs suppléments en ligne (carte, Apple Pay, PayPal) — l'argent arrive directement chez vous.",
        "Connect a Stripe account so your clients can pay for extras online (card, Apple Pay, PayPal) — the money goes straight to you.") + "</p>" +
      paymentFeeHintHtml(photographer) +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-stripe-connect">' + L("Connecter Stripe", "Connect Stripe") + "</button>"
    );
  }

  function invoiceRowsHtml(invoices) {
    if (!invoices.length) {
      return '<p class="ad-hint">' + L("Aucune facture émise pour l'instant — elles apparaissent ici dès qu'un client règle un supplément en ligne.",
        "No invoices yet — they appear here as soon as a client pays for extras online.") + "</p>";
    }
    var rows = invoices.map(function (inv) {
      return (
        "<tr>" +
        "<td>" + esc(formatDateTime(inv.issued_at)) + "</td>" +
        '<td><a href="/local/invoices/' + encodeURIComponent(inv.id) + '" target="_blank" rel="noopener">' + esc(inv.number) + "</a></td>" +
        '<td><button type="button" class="ad-link-btn" data-slug="' + esc(inv.gallery_slug) + '">' + esc(inv.gallery_title) + "</button></td>" +
        "<td>" + formatEuros(inv.amount_cents) + "</td>" +
        "<td>" + (inv.emailed_to ? esc(inv.emailed_to) : '<span class="ad-hint">—</span>') + "</td>" +
        "</tr>"
      );
    });
    return (
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr>' +
      "<th>" + L("Quand", "When") + "</th><th>" + L("Facture", "Invoice") + "</th><th>" + L("Galerie", "Gallery") + "</th><th>" + L("Montant", "Amount") + "</th><th>" + L("Envoyée à", "Sent to") + "</th>" +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>"
    );
  }

  // Rien n'agrège encore les suppléments dus toutes galeries confondues côté
  // Worker : la liste des galeries porte déjà due_extra_count/due_total_cents
  // par galerie (voir admin.js du Worker), il suffit de les additionner ici.
  // Suppléments dus, toutes galeries : où en est chaque client, et deux
  // boutons pour noter un règlement fait hors galerie (virement fait d'office
  // sur le compte du studio, espèces remises en main propre).
  var SETTLE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

  function settleButtonsHtml(s) {
    var what = s.what !== undefined ? s.what : dueWhatText(s.dueExtraCount, s.optionsCount);
    var attrs = ' data-settle-slug="' + esc(s.slug) + '" data-settle-title="' + esc(s.title) + '" data-settle-amount="' + s.dueTotalCents +
      '" data-settle-what="' + esc(what) + '" data-settle-email="' + esc(s.clientEmail || "") + '"';
    return '<div class="ad-settle">' +
      '<button type="button" class="ad-btn ad-btn-small ad-settle-btn" data-settle="transfer"' + attrs + ">" + SETTLE_ICON + L("Réglé par virement", "Paid by transfer") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-small ad-settle-btn" data-settle="cash"' + attrs + ">" + SETTLE_ICON + L("Réglé en espèces", "Paid in cash") + "</button>" +
      "</div>";
  }

  // Confirme, enregistre, prévient. `done` : rafraîchir l'écran ensuite.
  async function settleSupplementFrom(btn, done) {
    var method = btn.getAttribute("data-settle");
    var title = btn.getAttribute("data-settle-title");
    var what = btn.getAttribute("data-settle-what");
    var amount = Number(btn.getAttribute("data-settle-amount"));
    var email = btn.getAttribute("data-settle-email");
    var how = method === "cash" ? L("en espèces", "in cash") : L("par virement", "by bank transfer");
    var question = L("« " + title + " » : " + what + ", " + formatEuros(amount) + " réglés " + how + " ?",
      "“" + title + "”: " + what + ", " + formatEuros(amount) + " paid " + how + "?",
        "“" + title + "”: " + what + ", " + formatEuros(amount) + " betaald " + how + "?") + "\n\n" +
      (email ? L("La facture sera émise et envoyée à " + email + ".", "The invoice will be issued and sent to " + email + ".",
        "De factuur wordt opgemaakt en verstuurd naar " + email + ".")
        : L("La facture sera émise (aucune adresse e-mail client sur cette galerie : vous la retrouverez dans l'historique des factures).",
          "The invoice will be issued (no client email on this gallery: you'll find it in the invoice history)."));
    if (!confirm(question)) return;
    var group = btn.closest(".ad-settle");
    var buttons = group ? group.querySelectorAll("button") : [btn];
    buttons.forEach(function (b) { b.disabled = true; });
    try {
      var result = await api("POST", "/galleries/" + encodeURIComponent(btn.getAttribute("data-settle-slug")) + "/supplement/settle", { method: method, amountCents: amount });
      toast(L("Supplément réglé " + how + " : " + formatEuros(result.amountCents) +
        (result.invoiceNumber ? ", facture " + result.invoiceNumber + (result.emailedTo ? " envoyée à " + result.emailedTo : " émise") : "") + ".",
        "Extras paid " + how + ": " + formatEuros(result.amountCents) +
        (result.invoiceNumber ? ", invoice " + result.invoiceNumber + (result.emailedTo ? " sent to " + result.emailedTo : " issued") : "") + ".",
        "Extra foto's betaald " + how + ": " + formatEuros(result.amountCents) +
        (result.invoiceNumber ? ", factuur " + result.invoiceNumber + (result.emailedTo ? " verstuurd naar " + result.emailedTo : " opgemaakt") : "") + "."));
      done();
    } catch (err) {
      toast(err.message, true);
      buttons.forEach(function (b) { b.disabled = false; });
    }
  }

  function dueSupplementsHtml(data) {
    var due = data.supplements || [];
    if (!due.length) {
      return '<p class="ad-hint">' + L("Aucun supplément en attente de règlement pour l'instant.", "No extras awaiting payment for now.") + "</p>";
    }
    var rows = due.map(function (s) {
      var status;
      if (s.awaiting) {
        status = '<span class="ad-badge ad-badge-awaiting">' + (s.awaiting.method === "cash"
          ? L("Viendra régler en espèces", "Will pay in cash") : L("A demandé à payer par virement", "Asked to pay by transfer")) + "</span>" +
          '<span class="ad-due-when">' + L("le ", "on ") + esc(formatDate(s.awaiting.createdAt)) + "</span>";
      } else if (s.cardStartedAt) {
        status = '<span class="ad-badge">' + L("Paiement par carte commencé", "Card payment started") + "</span>" +
          '<span class="ad-due-when">' + L("pas terminé", "not completed") + "</span>";
      } else {
        status = '<span class="ad-due-when">' + (s.selectionDoneAt
          ? L("Sélection validée le ", "Selection confirmed on ") + esc(formatDate(s.selectionDoneAt))
          : L("Sélection en cours", "Still choosing")) + "</span>";
      }
      return (
        "<tr>" +
        '<td><a href="#/g/' + encodeURIComponent(s.slug) + '">' + esc(s.title) + "</a>" +
        (s.clientName ? '<span class="ad-due-client">' + esc(s.clientName) + "</span>" : "") + "</td>" +
        '<td class="ad-due-amount"><strong>' + formatEuros(s.dueTotalCents) + "</strong>" +
        (s.dueExtraCount > 0 ? '<span class="ad-due-detail">' + s.dueExtraCount + (s.dueExtraCount === 1 ? " photo" : " photos") + " × " + formatEuros(s.unitPriceCents) + "</span>" : "") +
        (s.optionsCount > 0 ? '<span class="ad-due-detail">' + L("+ " + s.optionsCount + " option" + (s.optionsCount > 1 ? "s" : ""), "+ " + s.optionsCount + " option" + (s.optionsCount > 1 ? "s" : ""),
        "+ " + s.optionsCount + (s.optionsCount > 1 ? " opties" : " optie")) + " (" + formatEuros(s.optionsCents) + ")</span>" : "") + "</td>" +
        '<td class="ad-due-status">' + status +
        (s.remindedAt ? '<span class="ad-due-when">' + L("Relancé le ", "Reminded on ") + esc(formatDate(s.remindedAt)) + "</span>" : "") +
        (s.clientEmail ? '<button type="button" class="ad-link-btn ad-due-remind" data-remind="' + esc(s.slug) + '" data-remind-email="' + esc(s.clientEmail) + '">' + L("Relancer maintenant", "Send a reminder now") + "</button>" : "") +
        "</td>" +
        "<td>" + settleButtonsHtml(s) + "</td>" +
        "</tr>"
      );
    });
    return (
      '<p class="ad-quota-due">' + formatEuros(data.totalCents) + L(" au total, sur " + due.length + " galerie" + (due.length > 1 ? "s" : ""),
        " in total, across " + due.length + " galler" + (due.length > 1 ? "ies" : "y"),
        " in totaal, over " + due.length + (due.length > 1 ? " galerijen" : " galerij")) + "</p>" +
      '<p class="ad-hint">' + L("Suppléments et options cochées par vos clients. Un client vous a réglé par virement ou en espèces sans passer par sa galerie ? Notez-le ici : c'est marqué réglé et sa facture lui est envoyée. Sans règlement, il reçoit un rappel 3 puis 7 jours après avoir validé sa sélection (réglable dans Paramètres).",
        "Extras and options ticked by your clients. A client paid you by transfer or in cash without going through their gallery? Record it here: it's marked as paid and the invoice is sent to them. Unpaid, they get a reminder 3 and then 7 days after confirming their selection (set in Settings).") + "</p>" +
      '<div class="ad-table-wrap"><table class="ad-table ad-due-table"><thead><tr><th>' + L("Galerie", "Gallery") + "</th><th>" + L("À régler", "Due") + "</th><th>" +
      L("Où en est le client", "Client status") + "</th><th>" + L("Réglé hors galerie", "Paid outside the gallery") + "</th></tr></thead><tbody>" +
      rows.join("") + "</tbody></table></div>"
    );
  }

  async function loadDueSupplements() {
    var box = document.getElementById("ad-due");
    if (!box) return;
    try {
      box.innerHTML = dueSupplementsHtml(await api("GET", "/supplements"));
    } catch (err) {
      box.innerHTML = '<p class="ad-hint">' + esc(err.message) + "</p>";
    }
  }

  /* ---------- Factures libres (onglet Facturation) ---------- */

  var CI_STATUS = {
    draft: ["Brouillon", ""],
    issued: ["À régler", "ad-badge-soon"],
    partial: ["Acompte reçu", "ad-badge-soon"],
    overdue: ["En retard", "ad-badge-due"],
    paid: ["Réglée", "ad-badge-validated"],
    credited: ["Annulée", "ad-badge-expired"],
    credit: ["Note de crédit", "ad-badge-comment"],
  };
  // editing : facture en cours de rédaction (null : formulaire fermé).
  var ciState = { data: null, editing: null, prefill: null };

  function ciDay(day) {
    return day ? new Date(day + "T12:00:00Z").toLocaleDateString("fr-BE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
  }
  function ciToday() {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  }
  function ciAddDays(day, n) {
    var d = new Date(day + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // Ouvre une facture préremplie depuis un contrat, une réservation ou un bon cadeau.
  async function openInvoiceFrom(kind, id) {
    try {
      var res = await api("GET", "/client-invoices/from/" + kind + "/" + encodeURIComponent(id));
      ciState.prefill = res.prefill;
      renderBilling();
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function loadClientInvoices() {
    var box = document.getElementById("ad-ci");
    if (!box) return;
    try {
      ciState.data = await api("GET", "/client-invoices");
    } catch (err) {
      box.innerHTML = '<p class="ad-hint">' + esc(err.message) + "</p>";
      return;
    }
    if (ciState.prefill) {
      ciState.editing = Object.assign({ id: "" }, ciState.prefill);
      ciState.prefill = null;
    }
    paintClientInvoices();
    if (ciState.editing) document.getElementById("ad-ci-editor").scrollIntoView({ block: "start" });
  }

  function ciRowHtml(f) {
    var status = CI_STATUS[f.status] || [f.status, ""];
    var actions = [];
    if (f.status === "draft") {
      actions.push('<button type="button" class="ad-btn ad-btn-small" data-ci-edit="' + esc(f.id) + '">Modifier</button>');
      actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-ci-issue="' + esc(f.id) + '">Émettre</button>');
      actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-ci-delete="' + esc(f.id) + '">Supprimer</button>');
    } else {
      actions.push('<a class="ad-btn ad-btn-small ad-btn-ghost" href="/local/client-invoices/' + encodeURIComponent(f.id) + '/pdf" download>PDF</a>');
      if (f.kind === "invoice") actions.push('<a class="ad-btn ad-btn-small ad-btn-ghost" href="' + esc(f.pageUrl) + '" target="_blank" rel="noopener">Page client</a>');
      if (f.client.email) actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ci-send="' + esc(f.id) + '">Envoyer</button>');
      if (f.kind === "invoice" && f.nextDue && f.status !== "credited") {
        actions.push('<button type="button" class="ad-btn ad-btn-small" data-ci-paid="' + esc(f.id) + '" data-index="' + f.nextDue.index + '">' +
          (f.schedule.length > 1 ? esc(f.nextDue.label) + " reçu" : "Réglée") + "</button>");
      }
      if (f.kind === "invoice" && f.status !== "credited") actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-ci-credit="' + esc(f.id) + '">Note de crédit</button>');
    }
    var due = f.nextDue && f.kind === "invoice" && f.status !== "credited"
      ? esc(formatEuros(f.nextDue.amountCents)) + '<br><span class="ad-hint">' + esc(ciDay(f.nextDue.dueDate)) + "</span>"
      : "—";
    return "<tr>" +
      "<td><strong>" + esc(f.number || "—") + '</strong><br><span class="ad-hint">' + esc(f.issuedAt ? formatDate(f.issuedAt) : "brouillon") + "</span></td>" +
      "<td>" + esc(f.client.name || f.client.email) + (f.title ? '<br><span class="ad-hint">' + esc(f.title) + "</span>" : "") + "</td>" +
      '<td class="ad-num">' + esc(formatEuros(f.totalCents)) + (f.kind === "invoice" && f.paidCents && f.paidCents < f.totalCents ? '<br><span class="ad-hint">réglé ' + esc(formatEuros(f.paidCents)) + "</span>" : "") + "</td>" +
      "<td>" + due + "</td>" +
      '<td><span class="ad-badge ' + status[1] + '">' + esc(status[0]) + "</span>" +
      (f.kind === "invoice" && f.issuedAt && f.status !== "paid" && f.status !== "credited"
        ? '<label class="ad-ci-remind"><input type="checkbox" data-ci-remind="' + esc(f.id) + '"' + (f.reminders ? " checked" : "") + " /> relances</label>" : "") + "</td>" +
      '<td class="ad-row-actions">' + actions.join("") + "</td></tr>";
  }

  function ciLineRowHtml(line, data) {
    var rates = data.hasVat ? data.vatRates : [{ rate: 0, label: "0 % (franchise)" }];
    return '<div class="ad-ci-line">' +
      '<input class="ad-ci-desc" maxlength="200" placeholder="ex. Séance famille 1 h 30" value="' + esc(line.description || "") + '" aria-label="Description" />' +
      '<input class="ad-ci-qty" inputmode="decimal" value="' + esc(String(line.quantity || 1).replace(".", ",")) + '" aria-label="Quantité" />' +
      '<input class="ad-ci-unit" inputmode="decimal" placeholder="0" value="' + esc(line.unitCents ? bookingEurosInput(line.unitCents) : "") + '" aria-label="Prix unitaire TTC en euros" />' +
      '<select class="ad-ci-vat" aria-label="Taux de TVA">' + rates.map(function (r) {
        return '<option value="' + r.rate + '"' + (Number(line.vatRate) === r.rate ? " selected" : "") + ">" + esc(r.label) + "</option>";
      }).join("") + "</select>" +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-ci-remove-line aria-label="Retirer cette ligne">×</button></div>';
  }

  function ciStepRowHtml(step) {
    return '<div class="ad-ci-step">' +
      '<input class="ad-ci-step-label" maxlength="60" placeholder="ex. Acompte" value="' + esc(step.label || "") + '" aria-label="Libellé de l\'échéance" />' +
      '<input type="date" class="ad-ci-step-date" value="' + esc(step.dueDate || "") + '" aria-label="Date de l\'échéance" />' +
      '<input class="ad-ci-step-amount" inputmode="decimal" value="' + esc(step.amountCents ? bookingEurosInput(step.amountCents) : "") + '" aria-label="Montant en euros" />' +
      (step.paidAt ? '<span class="ad-badge ad-badge-validated" data-paid-at="' + step.paidAt + '" data-method="' + esc(step.method || "") + '"' + (step.carried ? ' data-carried="1"' : "") + ">réglé</span>" : "<span></span>") +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-ci-remove-step aria-label="Retirer cette échéance">×</button></div>';
  }

  function ciEditorHtml(data, f) {
    var schedule = f.schedule && f.schedule.length > 1 ? f.schedule : null;
    var single = f.schedule && f.schedule.length === 1 ? f.schedule[0] : null;
    return '<section id="ad-ci-editor" class="ad-ci-editor"><div class="ad-section-header"><h3>' + (f.id ? "Modifier le brouillon" : "Nouvelle facture") + "</h3></div>" +
      '<form id="ad-ci-form" novalidate>' +
      '<div data-cpick="ci"></div>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Client</span><input name="clientName" maxlength="160" placeholder="ex. Camille Dubois" value="' + esc(f.clientName || (f.client && f.client.name) || "") + '" /></label>' +
      '<label class="ad-field"><span>E-mail <em>(pour l\'envoyer et relancer)</em></span><input type="email" name="clientEmail" maxlength="200" value="' + esc(f.clientEmail || (f.client && f.client.email) || "") + '" /></label>' +
      "</div>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Adresse <em>(facultatif)</em></span><textarea name="clientAddress" rows="2" maxlength="400">' + esc(f.clientAddress || (f.client && f.client.address) || "") + "</textarea></label>" +
      '<label class="ad-field"><span>N° de TVA du client <em>(entreprise)</em></span><input name="clientVat" maxlength="40" value="' + esc(f.clientVat || (f.client && f.client.vat) || "") + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>Objet <em>(facultatif)</em></span><input name="title" maxlength="160" placeholder="ex. Séance famille du 12 décembre" value="' + esc(f.title || "") + '" /></label>' +
      '<div class="ad-field"><span>Lignes <em>(description · quantité · prix unitaire TTC · TVA)</em></span><div id="ad-ci-lines" class="ad-ci-lines">' +
      (f.lines && f.lines.length ? f.lines : [{ description: "", quantity: 1, unitCents: 0, vatRate: data.hasVat ? 21 : 0 }]).map(function (l) { return ciLineRowHtml(l, data); }).join("") + "</div>" +
      '<button type="button" class="ad-link-btn" id="ad-ci-add-line">+ Ajouter une ligne</button></div>' +
      (data.hasVat ? "" : '<p class="ad-hint">Sans numéro de TVA (Paramètres), vous êtes au régime de la franchise : pas de TVA, et la mention légale est imprimée sur la facture.</p>') +
      '<p class="ad-ct-total" id="ad-ci-totals">—</p>' +
      '<fieldset class="ad-ci-pay"><legend>Paiement</legend>' +
      '<label class="ad-check"><input type="radio" name="payMode" value="single"' + (schedule ? "" : " checked") + " /> En une fois, pour le " +
      '<input type="date" name="dueDate" value="' + esc(single ? single.dueDate : ciAddDays(ciToday(), 14)) + '" /></label>' +
      '<label class="ad-check"><input type="radio" name="payMode" value="schedule"' + (schedule ? " checked" : "") + " /> Échéancier (acompte, solde…)</label>" +
      '<div id="ad-ci-schedule"' + (schedule ? "" : " hidden") + '><div id="ad-ci-steps">' + (schedule || []).map(ciStepRowHtml).join("") + "</div>" +
      '<button type="button" class="ad-link-btn" id="ad-ci-add-step">+ Ajouter une échéance</button> · ' +
      '<button type="button" class="ad-link-btn" id="ad-ci-split">Acompte 30 % + solde</button>' +
      '<p class="ad-hint" id="ad-ci-steps-sum"></p></div>' +
      (single && single.paidAt ? '<p class="ad-hint" id="ad-ci-single-paid" data-paid-at="' + single.paidAt + '" data-method="' + esc(single.method || "") + '"' + (single.carried ? ' data-carried="1"' : "") + ">Déjà réglé : la facture sera émise comme réglée.</p>" : "") +
      "</fieldset>" +
      '<label class="ad-field"><span>Note imprimée sur la facture <em>(facultatif)</em></span><textarea name="notes" rows="2" maxlength="1500" placeholder="ex. Merci pour votre confiance !">' + esc(f.notes || "") + "</textarea></label>" +
      '<label class="ad-check"><input type="checkbox" name="reminders"' + (f.reminders === false ? "" : " checked") + " /> Relancer automatiquement le client (3 jours avant chaque échéance, le lendemain, puis une semaine après)</label>" +
      '<div class="ad-sc-actions">' +
      '<button type="submit" class="ad-btn ad-btn-primary" data-ci-submit="send">Émettre et envoyer</button>' +
      '<button type="submit" class="ad-btn" data-ci-submit="issue">Émettre sans envoyer</button>' +
      '<button type="submit" class="ad-btn" data-ci-submit="draft">Enregistrer le brouillon</button>' +
      '<button type="button" class="ad-btn ad-btn-ghost" id="ad-ci-cancel">Annuler</button></div>' +
      '<p class="ad-hint">Une facture émise prend le numéro suivant de votre série et ne se modifie plus : en cas d\'erreur, annulez-la par une note de crédit.</p>' +
      "</form></section>";
  }

  function paintClientInvoices() {
    var box = document.getElementById("ad-ci");
    var data = ciState.data;
    if (!box || !data) return;
    var t = data.totals;
    box.innerHTML =
      '<div class="ad-section-header"><h3>Factures clients</h3>' +
      (data.enabled && !ciState.editing ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-ci-new">+ Nouvelle facture</button>' : "") + "</div>" +
      (!data.enabled
        ? '<p class="ad-banner ad-banner-muted">' + L("Les factures libres, échéanciers et relances de paiement sont inclus dans la formule Pro, avec les devis et contrats.",
          "Free-form invoices, payment plans and payment reminders are included in the Pro plan, along with quotes and contracts.",
          "Vrije facturen, betalingsschema's en betalingsherinneringen zitten in de formule Pro, samen met offertes en contracten.") + "</p>"
        : '<p class="ad-hint">Facturez une séance, un album, une cession de droits (TVA 6 %)… avec un échéancier si besoin. Votre client règle en ligne ou par virement ; les relances partent toutes seules.</p>' +
          (!data.seller.iban ? '<p class="ad-hint">Astuce : ajoutez votre IBAN dans Paramètres (coordonnées fiscales) pour qu\'il figure sur vos factures.</p>' : "") +
          '<div class="ad-stats">' +
          salesStatHtml("À encaisser", t.dueCents ? formatEuros(t.dueCents) : "—", "") +
          salesStatHtml("En retard", t.overdueCount ? formatEuros(t.overdueCents) : "—", t.overdueCount ? t.overdueCount + " facture" + (t.overdueCount > 1 ? "s" : "") : "") +
          salesStatHtml("Encaissé cette année", t.paidThisYearCents ? formatEuros(t.paidThisYearCents) : "—", "factures libres") +
          "</div>" +
          (ciState.editing ? ciEditorHtml(data, ciState.editing) : "") +
          (data.invoices.length
            ? '<div class="ad-table-wrap"><table class="ad-table ad-ci-table"><thead><tr><th>N°</th><th>Client</th><th class="ad-num">Total</th><th>Prochaine échéance</th><th>État</th><th><span class="ad-visually-hidden">Actions</span></th></tr></thead><tbody>' +
              data.invoices.map(ciRowHtml).join("") + "</tbody></table></div>"
            : (ciState.editing ? "" : '<p class="ad-hint">Aucune facture pour l\'instant.</p>')));
    bindClientInvoices();
  }

  function ciReadForm(form) {
    var problem = "";
    var lines = [];
    form.querySelectorAll(".ad-ci-line").forEach(function (row) {
      var description = row.querySelector(".ad-ci-desc").value.trim();
      var qty = Number(row.querySelector(".ad-ci-qty").value.replace(",", "."));
      var unit = bookingCents(row.querySelector(".ad-ci-unit").value);
      if (!description && !row.querySelector(".ad-ci-unit").value.trim()) return;
      if (!problem && !description) problem = "Décrivez chaque ligne.";
      if (!problem && !(qty > 0)) problem = "Quantité invalide : « " + description + " ».";
      if (!problem && isNaN(unit)) problem = "Prix illisible : « " + description + " » (écrivez par exemple 120 ou 120,50).";
      lines.push({ description: description, quantity: qty, unitCents: unit, vatRate: Number(row.querySelector(".ad-ci-vat").value) });
    });
    var schedule = [];
    var mode = form.querySelector('[name="payMode"]:checked').value;
    if (mode === "schedule") {
      form.querySelectorAll(".ad-ci-step").forEach(function (row) {
        var amount = bookingCents(row.querySelector(".ad-ci-step-amount").value);
        if (!problem && (isNaN(amount) || !amount)) problem = "Indiquez le montant de chaque échéance.";
        var paid = row.querySelector("[data-paid-at]");
        schedule.push({
          label: row.querySelector(".ad-ci-step-label").value.trim(),
          dueDate: row.querySelector(".ad-ci-step-date").value,
          amountCents: amount,
          paidAt: paid ? Number(paid.getAttribute("data-paid-at")) : null,
          method: paid ? paid.getAttribute("data-method") : "",
          carried: Boolean(paid && paid.getAttribute("data-carried")),
        });
      });
      if (!problem && !schedule.length) problem = "Ajoutez au moins une échéance, ou choisissez « En une fois ».";
    } else {
      var singlePaid = document.getElementById("ad-ci-single-paid");
      if (singlePaid) {
        schedule = [{ label: "Paiement", dueDate: form.elements.dueDate.value, amountCents: ciLinesTotal(lines),
          paidAt: Number(singlePaid.getAttribute("data-paid-at")), method: singlePaid.getAttribute("data-method"), carried: Boolean(singlePaid.getAttribute("data-carried")) }];
      }
    }
    return {
      problem: problem || (lines.length ? "" : "Ajoutez au moins une ligne."),
      body: {
        clientName: form.elements.clientName.value, clientEmail: form.elements.clientEmail.value,
        clientAddress: form.elements.clientAddress.value, clientVat: form.elements.clientVat.value,
        title: form.elements.title.value, lines: lines, schedule: schedule, dueDate: form.elements.dueDate.value,
        notes: form.elements.notes.value, reminders: form.elements.reminders.checked,
        source: ciState.editing.source || "manual", sourceId: ciState.editing.sourceId || "",
      },
    };
  }

  function ciLinesTotal(lines) {
    return lines.reduce(function (n, l) { return n + (isNaN(l.unitCents) ? 0 : Math.round(l.quantity * l.unitCents)); }, 0);
  }

  function ciRefreshTotals(form) {
    var read = ciReadForm(form);
    var lines = read.body.lines;
    var byRate = {};
    lines.forEach(function (l) { if (!isNaN(l.unitCents)) byRate[l.vatRate] = (byRate[l.vatRate] || 0) + Math.round(l.quantity * l.unitCents); });
    var total = ciLinesTotal(lines);
    var vat = Object.keys(byRate).reduce(function (n, r) { return n + byRate[r] - Math.round(byRate[r] / (1 + Number(r) / 100)); }, 0);
    document.getElementById("ad-ci-totals").innerHTML = "Total TTC : <strong>" + esc(formatEuros(total)) + "</strong>" +
      (vat ? ' <span class="ad-hint">dont TVA ' + esc(formatEuros(vat)) + "</span>" : "");
    var sumBox = document.getElementById("ad-ci-steps-sum");
    if (sumBox) {
      var sum = read.body.schedule.reduce(function (n, st) { return n + (isNaN(st.amountCents) ? 0 : st.amountCents); }, 0);
      sumBox.textContent = read.body.schedule.length ? "Échéances : " + formatEuros(sum) + (sum === total ? " ✓" : " — il manque " + formatEuros(total - sum)) : "";
    }
    return total;
  }

  function bindClientInvoices() {
    var box = document.getElementById("ad-ci");
    var data = ciState.data;
    var newBtn = document.getElementById("ad-ci-new");
    if (newBtn) newBtn.addEventListener("click", function () {
      ciState.editing = { id: "", lines: [], schedule: [], reminders: true };
      paintClientInvoices();
      document.querySelector('#ad-ci-form [name="clientName"]').focus();
    });
    async function call(method, path, body, ok) {
      try {
        var res = await api(method, "/client-invoices" + path, body);
        if (res && res.invoices) ciState.data = res;
        if (ok) toast(ok);
        paintClientInvoices();
        return res;
      } catch (err) {
        toast(err.message, true);
        return null;
      }
    }
    box.querySelectorAll("[data-ci-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var f = data.invoices.find(function (x) { return x.id === btn.getAttribute("data-ci-edit"); });
        ciState.editing = Object.assign({}, f, { clientName: f.client.name, clientEmail: f.client.email, clientAddress: f.client.address, clientVat: f.client.vat });
        paintClientInvoices();
        document.getElementById("ad-ci-editor").scrollIntoView({ block: "start" });
      });
    });
    box.querySelectorAll("[data-ci-issue]").forEach(function (btn) {
      btn.addEventListener("click", function () { call("POST", "/" + encodeURIComponent(btn.getAttribute("data-ci-issue")) + "/issue", { send: true }, "Facture émise et envoyée."); });
    });
    box.querySelectorAll("[data-ci-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () { call("DELETE", "/" + encodeURIComponent(btn.getAttribute("data-ci-delete")), null, "Brouillon supprimé."); });
    });
    box.querySelectorAll("[data-ci-send]").forEach(function (btn) {
      btn.addEventListener("click", function () { call("POST", "/" + encodeURIComponent(btn.getAttribute("data-ci-send")) + "/send", {}, "Facture envoyée au client."); });
    });
    box.querySelectorAll("[data-ci-paid]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        call("POST", "/" + encodeURIComponent(btn.getAttribute("data-ci-paid")) + "/paid", { index: Number(btn.getAttribute("data-index")) }, "Paiement noté.");
      });
    });
    box.querySelectorAll("[data-ci-remind]").forEach(function (input) {
      input.addEventListener("change", function () {
        call("POST", "/" + encodeURIComponent(input.getAttribute("data-ci-remind")) + "/reminders", { on: input.checked }, input.checked ? "Relances activées." : "Relances coupées pour cette facture.");
      });
    });
    box.querySelectorAll("[data-ci-credit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.getAttribute("data-confirm") !== "1") {
          btn.setAttribute("data-confirm", "1");
          btn.textContent = "Confirmer l'annulation";
          return;
        }
        call("POST", "/" + encodeURIComponent(btn.getAttribute("data-ci-credit")) + "/credit", { send: true }, "Note de crédit émise : la facture est annulée.");
      });
    });

    var form = document.getElementById("ad-ci-form");
    if (!form) return;
    // Client habitué : nom et e-mail depuis sa fiche, adresse et TVA depuis
    // sa dernière facture (s'il en a déjà reçu une).
    mountClientPicker(form.querySelector("[data-cpick]"), {
      form: form,
      fields: { name: "clientName", email: "clientEmail" },
      onPick: function (c, put) {
        var last = (data.invoices || []).filter(function (f) { return f.client && f.client.email === c.email; })
          .sort(function (a, b) { return (b.issuedAt || b.createdAt || 0) - (a.issuedAt || a.createdAt || 0); })[0];
        put("clientAddress", last ? last.client.address : "");
        put("clientVat", last ? last.client.vat : "");
      },
    });
    var lines = document.getElementById("ad-ci-lines");
    var steps = document.getElementById("ad-ci-steps");
    var refresh = function () { ciRefreshTotals(form); };
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    document.getElementById("ad-ci-add-line").addEventListener("click", function () {
      lines.insertAdjacentHTML("beforeend", ciLineRowHtml({ quantity: 1, vatRate: data.hasVat ? 21 : 0 }, data));
      lines.lastElementChild.querySelector(".ad-ci-desc").focus();
    });
    lines.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ci-remove-line]");
      if (!btn) return;
      if (lines.children.length > 1) btn.closest(".ad-ci-line").remove();
      refresh();
    });
    form.querySelectorAll('[name="payMode"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        var scheduled = form.querySelector('[name="payMode"]:checked').value === "schedule";
        document.getElementById("ad-ci-schedule").hidden = !scheduled;
        if (scheduled && !steps.children.length) document.getElementById("ad-ci-split").click();
        refresh();
      });
    });
    document.getElementById("ad-ci-add-step").addEventListener("click", function () {
      steps.insertAdjacentHTML("beforeend", ciStepRowHtml({ label: "", dueDate: ciAddDays(ciToday(), 30) }));
      refresh();
    });
    document.getElementById("ad-ci-split").addEventListener("click", function () {
      var total = ciRefreshTotals(form);
      var deposit = Math.round(total * 0.3);
      steps.innerHTML = ciStepRowHtml({ label: "Acompte", dueDate: ciToday(), amountCents: deposit }) +
        ciStepRowHtml({ label: "Solde", dueDate: form.elements.dueDate.value || ciAddDays(ciToday(), 30), amountCents: total - deposit });
      refresh();
    });
    steps.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-ci-remove-step]");
      if (!btn) return;
      btn.closest(".ad-ci-step").remove();
      refresh();
    });
    document.getElementById("ad-ci-cancel").addEventListener("click", function () {
      ciState.editing = null;
      paintClientInvoices();
    });
    var submitter = "send";
    form.querySelectorAll("[data-ci-submit]").forEach(function (btn) {
      btn.addEventListener("click", function () { submitter = btn.getAttribute("data-ci-submit"); });
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var read = ciReadForm(form);
      if (read.problem) { toast(read.problem, true); return; }
      if (submitter === "send" && !read.body.clientEmail.trim()) { toast("Ajoutez l'e-mail du client pour lui envoyer la facture, ou choisissez « Émettre sans envoyer ».", true); return; }
      var editingId = ciState.editing.id;
      var res;
      if (editingId) {
        res = await call("POST", "/" + encodeURIComponent(editingId), read.body, submitter === "draft" ? "Brouillon enregistré." : "");
        if (res && submitter !== "draft") {
          res = await call("POST", "/" + encodeURIComponent(editingId) + "/issue", { send: submitter === "send" }, submitter === "send" ? "Facture émise et envoyée." : "Facture émise.");
        }
      } else {
        res = await call("POST", "", Object.assign({}, read.body, { issue: submitter !== "draft", send: submitter === "send" }),
          submitter === "send" ? "Facture émise et envoyée." : submitter === "issue" ? "Facture émise." : "Brouillon enregistré.");
      }
      if (res) {
        ciState.editing = null;
        paintClientInvoices();
      }
    });
    refresh();
  }

  async function renderBilling(skipHash) {
    var cameFromStripe = location.hash.indexOf("stripe=retour") !== -1 || location.hash.indexOf("stripe=repriser") !== -1;
    if (!skipHash && location.hash.indexOf("#/facturation") !== 0) history.pushState(null, "", "#/facturation");
    if (cameFromStripe) history.replaceState(null, "", "#/facturation");
    setActiveTab("billing");

    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";
    if (cameFromStripe) {
      // Le webhook Stripe peut arriver après nous : on relit explicitement
      // plutôt que d'afficher un statut qui n'est peut-être déjà plus à jour.
      try { await api("POST", "/stripe/refresh"); } catch (err) { /* la relecture manuelle reste possible depuis l'écran */ }
    }

    var photographer, invoicesData;
    try {
      var me = await api("GET", "/auth/me");
      photographer = me.photographer;
      invoicesData = await api("GET", "/invoices");
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Facturation", "Billing") + "</h2>" +
      '<p class="ad-hint">' + L("Paiement en ligne des suppléments, factures émises et montants encore dus, toutes galeries confondues.",
        "Online payment for extras, invoices issued and amounts still due, across all galleries.") + "</p>" +
      "</div></header>" +
      '<section id="ad-ci"><p class="ad-loading">' + L("Chargement des factures…", "Loading invoices…") + "</p></section>" +
      '<section class="ad-stripe"><div class="ad-section-header"><h3>' + L("Paiement en ligne", "Online payment") + "</h3></div>" +
      stripeStatusHtml(photographer) +
      "</section>" +
      '<section><div class="ad-section-header"><h3>' + L("Suppléments en attente de règlement", "Extras awaiting payment") + "</h3></div>" +
      '<div id="ad-due"><p class="ad-loading">' + L("Chargement…", "Loading…") + "</p></div>" +
      "</section>" +
      '<section><div class="ad-section-header"><h3>' + L("Historique des factures", "Invoice history") + "</h3>" +
      (invoicesData.invoices.length ? "<p class=\"ad-hint\">" + formatEuros(invoicesData.totalCents) + L(" au total", " in total") + "</p>" : "") +
      "</div>" +
      invoiceRowsHtml(invoicesData.invoices) +
      "</section>";

    el.view.querySelectorAll("[data-slug]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        renderDetail(btn.getAttribute("data-slug"));
      });
    });
    loadClientInvoices();
    loadDueSupplements();
    document.getElementById("ad-due").addEventListener("click", async function (event) {
      var btn = event.target.closest("[data-settle]");
      if (btn) return settleSupplementFrom(btn, function () { renderBilling(true); });
      var remind = event.target.closest("[data-remind]");
      if (!remind) return;
      if (!confirm(L("Envoyer maintenant un rappel de paiement à " + remind.getAttribute("data-remind-email") + " ?", "Send a payment reminder to " + remind.getAttribute("data-remind-email") + " now?",
        "Nu een betalingsherinnering naar " + remind.getAttribute("data-remind-email") + " sturen?"))) return;
      remind.disabled = true;
      try {
        var result = await api("POST", "/galleries/" + encodeURIComponent(remind.getAttribute("data-remind")) + "/supplement/remind");
        toast(L("Rappel envoyé à " + result.to + ".", "Reminder sent to " + result.to + ".",
        "Herinnering verstuurd naar " + result.to + "."));
        loadDueSupplements();
      } catch (err) {
        toast(err.message, true);
        remind.disabled = false;
      }
    });

    var connectBtn = document.getElementById("ad-stripe-connect");
    if (connectBtn) {
      connectBtn.addEventListener("click", async function () {
        connectBtn.disabled = true;
        connectBtn.textContent = L("Connexion…", "Connecting…");
        try {
          var result = await api("POST", "/stripe/connect");
          window.location.href = result.url;
        } catch (err) {
          toast(err.message, true);
          connectBtn.disabled = false;
          connectBtn.textContent = L("Connecter Stripe", "Connect Stripe");
        }
      });
    }
    var refreshBtn = document.getElementById("ad-stripe-refresh");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async function () {
        refreshBtn.disabled = true;
        try {
          await api("POST", "/stripe/refresh");
          renderBilling(true);
        } catch (err) {
          toast(err.message, true);
          refreshBtn.disabled = false;
        }
      });
    }
  }

  /* ---------- Vue : paramètres du compte ---------- */
  // Studio, présentation par défaut des futures galeries, coordonnées
  // fiscales, connexion (e-mail, mot de passe) — tout ce qui concerne le
  // compte lui-même plutôt qu'une galerie en particulier.

  /* ---------- Options payantes (Paramètres) ---------- */

  var OPTION_IDEAS = [
    { fr: "Retouche avancée", en: "Advanced retouching", price: "15", perUnit: true,
      dfr: "Peau, détails, objet gênant retiré", den: "Skin, details, distracting object removed" },
    { fr: "Livraison express 48 h", en: "48-hour express delivery", price: "29", perUnit: false,
      dfr: "Vos photos livrées en 48 h", den: "Your photos delivered within 48 hours" },
    { fr: "Clé USB personnalisée", en: "Personalised USB key", price: "35", perUnit: false,
      dfr: "Toutes vos photos sur une jolie clé gravée", den: "All your photos on a lovely engraved key" },
    { fr: "Coffret de tirages", en: "Print box", price: "89", perUnit: false,
      dfr: "Vos photos préférées tirées et présentées dans un coffret", den: "Your favourite photos printed in a gift box" },
    { fr: "Diaporama vidéo en musique", en: "Video slideshow with music", price: "49", perUnit: false,
      dfr: "Un petit film de votre séance à partager", den: "A short film of your session to share" },
  ];
  var optionsState = { list: [], editing: null };

  function optionCatalogHtml() {
    if (!optionsState.list.length) {
      return '<p class="ad-hint ad-options-empty">' + L("Aucune option pour l'instant : partez d'une idée ci-dessous.", "No options yet: start from an idea below.") + "</p>";
    }
    return '<ul class="ad-options-catalog">' + optionsState.list.map(function (o) {
      return '<li class="' + (o.active ? "" : "ad-option-off") + '">' +
        '<div class="ad-option-text"><strong>' + esc(o.label) + "</strong>" + (o.description ? "<span>" + esc(o.description) + "</span>" : "") + "</div>" +
        '<span class="ad-option-price">' + formatEuros(o.priceCents) + (o.perUnit ? L(" / unité", " each") : "") + "</span>" +
        '<label class="ad-toggle"><input type="checkbox" data-option-active="' + esc(o.id) + '"' + (o.active ? " checked" : "") + " /><span>" + L("Proposée", "Offered") + "</span></label>" +
        '<span class="ad-option-row-actions"><button type="button" class="ad-link-btn" data-option-edit="' + esc(o.id) + '">' + L("Modifier", "Edit") + "</button>" +
        '<button type="button" class="ad-link-btn ad-link-danger" data-option-delete="' + esc(o.id) + '">' + L("Supprimer", "Delete") + "</button></span>" +
        "</li>";
    }).join("") + "</ul>";
  }

  async function bindOptionsCatalog() {
    var box = document.getElementById("ad-options-catalog");
    var form = document.getElementById("ad-option-form");
    if (!box || !form) return;
    var errorBox = document.getElementById("ad-option-error");
    var saveBtn = document.getElementById("ad-option-save");
    var cancelBtn = document.getElementById("ad-option-cancel");
    var paint = function () { box.innerHTML = optionCatalogHtml(); };
    var resetForm = function () {
      optionsState.editing = null;
      form.reset();
      saveBtn.textContent = L("Ajouter l'option", "Add the option");
      cancelBtn.hidden = true;
      errorBox.hidden = true;
    };
    try {
      optionsState.list = (await api("GET", "/options")).options;
      paint();
    } catch (err) {
      box.innerHTML = '<p class="ad-hint">' + esc(err.message) + "</p>";
    }

    form.addEventListener("click", function (event) {
      var idea = event.target.closest("[data-option-idea]");
      if (!idea) return;
      var i = OPTION_IDEAS[Number(idea.getAttribute("data-option-idea"))];
      form.label.value = L(i.fr, i.en);
      form.price.value = i.price;
      form.description.value = L(i.dfr, i.den);
      form.perUnit.checked = i.perUnit;
      form.label.focus();
    });
    cancelBtn.addEventListener("click", resetForm);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      errorBox.hidden = true;
      saveBtn.disabled = true;
      var payload = { label: form.label.value.trim(), price: form.price.value.trim(), description: form.description.value.trim(), perUnit: form.perUnit.checked };
      try {
        if (optionsState.editing) {
          var updated = (await api("POST", "/options/" + encodeURIComponent(optionsState.editing), payload)).option;
          optionsState.list = optionsState.list.map(function (o) { return o.id === updated.id ? updated : o; });
          toast(L("Option modifiée.", "Option updated."));
        } else {
          optionsState.list.push((await api("POST", "/options", payload)).option);
          toast(L("Option ajoutée : vos clients la voient dans leur galerie.", "Option added: your clients see it in their gallery."));
        }
        paint();
        resetForm();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
      } finally {
        saveBtn.disabled = false;
      }
    });
    box.addEventListener("change", async function (event) {
      var toggle = event.target.closest("[data-option-active]");
      if (!toggle) return;
      var id = toggle.getAttribute("data-option-active");
      try {
        var updated = (await api("POST", "/options/" + encodeURIComponent(id), { active: toggle.checked })).option;
        optionsState.list = optionsState.list.map(function (o) { return o.id === id ? updated : o; });
        paint();
      } catch (err) {
        toggle.checked = !toggle.checked;
        toast(err.message, true);
      }
    });
    box.addEventListener("click", async function (event) {
      var edit = event.target.closest("[data-option-edit]");
      var del = event.target.closest("[data-option-delete]");
      if (edit) {
        var o = optionsState.list.filter(function (x) { return x.id === edit.getAttribute("data-option-edit"); })[0];
        if (!o) return;
        optionsState.editing = o.id;
        form.label.value = o.label;
        form.price.value = String(o.priceCents / 100).replace(".", ",");
        form.description.value = o.description || "";
        form.perUnit.checked = o.perUnit;
        saveBtn.textContent = L("Enregistrer la modification", "Save changes");
        cancelBtn.hidden = false;
        form.label.focus();
        return;
      }
      if (del) {
        var id = del.getAttribute("data-option-delete");
        if (!confirm(L("Supprimer cette option ? Ce que vos clients ont déjà réglé reste sur leurs factures ; si elle est cochée sans être réglée, elle n'est plus due.",
          "Delete this option? What your clients already paid stays on their invoices; if it's ticked but unpaid, it's no longer due."))) return;
        try {
          await api("DELETE", "/options/" + encodeURIComponent(id));
          optionsState.list = optionsState.list.filter(function (x) { return x.id !== id; });
          if (optionsState.editing === id) resetForm();
          paint();
          toast(L("Option supprimée.", "Option deleted."));
        } catch (err) {
          toast(err.message, true);
        }
      }
    });
  }

  async function renderSettings(skipHash) {
    if (!skipHash && location.hash !== "#/parametres") history.pushState(null, "", "#/parametres");
    setActiveTab("settings");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";

    var data;
    try {
      data = await api("GET", "/auth/me");
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }
    var photographer = data.photographer;

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Paramètres", "Settings") + "</h2>" +
      '<p class="ad-hint">' + L("Studio, présentation par défaut de vos futures galeries, coordonnées fiscales et connexion.",
        "Studio, default look for your future galleries, billing details and sign-in.") + "</p>" +
      "</div></header>" +

      '<section><div class="ad-section-header"><h3>' + L("Langue de l'espace photographe", "Dashboard language") + "</h3></div>" +
      '<p class="ad-hint">' + L("Votre tableau de bord et les e-mails que vous recevez. La langue vue par chaque client se règle galerie par galerie.",
        "Your dashboard and the emails you receive. The language each client sees is set gallery by gallery.") + "</p>" +
      '<label class="ad-field"><span>' + L("Langue", "Language") + '</span><select id="ad-ui-language">' +
      '<option value="fr"' + (photographer.uiLanguage !== "en" && photographer.uiLanguage !== "nl" ? " selected" : "") + ">Français</option>" +
      '<option value="en"' + (photographer.uiLanguage === "en" ? " selected" : "") + ">English</option>" +
      '<option value="nl"' + (photographer.uiLanguage === "nl" ? " selected" : "") + ">Nederlands</option></select></label>" +
      "</section>" +

      '<section><div class="ad-section-header"><h3>Studio</h3></div>' +
      '<form id="ad-studio-form">' +
      '<label class="ad-field"><span>' + L("Nom du studio", "Studio name") + "</span>" +
      '<input type="text" name="studioName" value="' + esc(photographer.studioName) + '" placeholder="' + L("Mon Studio", "My Studio") + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-studio-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Votre identité", "Your identity") + "</h3></div>" +
      '<p class="ad-hint">' + L("Jamais affichée à vos clients — contrairement au nom du studio ci-dessus.", "Never shown to your clients — unlike the studio name above.") + "</p>" +
      '<form id="ad-name-form" class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Prénom", "First name") + "</span>" +
      '<input type="text" name="firstName" value="' + esc(photographer.firstName) + '" placeholder="' + L("Christine", "Emma") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Nom", "Last name") + "</span>" +
      '<input type="text" name="lastName" value="' + esc(photographer.lastName) + '" placeholder="' + L("Fagnant", "Collins") + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-name-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Présentation par défaut", "Default look") + "</h3></div>" +
      '<p class="ad-hint">' + L("Proposée à la création d'une nouvelle galerie — modifiable au cas par cas ensuite, comme pour n'importe quelle galerie déjà créée.",
        "Suggested when you create a new gallery — you can still change it gallery by gallery afterwards.") + "</p>" +
      '<div class="ad-layout-options" id="ad-default-layout-options">' +
      layoutOptionsHtml({ layout: photographer.defaultLayout }) +
      "</div>" +
      '<h4 class="ad-sc-subhead">' + L("Style par défaut", "Default style") + "</h4>" +
      '<p class="ad-hint">' + L("Survolez un style pour l'apercevoir ; il sera proposé à chaque nouvelle galerie.", "Hover a style to preview it; it will be suggested for every new gallery.") + "</p>" +
      '<div class="ad-style-cards" id="ad-default-style-cards">' + styleCardsHtml(photographer.defaultTheme || "classique", "", "") + "</div>" +
      "</section>" +

      '<section><div class="ad-section-header"><h3>' + L("Adresse de votre studio", "Your studio's address") + "</h3></div>" +
      '<p class="ad-hint">' + L("Vos clients ouvrent leurs galeries à une adresse à votre nom — <strong>votre-studio.", "Your clients open their galleries at an address in your name — <strong>your-studio.") + esc(state.config.studioDomain || "holypixx.com") + "</strong>" +
      L(" — plutôt que sur le site de la plateforme. Lettres minuscules, chiffres et tirets, 3 à 30 caractères. Laissez vide pour revenir au site principal.",
        " — rather than on the platform's site. Lowercase letters, digits and hyphens, 3 to 30 characters. Leave empty to go back to the main site.") + "</p>" +
      '<form id="ad-subdomain-form"><label class="ad-field"><span>' + L("Sous-domaine", "Subdomain") + "</span>" +
      '<div class="ad-subdomain-row"><input type="text" name="subdomain" value="' + esc(photographer.subdomain || "") + '" placeholder="' + L("votre-studio", "your-studio") + '" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="30" />' +
      '<span class="ad-subdomain-suffix">.' + esc(state.config.studioDomain || "holypixx.com") + "</span></div></label>" +
      '<p class="ad-hint" id="ad-subdomain-current">' +
      (photographer.subdomain
        ? L("Vos liens de galerie commencent par <strong>https://", "Your gallery links start with <strong>https://") + esc(photographer.subdomain) + "." + esc(state.config.studioDomain || "holypixx.com") + "/</strong>."
        : L("Aucun sous-domaine pour l'instant : vos liens pointent vers le site principal.", "No subdomain yet: your links point to the main site.")) +
      "</p>" +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-subdomain-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Relances automatiques", "Automatic reminders") + "</h3></div>" +
      '<p class="ad-hint">' + L("Tant qu'un client n'a pas cliqué « Valider ma sélection », il reçoit un rappel à 7 jours puis à 2 jours de l'expiration de sa galerie (s'il a un e-mail renseigné), et vous en recevez un à 2 jours. Rien n'est envoyé pour une galerie sans date d'expiration.",
        "Until a client clicks “Confirm my selection”, they get a reminder 7 days and then 2 days before their gallery expires (if their email is filled in), and you get one 2 days before. Nothing is sent for a gallery with no expiry date.") + "</p>" +
      '<label class="ad-toggle"><input type="checkbox" id="ad-reminders-toggle"' + (photographer.remindersEnabled ? " checked" : "") + " />" +
      "<span>" + L("Envoyer les relances automatiques", "Send automatic reminders") + "</span></label>" +
      '<p class="ad-hint ad-unpaid-hint">' + L("Suppléments et options pas encore réglés : le client reçoit un rappel aimable 3 jours puis 7 jours après avoir validé sa sélection, avec vos moyens de paiement (et votre IBAN si vous proposez le virement). Rien ne part si tout est réglé.",
        "Extras and options not paid yet: the client gets a friendly reminder 3 and then 7 days after confirming their selection, with your payment methods (and your IBAN if you offer bank transfer). Nothing is sent once everything is paid.") + "</p>" +
      '<label class="ad-toggle"><input type="checkbox" id="ad-unpaid-reminders-toggle"' + (photographer.unpaidRemindersEnabled ? " checked" : "") + " />" +
      "<span>" + L("Relancer les suppléments non réglés", "Remind clients about unpaid extras") + "</span></label>" +
      "</section>" +

      '<section id="ad-offline-section"><div class="ad-section-header"><h3>' + L("Suppléments : espèces et virement", "Extras: cash and bank transfer") + "</h3></div>" +
      '<p class="ad-hint">' + L("En plus du paiement en ligne, vos clients peuvent choisir de régler leurs photos supplémentaires de la main à la main. Un e-mail vous prévient, et vous cliquez « Marquer comme reçu » dans la galerie une fois l'argent reçu : les suppléments passent alors en réglé et la facture part au client. Les tirages restent payés en ligne.",
        "On top of online payment, your clients can choose to settle their extra photos directly with you. You're notified by email, and you click “Mark as received” in the gallery once you have the money: the extras then show as paid and the invoice goes to the client. Prints are still paid online.") + "</p>" +
      '<form id="ad-offline-form">' +
      '<label class="ad-toggle"><input type="checkbox" name="cash"' + (photographer.offlineCash ? " checked" : "") + " /><span>" + L("Paiement en espèces", "Cash payment") + "</span></label>" +
      '<label class="ad-field ad-offline-address"><span>' + L("Adresse où vos clients viennent régler <em>(et vos horaires si besoin)</em>", "Address where your clients come to pay <em>(and your opening hours if needed)</em>") + "</span>" +
      '<textarea name="cashAddress" rows="3" placeholder="' + L("Rue…, code postal, ville — sur rendez-vous", "Street…, postcode, city — by appointment") + '">' + esc(photographer.offlineCashAddress || photographer.billingAddress || "") + "</textarea></label>" +
      '<label class="ad-toggle"><input type="checkbox" name="transfer"' + (photographer.offlineTransfer ? " checked" : "") + " /><span>" + L("Paiement par virement bancaire", "Bank transfer") + "</span></label>" +
      '<p class="ad-hint">' + L("Virement : le client vous fait signe depuis sa galerie, et vous lui envoyez votre numéro de compte en répondant simplement à l'e-mail reçu.",
        "Transfer: the client lets you know from their gallery, and you send them your bank account number by simply replying to the email you get.") + "</p>" +
      '<p class="ad-error" id="ad-offline-error" hidden></p>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-offline-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form></section>" +

      '<section id="ad-options-section"><div class="ad-section-header"><h3>' + L("Options payantes à cocher", "Paid options to tick") + "</h3></div>" +
      '<p class="ad-hint">' + L("Vos clients les cochent dans leur galerie et les règlent avec leurs suppléments : en ligne, en espèces ou par virement. Une option « à l'unité » laisse le client choisir une quantité (par exemple par photo). Vous pouvez les retirer galerie par galerie.",
        "Your clients tick them in their gallery and pay for them with their extras: online, in cash or by bank transfer. A “per unit” option lets the client choose a quantity (for example per photo). You can turn them off gallery by gallery.") + "</p>" +
      '<div id="ad-options-catalog"><p class="ad-loading">' + L("Chargement…", "Loading…") + "</p></div>" +
      '<form id="ad-option-form" class="ad-option-form">' +
      '<p class="ad-option-ideas"><span>' + L("Idées :", "Ideas:") + "</span>" + OPTION_IDEAS.map(function (idea, i) {
        return '<button type="button" class="ad-chip" data-option-idea="' + i + '">' + esc(L(idea.fr, idea.en)) + "</button>";
      }).join("") + "</p>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Nom de l'option", "Option name") + '</span><input type="text" name="label" maxlength="80" placeholder="' + L("Retouche avancée", "Advanced retouching") + '" /></label>' +
      '<label class="ad-field ad-option-price-field"><span>' + L("Prix (€)", "Price (€)") + '</span><input type="text" name="price" inputmode="decimal" placeholder="15" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>' + L("Description <em>(facultative, vue par le client)</em>", "Description <em>(optional, seen by the client)</em>") + '</span><input type="text" name="description" maxlength="300" placeholder="' + L("Peau, détails, objet gênant retiré", "Skin, details, distracting object removed") + '" /></label>' +
      '<label class="ad-toggle"><input type="checkbox" name="perUnit" /><span>' + L("À l'unité : le client choisit une quantité", "Per unit: the client chooses a quantity") + "</span></label>" +
      '<p class="ad-error" id="ad-option-error" hidden></p>' +
      '<div class="ad-option-actions"><button type="submit" class="ad-btn ad-btn-primary" id="ad-option-save">' + L("Ajouter l'option", "Add the option") + "</button>" +
      '<button type="button" class="ad-link-btn" id="ad-option-cancel" hidden>' + L("Annuler la modification", "Cancel editing") + "</button></div>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Coordonnées fiscales", "Billing details") + "</h3></div>" +
      '<p class="ad-hint">' + L("Ces informations apparaissent sur les factures émises pour vos clients.", "These details appear on the invoices issued to your clients.") + "</p>" +
      '<form id="ad-billing-form">' +
      '<label class="ad-field"><span>' + L("Raison sociale", "Company name") + "</span>" +
      '<input type="text" name="companyName" value="' + esc(photographer.billingCompanyName) + '" placeholder="Little Dream Photos" /></label>' +
      '<label class="ad-field"><span>' + L("Adresse", "Address") + "</span>" +
      '<textarea name="address" rows="3" placeholder="' + L("Rue…, code postal, ville, pays", "Street…, postcode, city, country") + '">' + esc(photographer.billingAddress) + "</textarea></label>" +
      '<label class="ad-field"><span>' + L("Numéro de TVA", "VAT number") + "</span>" +
      '<input type="text" name="vatNumber" value="' + esc(photographer.billingVatNumber) + '" placeholder="BE0123456789" /></label>' +
      '<label class="ad-field"><span>' + L("IBAN <em>(imprimé sur vos factures, pour les virements)</em>", "IBAN <em>(printed on your invoices, for transfers)</em>") + "</span>" +
      '<input type="text" name="iban" value="' + esc(photographer.billingIban || "") + '" placeholder="BE68 5390 0754 7034" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-billing-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Adresse e-mail", "Email address") + "</h3></div>" +
      '<p class="ad-hint">' + L("Adresse actuelle : <strong>", "Current address: <strong>") + esc(photographer.email) + "</strong>" +
      L(". La changer nécessite de confirmer la nouvelle adresse en ouvrant le lien reçu par e-mail — rien ne change avant ça.",
        ". Changing it requires confirming the new address by opening the link sent by email — nothing changes before that.") + "</p>" +
      '<form id="ad-email-form">' +
      '<label class="ad-field"><span>' + L("Nouvelle adresse", "New address") + "</span>" +
      '<input type="email" name="newEmail" required autocomplete="username" /></label>' +
      '<label class="ad-field"><span>' + L("Mot de passe actuel", "Current password") + "</span>" +
      '<input type="password" name="password" required autocomplete="current-password" /></label>' +
      '<p class="ad-error" id="ad-email-error" hidden></p>' +
      '<p class="ad-hint" id="ad-email-message" hidden></p>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-email-save">' + L("Envoyer le lien de confirmation", "Send the confirmation link") + "</button>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Mot de passe", "Password") + "</h3></div>" +
      '<form id="ad-password-change-form">' +
      '<label class="ad-field"><span>' + L("Mot de passe actuel", "Current password") + "</span>" +
      '<input type="password" name="currentPassword" required autocomplete="current-password" /></label>' +
      '<label class="ad-field"><span>' + L("Nouveau mot de passe <em>(10 caractères minimum)</em>", "New password <em>(at least 10 characters)</em>") + "</span>" +
      '<input type="password" name="newPassword" required minlength="10" autocomplete="new-password" /></label>' +
      '<p class="ad-error" id="ad-password-change-error" hidden></p>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-password-change-save">' + L("Changer le mot de passe", "Change password") + "</button>" +
      "</form></section>" +

      '<section class="ad-mydata"><div class="ad-section-header"><h3>' + L("Mes données", "My data") + "</h3></div>" +
      '<p class="ad-hint">' + L("Toutes les données de votre compte (galeries, sélections de vos clients, paiements, commandes, journaux) dans un fichier, conformément au RGPD. Voir la ",
        "All your account data (galleries, your clients' selections, payments, orders, logs) in one file, as required by the GDPR. See the ") +
      '<a href="https://www.holypixx.com/confidentialite.html" target="_blank" rel="noopener">' + L("politique de confidentialité", "privacy policy (in French)") + "</a>.</p>" +
      '<a class="ad-btn" href="/local/account/export" download>' + L("Exporter mes données", "Export my data") + "</a>" +
      '<details class="ad-danger-zone"><summary>' + L("Supprimer mon compte", "Delete my account") + "</summary>" +
      '<p class="ad-hint">' + L("Suppression <strong>définitive et immédiate</strong> de votre compte, de toutes vos galeries, photos, fichiers livrés et des données de vos clients. Téléchargez d'abord vos factures et l'export ci-dessus : rien ne pourra être récupéré. Pensez aussi à déconnecter Stripe et Prodigi de leur côté si vous ne les utilisez plus.",
        "<strong>Permanent and immediate</strong> deletion of your account, all your galleries, photos, delivered files and your clients' data. Download your invoices and the export above first: nothing can be recovered. Also remember to disconnect Stripe and Prodigi on their side if you no longer use them.") + "</p>" +
      '<form id="ad-delete-account-form">' +
      '<label class="ad-field"><span>' + L("Mot de passe", "Password") + '</span><input type="password" name="password" required autocomplete="current-password" /></label>' +
      '<label class="ad-field"><span>' + L("Tapez SUPPRIMER pour confirmer", "Type DELETE to confirm") + '</span><input type="text" name="confirm" required autocomplete="off" /></label>' +
      '<p class="ad-error" id="ad-delete-account-error" hidden></p>' +
      '<button type="submit" class="ad-btn ad-btn-danger" id="ad-delete-account-submit">' + L("Supprimer définitivement mon compte", "Permanently delete my account") + "</button>" +
      "</form></details></section>";

    document.getElementById("ad-ui-language").addEventListener("change", async function (event) {
      var select = event.target;
      try {
        var result = await api("POST", "/account/language", { language: select.value });
        if (state.me) state.me.uiLanguage = result.language;
        setLanguage(result.language, true);
        if (el.account && state.me) el.account.textContent = el.account.title = (state.me.studioName || state.me.email) + L(" · Galeries protégées", " · Protected galleries");
        renderSettings(true);
        toast(L("Langue enregistrée.", "Language saved."));
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("ad-delete-account-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var errorBox = document.getElementById("ad-delete-account-error");
      errorBox.hidden = true;
      if (form.confirm.value.trim() !== L("SUPPRIMER", "DELETE")) {
        errorBox.textContent = L("Tapez SUPPRIMER en majuscules pour confirmer.", "Type DELETE in capitals to confirm.");
        errorBox.hidden = false;
        return;
      }
      var btn = document.getElementById("ad-delete-account-submit");
      btn.disabled = true;
      try {
        var result = await api("POST", "/account/delete", { password: form.password.value, confirm: "SUPPRIMER" });
        toast(L("Compte supprimé (" + result.deletedGalleries + " galerie" + (result.deletedGalleries > 1 ? "s" : "") + "). Au revoir !",
          "Account deleted (" + result.deletedGalleries + " galler" + (result.deletedGalleries === 1 ? "y" : "ies") + "). Goodbye!",
        "Account verwijderd (" + result.deletedGalleries + (result.deletedGalleries === 1 ? " galerij" : " galerijen") + "). Tot ziens!"));
        showLogin();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
        btn.disabled = false;
      }
    });

    document.getElementById("ad-studio-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var btn = document.getElementById("ad-studio-save");
      btn.disabled = true;
      try {
        var studioName = form.studioName.value.trim();
        await api("POST", "/account", { studioName: studioName });
        toast(L("Nom du studio enregistré.", "Studio name saved."));
        if (el.account) el.account.textContent = el.account.title = (studioName || photographer.email) + L(" · Galeries protégées", " · Protected galleries");
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("ad-name-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var btn = document.getElementById("ad-name-save");
      btn.disabled = true;
      try {
        await api("POST", "/account/name", {
          firstName: form.firstName.value.trim(),
          lastName: form.lastName.value.trim(),
        });
        toast(L("Identité enregistrée.", "Identity saved."));
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("ad-subdomain-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var btn = document.getElementById("ad-subdomain-save");
      btn.disabled = true;
      try {
        var result = await api("POST", "/account/subdomain", { subdomain: form.subdomain.value.trim().toLowerCase() });
        toast(result.subdomain ? L("Adresse du studio enregistrée.", "Studio address saved.") : L("Sous-domaine retiré.", "Subdomain removed."));
        renderSettings(true);
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("ad-reminders-toggle").addEventListener("change", async function (event) {
      var box = event.target;
      try {
        await api("POST", "/account/reminders", { enabled: box.checked });
        toast(box.checked ? L("Relances automatiques activées.", "Automatic reminders on.") : L("Relances automatiques désactivées.", "Automatic reminders off."));
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message, true);
      }
    });

    var defaultStyles = document.getElementById("ad-default-style-cards");
    loadPreviewFonts();
    var hideDefaultPreview = bindStylePreview(defaultStyles, function () {
      return { studio: photographer.studioName || "", title: "Léa & Tom", client: "", intro: "", photos: [] };
    });
    defaultStyles.addEventListener("click", async function (e) {
      var card = e.target.closest(".ad-style-card");
      if (!card || card.classList.contains("ad-style-card-active")) return;
      hideDefaultPreview();
      try {
        await api("POST", "/account/defaults", { defaultTheme: card.getAttribute("data-style") });
        if (state.me) state.me.defaultTheme = card.getAttribute("data-style");
        toast(L("Style par défaut : ", "Default style: ") + galleryStyleOf(card.getAttribute("data-style")).label + ".");
        renderSettings(true);
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("ad-default-layout-options").querySelectorAll(".ad-layout-option").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var layout = btn.getAttribute("data-layout");
        try {
          await api("POST", "/account/defaults", { defaultLayout: layout });
          toast(L("Présentation par défaut mise à jour.", "Default look updated."));
          renderSettings(true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    document.getElementById("ad-billing-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var saveBtn = document.getElementById("ad-billing-save");
      saveBtn.disabled = true;
      try {
        await api("POST", "/billing", {
          companyName: form.companyName.value.trim(),
          address: form.address.value.trim(),
          vatNumber: form.vatNumber.value.trim(),
          iban: form.iban.value.trim(),
        });
        toast(L("Coordonnées de facturation enregistrées.", "Billing details saved."));
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = false;
      }
    });

    document.getElementById("ad-unpaid-reminders-toggle").addEventListener("change", async function (event) {
      var box = event.target;
      try {
        await api("POST", "/account/unpaid-reminders", { enabled: box.checked });
        toast(box.checked ? L("Relance des suppléments non réglés activée.", "Unpaid extras reminders on.") : L("Relance des suppléments non réglés désactivée.", "Unpaid extras reminders off."));
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message, true);
      }
    });
    bindOptionsCatalog();

    var offlineForm = document.getElementById("ad-offline-form");
    var syncOfflineAddress = function () {
      offlineForm.querySelector(".ad-offline-address").hidden = !offlineForm.cash.checked;
    };
    syncOfflineAddress();
    offlineForm.cash.addEventListener("change", syncOfflineAddress);
    offlineForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      var errorBox = document.getElementById("ad-offline-error");
      var saveBtn = document.getElementById("ad-offline-save");
      errorBox.hidden = true;
      saveBtn.disabled = true;
      try {
        await api("POST", "/account/offline-payments", {
          cash: offlineForm.cash.checked,
          cashAddress: offlineForm.cashAddress.value.trim(),
          transfer: offlineForm.transfer.checked,
        });
        toast(L("Moyens de paiement enregistrés.", "Payment methods saved."));
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
      } finally {
        saveBtn.disabled = false;
      }
    });

    document.getElementById("ad-email-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var errorBox = document.getElementById("ad-email-error");
      var messageBox = document.getElementById("ad-email-message");
      var btn = document.getElementById("ad-email-save");
      errorBox.hidden = true;
      messageBox.hidden = true;
      btn.disabled = true;
      btn.textContent = L("Envoi…", "Sending…");
      try {
        var newEmail = form.newEmail.value.trim();
        await api("POST", "/account/email", { newEmail: newEmail, password: form.password.value });
        messageBox.textContent = L("Un lien de confirmation a été envoyé à " + newEmail + ". Ouvrez-le pour finaliser le changement — rien ne change avant ça.",
          "A confirmation link was sent to " + newEmail + ". Open it to complete the change — nothing changes before that.",
        "Er is een bevestigingslink verstuurd naar " + newEmail + ". Open hem om de wijziging af te ronden — tot dan verandert er niets.");
        messageBox.hidden = false;
        form.reset();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = L("Envoyer le lien de confirmation", "Send the confirmation link");
      }
    });

    document.getElementById("ad-password-change-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var errorBox = document.getElementById("ad-password-change-error");
      var btn = document.getElementById("ad-password-change-save");
      errorBox.hidden = true;
      btn.disabled = true;
      try {
        await api("POST", "/account/password", {
          currentPassword: form.currentPassword.value,
          newPassword: form.newPassword.value,
        });
        toast(L("Mot de passe changé.", "Password changed."));
        form.reset();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Vue : Admin (toutes galeries et tous comptes confondus) ---------- */
  // Onglet masqué pour tout le monde sauf la propriétaire (voir showApp) —
  // et même masqué, ce n'est qu'un confort d'affichage : chaque appel
  // /owner/* est revérifié côté serveur (voir worker/src/owner.js), jamais
  // sur la seule foi de ce qui est affiché ici.

  /* ---------- Abonnement Holypixx ---------- */
  // Formule du photographe (Découverte gratuite, Essentiel, Pro), payée
  // chaque mois par Stripe Billing. Souscrire passe par une page de paiement
  // Stripe ; changer de formule, de carte ou résilier, par le portail Stripe.

  function euros(cents) {
    return formatEuros(cents).replace(",00", "").replace(/\.00$/, "");
  }

  // Formules en anglais (nom et accroche), d'après leur clé.
  var PLANS_EN = {
    free: ["Free", "To try it: 3 active galleries, full protection, proofing, HD delivery."],
    essentiel: ["Essentials", "25 active galleries, the print shop and extras paid online."],
    pro: ["Pro", "Unlimited galleries, online booking and contracts, sales campaigns, and galleries in your name (your-studio.holypixx.com)."],
    scolaire: ["School", "For photographers who only do school photos: you only pay on what you sell."],
    studio: ["Studio", "Everything in Pro, plus schools, nurseries and clubs, with no commission."],
  };
  function planLabel(plan) {
    if (LANG === "nl" && plan.key === "free") return "Ontdekken";
    return LANG !== "fr" && PLANS_EN[plan.key] ? T(PLANS_EN[plan.key][0], plan.label) : plan.label;
  }
  function planPitch(plan) {
    return LANG !== "fr" && PLANS_EN[plan.key] ? T(PLANS_EN[plan.key][1], plan.pitch) : plan.pitch;
  }

  // Prix affiché d'une formule (HTML) : mensuel ou annuel, et prix
  // Fondateurs barrant le prix normal quand l'offre s'applique.
  function planPriceHtml(plan, interval, founder) {
    if (plan.noSubscription) {
      return L("Sans abonnement", "No subscription") + '<span class="ad-plan-price-note">' + esc(L(String(plan.schoolFeePercent).replace(".", ",") + " %", plan.schoolFeePercent + "%")) +
        L(" sur les ventes scolaires, frais bancaires compris", " of school sales, bank fees included") + "</span>";
    }
    if (!plan.priceCents) return L("Gratuit", "Free");
    // Studio : paiement annuel seulement (la photo scolaire est saisonnière).
    if (plan.yearlyOnly) {
      if (founder && plan.founderYearlyCents) {
        return "<s>" + esc(euros(plan.yearlyCents)) + "</s> " + esc(euros(plan.founderYearlyCents)) + L(" / an", " / year") +
          '<span class="ad-plan-price-note">' + L("la 1re année, puis ", "the first year, then ") + esc(euros(plan.yearlyCents)) + L(" / an", " / year") + "</span>";
      }
      return esc(euros(plan.yearlyCents)) + L(" / an", " / year") +
        '<span class="ad-plan-price-note">' + L("soit ", "that's ") + esc(euros(Math.round(plan.yearlyCents / 12))) + L(" / mois, paiement annuel", " / month, paid yearly") + "</span>";
    }
    var yearly = interval === "year";
    var normal = yearly ? plan.yearlyCents : plan.priceCents;
    var unit = yearly ? L(" / an", " / year") : L(" / mois", " / month");
    if (founder && plan.founderCents) {
      var reduced = yearly ? plan.founderYearlyCents : plan.founderCents;
      return "<s>" + esc(euros(normal)) + "</s> " + esc(euros(reduced)) + esc(unit) +
        '<span class="ad-plan-price-note">' + L("la 1re année, puis ", "the first year, then ") + esc(euros(normal)) + esc(unit) + "</span>";
    }
    return esc(euros(normal)) + esc(unit) +
      (yearly ? '<span class="ad-plan-price-note">' + L("soit ", "that's ") + esc(euros(Math.round(normal / 12))) + L(" / mois, 2 mois offerts", " / month, 2 months free") + "</span>" : "");
  }

  // Compatibilité : prix mensuel en texte (ailleurs dans l'admin).
  function planPrice(plan) {
    return plan.priceCents ? euros(plan.priceCents) + L(" / mois", " / month") : L("Gratuit", "Free");
  }

  /* ---------- Portfolio : mini-site public du photographe ---------- */

  function portfolioPublicUrl(data) {
    return data.urls.studio && data.published ? data.urls.studio : data.urls.site;
  }

  function portfolioPhotoTile(photo, index, count) {
    return '<li class="ad-pf-photo" data-id="' + esc(photo.id) + '">' +
      '<img src="/local/portfolio/photos/' + encodeURIComponent(photo.id) + '" alt="Photo ' + (index + 1) + '" loading="lazy" />' +
      (index === 0 ? '<span class="ad-pf-cover">Couverture</span>' : "") +
      '<div class="ad-pf-actions">' +
      '<button type="button" class="ad-btn ad-btn-small" data-move="-1" aria-label="Avancer la photo ' + (index + 1) + '"' + (index === 0 ? " disabled" : "") + ">←</button>" +
      '<button type="button" class="ad-btn ad-btn-small" data-move="1" aria-label="Reculer la photo ' + (index + 1) + '"' + (index === count - 1 ? " disabled" : "") + ">→</button>" +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-remove aria-label="Retirer la photo ' + (index + 1) + '">Retirer</button>' +
      "</div></li>";
  }

  function portfolioMessageHtml(m) {
    var when = new Date(m.createdAt * 1000).toLocaleString("fr-BE", { dateStyle: "medium", timeStyle: "short" });
    return '<li class="ad-pf-message" data-id="' + esc(m.id) + '">' +
      '<div class="ad-pf-message-head"><strong>' + esc(m.name) + "</strong>" + (m.unread ? ' <span class="ad-badge">Nouveau</span>' : "") +
      '<span class="ad-hint">' + esc(when) + "</span></div>" +
      '<p class="ad-pf-message-meta"><a href="mailto:' + esc(m.email) + '">' + esc(m.email) + "</a>" +
      (m.phone ? " · " + esc(m.phone) : "") + (m.eventDate ? " · date souhaitée : " + esc(m.eventDate) : "") + "</p>" +
      '<p class="ad-pf-message-body">' + esc(m.message) + "</p>" +
      '<button type="button" class="ad-btn ad-btn-small" data-delete-message>Supprimer</button></li>';
  }

  async function renderPortfolio(skipHash) {
    if (!skipHash && location.hash !== "#/portfolio") history.pushState(null, "", "#/portfolio");
    setActiveTab("portfolio");
    el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    var data;
    try {
      data = await api("GET", "/portfolio");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>Portfolio indisponible</h2><p>' + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/portfolio") return;
    drawPortfolio(data);
  }

  function drawPortfolio(data) {
    var url = portfolioPublicUrl(data);
    var photos = data.photos;
    var status = data.published
      ? '<p class="ad-banner">Votre portfolio est en ligne : <a href="' + esc(url) + '" target="_blank" rel="noopener" id="ad-pf-link">' + esc(url.replace(/^https?:\/\//, "")) + "</a></p>"
      : '<p class="ad-banner ad-banner-muted">' + (data.exists ? "Votre portfolio n'est pas publié : personne ne peut le voir." : "Présentez votre travail sur une page à vous : vos plus belles photos, quelques mots, et un formulaire pour vous contacter.") + "</p>";
    var unread = data.messages.filter(function (m) { return m.unread; }).length;

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Portfolio</h2>' +
      '<p class="ad-hint">Votre mini-site public, inclus dans toutes les formules' +
      (data.urls.studio ? " — avec la formule Pro, il s'affiche aussi à l'adresse de votre studio." : ".") + "</p>" +
      "</div></header>" + status +

      '<section><div class="ad-section-header"><h3>Photos <span class="ad-hint" id="ad-pf-count">' + photos.length + " / " + data.maxPhotos + "</span></h3>" +
      '<label class="ad-btn ad-btn-primary ad-pf-upload"' + (photos.length >= data.maxPhotos ? " hidden" : "") + ">Ajouter des photos" +
      '<input type="file" id="ad-pf-files" accept="image/jpeg,image/png,image/webp" multiple hidden /></label></div>' +
      '<p class="ad-hint">La première photo sert de couverture. Elles sont réduites à 2000 px et débarrassées de leurs données EXIF (appareil, lieu) avant d\'être publiées.</p>' +
      '<p class="ad-hint" id="ad-pf-progress" hidden></p>' +
      (photos.length ? '<ol class="ad-pf-photos" id="ad-pf-photos">' + photos.map(function (p, i) { return portfolioPhotoTile(p, i, photos.length); }).join("") + "</ol>"
        : '<p class="ad-hint">Aucune photo pour l\'instant : ajoutez entre 10 et 30 images qui vous ressemblent.</p>') +
      "</section>" +

      '<section><div class="ad-section-header"><h3>Présentation</h3></div>' +
      '<form id="ad-pf-form">' +
      '<label class="ad-field"><span>Adresse du portfolio</span>' +
      '<span class="ad-pf-handle"><span class="ad-pf-handle-prefix">www.holypixx.com/portfolio.html?s=</span>' +
      '<input type="text" name="handle" value="' + esc(data.handle) + '" required maxlength="30" autocapitalize="off" spellcheck="false" /></span></label>' +
      '<label class="ad-field"><span>Accroche <em>(une phrase, sous votre nom)</em></span>' +
      '<input type="text" name="headline" value="' + esc(data.headline) + '" maxlength="120" placeholder="Photographe de mariage et de famille, en lumière naturelle" /></label>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Ville ou région</span><input type="text" name="city" value="' + esc(data.city) + '" maxlength="80" placeholder="Liège" /></label>' +
      '<label class="ad-field"><span>Téléphone <em>(facultatif, affiché)</em></span><input type="tel" name="phone" value="' + esc(data.phone) + '" maxlength="30" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>À propos</span><textarea name="bio" rows="6" maxlength="2000" placeholder="Qui vous êtes, votre façon de travailler…">' + esc(data.bio) + "</textarea></label>" +
      '<label class="ad-field"><span>Prestations <em>(une par ligne, 8 au plus)</em></span><textarea name="services" rows="4" placeholder="Mariages&#10;Séances famille&#10;Portraits">' + esc(data.services.join("\n")) + "</textarea></label>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Instagram <em>(facultatif)</em></span><input type="text" name="instagram" value="' + esc(data.instagram ? "@" + data.instagram : "") + '" placeholder="@votre.studio" /></label>' +
      '<label class="ad-field"><span>Site web <em>(facultatif)</em></span><input type="text" inputmode="url" autocapitalize="off" spellcheck="false" name="website" value="' + esc(data.website) + '" placeholder="votre-site.be" /></label>' +
      "</div>" +
      '<label class="ad-check"><input type="checkbox" name="contactEnabled"' + (data.contactEnabled ? " checked" : "") + " /> Formulaire de contact (les messages arrivent par e-mail et ci-dessous)</label>" +
      '<label class="ad-check"><input type="checkbox" name="published"' + (data.published ? " checked" : "") + " /> Publier le portfolio</label>" +
      '<p class="ad-error" id="ad-pf-error" hidden></p>' +
      '<div class="ad-pf-buttons"><button type="submit" class="ad-btn ad-btn-primary" id="ad-pf-save">Enregistrer</button>' +
      (data.urls.site ? '<a class="ad-btn" href="' + esc(url) + '" target="_blank" rel="noopener">Voir la page</a>' : "") + "</div>" +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>Messages reçus' + (unread ? ' <span class="ad-badge">' + unread + " nouveau" + (unread > 1 ? "x" : "") + "</span>" : "") + "</h3></div>" +
      (data.messages.length ? '<ul class="ad-pf-messages">' + data.messages.map(portfolioMessageHtml).join("") + "</ul>"
        : '<p class="ad-hint">Aucun message pour l\'instant. Ils sont conservés un an.</p>') +
      "</section>";

    wirePortfolio(data);
  }

  function wirePortfolio(data) {
    var form = document.getElementById("ad-pf-form");
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var error = document.getElementById("ad-pf-error");
      var button = document.getElementById("ad-pf-save");
      error.hidden = true;
      button.disabled = true;
      try {
        var saved = await api("PUT", "/portfolio", {
          handle: form.elements.handle.value,
          headline: form.elements.headline.value,
          city: form.elements.city.value,
          phone: form.elements.phone.value,
          bio: form.elements.bio.value,
          services: form.elements.services.value.split("\n"),
          instagram: form.elements.instagram.value,
          website: form.elements.website.value,
          contactEnabled: form.elements.contactEnabled.checked,
          published: form.elements.published.checked,
        });
        if (location.hash !== "#/portfolio") return;
        drawPortfolio(saved);
        toast(saved.published ? "Portfolio enregistré et en ligne" : "Portfolio enregistré");
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        button.disabled = false;
      }
    });

    var input = document.getElementById("ad-pf-files");
    if (input) {
      input.addEventListener("change", async function () {
        var files = Array.prototype.slice.call(input.files || []);
        if (!files.length) return;
        var room = data.maxPhotos - data.photos.length;
        var progress = document.getElementById("ad-pf-progress");
        var failures = [];
        if (files.length > room) {
          failures.push((files.length - room) + " photo" + (files.length - room > 1 ? "s" : "") + " au-delà de la limite de " + data.maxPhotos);
          files = files.slice(0, room);
        }
        for (var i = 0; i < files.length; i++) {
          if (!document.body.contains(progress)) return;
          progress.hidden = false;
          progress.textContent = "Envoi de la photo " + (i + 1) + " sur " + files.length + "…";
          var body = new FormData();
          body.append("file", files[i]);
          try {
            var response = await fetch("/local/portfolio/photos", { method: "POST", body: body });
            if (response.status === 401) { showLogin(); return; }
            if (!response.ok) {
              var detail = await response.json().catch(function () { return {}; });
              failures.push(files[i].name + " : " + (detail.error || "refusée"));
            }
          } catch (err) {
            failures.push(files[i].name + " : envoi interrompu");
          }
        }
        if (location.hash !== "#/portfolio") return;
        await renderPortfolio(true);
        if (failures.length) toast(failures.join(" · "), true);
        else toast(files.length > 1 ? files.length + " photos ajoutées" : "Photo ajoutée");
      });
    }

    var list = document.getElementById("ad-pf-photos");
    if (list) {
      list.addEventListener("click", async function (event) {
        var item = event.target.closest(".ad-pf-photo");
        if (!item) return;
        var id = item.getAttribute("data-id");
        var move = event.target.closest("[data-move]");
        try {
          if (move) {
            var ids = data.photos.map(function (p) { return p.id; });
            var from = ids.indexOf(id);
            var to = from + Number(move.getAttribute("data-move"));
            if (to < 0 || to >= ids.length) return;
            ids.splice(to, 0, ids.splice(from, 1)[0]);
            await api("POST", "/portfolio/order", { ids: ids });
            data.photos = ids.map(function (pid) { return data.photos.find(function (p) { return p.id === pid; }); });
            if (location.hash !== "#/portfolio") return;
            drawPortfolio(data);
            var moved = document.querySelector('.ad-pf-photo[data-id="' + id + '"] [data-move="' + move.getAttribute("data-move") + '"]');
            if (moved && !moved.disabled) moved.focus();
          } else if (event.target.closest("[data-remove]")) {
            if (!confirm("Retirer cette photo du portfolio ?")) return;
            var result = await api("DELETE", "/portfolio/photos/" + encodeURIComponent(id));
            if (location.hash !== "#/portfolio") return;
            await renderPortfolio(true);
            toast(result.unpublished ? "Photo retirée — le portfolio, vide, a été dépublié" : "Photo retirée");
          }
        } catch (err) {
          toast(err.message, true);
        }
      });
    }

    el.view.querySelectorAll("[data-delete-message]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var item = btn.closest(".ad-pf-message");
        if (!confirm("Supprimer définitivement ce message ?")) return;
        try {
          await api("DELETE", "/portfolio/messages/" + encodeURIComponent(item.getAttribute("data-id")));
          item.remove();
          toast("Message supprimé");
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  /* ---------- Ventes : tableau de bord des 12 derniers mois ---------- */
  // Graphique en colonnes empilées (suppléments en bas, tirages au-dessus),
  // dessiné en SVG à la taille réelle du conteneur : redessiné quand la
  // fenêtre change de largeur, pour garder un texte lisible sur téléphone.
  // Les couleurs ne servent qu'à identifier la série ; montants et libellés
  // restent dans les couleurs du texte, et une vue tableau donne les mêmes
  // chiffres sans graphique.

  var SALES_SERIES = [
    { key: "supplementCents", label: "Suppléments photos", color: "#1f7fa8" },
    { key: "printCents", label: "Tirages", color: "#d0603a" },
    { key: "schoolCents", label: "Photos scolaires", color: "#7d58c0", school: true },
    // Couleurs vérifiées avec les trois premières (daltonisme : légende et
    // vue tableau en appui). Séries montrées seulement si elles ont vendu.
    { key: "sessionCents", label: "Séances et factures", color: "#2e8b57", optional: true },
    { key: "giftCents", label: "Bons cadeaux", color: "#b58900", optional: true },
  ];
  var salesData = null;
  var salesMode = "chart";

  // Séries affichées : la série scolaire dès qu'un établissement existe (ou
  // qu'une vente scolaire tombe dans la période).
  function salesSeries() {
    var school = salesData && (salesData.hasSchools || salesData.totals.schoolCents > 0);
    return SALES_SERIES.filter(function (s) {
      if (s.optional) return Boolean(salesData && salesData.totals[s.key] > 0);
      return !s.school || school;
    });
  }

  function monthTotal(m) {
    return (m.supplementCents || 0) + (m.printCents || 0) + (m.schoolCents || 0) + (m.sessionCents || 0) + (m.giftCents || 0);
  }

  function formatEurosShort(cents) {
    return Math.round((cents || 0) / 100).toLocaleString("fr-BE") + " €";
  }

  function percentText(ratio) {
    return Math.round((ratio || 0) * 100) + " %";
  }

  // Graduation « ronde » (1, 2, 5 × 10ⁿ euros) pour l'axe vertical.
  function niceStep(maxCents, ticks) {
    var raw = Math.max(maxCents / 100 / ticks, 1);
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var unit = [1, 2, 5, 10].find(function (m) { return m * pow >= raw; });
    return unit * pow * 100;
  }

  // Colonne dont seul le haut est arrondi (le pied reste posé sur l'axe).
  function topRoundedPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h);
    return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y +
      "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z";
  }

  function salesChartSvg(months, width) {
    var height = 260, padTop = 26, padBottom = 30, padLeft = 64, padRight = 8;
    var plotW = Math.max(width - padLeft - padRight, 120);
    var plotH = height - padTop - padBottom;
    var totals = months.map(monthTotal);
    var maxTotal = Math.max.apply(null, totals.concat([0]));
    var step = niceStep(maxTotal || 10000, 4);
    var top = Math.max(step * Math.ceil(maxTotal / step), step);
    var y = function (cents) { return padTop + plotH - (cents / top) * plotH; };
    var slot = plotW / months.length;
    var barW = Math.min(24, Math.max(8, slot * 0.6));
    var narrow = slot < 40;

    var grid = "";
    for (var v = 0; v <= top; v += step) {
      grid += '<line class="ad-chart-grid" x1="' + padLeft + '" x2="' + (padLeft + plotW) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text class="ad-chart-tick" x="' + (padLeft - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(formatEurosShort(v)) + "</text>";
    }

    var peak = totals.indexOf(maxTotal);
    var cols = months.map(function (m, i) {
      var cx = padLeft + slot * i + slot / 2;
      var x = cx - barW / 2;
      var shapes = "";
      var base = 0;
      var stacked = salesSeries().filter(function (s) { return m[s.key] > 0; });
      stacked.forEach(function (s, j) {
        var yTop = y(base + m[s.key]);
        var yBottom = y(base) - (j > 0 ? 2 : 0); // 2 px de fond entre deux segments
        var h = Math.max(yBottom - yTop, 1);
        shapes += j === stacked.length - 1
          ? '<path d="' + topRoundedPath(x, yTop, barW, h, 4) + '" fill="' + s.color + '"/>'
          : '<rect x="' + x + '" y="' + yTop + '" width="' + barW + '" height="' + h + '" fill="' + s.color + '"/>';
        base += m[s.key];
      });
      var parts = m.label.split(" ");
      var label = narrow ? parts[0].charAt(0).toUpperCase() : parts[0];
      var showYear = i === 0 || parts[0] === "janv.";
      var peakLabel = i === peak && maxTotal > 0
        ? '<text class="ad-chart-value" x="' + cx + '" y="' + (y(maxTotal) - 8) + '" text-anchor="middle">' + esc(formatEurosShort(maxTotal)) + "</text>"
        : "";
      return '<g class="ad-chart-col" data-index="' + i + '" tabindex="0" role="img" aria-label="' +
        esc(m.label + " : " + formatEuros(totals[i]) + " (" + m.orders + " paiement" + (m.orders > 1 ? "s" : "") + ")") + '">' +
        '<rect class="ad-chart-hit" x="' + (padLeft + slot * i) + '" y="' + padTop + '" width="' + slot + '" height="' + plotH + '"/>' +
        shapes + peakLabel +
        '<text class="ad-chart-tick" x="' + cx + '" y="' + (height - 12) + '" text-anchor="middle">' + esc(label) + "</text>" +
        (showYear && !narrow ? '<text class="ad-chart-tick ad-chart-year" x="' + cx + '" y="' + (height - 0) + '" text-anchor="middle">' + esc(parts[1]) + "</text>" : "") +
        "</g>";
    }).join("");

    return '<svg class="ad-chart-svg" width="' + width + '" height="' + (height + 4) + '" viewBox="0 0 ' + width + " " + (height + 4) + '">' +
      grid + '<line class="ad-chart-axis" x1="' + padLeft + '" x2="' + (padLeft + plotW) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>' +
      cols + "</svg>";
  }

  function salesTableHtml(months) {
    var series = salesSeries();
    var rows = months.slice().reverse().map(function (m) {
      return "<tr><th scope=\"row\">" + esc(m.label) + "</th>" +
        series.map(function (s) { return "<td>" + esc(formatEuros(m[s.key])) + "</td>"; }).join("") +
        "<td><strong>" + esc(formatEuros(monthTotal(m))) + "</strong></td><td>" + m.orders + "</td></tr>";
    }).join("");
    var heads = { supplementCents: "Suppléments", printCents: "Tirages", schoolCents: "Scolaire", sessionCents: "Séances", giftCents: "Bons cadeaux" };
    return '<div class="ad-table-wrap"><table class="ad-table ad-sales-table"><thead><tr><th>Mois</th>' +
      series.map(function (s) { return "<th>" + heads[s.key] + "</th>"; }).join("") +
      "<th>Total</th><th>Paiements</th></tr></thead><tbody>" + rows + "</tbody></table></div>";
  }

  function drawSalesChart() {
    var host = document.getElementById("ad-sales-chart");
    if (!host || !salesData) return;
    if (salesMode === "table") {
      host.innerHTML = salesTableHtml(salesData.months);
      return;
    }
    host.innerHTML = salesChartSvg(salesData.months, Math.max(host.clientWidth, 280)) +
      '<div class="ad-chart-tip" id="ad-sales-tip" hidden></div>';
    var tip = document.getElementById("ad-sales-tip");
    function show(col) {
      var m = salesData.months[Number(col.getAttribute("data-index"))];
      tip.innerHTML = "<strong>" + esc(m.label) + "</strong>" +
        salesSeries().map(function (s) {
          return '<span class="ad-chart-tip-row"><i style="background:' + s.color + '"></i>' + esc(s.label) + "<b>" + esc(formatEuros(m[s.key])) + "</b></span>";
        }).join("") +
        '<span class="ad-chart-tip-row ad-chart-tip-total">Total<b>' + esc(formatEuros(monthTotal(m))) + "</b></span>" +
        '<span class="ad-chart-tip-row ad-chart-tip-muted">' + m.orders + " paiement" + (m.orders > 1 ? "s" : "") + "</span>";
      tip.hidden = false;
      // À côté de la colonne (à droite, sinon à gauche) pour ne jamais
      // masquer la colonne survolée ni ses voisines immédiates.
      var hit = col.querySelector(".ad-chart-hit").getBoundingClientRect();
      var box = host.getBoundingClientRect();
      var right = hit.right - box.left + 4;
      var left = right + tip.offsetWidth <= host.clientWidth ? right : hit.left - box.left - tip.offsetWidth - 4;
      tip.style.left = Math.max(0, left) + "px";
      tip.style.top = "8px";
      host.querySelectorAll(".ad-chart-col").forEach(function (c) { c.classList.toggle("ad-chart-col-active", c === col); });
    }
    function hide() {
      tip.hidden = true;
      host.querySelectorAll(".ad-chart-col").forEach(function (c) { c.classList.remove("ad-chart-col-active"); });
    }
    host.querySelectorAll(".ad-chart-col").forEach(function (col) {
      col.addEventListener("mouseenter", function () { show(col); });
      col.addEventListener("focus", function () { show(col); });
      col.addEventListener("click", function () { show(col); });
      col.addEventListener("blur", hide);
    });
    host.querySelector("svg").addEventListener("mouseleave", hide);
  }

  var salesResizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(salesResizeTimer);
    salesResizeTimer = setTimeout(function () {
      if (salesMode === "chart" && document.getElementById("ad-sales-chart")) drawSalesChart();
    }, 150);
  });

  function salesStatHtml(label, value, note) {
    return '<div class="ad-stat"><p class="ad-stat-value">' + esc(value) + '</p><p class="ad-stat-label">' + esc(label) + "</p>" +
      (note ? '<p class="ad-stat-sub">' + esc(note) + "</p>" : "") + "</div>";
  }

  function salesRankHtml(title, rows, empty, cells) {
    return '<section><div class="ad-section-header"><h3>' + esc(title) + "</h3></div>" +
      (rows.length ? '<ol class="ad-rank">' + rows.map(cells).join("") + "</ol>" : '<p class="ad-hint">' + esc(empty) + "</p>") +
      "</section>";
  }

  /* ---------- Statistiques des séances ---------- */

  // Types de séance, photos choisies, forfaits, suppléments et panier, sur
  // une période (worker/src/insights.js). Une séance = une galerie client
  // créée pendant la période ; son type est celui choisi, sinon deviné
  // d'après le titre (et proposé à la confirmation plus bas).
  var insightsPeriod = "12m";
  var INSIGHTS_PERIODS = [["3m", "3 mois", "3 months"], ["6m", "6 mois", "6 months"], ["12m", "12 mois", "12 months"], ["year", "Cette année", "This year"], ["all", "Tout", "All time"]];

  function insPercent(ratio) {
    return Math.round((ratio || 0) * 100) + "\u00a0%";
  }
  function insNumber(x) {
    return String(x || 0).replace(".", LANG === "en" ? "." : ",");
  }
  function insTypeName(key) {
    return key ? sessionTypeLabel(key) : L("Non classée", "Not classified");
  }

  function insightsHighlightsHtml(d) {
    var h = d.highlights;
    var byKey = function (key) { return d.byType.find(function (t) { return t.key === key; }); };
    var items = [];
    if (h.mostRequested) {
      var top = byKey(h.mostRequested);
      items.push([L("La plus demandée", "Most requested"), insTypeName(h.mostRequested), top.count + " " + L(top.count > 1 ? "séances" : "séance", top.count > 1 ? "sessions" : "session") + " · " + insPercent(top.share)]);
    }
    if (h.leastPractised) {
      var low = byKey(h.leastPractised);
      items.push([L("La moins pratiquée", "Least practised"), insTypeName(h.leastPractised), low.count + " " + L(low.count > 1 ? "séances" : "séance", low.count > 1 ? "sessions" : "session")]);
    }
    if (h.bestBasket) {
      var best = byKey(h.bestBasket);
      items.push([L("Meilleur panier moyen", "Best average basket"), insTypeName(h.bestBasket), formatEuros(best.basketCents) + L(" par séance qui achète", " per session that buys")]);
    }
    if (h.mostExtras) {
      var extra = byKey(h.mostExtras);
      items.push([L("Le plus de photos en plus", "Most extra photos"), insTypeName(h.mostExtras), insPercent(extra.extrasRate) + L(" des séances, ", " of sessions, ") + insNumber(extra.avgExtras) + L(" photos en plus en moyenne", " extra photos on average")]);
    }
    if (h.topPackage != null) {
      var pack = d.byPackage.find(function (p) { return p.included === h.topPackage; });
      items.push([L("Forfait le plus fréquent", "Most common package"), h.topPackage + " " + L("photos", "photos"), pack.count + " " + L(pack.count > 1 ? "séances" : "séance", pack.count > 1 ? "sessions" : "session") + " · " + L("suppléments ", "extras ") + insPercent(pack.extrasRate) + L(" du temps", " of the time")]);
    }
    if (!items.length) return "";
    return '<section><div class="ad-section-header"><h3>' + L("À retenir", "Key takeaways") + '</h3></div><ul class="ad-ins-highlights">' +
      items.map(function (i) {
        return '<li><span class="ad-ins-hl-label">' + esc(i[0]) + '</span><strong>' + esc(i[1]) + '</strong><span class="ad-ins-hl-sub">' + esc(i[2]) + "</span></li>";
      }).join("") + "</ul></section>";
  }

  function insightsByTypeHtml(d) {
    var max = Math.max.apply(null, d.byType.map(function (t) { return t.count; }).concat([1]));
    var bars = d.byType.map(function (t) {
      var width = Math.max(1, Math.round((t.count / max) * 100));
      return '<li class="ad-ins-bar" title="' + esc(insTypeName(t.key) + " : " + t.count) + '"><span class="ad-ins-bar-label">' + esc(insTypeName(t.key)) +
        (t.guessed ? ' <span class="ad-ins-guess">' + L(t.guessed === t.count ? "deviné" : t.guessed + " deviné" + (t.guessed > 1 ? "s" : ""), t.guessed === t.count ? "guessed" : t.guessed + " guessed",
        t.guessed === t.count ? "geraden" : t.guessed + " geraden") + "</span>" : "") + "</span>" +
        '<span class="ad-ins-track"><span class="ad-ins-fill" style="width:' + width + '%"></span></span>' +
        '<span class="ad-ins-count">' + t.count + '</span><span class="ad-ins-share">' + insPercent(t.share) + "</span></li>";
    }).join("");
    var rows = d.byType.map(function (t) {
      return "<tr><td>" + esc(insTypeName(t.key)) + "</td><td>" + t.count + "</td><td>" + insNumber(t.avgSelected) + " / " + insNumber(t.avgPhotos) + "</td><td>" +
        (t.avgIncluded ? insNumber(t.avgIncluded) : "—") + "</td><td>" + (t.avgIncluded ? insPercent(t.extrasRate) + (t.avgExtras ? " · +" + insNumber(t.avgExtras) : "") : "—") + "</td><td>" +
        formatEuros(t.revenueCents) + "</td><td>" + (t.buyers ? formatEuros(t.basketCents) : "—") + "</td></tr>";
    }).join("");
    return '<section><div class="ad-section-header"><h3>' + L("Séances par type", "Sessions by type") + '</h3></div><ol class="ad-ins-bars">' + bars + "</ol>" +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + L("Type", "Type") + "</th><th>" + L("Séances", "Sessions") + "</th><th>" +
      L("Photos choisies / livrées", "Photos chosen / delivered") + "</th><th>" + L("Forfait moyen", "Average package") + "</th><th>" + L("Suppléments", "Extras") + "</th><th>" +
      L("Encaissé", "Collected") + "</th><th>" + L("Panier moyen", "Average basket") + "</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      '<p class="ad-hint">' + L("Suppléments : part des séances avec forfait où le client a choisi plus de photos que prévu, et combien en plus en moyenne. Panier moyen : suppléments et tirages encaissés, par séance qui a acheté.",
        "Extras: share of sessions with a package where the client chose more photos than included, and how many more on average. Average basket: extras and prints collected, per session that bought.") + "</p></section>";
  }

  function insightsPackagesHtml(d) {
    if (!d.byPackage.length) return "";
    var rows = d.byPackage.map(function (p) {
      return "<tr><td>" + (p.included == null ? L("Sans forfait", "No package") : p.included + " " + L("photos", "photos")) + "</td><td>" + p.count + "</td><td>" +
        insNumber(p.avgSelected) + "</td><td>" + (p.included == null ? "—" : insPercent(p.extrasRate) + (p.avgExtras ? " · +" + insNumber(p.avgExtras) : "")) + "</td><td>" +
        esc(insTypeName(p.topType)) + "</td><td>" + formatEuros(p.revenueCents) + "</td></tr>";
    }).join("");
    return '<section><div class="ad-section-header"><h3>' + L("Forfaits", "Packages") + "</h3></div>" +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + L("Forfait", "Package") + "</th><th>" + L("Séances", "Sessions") + "</th><th>" +
      L("Photos choisies (moy.)", "Photos chosen (avg.)") + "</th><th>" + L("Suppléments", "Extras") + "</th><th>" + L("Surtout en", "Mostly") + "</th><th>" +
      L("Encaissé", "Collected") + "</th></tr></thead><tbody>" + rows + "</tbody></table></div></section>";
  }

  function insightsBookingsHtml(d) {
    if (!d.bookings.length) return "";
    var max = Math.max.apply(null, d.bookings.map(function (b) { return b.count; }).concat([1]));
    return '<section><div class="ad-section-header"><h3>' + L("Réservations en ligne par prestation", "Online bookings by service") + '</h3></div><ol class="ad-ins-bars">' +
      d.bookings.map(function (b) {
        return '<li class="ad-ins-bar"><span class="ad-ins-bar-label">' + esc(b.title) + '</span><span class="ad-ins-track"><span class="ad-ins-fill" style="width:' +
          Math.max(1, Math.round((b.count / max) * 100)) + '%"></span></span><span class="ad-ins-count">' + b.count + '</span><span class="ad-ins-share"></span></li>';
      }).join("") + "</ol></section>";
  }

  function insightsClassifyHtml(d) {
    if (!d.sessions.length) return "";
    var guessed = d.sessions.filter(function (s) { return s.guessed; }).length;
    return '<section id="ad-ins-classify"><div class="ad-section-header"><h3>' + L("Séances à classer", "Sessions to classify") + " (" + d.toClassify + ")</h3>" +
      (guessed ? '<button type="button" class="ad-btn ad-btn-small" id="ad-ins-confirm-all">' + L("Valider les " + guessed + " types devinés", "Confirm the " + guessed + " guessed types",
        "Bevestig de " + guessed + " geraden types") + "</button>" : "") + "</div>" +
      '<p class="ad-hint">' + L("Le type est deviné d'après le titre de la galerie ; corrigez-le si besoin, il est enregistré aussitôt.", "The type is guessed from the gallery title; correct it if needed, it is saved straight away.") + "</p>" +
      '<ul class="ad-ins-classify">' + d.sessions.map(function (s) {
        return '<li><span class="ad-ins-cl-title"><a href="#/g/' + encodeURIComponent(s.slug) + '">' + esc(s.title) + "</a>" +
          (s.clientName ? '<span class="ad-ins-cl-sub">' + esc(s.clientName) + "</span>" : "") + "</span>" +
          '<select data-ins-type="' + esc(s.slug) + '" data-guessed="' + (s.guessed ? "1" : "") + '">' + sessionTypeOptions(s.type, L("À classer", "To classify")) + "</select></li>";
      }).join("") + "</ul></section>";
  }

  async function renderInsights(skipHash) {
    if (!skipHash && location.hash !== "#/statistiques") history.pushState(null, "", "#/statistiques");
    setActiveTab("insights");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";
    var d;
    try {
      d = await api("GET", "/insights?period=" + insightsPeriod);
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Statistiques indisponibles", "Statistics unavailable") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/statistiques") return;
    var o = d.overall;
    var head =
      '<header class="ad-detail-header"><div><h2>' + L("Statistiques", "Statistics") + "</h2>" +
      '<p class="ad-hint">' + L("Vos séances sur la période : types, photos choisies, forfaits, suppléments et panier. Une séance = une galerie client créée pendant la période (démo et photo de groupe à part).",
        "Your sessions over the period: types, photos chosen, packages, extras and basket. A session = a client gallery created during the period (demo and group photos aside).") + "</p></div>" +
      '<div class="ad-seg" role="group" aria-label="' + L("Période", "Period") + '">' + INSIGHTS_PERIODS.map(function (p) {
        return '<button type="button" class="ad-seg-btn" data-ins-period="' + p[0] + '" aria-pressed="' + (p[0] === d.period) + '">' + L(p[1], p[2]) + "</button>";
      }).join("") + "</div></header>";
    if (!d.total) {
      el.view.innerHTML = head + '<div class="ad-empty"><p>' + L("Aucune séance sur cette période. Les statistiques se remplissent avec vos galeries.", "No sessions in this period. Statistics fill up as you create galleries.") + "</p></div>" +
        insightsBookingsHtml(d);
      wireInsights(d);
      return;
    }
    el.view.innerHTML = head +
      '<div class="ad-stats">' +
      statTile(L("Séances", "Sessions"), String(d.total), d.byType.filter(function (t) { return t.key; }).length + " " + L("types différents", "different types")) +
      statTile(L("Photos choisies en moyenne", "Photos chosen on average"), insNumber(o.avgSelected), L("sur ", "out of ") + insNumber(o.avgPhotos) + L(" livrées", " delivered")) +
      statTile(L("Séances avec suppléments", "Sessions with extras"), insPercent(o.extrasRate), o.avgExtras ? "+" + insNumber(o.avgExtras) + L(" photos en moyenne", " photos on average") : "") +
      statTile(L("Panier moyen", "Average basket"), o.buyers ? formatEuros(o.basketCents) : "—", o.buyers ? o.buyers + L(" séance" + (o.buyers > 1 ? "s" : "") + " qui achète" + (o.buyers > 1 ? "nt" : ""), " session" + (o.buyers > 1 ? "s" : "") + " that bought",
        " shoot" + (o.buyers > 1 ? "s" : "") + " met aankoop") : L("aucun achat sur la période", "no purchase in this period")) +
      statTile(L("Encaissé par séance", "Collected per session"), formatEuros(o.avgRevenueCents), formatEuros(o.revenueCents) + L(" au total", " in total")) +
      "</div>" +
      insightsHighlightsHtml(d) +
      insightsByTypeHtml(d) +
      insightsPackagesHtml(d) +
      insightsBookingsHtml(d) +
      insightsClassifyHtml(d);
    wireInsights(d);
  }

  function wireInsights(d) {
    document.querySelectorAll("[data-ins-period]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        insightsPeriod = btn.getAttribute("data-ins-period");
        renderInsights(true);
      });
    });
    document.querySelectorAll("[data-ins-type]").forEach(function (select) {
      select.addEventListener("change", async function () {
        try {
          await api("POST", "/galleries/" + encodeURIComponent(select.getAttribute("data-ins-type")) + "/session-type", { sessionType: select.value });
          toast(L("Type de séance enregistré.", "Session type saved."));
          renderInsights(true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
    var confirmAll = document.getElementById("ad-ins-confirm-all");
    if (confirmAll) {
      confirmAll.addEventListener("click", async function () {
        confirmAll.disabled = true;
        var selects = Array.prototype.slice.call(document.querySelectorAll('[data-ins-type][data-guessed="1"]'));
        try {
          for (var i = 0; i < selects.length; i++) {
            await api("POST", "/galleries/" + encodeURIComponent(selects[i].getAttribute("data-ins-type")) + "/session-type", { sessionType: selects[i].value });
          }
          toast(L(selects.length + " séance(s) classée(s).", selects.length + " session(s) classified.",
        selects.length + " shoot(s) geclassificeerd."));
          renderInsights(true);
        } catch (err) {
          confirmAll.disabled = false;
          toast(err.message, true);
        }
      });
    }
  }

  async function renderSales(skipHash) {
    if (!skipHash && location.hash !== "#/ventes") history.pushState(null, "", "#/ventes");
    setActiveTab("sales");
    el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    var data;
    try {
      data = await api("GET", "/sales");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>Ventes indisponibles</h2><p>' + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/ventes") return;
    salesData = data;
    var t = data.totals;
    var withSchool = salesSeries().some(function (x) { return x.school; });
    var margin = data.printMargin;
    var marginNote = margin.lineRevenueCents
      ? (margin.coverage < 0.999 ? "Sur " + percentText(margin.coverage) + " des tirages (coût connu), " : "") + "frais de paiement déduits, hors port"
      : "Aucun tirage vendu";

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Ventes</h2>' +
      '<p class="ad-hint">Les 12 derniers mois, paiements encaissés (suppléments photos, commandes de tirages' + (withSchool ? ", commandes scolaires des familles" : "") +
        ", acomptes de séance, factures et bons cadeaux), montants TTC.</p>" +
      "</div></header>" +
      '<div class="ad-stats">' +
      salesStatHtml("Chiffre d'affaires", formatEuros(t.revenueCents),
        // Seules les catégories qui ont vendu ; « 0 € tirages » n'apprend rien.
        [[t.supplementCents, " suppléments"], [t.printCents, " tirages"], [t.schoolCents, " scolaire"], [t.sessionCents, " séances"], [t.giftCents, " bons cadeaux"]]
          .filter(function (part) { return part[0] > 0; })
          .map(function (part) { return formatEurosShort(part[0]) + part[1]; })
          .concat(t.feeCents ? [formatEuros(t.netCents) + " reçus après frais de paiement"] : [])
          .join(" · ")) +
      salesStatHtml("Paiements", String(t.orders), t.orders ? "Panier moyen " + formatEuros(t.averageOrderCents) : "") +
      salesStatHtml("Marge estimée sur les tirages", margin.lineRevenueCents ? formatEuros(margin.marginCents) : "—", marginNote) +
      salesStatHtml("Galeries qui vendent", data.conversion.galleries ? percentText(data.conversion.rate) : "—",
        data.conversion.withSales + " sur " + data.conversion.galleries + " galerie" + (data.conversion.galleries > 1 ? "s" : "") + " créée" + (data.conversion.galleries > 1 ? "s" : "") + " sur la période") +
      "</div>" +
      '<section><div class="ad-section-header"><h3>Chiffre d\'affaires par mois</h3>' +
      '<div class="ad-seg" role="group" aria-label="Affichage">' +
      '<button type="button" class="ad-seg-btn" data-sales-mode="chart">Graphique</button>' +
      '<button type="button" class="ad-seg-btn" data-sales-mode="table">Tableau</button></div></div>' +
      '<ul class="ad-legend">' + salesSeries().slice().reverse().map(function (s) {
        return '<li><i style="background:' + s.color + '"></i>' + esc(s.label) + "</li>";
      }).join("") + "</ul>" +
      (t.revenueCents ? "" : '<p class="ad-hint">Pas encore de vente sur cette période : les montants apparaîtront ici dès le premier paiement.</p>') +
      '<div class="ad-chart" id="ad-sales-chart"></div></section>' +
      '<div class="ad-sales-ranks">' +
      salesRankHtml("Formats les plus vendus", data.topProducts, "Aucun tirage vendu sur la période.", function (p) {
        return "<li><span>" + esc(p.label) + '</span><span class="ad-rank-meta">' + p.copies + " ex. · " + esc(formatEuros(p.revenueCents)) + "</span></li>";
      }) +
      salesRankHtml("Galeries qui rapportent le plus", data.topGalleries, "Aucune vente sur la période.", function (g) {
        var name = g.slug ? '<a href="#/g/' + encodeURIComponent(g.slug) + '">' + esc(g.title) + "</a>" : esc(g.title);
        return "<li><span>" + name + '</span><span class="ad-rank-meta">' + g.orders + " paiement" + (g.orders > 1 ? "s" : "") + " · " + esc(formatEuros(g.revenueCents)) + "</span></li>";
      }) +
      (withSchool
        ? salesRankHtml("Établissements qui rapportent le plus", data.topSchools || [], "Aucune commande scolaire sur la période.", function (x) {
            var name = '<a href="#/scolaire/' + encodeURIComponent(x.schoolId) + "/" + encodeURIComponent(x.yearId) + '">' + esc(x.name) + "</a>" +
              (x.yearLabel ? ' <span class="ad-rank-meta">' + esc(x.yearLabel) + "</span>" : "");
            return "<li><span>" + name + '</span><span class="ad-rank-meta">' + x.orders + " commande" + (x.orders > 1 ? "s" : "") + " · " + esc(formatEuros(x.revenueCents)) + "</span></li>";
          }) +
          salesRankHtml("Articles scolaires les plus vendus", data.topSchoolProducts || [], "Aucun article scolaire vendu sur la période.", function (p) {
            return "<li><span>" + esc(p.label) + '</span><span class="ad-rank-meta">' + p.copies + " ex. · " + esc(formatEuros(p.revenueCents)) + "</span></li>";
          })
        : "") +
      "</div>";

    el.view.querySelectorAll("[data-sales-mode]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-sales-mode") === salesMode));
      btn.addEventListener("click", function () {
        salesMode = btn.getAttribute("data-sales-mode");
        el.view.querySelectorAll("[data-sales-mode]").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        drawSalesChart();
      });
    });
    drawSalesChart();
  }

  // « 5 Go », « 200 Go », « 1 To » — mêmes unités que storage.js.
  function formatStorage(bytes) {
    var n = Math.max(0, Number(bytes) || 0);
    var fmt = function (v, unit) { return v.toLocaleString(locale(), { maximumFractionDigits: v < 10 ? 1 : 0 }) + " " + unit; };
    if (n >= 1e12) return fmt(n / 1e12, L("To", "TB"));
    if (n >= 1e9) return fmt(n / 1e9, L("Go", "GB"));
    return fmt(n / 1e6, L("Mo", "MB"));
  }

  // Jauge d'espace utilisé : la couleur ne porte jamais seule l'information,
  // le texte donne toujours les chiffres.
  function storageGaugeHtml(storage) {
    if (!storage) return "";
    var unlimited = storage.quotaBytes === null;
    var ratio = unlimited ? 0 : Math.min(1, storage.usedBytes / storage.quotaBytes);
    var level = ratio >= 0.95 ? " ad-gauge-full" : ratio >= 0.8 ? " ad-gauge-warn" : "";
    var gb = function (label) {
      if (LANG === "fr") return label;
      var out = String(label || "").replace(/ Go$/, " GB").replace(/ Mo$/, " MB").replace(/ To$/, " TB");
      return LANG === "en" ? out.replace(",", ".") : out;
    };
    return '<div class="ad-storage"><p class="ad-hint">' + L("Stockage", "Storage") + "</p>" +
      '<p class="ad-plan-usage" id="ad-storage-text">' + esc(gb(storage.usedLabel)) + (unlimited ? L(" (illimité)", " (unlimited)") : L(" sur ", " of ") + esc(gb(storage.quotaLabel))) + "</p>" +
      (unlimited ? "" : '<div class="ad-gauge' + level + '" role="meter" aria-label="' + L("Espace de stockage utilisé", "Storage used") + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
        Math.round(ratio * 100) + '"><span style="width:' + (ratio * 100).toFixed(1) + '%"></span></div>') +
      (ratio >= 0.8 && !unlimited ? '<p class="ad-hint ad-gauge-note">' + (ratio >= 1 ? L("Espace plein : les nouveaux envois sont refusés.", "Storage full: new uploads are refused.") : L("Bientôt plein.", "Almost full.")) +
        L(" Supprimez d'anciennes galeries ou livraisons, ou passez à la formule supérieure.", " Delete old galleries or deliveries, or move up a plan.") + "</p>" : "") +
      "</div>";
  }

  function planFeaturesHtml(plan, schoolOpen) {
    var items = [
      plan.maxActiveGalleries === null ? L("Galeries actives illimitées", "Unlimited active galleries") : plan.maxActiveGalleries + L(" galeries actives", " active galleries"),
      plan.storageBytes ? formatStorage(plan.storageBytes) + L(" de stockage", " of storage") : "",
      L("Protection, sélection, musique et livraison HD", "Protection, proofing, music and HD delivery"),
      (plan.features.shop ? "✓ " : "— ") + L("Boutique de tirages", "Print shop"),
      (plan.features.extras ? "✓ " : "— ") + L("Suppléments payés en ligne, factures", "Extras paid online, invoices"),
      (plan.features.campaigns ? "✓ " : "— ") + L("Campagnes de vente (promotions, relances)", "Sales campaigns (promotions, reminders)"),
      (plan.features.subdomain ? "✓ " : "— ") + L("Vos galeries à votre nom", "Galleries in your name"),
      (plan.features.booking ? "✓ " : "— ") + L("Réservation en ligne avec acompte", "Online booking with deposit"),
      (plan.features.contracts ? "✓ " : "— ") + L("Devis et contrats signés en ligne", "Quotes and contracts signed online"),
      plan.features.school && schoolOpen ? L("✓ Écoles, crèches et clubs", "✓ Schools, nurseries and clubs") + (plan.schoolFeePercent ? L(" (" + String(plan.schoolFeePercent).replace(".", ",") + " % des ventes scolaires)", " (" + plan.schoolFeePercent + "% of school sales)",
        " (" + plan.schoolFeePercent + "% van de schoolverkopen)") : L(", sans commission", ", no commission")) : "",
    ];
    return '<ul class="ad-plan-features">' + items.filter(Boolean).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
  }

  var subscriptionInterval = "month";

  async function renderSubscription(skipHash) {
    var returned = /abonnement=(merci|annule)/.exec(location.hash);
    var returnedSession = /[?&]session_id=(cs_[A-Za-z0-9_]+)/.exec(location.hash);
    if (!skipHash && location.hash.indexOf("#/abonnement") !== 0) history.pushState(null, "", "#/abonnement");
    if (returned) history.replaceState(null, "", "#/abonnement");
    setActiveTab("subscription");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";

    var data;
    try {
      data = await api("GET", "/subscription");
      // Retour de Stripe : sans attendre le webhook, on fait relire la
      // session de paiement par le serveur (qui met la formule à jour).
      if (returned && returned[1] === "merci" && data.plan.key === "free") {
        try {
          data = await api("POST", "/subscription/sync", { sessionId: returnedSession ? returnedSession[1] : "" });
        } catch (syncErr) {
          await new Promise(function (r) { setTimeout(r, 2500); });
          data = await api("GET", "/subscription");
        }
      }
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }

    var current = data.plan;
    var status = "";
    var billing = data.interval === "year" ? L("Facturation annuelle. ", "Billed yearly. ") : "";
    if (data.owner) status = L("Compte propriétaire : toutes les fonctionnalités sont incluses.", "Owner account: every feature is included.");
    else if (data.comped) status = L("Formule " + planLabel(current) + " offerte par Holypixx : toutes ses fonctionnalités, sans aucun paiement.", planLabel(current) + " plan offered by Holypixx: all its features, with no payment.",
        planLabel(current) + " (formule aangeboden door Holypixx): alle functies, zonder betaling.");
    else if (current.key !== "free" && data.cancelAtPeriodEnd && data.renewsAt) status = L("Résiliation programmée : votre formule reste active jusqu'au ", "Cancellation scheduled: your plan stays active until ") + formatDate(data.renewsAt) + ".";
    else if (current.key !== "free" && data.status === "past_due") status = L("Le dernier prélèvement a échoué : mettez à jour votre carte depuis « Gérer mon abonnement ».", "The last payment failed: update your card from “Manage my subscription”.");
    else if (current.key !== "free" && data.status === "trialing" && data.renewsAt) status = L("Essai gratuit jusqu'au " + formatDate(data.renewsAt) + ", puis premier prélèvement automatique (résiliable avant, sans frais).",
      "Free trial until " + formatDate(data.renewsAt) + ", then the first automatic payment (cancel before then at no cost).",
        "Gratis proefperiode tot " + formatDate(data.renewsAt) + ", daarna de eerste automatische betaling (zeg vóór die datum kosteloos op).");
    else if (current.key !== "free" && data.renewsAt) status = billing + L("Prochain renouvellement le ", "Next renewal on ") + formatDate(data.renewsAt) + ".";
    if (data.isFounder && current.key !== "free" && !data.owner) status += L(" Tarif Fondateurs la première année.", " Founders' price for the first year.");
    var usage = current.maxActiveGalleries === null
      ? data.usage.activeGalleries + L(" galerie" + (data.usage.activeGalleries > 1 ? "s" : "") + " active" + (data.usage.activeGalleries > 1 ? "s" : ""), " active galler" + (data.usage.activeGalleries === 1 ? "y" : "ies"),
        (data.usage.activeGalleries === 1 ? " actieve galerij" : " actieve galerijen"))
      : data.usage.activeGalleries + " / " + current.maxActiveGalleries + L(" galeries actives", " active galleries");

    var interval = data.interval === "year" && current.key !== "free" ? "year" : subscriptionInterval;
    if (!data.plans.some(function (p) { return p.yearlyCents; })) interval = "month";
    var founder = data.founderEligible && !data.owner;
    var studioFounder = data.studioFounderEligible && !data.owner;
    function planCardHtml(plan) {
        var isCurrent = plan.key === current.key;
        var action;
        if (isCurrent) {
          action = '<span class="ad-badge ad-badge-selected">' + L("✓ Votre formule", "✓ Your plan") + "</span>" +
            (plan.noSubscription && !data.owner ? ' <button type="button" class="ad-link-btn" data-scolaire="off">' + L("Revenir à Découverte", "Back to Free") + "</button>" : "");
        } else if (data.owner || data.comped) action = "";
        else if (plan.noSubscription) {
          action = current.key === "free"
            ? '<button type="button" class="ad-btn ad-btn-primary" data-scolaire="on">' + L("Activer, sans abonnement", "Turn on, no subscription") + "</button>"
            : '<p class="ad-hint">' + L("Disponible une fois votre abonnement actuel résilié.", "Available once your current subscription is cancelled.") + "</p>";
        }
        else if (data.canManage) action = '<button type="button" class="ad-btn" data-portal>' + L("Changer de formule", "Change plan") + "</button>";
        else if (plan.key === "free") action = "";
        else action = '<button type="button" class="ad-btn ad-btn-primary" data-subscribe="' + esc(plan.key) + '"' + (data.stripeConfigured ? "" : " disabled") + ">" +
          (data.trialAvailable ? L("Essayer " + data.trialDays + " jours gratuitement", "Try free for " + data.trialDays + " days",
        "Probeer gratis gedurende " + data.trialDays + " dagen") : L("Choisir ", "Choose ") + esc(planLabel(plan))) + "</button>" +
          (data.trialAvailable ? '<p class="ad-hint ad-plan-trial">' + L("Aucun prélèvement pendant l'essai ; résiliable avant la fin, sans frais.", "No charge during the trial; cancel before it ends at no cost.") + "</p>" : "");
        var planFounder = plan.key === "studio" ? studioFounder && data.studioFounders && data.studioFounders.remaining > 0 : founder;
        return (
          '<article class="ad-plan' + (isCurrent ? " ad-plan-current" : "") + (plan.key === "pro" || plan.key === "studio" ? " ad-plan-featured" : "") + '">' +
          "<h3>" + esc(planLabel(plan)) + "</h3>" +
          '<p class="ad-plan-price">' + planPriceHtml(plan, interval, planFounder) + "</p>" +
          '<p class="ad-hint">' + esc(planPitch(plan)) + "</p>" +
          planFeaturesHtml(plan, data.schoolOpen) + action + "</article>"
        );
    }
    // Formules galeries, puis (si proposées) celles qui incluent les écoles,
    // crèches et clubs.
    function cardsHtml() {
      var galleries = data.plans.filter(function (p) { return !p.schoolPlan; });
      var school = data.plans.filter(function (p) { return p.schoolPlan; });
      return galleries.map(planCardHtml).join("") +
        (school.length ? '<h3 class="ad-plans-group">' + L("Avec les écoles, crèches et clubs", "With schools, nurseries and clubs") + "</h3>" + school.map(planCardHtml).join("") : "");
    }
    // Bascule annuelle seulement si le Worker connaît les prix annuels.
    var intervalSwitch = (current.key === "free" || current.key === "scolaire") && !data.owner && data.plans.some(function (p) { return p.yearlyCents; })
      ? '<div class="ad-seg ad-interval" role="group" aria-label="' + L("Période de facturation", "Billing period") + '">' +
        '<button type="button" class="ad-seg-btn" data-interval="month" aria-pressed="' + (interval === "month") + '">' + L("Mensuel", "Monthly") + "</button>" +
        '<button type="button" class="ad-seg-btn" data-interval="year" aria-pressed="' + (interval === "year") + '">' + L("Annuel · 2 mois offerts", "Yearly · 2 months free") + "</button></div>"
      : "";
    var founderBanner = founder && data.founders.remaining > 0
      ? '<p class="ad-banner ad-founders">' + L("🎉 <strong>Offre Fondateurs</strong> : plus que " + data.founders.remaining + " place" + (data.founders.remaining > 1 ? "s" : "") +
        ". Essentiel à " + esc(euros(data.plans[1].founderCents)) + " et Pro à " + esc(euros(data.plans[2].founderCents)) + " par mois pendant toute la première année, puis le prix normal.",
        "🎉 <strong>Founders' offer</strong>: only " + data.founders.remaining + " spot" + (data.founders.remaining > 1 ? "s" : "") +
        " left. Essentials at " + esc(euros(data.plans[1].founderCents)) + " and Pro at " + esc(euros(data.plans[2].founderCents)) + " a month for the whole first year, then the normal price.",
        "🎉 <strong>Oprichtersaanbod</strong>: nog maar " + data.founders.remaining + (data.founders.remaining > 1 ? " plaatsen" : " plaats") +
        " vrij. Essentieel aan " + esc(euros(data.plans[1].founderCents)) + " en Pro aan " + esc(euros(data.plans[2].founderCents)) + " per maand gedurende het hele eerste jaar, daarna de normale prijs.") + "</p>"
      : "";
    var studioPlan = data.plans.find(function (p) { return p.key === "studio"; });
    if (studioPlan && studioFounder && data.studioFounders && data.studioFounders.remaining > 0) {
      founderBanner += '<p class="ad-banner ad-founders">' + L("🎓 <strong>Fondateurs Studio</strong> : plus que " + data.studioFounders.remaining + " place" +
        (data.studioFounders.remaining > 1 ? "s" : "") + ". " + esc(euros(studioPlan.founderYearlyCents)) + " la première année au lieu de " + esc(euros(studioPlan.yearlyCents)) + ".",
        "🎓 <strong>Studio founders</strong>: only " + data.studioFounders.remaining + " spot" + (data.studioFounders.remaining > 1 ? "s" : "") + " left. " +
        esc(euros(studioPlan.founderYearlyCents)) + " the first year instead of " + esc(euros(studioPlan.yearlyCents)) + ".",
        "🎓 <strong>Studio-oprichters</strong>: nog maar " + data.studioFounders.remaining + (data.studioFounders.remaining > 1 ? " plaatsen" : " plaats") + " vrij. " +
        esc(euros(studioPlan.founderYearlyCents)) + " het eerste jaar in plaats van " + esc(euros(studioPlan.yearlyCents)) + ".") + "</p>";
    }

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Abonnement", "Subscription") + "</h2>" +
      '<p class="ad-hint">' + L("Votre formule Holypixx. Sans engagement : résiliable à tout moment, effet à la fin de la période payée.",
        "Your Holypixx plan. No commitment: cancel any time, effective at the end of the paid period.") + "</p>" +
      "</div></header>" +
      (returned ? '<p class="ad-banner' + (returned[1] === "merci" ? "" : " ad-banner-muted") + '">' +
        (returned[1] === "merci" ? L("Merci ! Votre abonnement est enregistré.", "Thank you! Your subscription is active.") : L("Paiement annulé : votre formule n'a pas changé.", "Payment cancelled: your plan hasn't changed.")) + "</p>" : "") +
      '<section class="ad-plan-summary"><div><p class="ad-hint">' + L("Formule actuelle", "Current plan") + '</p><p class="ad-plan-name">' + esc(planLabel(current)) + "</p>" +
      (status ? '<p class="ad-hint">' + esc(status) + "</p>" : "") + "</div>" +
      '<div><p class="ad-hint">' + L("Utilisation", "Usage") + '</p><p class="ad-plan-usage">' + esc(usage) + "</p></div>" +
      storageGaugeHtml(data.usage.storage) +
      (data.canManage ? '<button type="button" class="ad-btn" data-portal>' + L("Gérer mon abonnement", "Manage my subscription") + "</button>" : "") +
      "</section>" +
      (data.stripeConfigured || data.owner ? "" : '<p class="ad-hint">' + L("Le paiement des abonnements n'est pas encore ouvert sur la plateforme.", "Subscription payments aren't open on the platform yet.") + "</p>") +
      founderBanner + intervalSwitch +
      '<div class="ad-plans" id="ad-plans">' + cardsHtml() + "</div>" +
      '<section class="ad-referral" id="ad-referral" hidden></section>' +
      '<p class="ad-hint">' + L("Prix TTC. Les fichiers HD livrés et les fichiers d'impression d'une galerie expirée depuis ", "Prices include VAT. Delivered HD files and print files of a gallery that expired ") +
      ((data.usage.storage && data.usage.storage.purgeAfterExpiryDays) || 90) +
      L(" jours sont effacés automatiquement, avec un e-mail de rappel 14 jours avant ; les photos de la galerie restent. Paiement sécurisé par Stripe ; factures disponibles dans « Gérer mon abonnement ». Voir les ",
        " days ago are deleted automatically, with a reminder email 14 days before; the gallery's photos stay. Secure payment by Stripe; invoices in “Manage my subscription”. See the ") +
      '<a href="https://www.holypixx.com/conditions" target="_blank" rel="noopener">' + L("conditions d'utilisation", "terms of service (in French)") + "</a>.</p>";

    function wireSubscribe() {
      el.view.querySelectorAll("[data-subscribe]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          btn.disabled = true;
          try {
            var result = await api("POST", "/subscription/checkout", { plan: btn.getAttribute("data-subscribe"), interval: interval });
            window.location.href = result.url;
          } catch (err) {
            toast(err.message, true);
            btn.disabled = false;
          }
        });
      });
    }
    function wireScolaire() {
      el.view.querySelectorAll("[data-scolaire]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          btn.disabled = true;
          try {
            await api("POST", "/subscription/scolaire", { on: btn.getAttribute("data-scolaire") === "on" });
            toast(btn.getAttribute("data-scolaire") === "on" ? L("Formule Scolaire activée.", "School plan on.") : L("Retour à la formule Découverte.", "Back to the Free plan."));
            renderSubscription(true);
          } catch (err) {
            toast(err.message, true);
            btn.disabled = false;
          }
        });
      });
    }
    wireSubscribe();
    wireScolaire();
    renderReferral();
    el.view.querySelectorAll("[data-interval]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        interval = subscriptionInterval = btn.getAttribute("data-interval");
        el.view.querySelectorAll("[data-interval]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
        document.getElementById("ad-plans").innerHTML = cardsHtml();
        wireSubscribe();
        wireScolaire();
      });
    });
    el.view.querySelectorAll("[data-portal]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        btn.disabled = true;
        try {
          var result = await api("POST", "/subscription/portal", {});
          window.location.href = result.url;
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  /* ---------- Parrainage : lien et carte de fidélité ---------- */
  // Le confrère parrainé a −50 % sur son mois suivant dès son premier
  // paiement ; chaque confrère abonné remplit une case de la carte, trois
  // cases font un mois offert (deux au plus par an). Voir worker/src/referral.js.

  async function renderReferral() {
    var box = document.getElementById("ad-referral");
    if (!box) return;
    var ref;
    try {
      ref = await api("GET", "/subscription/referral");
    } catch (err) {
      return; // le reste de l'onglet reste utilisable
    }
    if (!document.body.contains(box)) return;
    var card = ref.card;
    var stamps = "";
    for (var i = 0; i < card.perCard; i++) {
      stamps += '<span class="ad-ref-stamp' + (i < card.stamps ? " on" : "") + '">' +
        (i < card.stamps ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' : "") + "</span>";
    }
    var left = card.perCard - card.stamps;
    var progress = card.stamps
      ? L("Encore " + left + " confrère" + (left > 1 ? "s" : "") + " abonné" + (left > 1 ? "s" : "") + " pour un mois offert.",
          left + " more subscribed photographer" + (left > 1 ? "s" : "") + " for a free month.",
        left + (left > 1 ? " extra fotografen met abonnement" : " extra fotograaf met abonnement") + " voor een gratis maand.")
      : L("Trois confrères abonnés, un mois offert.", "Three subscribed photographers, one free month.");
    var rewards = [];
    if (card.granted) rewards.push(L(card.granted + " mois offert" + (card.granted > 1 ? "s" : "") + (card.grantedThisYear ? " (dont " + card.grantedThisYear + " ces douze derniers mois)" : ""),
      card.granted + " free month" + (card.granted > 1 ? "s" : "") + (card.grantedThisYear ? " (" + card.grantedThisYear + " in the last twelve months)" : ""),
        card.granted + (card.granted > 1 ? " gratis maanden" : " gratis maand") + (card.grantedThisYear ? " (" + card.grantedThisYear + " in de laatste twaalf maanden)" : "")));
    if (card.waiting) {
      rewards.push(card.waiting + L(" en attente", " pending") + (card.room === 0 && card.nextFreeAt
        ? L(" : plafond de " + ref.maxPerYear + " mois par an atteint, crédité le ", ": yearly cap of " + ref.maxPerYear + " months reached, credited on ",
        ": jaarlimiet van " + ref.maxPerYear + " maanden bereikt, gecrediteerd op ") + formatDate(card.nextFreeAt)
        : L(" : crédité dès que vous avez un abonnement payant", ": credited as soon as you have a paid subscription")));
    }
    var message = L("Je gère mes galeries clients avec Holypixx : photos protégées, sélection, tirages et réservation en ligne. " +
      "Avec mon lien, tu as −" + ref.discountPercent + " % sur ton mois suivant dès ton abonnement : ",
      "I run my client galleries with Holypixx: protected photos, proofing, prints and online booking. " +
      "With my link, you get " + ref.discountPercent + "% off your following month once you subscribe: ",
        "Ik beheer mijn klantengalerijen met Holypixx: beveiligde foto's, selectie, afdrukken en online boeken. " +
      "Met mijn link krijg je " + ref.discountPercent + "% korting op je volgende maand zodra je een abonnement neemt: ") + ref.link;
    var filleuls = ref.filleuls.length
      ? '<ul class="ad-ref-list">' + ref.filleuls.map(function (f) {
          return "<li><span>" + esc(f.name) + '</span><span class="ad-hint">' +
            (f.paid ? '<span class="ad-ref-ok">' + L("Abonné · case gagnée", "Subscribed · stamp earned") + "</span>"
              : L("Inscrit le ", "Signed up on ") + esc(formatDate(f.since)) + L(", pas encore abonné", ", not subscribed yet")) + "</span></li>";
        }).join("") + "</ul>"
      : '<p class="ad-hint">' + L("Aucun confrère parrainé pour l'instant.", "No referred photographers yet.") + "</p>";
    box.innerHTML =
      '<div class="ad-section-header"><h3>' + L("Parrainez un confrère", "Refer a fellow photographer") + "</h3></div>" +
      (ref.referredBy ? '<p class="ad-banner ad-banner-muted">' + L("Parrainé par <strong>", "Referred by <strong>") + esc(ref.referredBy.name) + "</strong>" + L(" : ", ": ") +
        (ref.referredBy.rewarded ? L("votre −" + ref.discountPercent + " % est déduit de votre prochaine facture", "your " + ref.discountPercent + "% off is deducted from your next invoice",
        "je " + ref.discountPercent + "% korting wordt afgetrokken van je volgende factuur") + (ref.referredBy.creditCents ? " (" + esc(euros(ref.referredBy.creditCents)) + ")" : "") + "."
          : L("−" + ref.discountPercent + " % sur votre mois suivant, dès votre premier paiement.", ref.discountPercent + "% off your following month, from your first payment.",
        ref.discountPercent + "% korting op je volgende maand, vanaf je eerste betaling.")) + "</p>" : "") +
      '<div class="ad-ref-grid">' +
      '<div class="ad-ref-card" role="img" aria-label="' + L("Carte de fidélité : " + card.stamps + " case" + (card.stamps > 1 ? "s" : "") + " sur " + card.perCard,
        "Loyalty card: " + card.stamps + " stamp" + (card.stamps === 1 ? "" : "s") + " of " + card.perCard,
        "Spaarkaart: " + card.stamps + (card.stamps === 1 ? " stempel" : " stempels") + " van " + card.perCard) + '">' +
      '<p class="ad-ref-card-title">' + L("Votre carte de parrain", "Your referral card") + "</p>" +
      '<div class="ad-ref-stamps">' + stamps + "</div>" +
      '<p class="ad-ref-card-gift">' + L("= 1 mois offert", "= 1 free month") + "</p>" +
      "</div>" +
      '<div class="ad-ref-side">' +
      "<p>" + esc(progress) + "</p>" +
      (rewards.length ? '<p class="ad-hint">' + esc(rewards.join(" · ")) + "</p>" : "") +
      '<p class="ad-hint">' + L("Votre confrère a −" + ref.discountPercent + " % sur son mois suivant dès son premier paiement, et vous gagnez une case. " +
        "Trois cases, un mois offert, " + ref.maxPerYear + " au plus par an. Les mois offerts sont déduits de vos prochaines factures.",
        "The photographer you refer gets " + ref.discountPercent + "% off their following month from their first payment, and you earn a stamp. " +
        "Three stamps, one free month, at most " + ref.maxPerYear + " a year. Free months are deducted from your next invoices.",
        "De fotograaf die je doorverwijst, krijgt " + ref.discountPercent + "% korting op de volgende maand vanaf de eerste betaling, en jij verdient een stempel. " +
        "Drie stempels, één gratis maand, maximaal " + ref.maxPerYear + " per jaar. Gratis maanden worden afgetrokken van je volgende facturen.") + "</p>" +
      '<label class="ad-field"><span>' + L("Votre lien", "Your link") + '</span><div class="ad-copy-row"><input type="text" id="ad-ref-link" readonly value="' + esc(ref.link) + '" />' +
      '<button type="button" class="ad-btn" data-copy="ad-ref-link">' + L("Copier", "Copy") + "</button></div></label>" +
      '<label class="ad-field"><span>' + L("Message prêt à envoyer", "Ready-to-send message") + '</span><textarea id="ad-ref-message" rows="4" readonly>' + esc(message) + "</textarea></label>" +
      '<button type="button" class="ad-btn" data-copy="ad-ref-message">' + L("Copier le message", "Copy the message") + "</button>" +
      "</div></div>" +
      '<h4 class="ad-ref-heading">' + L("Vos filleuls", "Your referrals") + "</h4>" + filleuls;
    box.hidden = false;
  }

  /* ---------- Livraison des photos définitives ---------- */
  // Fichiers finaux (haute définition, sans filigrane) que le client
  // télécharge une fois la livraison ouverte. Envoyés un par un, bruts :
  // admin-server calcule leur CRC-32 (nécessaire au ZIP du Worker).

  function formatBytes(bytes) {
    var dec = function (v) { var t = v.toFixed(1); return LANG === "en" ? t : t.replace(".", ","); };
    if (bytes >= 1024 * 1024 * 1024) return dec(bytes / (1024 * 1024 * 1024)) + L(" Go", " GB");
    if (bytes >= 1024 * 1024) return dec(bytes / (1024 * 1024)) + L(" Mo", " MB");
    return Math.max(1, Math.round(bytes / 1024)) + L(" Ko", " KB");
  }

  // Menu « photo de la galerie » d'une HD livrée : celle qu'elle remplace
  // (galerie et boutique de tirages), ou aucune.
  function deliveryLinkSelect(f, photos) {
    var options = '<option value="">' + L("Non reliée", "Not linked") + "</option>" +
      photos.map(function (p, i) {
        var other = p.delivery_file_id && p.delivery_file_id !== f.id;
        var label = L("Photo n° ", "Photo no. ") + (i + 1) + (p.source_name ? " · " + p.source_name : "") + (other ? L(" (déjà reliée)", " (already linked)") : "");
        return '<option value="' + esc(p.id) + '"' + (p.id === f.photoId ? " selected" : "") + (other ? " disabled" : "") + ">" + esc(label) + "</option>";
      }).join("");
    return '<select class="ad-delivery-link' + (f.photoId ? " ad-delivery-linked" : "") + '" data-link-delivery="' + esc(f.id) + '" aria-label="' +
      L("Photo de la galerie remplacée par ", "Gallery photo replaced by ") + esc(f.name) + '">' + options + "</select>";
  }
  function deliverySectionHtml(gallery, photos) {
    var d = gallery.delivery || { open: false, files: [], totalBytes: 0 };
    var n = d.files.length;
    photos = photos || [];
    var linkedCount = d.files.filter(function (f) { return f.photoId; }).length;
    var status = d.open
      ? '<span class="ad-badge ad-badge-selected">' + L("✓ Livraison ouverte", "✓ Delivery open") + "</span>" + L(" depuis le ", " since ") + esc(formatDate(d.openedAt)) +
        (d.notifiedAt ? L(" · client prévenu par e-mail le ", " · client emailed on ") + esc(formatDate(d.notifiedAt)) : "")
      : '<span class="ad-hint">' + L("Pas encore ouverte : le client ne voit rien tant que vous ne l'ouvrez pas.", "Not open yet: your client sees nothing until you open it.") + "</span>";
    var rows = d.files.map(function (f) {
      return (
        '<li data-delivery-file="' + esc(f.id) + '"><span class="ad-delivery-name">' + esc(f.name) + "</span>" +
        (photos.length ? deliveryLinkSelect(f, photos) : "") +
        '<span class="ad-hint">' + esc(formatBytes(f.size)) + "</span>" +
        '<button type="button" class="ad-delivery-remove" data-remove-delivery="' + esc(f.id) + '" aria-label="' + L("Retirer ", "Remove ") + esc(f.name) + '">&times;</button></li>'
      );
    }).join("");
    var notify = gallery.client_email
      ? '<label class="ad-check"><input type="checkbox" id="ad-delivery-notify" checked /> ' + L("Prévenir le client par e-mail (", "Email the client (") + esc(gallery.client_email) + ")</label>"
      : '<p class="ad-hint">' + L("Aucun e-mail client renseigné : pensez à prévenir votre client vous-même.", "No client email on file: remember to let your client know yourself.") + "</p>";
    return (
      '<section class="ad-delivery">' +
      '<div class="ad-section-header"><h3>' + L("Livraison des photos définitives", "Final photo delivery") + "</h3></div>" +
      '<p class="ad-hint">' + L("Déposez ici les photos finales, en haute définition et sans filigrane (JPEG, PNG, TIFF… 80 Mo maximum chacune). " +
        "Une fois la livraison ouverte, le client les télécharge depuis sa galerie, une par une ou toutes d'un coup (ZIP). " +
        "Ces fichiers sont effacés 90 jours après l'expiration de la galerie (e-mail de rappel 14 jours avant) : prolongez-la pour les garder.",
        "Upload the final photos here, in high resolution and without watermark (JPEG, PNG, TIFF… 80 MB max each). " +
        "Once delivery is open, your client downloads them from their gallery, one by one or all at once (ZIP). " +
        "These files are deleted 90 days after the gallery expires (reminder email 14 days before): extend it to keep them.") + "</p>" +
      '<p class="ad-delivery-status">' + status + "</p>" +
      '<div class="ad-bg-custom"><label class="ad-btn">' + L("Ajouter des photos", "Add photos") +
      '<input type="file" id="ad-delivery-input" accept="image/jpeg,image/png,image/tiff,image/webp,.heic,.tif,.tiff" multiple hidden /></label>' +
      '<span class="ad-hint" id="ad-delivery-progress">' + (n ? n + (n === 1 ? " photo" : " photos") + " · " + esc(formatBytes(d.totalBytes)) : L("Aucune photo déposée.", "No photos uploaded.")) + "</span></div>" +
      (n && photos.length
        ? '<div class="ad-delivery-links"><p class="ad-hint">' +
          L("Reliées à leur photo de la galerie : <strong>" + linkedCount + " / " + n + "</strong>. Une HD reliée remplace l'épreuve : la galerie montre la retouche (filigranée), et la boutique de tirages ne propose plus que ces photos-là, imprimées depuis la HD. Le lien se fait tout seul d'après le nom du fichier ou l'heure de prise de vue ; sinon, choisissez la photo dans le menu.",
            "Linked to their gallery photo: <strong>" + linkedCount + " / " + n + "</strong>. A linked HD file replaces the proof: the gallery shows the retouched version (watermarked), and the print shop only offers those photos, printed from the HD file. Links are made automatically from the file name or capture time; otherwise, pick the photo in the menu.",
        "Gekoppeld aan hun galerijfoto: <strong>" + linkedCount + " / " + n + "</strong>. Een gekoppeld HD-bestand vervangt de proef: de galerij toont de geretoucheerde versie (met watermerk), en de webshop voor afdrukken biedt alleen die foto's aan, afgedrukt vanaf het HD-bestand. Koppelingen gebeuren automatisch op basis van de bestandsnaam of het opnametijdstip; kies anders de foto in het menu.") + "</p>" +
          (linkedCount < n ? '<button type="button" class="ad-btn ad-btn-small" id="ad-delivery-autolink">' + L("Relier automatiquement", "Link automatically") + "</button>" : "") +
          "</div>"
        : "") +
      (n ? '<ul class="ad-delivery-list">' + rows + "</ul>" : "") +
      (d.open
        ? '<button type="button" class="ad-btn" id="ad-delivery-close">' + L("Fermer la livraison", "Close delivery") + "</button>"
        : (n ? notify + '<button type="button" class="ad-btn ad-btn-primary" id="ad-delivery-open">' + L("Ouvrir la livraison au client", "Open delivery to the client") + "</button>" : "")) +
      "</section>"
    );
  }

  function wireDeliverySection(slug) {
    var input = document.getElementById("ad-delivery-input");
    if (!input) return;
    input.addEventListener("change", async function () {
      var files = Array.prototype.slice.call(input.files || []);
      input.value = "";
      if (!files.length) return;
      var progress = document.getElementById("ad-delivery-progress");
      var failed = [];
      var linked = 0;
      for (var i = 0; i < files.length; i++) {
        progress.textContent = L("Envoi ", "Uploading ") + (i + 1) + " / " + files.length + " : " + files[i].name + "…";
        try {
          var response = await fetch("/local/galleries/" + encodeURIComponent(slug) + "/delivery/files?name=" + encodeURIComponent(files[i].name), {
            method: "POST",
            headers: { "content-type": "application/octet-stream" },
            body: files[i],
          });
          var result = await response.json().catch(function () { return {}; });
          if (!response.ok) throw new Error(serverText(result.error) || L("Échec de l'envoi", "Upload failed"));
          if (result.linked) linked++;
        } catch (err) {
          failed.push(files[i].name + " (" + err.message + ")");
        }
      }
      if (failed.length) toast(L("Non envoyées : ", "Not uploaded: ") + failed.join(", "), true);
      else toast(L(files.length + " photo" + (files.length > 1 ? "s" : "") + " ajoutée" + (files.length > 1 ? "s" : "") + " à la livraison" +
          (linked ? ", dont " + linked + " reliée" + (linked > 1 ? "s" : "") + " à leur épreuve (galerie et boutique)." : "."),
        files.length + (files.length === 1 ? " photo" : " photos") + " added to the delivery" + (linked ? ", " + linked + " linked to their proof (gallery and shop)." : "."),
        files.length + (files.length === 1 ? " foto" : " foto's") + " toegevoegd aan de levering" + (linked ? ", " + linked + " gekoppeld aan hun proef (galerij en webshop)." : ".")));
      renderDetail(slug, true);
    });
    // Relier une HD à l'épreuve choisie (ou défaire le lien) : aperçus et
    // fichier d'impression refaits par l'outil d'administration.
    document.querySelectorAll("[data-link-delivery]").forEach(function (select) {
      select.addEventListener("change", async function () {
        select.disabled = true;
        var progress = document.getElementById("ad-delivery-progress");
        if (select.value) progress.textContent = L("Mise à jour de la photo dans la galerie…", "Updating the photo in the gallery…");
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/delivery/files/" + encodeURIComponent(select.getAttribute("data-link-delivery")) + "/link", { photoId: select.value });
          toast(select.value ? L("Photo reliée : la galerie et la boutique montrent la retouche.", "Photo linked: the gallery and shop show the retouched version.") : L("Lien retiré.", "Link removed."));
        } catch (err) {
          toast(err.message, true);
        }
        renderDetail(slug, true);
      });
    });
    var autoBtn = document.getElementById("ad-delivery-autolink");
    if (autoBtn) {
      autoBtn.addEventListener("click", async function () {
        var pending = Array.prototype.filter.call(document.querySelectorAll("[data-link-delivery]"), function (s) { return !s.value; });
        var progress = document.getElementById("ad-delivery-progress");
        autoBtn.disabled = true;
        var done = 0;
        for (var i = 0; i < pending.length; i++) {
          progress.textContent = L("Recherche de l'épreuve ", "Finding the proof ") + (i + 1) + " / " + pending.length + "…";
          try {
            var result = await api("POST", "/galleries/" + encodeURIComponent(slug) + "/delivery/files/" + encodeURIComponent(pending[i].getAttribute("data-link-delivery")) + "/link", {});
            if (result.linked) done++;
          } catch (err) {
            /* fichier illisible : reste à relier à la main */
          }
        }
        var left = pending.length - done;
        toast(L(done + " photo" + (done > 1 ? "s" : "") + " reliée" + (done > 1 ? "s" : "") + (left ? " ; " + left + " à relier à la main (menu sur chaque ligne)." : "."),
          done + (done === 1 ? " photo" : " photos") + " linked" + (left ? "; " + left + " to link by hand (menu on each row)." : "."),
        done + (done === 1 ? " foto" : " foto's") + " gekoppeld" + (left ? "; " + left + " handmatig te koppelen (menu op elke rij)." : ".")), left > 0 && done === 0);
        renderDetail(slug, true);
      });
    }
    document.querySelectorAll("[data-remove-delivery]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        try {
          await api("DELETE", "/galleries/" + encodeURIComponent(slug) + "/delivery/files/" + encodeURIComponent(btn.getAttribute("data-remove-delivery")));
          renderDetail(slug, true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
    var openBtn = document.getElementById("ad-delivery-open");
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        var notifyBox = document.getElementById("ad-delivery-notify");
        var notify = Boolean(notifyBox && notifyBox.checked);
        confirmAction(L("Ouvrir la livraison ? Le client pourra télécharger ces photos en haute définition, sans filigrane." + (notify ? " Il sera prévenu par e-mail." : ""),
          "Open delivery? Your client will be able to download these photos in high resolution, without watermark." + (notify ? " They'll get an email." : ""),
        "Levering openen? Je klant kan deze foto's dan downloaden in hoge resolutie, zonder watermerk." + (notify ? " Je klant krijgt een e-mail." : "")), async function () {
          try {
            var result = await api("POST", "/galleries/" + encodeURIComponent(slug) + "/delivery", { open: true, notify: notify });
            toast(result.notified ? L("Livraison ouverte, client prévenu par e-mail.", "Delivery open, client emailed.") : L("Livraison ouverte.", "Delivery open."));
            renderDetail(slug, true);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    }
    var closeBtn = document.getElementById("ad-delivery-close");
    if (closeBtn) {
      closeBtn.addEventListener("click", async function () {
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/delivery", { open: false });
          toast(L("Livraison fermée : le client ne peut plus télécharger.", "Delivery closed: your client can no longer download."));
          renderDetail(slug, true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
  }

  /* ---------- Musique : bibliothèque commune ---------- */
  // Morceaux libres de droits ajoutés par la propriétaire (onglet Admin) et
  // choisis par chaque photographe pour ses galeries. L'écoute passe par un
  // seul lecteur partagé, coupé dès qu'on change d'écran.

  var trackPreview = { audio: null, id: null };
  // Mêmes clés que MUSIC_MOODS côté Worker (worker/src/music.js).
  var MUSIC_MOODS = {
    douce: "Douce", joyeuse: "Joyeuse", romantique: "Romantique", piano: "Piano",
    acoustique: "Acoustique", cinematique: "Cinématique", enfance: "Enfance",
  };
  var MUSIC_MOODS_EN = {
    douce: "Gentle", joyeuse: "Joyful", romantique: "Romantic", piano: "Piano",
    acoustique: "Acoustic", cinematique: "Cinematic", enfance: "Childhood",
  };
  function moodLabel(t) {
    return LANG !== "fr" && MUSIC_MOODS_EN[t.mood] ? T(MUSIC_MOODS_EN[t.mood], t.moodLabel) : t.moodLabel || t.mood;
  }

  function formatDuration(seconds) {
    if (!seconds) return "";
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  function reflectTrackPreview() {
    var playing = trackPreview.audio && !trackPreview.audio.paused ? trackPreview.id : null;
    document.querySelectorAll("[data-preview]").forEach(function (btn) {
      var on = btn.getAttribute("data-preview") === playing;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = on ? "❚❚" : "▶";
    });
  }

  function toggleTrackPreview(trackId) {
    if (!trackPreview.audio) {
      trackPreview.audio = new Audio();
      ["play", "pause", "ended"].forEach(function (name) { trackPreview.audio.addEventListener(name, reflectTrackPreview); });
    }
    if (trackPreview.id === trackId && !trackPreview.audio.paused) {
      trackPreview.audio.pause();
      return;
    }
    trackPreview.id = trackId;
    trackPreview.audio.src = state.config.api + "/api/music-library/" + encodeURIComponent(trackId);
    trackPreview.audio.play().catch(function () { toast(L("Lecture impossible dans ce navigateur.", "Playback isn't possible in this browser."), true); });
    reflectTrackPreview();
  }

  function stopTrackPreview() {
    if (trackPreview.audio) trackPreview.audio.pause();
  }

  // Liste de morceaux ; `mode` : "pick" (fiche galerie, bouton « Choisir »)
  // ou "manage" (onglet Admin, bouton « Retirer » et crédit affiché).
  function trackListHtml(library, mode, currentId) {
    if (!library.tracks.length) {
      return '<p class="ad-hint">' + (mode === "manage"
        ? "La bibliothèque est vide : ajoutez un premier morceau ci-dessus."
        : L("La bibliothèque est encore vide — elle se remplit depuis l'onglet Admin de la plateforme.", "The library is still empty — it fills up from the platform's Admin tab.")) + "</p>";
    }
    var moods = {};
    library.tracks.forEach(function (t) { moods[t.mood] = moodLabel(t); });
    var chips = Object.keys(moods).length > 1
      ? '<div class="ad-music-moods" role="group" aria-label="' + L("Ambiance", "Mood") + '">' +
        '<button type="button" class="ad-chip ad-chip-active" data-mood-filter="">' + L("Toutes", "All") + "</button>" +
        Object.keys(moods).map(function (m) {
          return '<button type="button" class="ad-chip" data-mood-filter="' + esc(m) + '">' + esc(moods[m]) + "</button>";
        }).join("") + "</div>"
      : "";
    var items = library.tracks.map(function (t) {
      var meta = [t.artist, moodLabel(t), formatDuration(t.durationSeconds)].filter(Boolean).map(esc).join(" · ");
      var action;
      if (mode === "manage") {
        action = '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-remove-track="' + esc(t.id) + '">Retirer</button>';
      } else if (t.id === currentId) {
        action = '<span class="ad-badge ad-badge-selected">' + L("✓ Choisie", "✓ Chosen") + "</span>";
      } else {
        action = '<button type="button" class="ad-btn ad-btn-small" data-pick-track="' + esc(t.id) + '">' + L("Choisir", "Choose") + "</button>";
      }
      return (
        '<li class="ad-track' + (t.id === currentId ? " ad-track-current" : "") + '" data-mood="' + esc(t.mood) + '">' +
        '<button type="button" class="ad-track-play" data-preview="' + esc(t.id) + '" aria-pressed="false" aria-label="' + L("Écouter « " + esc(t.title) + " »", "Listen to “" + esc(t.title) + "”",
        "Beluister “" + esc(t.title) + "”") + '">▶</button>' +
        '<div class="ad-track-info"><strong>' + esc(t.title) + "</strong><span>" + meta + "</span>" +
        (mode === "manage" && t.credit ? '<span class="ad-track-credit">Crédit : ' + esc(t.credit) + "</span>" : "") +
        "</div>" + action + "</li>"
      );
    });
    return chips + '<ul class="ad-track-list">' + items.join("") + "</ul>";
  }

  // Écoute et filtre par ambiance, communs aux deux listes.
  function wireTrackList(container) {
    container.querySelectorAll("[data-preview]").forEach(function (btn) {
      btn.addEventListener("click", function () { toggleTrackPreview(btn.getAttribute("data-preview")); });
    });
    container.querySelectorAll("[data-mood-filter]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var mood = chip.getAttribute("data-mood-filter");
        container.querySelectorAll("[data-mood-filter]").forEach(function (c) { c.classList.toggle("ad-chip-active", c === chip); });
        container.querySelectorAll(".ad-track").forEach(function (li) {
          li.hidden = Boolean(mood) && li.getAttribute("data-mood") !== mood;
        });
      });
    });
    reflectTrackPreview();
  }

  function musicSectionHtml(gallery) {
    var m = gallery.music || { source: gallery.music_name ? "file" : "none", name: gallery.music_name };
    var current;
    if (m.source === "library" && m.track) current = L("Morceau de la bibliothèque : <strong>", "Library track: <strong>") + esc(m.track.title) + "</strong>" + (m.track.artist ? " — " + esc(m.track.artist) : "");
    else if (m.source === "link") current = L("Lecteur <strong>" + esc(m.providerLabel || "intégré") + "</strong> affiché dans la galerie", "<strong>" + esc(m.providerLabel || "Embedded") + "</strong> player shown in the gallery",
        "<strong>" + esc(m.providerLabel || "Ingesloten") + "</strong>-speler getoond in de galerij");
    else if (m.source === "file") current = L("Fichier MP3 : <strong>", "MP3 file: <strong>") + esc(m.name) + "</strong>";
    else current = '<span class="ad-hint">' + L("Aucune musique pour cette galerie.", "No music for this gallery.") + "</span>";
    var tab = m.source === "link" ? "link" : m.source === "file" ? "file" : "library";
    var tabButton = function (key, label) {
      return '<button type="button" class="ad-music-tab' + (key === tab ? " ad-music-tab-active" : "") + '" data-music-tab="' + key + '" aria-pressed="' + (key === tab) + '">' + label + "</button>";
    };
    return (
      '<section class="ad-music">' +
      '<div class="ad-section-header"><h3>' + L("Musique d'ambiance", "Background music") + "</h3></div>" +
      '<p class="ad-hint">' + L("Lancée automatiquement en mise en page « Défilement », proposée en pause dans les autres — le client garde toujours la main.",
        "Starts automatically in the “Scroll” layout, offered paused in the others — your client always stays in control.") + "</p>" +
      '<p class="ad-music-state" id="ad-music-state">' + current + "</p>" +
      '<div class="ad-music-tabs">' +
      tabButton("library", L("Bibliothèque", "Library")) + tabButton("link", "Spotify, Deezer, YouTube…") + tabButton("file", L("Mon fichier MP3", "My MP3 file")) +
      "</div>" +
      '<div class="ad-music-pane" data-music-pane="library"' + (tab === "library" ? "" : " hidden") + ">" +
      '<p class="ad-hint">' + L("Morceaux libres de droits, utilisables sans souci pour un usage professionnel. Écoutez, puis choisissez.",
        "Royalty-free tracks, safe for professional use. Listen, then choose.") + "</p>" +
      '<div id="ad-music-library"><p class="ad-hint">' + L("Chargement de la bibliothèque…", "Loading the library…") + "</p></div>" +
      "</div>" +
      '<div class="ad-music-pane" data-music-pane="link"' + (tab === "link" ? "" : " hidden") + ">" +
      '<p class="ad-hint">' + L("Collez le lien d'un morceau ou d'une playlist (Partager → Copier le lien). Le lecteur officiel s'affiche discrètement dans la galerie et le client lance lui-même la lecture. " +
        "Avec Spotify, un client sans compte Spotify n'entend qu'un extrait de 30 secondes ; YouTube, SoundCloud et Deezer jouent le morceau en entier.",
        "Paste the link to a track or playlist (Share → Copy link). The official player sits discreetly in the gallery and your client starts it themselves. " +
        "With Spotify, a client without a Spotify account only hears a 30-second preview; YouTube, SoundCloud and Deezer play the whole track.") + "</p>" +
      '<div class="ad-music-link"><input type="url" id="ad-music-link-input" placeholder="https://open.spotify.com/playlist/…" autocomplete="off" />' +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-music-link-save">' + L("Enregistrer", "Save") + "</button></div>" +
      "</div>" +
      '<div class="ad-music-pane" data-music-pane="file"' + (tab === "file" ? "" : " hidden") + ">" +
      '<p class="ad-hint">' + L("Un morceau dont vous avez les droits (MP3, 15 Mo maximum), joué en boucle.", "A track you hold the rights to (MP3, 15 MB max), played on a loop.") + "</p>" +
      '<div class="ad-bg-custom">' +
      '<label class="ad-btn">' + (m.source === "file" ? L("Remplacer le MP3", "Replace the MP3") : L("Importer un MP3", "Upload an MP3")) +
      '<input type="file" id="ad-music-file-input" accept="audio/mpeg,.mp3" hidden /></label>' +
      "</div></div>" +
      (m.source !== "none" ? '<p><button type="button" class="ad-btn" id="ad-music-remove">' + L("Retirer la musique", "Remove the music") + "</button></p>" : "") +
      "</section>"
    );
  }

  async function wireMusicSection(slug, gallery) {
    var section = document.querySelector(".ad-music");
    if (!section) return;
    section.querySelectorAll("[data-music-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-music-tab");
        section.querySelectorAll("[data-music-tab]").forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("ad-music-tab-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        section.querySelectorAll("[data-music-pane]").forEach(function (pane) { pane.hidden = pane.getAttribute("data-music-pane") !== key; });
        if (key !== "library") stopTrackPreview();
      });
    });

    async function choose(body, message) {
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/music-choice", body);
        stopTrackPreview();
        toast(message);
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      }
    }
    document.getElementById("ad-music-link-save").addEventListener("click", function () {
      var url = document.getElementById("ad-music-link-input").value.trim();
      if (!url) return toast(L("Collez d'abord un lien.", "Paste a link first."), true);
      choose({ source: "link", url: url }, L("Lecteur enregistré : il s'affichera dans la galerie.", "Player saved: it will show in the gallery."));
    });

    var box = document.getElementById("ad-music-library");
    try {
      var library = await api("GET", "/music-library");
      if (!document.body.contains(box)) return; // fiche quittée entre-temps
      var currentId = gallery.music && gallery.music.source === "library" && gallery.music.track ? gallery.music.track.id : null;
      box.innerHTML = trackListHtml(library, "pick", currentId);
      wireTrackList(box);
      box.querySelectorAll("[data-pick-track]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          choose({ source: "library", trackId: btn.getAttribute("data-pick-track") }, L("Musique choisie pour cette galerie.", "Music chosen for this gallery."));
        });
      });
    } catch (err) {
      if (document.body.contains(box)) box.innerHTML = '<p class="ad-hint">' + L("Bibliothèque indisponible : ", "Library unavailable: ") + esc(err.message) + "</p>";
    }
  }

  // Onglet Admin : ajout et retrait de morceaux dans la bibliothèque.
  function ownerMusicSectionHtml() {
    return (
      '<section><div class="ad-section-header"><h3>Bibliothèque musicale</h3></div>' +
      '<p class="ad-hint">Les morceaux ajoutés ici sont proposés à tous les photographes pour leurs galeries. ' +
      "N'ajoutez que de la musique dont la licence autorise un usage commercial sur un site : par exemple les morceaux sous licence " +
      "<strong>CC BY</strong> (incompetech.com, freemusicarchive.org — indiquez le crédit demandé, il sera affiché discrètement au client) " +
      "ou des morceaux achetés avec une licence qui le permet.</p>" +
      '<form class="ad-music-upload" id="ad-owner-music-form">' +
      '<label class="ad-field"><span>Fichier MP3 (15 Mo max.)</span><input type="file" name="file" accept="audio/mpeg,.mp3" required /></label>' +
      '<label class="ad-field"><span>Titre</span><input type="text" name="title" maxlength="120" required /></label>' +
      '<label class="ad-field"><span>Artiste</span><input type="text" name="artist" maxlength="120" /></label>' +
      '<label class="ad-field"><span>Ambiance</span><select name="mood">' +
      Object.keys(MUSIC_MOODS).map(function (k) { return '<option value="' + esc(k) + '">' + esc(MUSIC_MOODS[k]) + "</option>"; }).join("") +
      "</select></label>" +
      '<label class="ad-field ad-field-wide"><span>Crédit / licence</span><input type="text" name="credit" maxlength="200" placeholder="Ex. « Kevin MacLeod (incompetech.com) — CC BY 4.0 »" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-owner-music-submit">Ajouter à la bibliothèque</button>' +
      "</form>" +
      '<div id="ad-owner-music-list"><p class="ad-hint">Chargement…</p></div>' +
      "</section>"
    );
  }

  function audioDuration(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var probe = new Audio();
      var settled = false;
      var done = function (value) {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve(value);
      };
      probe.addEventListener("loadedmetadata", function () { done(isFinite(probe.duration) ? Math.round(probe.duration) : 0); });
      probe.addEventListener("error", function () { done(0); });
      setTimeout(function () { done(0); }, 5000);
      probe.preload = "metadata";
      probe.src = url;
    });
  }

  async function refreshOwnerMusic() {
    var box = document.getElementById("ad-owner-music-list");
    if (!box) return;
    try {
      var library = await api("GET", "/music-library");
      if (!document.body.contains(box)) return;
      box.innerHTML = trackListHtml(library, "manage", null);
      wireTrackList(box);
      box.querySelectorAll("[data-remove-track]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          confirmAction("Retirer ce morceau de la bibliothèque ? Les galeries qui l'utilisent repasseront sans musique.", async function () {
            try {
              stopTrackPreview();
              await api("DELETE", "/owner/music/" + encodeURIComponent(btn.getAttribute("data-remove-track")));
              toast("Morceau retiré.");
              refreshOwnerMusic();
            } catch (err) {
              toast(err.message, true);
            }
          });
        });
      });
    } catch (err) {
      if (document.body.contains(box)) box.innerHTML = '<p class="ad-hint">' + L("Bibliothèque indisponible : ", "Library unavailable: ") + esc(err.message) + "</p>";
    }
  }

  function wireOwnerMusic() {
    var form = document.getElementById("ad-owner-music-form");
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var submit = document.getElementById("ad-owner-music-submit");
      var file = form.file.files[0];
      if (!file) return;
      submit.disabled = true;
      submit.textContent = "Envoi…";
      try {
        var data = new FormData(form);
        data.set("duration", String(await audioDuration(file)));
        var response = await fetch("/local/owner/music", { method: "POST", body: data });
        var result = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(result.error || "Échec de l'envoi");
        toast("« " + result.track.title + " » ajouté à la bibliothèque.");
        form.reset();
        refreshOwnerMusic();
      } catch (err) {
        toast(err.message, true);
      } finally {
        submit.disabled = false;
        submit.textContent = "Ajouter à la bibliothèque";
      }
    });
    refreshOwnerMusic();
  }

  function formatMonthLabel(month) {
    var parts = month.split("-");
    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    return date.toLocaleDateString("fr-BE", { month: "long", year: "numeric" });
  }

  function ownerStatsHtml(stats) {
    return (
      '<div class="ad-stats">' +
      statTile("Photographes inscrits", stats.photographersCount) +
      statTile("Galeries créées", stats.galleriesCount) +
      statTile("Photos envoyées", stats.photosCount) +
      statTile("Ventes effectuées", stats.salesCount) +
      statTile("Montant total encaissé", formatEuros(stats.salesAmountCents)) +
      statTile("Suppléments en ordre", stats.extrasPaidCount, "", stats.extrasPaidCount > 0 ? "ad-stat-success" : "") +
      statTile(
        "Suppléments en attente",
        stats.extrasDueCount,
        stats.extrasDueCount > 0 ? formatEuros(stats.extrasDueAmountCents) + " à régler" : "",
        stats.extrasDueCount > 0 ? "ad-stat-warn" : ""
      ) +
      "</div>"
    );
  }

  // Mode Stripe du Worker (réel / test) et secrets de webhook présents :
  // jamais la clé elle-même, seulement son mode.
  function stripeConfigHtml(stripe) {
    if (!stripe) return "";
    var modeText = {
      live: "✓ Mode réel : les paiements sont de vrais paiements.",
      test: "Mode test : aucun vrai paiement n'est encaissé (cartes de test Stripe uniquement).",
      absent: "Aucune clé Stripe configurée : les paiements en ligne sont désactivés.",
      inconnu: "Clé Stripe au format inattendu : vérifiez STRIPE_SECRET_KEY.",
    }[stripe.mode] || "";
    var line = function (ok, text) { return "<li>" + (ok ? "✓ " : "✗ ") + esc(text) + "</li>"; };
    return '<section id="ad-owner-stripe"><div class="ad-section-header"><h3>Paiements Stripe</h3>' +
      '<span class="ad-badge' + (stripe.mode === "live" ? " ad-badge-selected" : "") + '">' + (stripe.mode === "live" ? "Réel" : stripe.mode === "test" ? "Test" : "À configurer") + "</span></div>" +
      '<p class="ad-hint">' + esc(modeText) + "</p>" +
      '<ul class="ad-plan-features">' +
      line(stripe.webhookPlatform, "Secret du webhook « Votre compte » (paiements, abonnements) : STRIPE_WEBHOOK_SECRET_PLATFORM") +
      line(stripe.webhookConnect, "Secret du webhook « Comptes connectés » (état des comptes Stripe des photographes) : STRIPE_WEBHOOK_SECRET") +
      "</ul></section>";
  }

  function signupsTableHtml(signupsByMonth) {
    if (!signupsByMonth.length) return '<p class="ad-hint">Aucune inscription pour l\'instant.</p>';
    var rows = signupsByMonth.map(function (row) {
      return "<tr><td>" + esc(formatMonthLabel(row.month)) + "</td><td>" + row.count + "</td></tr>";
    });
    return (
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Mois</th><th>Nouveaux comptes</th></tr></thead><tbody>' +
      rows.join("") + "</tbody></table></div>"
    );
  }

  /* ---------- Admin : parcours d'inscription ---------- */

  // De la visite du site au premier client (worker/src/funnel.js). Le haut
  // du parcours (visiteurs, clics, écran d'inscription) compte les
  // évènements de la période ; la suite suit les comptes créés pendant la
  // période, jusqu'à aujourd'hui.
  var funnelDays = 30;

  function funnelPercent(part, whole) {
    if (!whole) return "—";
    var p = (part / whole) * 100;
    return (p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1).replace(".", ",")) + "\u00a0%";
  }

  function funnelSectionHtml(data) {
    var periods = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"], [365, "1 an"]];
    var head = '<section id="ad-funnel"><div class="ad-section-header"><h3>Parcours d\'inscription</h3>' +
      '<div class="ad-seg" role="group" aria-label="Période">' +
      periods.map(function (p) {
        return '<button type="button" class="ad-seg-btn" data-funnel-days="' + p[0] + '" aria-pressed="' + (p[0] === funnelDays) + '">' + p[1] + "</button>";
      }).join("") + "</div></div>";
    if (!data) return head + '<p class="ad-hint">Parcours indisponible pour le moment.</p></section>';

    var steps = data.steps;
    var max = Math.max.apply(null, steps.map(function (st) { return st.count; }).concat([1]));
    // Plus gros décrochage entre deux étapes qui ont eu du monde.
    var worst = null;
    for (var i = 1; i < steps.length; i++) {
      var prev = steps[i - 1].count;
      if (prev < 3) continue;
      var kept = steps[i].count / prev;
      if (!worst || kept < worst.kept) worst = { from: steps[i - 1], to: steps[i], kept: kept };
    }
    var rows = steps.map(function (st, idx) {
      var prev = idx ? steps[idx - 1].count : 0;
      var width = st.count ? Math.max(1, Math.round((st.count / max) * 100)) : 0;
      var note = idx ? funnelPercent(st.count, prev) + " de l'étape précédente" : "";
      if (st.key === "subscribed") note += (note ? " · " : "") + data.paying + " payant" + (data.paying > 1 ? "s" : "") + " aujourd'hui";
      return '<li class="ad-funnel-step' + (idx === 3 ? " ad-funnel-split" : "") + '" title="' + esc(st.label + " : " + st.count + (note ? " (" + note + ")" : "")) + '">' +
        '<span class="ad-funnel-label">' + esc(st.label) + "</span>" +
        '<span class="ad-funnel-track"><span class="ad-funnel-bar" style="width:' + width + '%"></span></span>' +
        '<span class="ad-funnel-count">' + st.count + "</span>" +
        '<span class="ad-funnel-note">' + esc(note) + "</span></li>";
    });
    var headline = worst
      ? '<p class="ad-funnel-headline">Plus gros décrochage : <strong>' + esc(worst.from.label) + " → " + esc(worst.to.label) +
        "</strong>, " + funnelPercent(worst.to.count, worst.from.count) + " passent l'étape.</p>"
      : '<p class="ad-hint">Pas encore assez de passage pour repérer où les visiteurs décrochent.</p>';

    var table = function (title, list, firstCol) {
      var body = list.filter(function (r) { return r.visits || r.clicks || r.signups; }).map(function (r) {
        return "<tr><td>" + esc(r.label) + "</td><td>" + r.visits + "</td><td>" + r.clicks + "</td><td>" + r.signups + "</td><td>" + r.activated +
          "</td><td>" + (r.visits ? funnelPercent(r.signups, r.visits) : "—") + "</td></tr>";
      });
      return '<h4 class="ad-funnel-sub">' + esc(title) + "</h4>" + (body.length
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + esc(firstCol) +
          "</th><th>Visiteurs</th><th>Clics</th><th>Comptes</th><th>Jusqu'au client</th><th>Visite → compte</th></tr></thead><tbody>" +
          body.join("") + "</tbody></table></div>"
        : '<p class="ad-hint">Rien sur cette période.</p>');
    };

    return head +
      '<p class="ad-hint">Du site au premier client, sur les ' + (data.days === 365 ? "12 derniers mois" : data.days + " derniers jours") +
      ". Les visites et les clics sont comptés sans cookie ni donnée personnelle (une visite par session, sur la page d'arrivée) ; " +
      "à partir des comptes créés, chaque compte de la période est suivi jusqu'à aujourd'hui.</p>" +
      headline +
      '<ol class="ad-funnel">' + rows.join("") + "</ol>" +
      table("Par source", data.bySource, "Source") +
      table("Par page du site", data.byPage, "Page") +
      '<p class="ad-hint">Page : celle d\'arrivée pour les visiteurs, celle du clic pour les clics et les comptes. ' +
      "Pour suivre une campagne, ajoutez <code>?utm_source=nom</code> au lien partagé (ex. <code>holypixx.com/?utm_source=newsletter</code>).</p>" +
      "</section>";
  }

  function wireFunnel() {
    document.querySelectorAll("[data-funnel-days]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        funnelDays = Number(btn.getAttribute("data-funnel-days"));
        var data = await api("GET", "/owner/funnel?days=" + funnelDays).catch(function () { return null; });
        var section = document.getElementById("ad-funnel");
        if (!section) return;
        section.outerHTML = funnelSectionHtml(data);
        wireFunnel();
      });
    });
  }

  /* ---------- Admin : liste d'attente « Holypixx in English » ---------- */

  var WAITLIST_SPECIALTY = {
    wedding: "Mariage", family: "Famille", newborn: "Naissance", portrait: "Portrait",
    events: "Événementiel", school: "Scolaire", other: "Autre", "": "Non précisé",
  };

  function waitlistSectionHtml(data) {
    var head = '<section id="ad-waitlist"><div class="ad-section-header"><h3>Liste d\'attente « Holypixx in English »' +
      (data ? " (" + data.total + ")" : "") + "</h3></div>" +
      '<p class="ad-hint">Les photographes anglophones inscrits depuis <a href="https://www.holypixx.com/en/" target="_blank" rel="noopener">holypixx.com/en</a> : la demande réelle, pays par pays, avant de traduire l\'espace photographe.</p>';
    if (!data) return head + '<p class="ad-hint">Liste indisponible pour le moment.</p></section>';
    if (!data.total) return head + '<p class="ad-hint">Personne pour l\'instant.</p></section>';
    var chips = function (items, label) {
      return '<p class="ad-hint">' + items.map(function (i) { return esc(label(i)) + " · <b>" + i.count + "</b>"; }).join(" &nbsp; ") + "</p>";
    };
    var rows = data.latest.map(function (e) {
      return "<tr><td>" + esc(e.email) + "</td><td>" + esc(e.country || "—") + "</td><td>" + esc(WAITLIST_SPECIALTY[e.specialty] || e.specialty) +
        "</td><td>" + esc(shortDate(e.createdAt)) + '</td><td><button type="button" class="ad-btn ad-btn-small" data-waitlist-remove="' + esc(e.email) + '">Retirer</button></td></tr>';
    });
    return head +
      chips(data.byCountry, function (i) { return i.country || "Pays non précisé"; }) +
      chips(data.bySpecialty, function (i) { return WAITLIST_SPECIALTY[i.specialty] || i.specialty; }) +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>E-mail</th><th>Pays</th><th>Spécialité</th><th>Inscription</th><th></th></tr></thead><tbody>' +
      rows.join("") + "</tbody></table></div></section>";
  }

  var NEWSLETTER_LANGS = { fr: "Français", en: "Anglais", nl: "Néerlandais" };
  var NEWSLETTER_SOURCES = { admin: "Espace photographe", "home-nl": "Page d'accueil /nl/", "home-en": "Page d'accueil /en/", "home-fr": "Page d'accueil", "": "—" };

  function newsletterSectionHtml(data) {
    var head = '<section id="ad-newsletter"><div class="ad-section-header"><h3>Newsletter' + (data ? " (" + data.total + ")" : "") + "</h3>" +
      (data && data.total ? '<button type="button" class="ad-btn ad-btn-small" id="ad-newsletter-csv">Exporter en CSV</button>' : "") + "</div>" +
      '<p class="ad-hint">Les photographes qui ont coché « je veux recevoir la newsletter » — par exemple depuis le bandeau néerlandais des sections encore en français. ' +
      "Langue choisie et date du consentement gardées ; retirez une adresse à la demande de la personne.</p>";
    if (!data) return head + '<p class="ad-hint">Liste indisponible pour le moment.</p></section>';
    if (!data.total) return head + '<p class="ad-hint">Personne pour l\'instant.</p></section>';
    var chips = '<p class="ad-hint">' + data.byLang.map(function (i) { return esc(NEWSLETTER_LANGS[i.lang] || i.lang) + " · <b>" + i.count + "</b>"; }).join(" &nbsp; ") + "</p>";
    var rows = data.subscribers.slice(0, 200).map(function (e) {
      return "<tr><td>" + esc(e.email) + "</td><td>" + esc(NEWSLETTER_LANGS[e.lang] || e.lang) + "</td><td>" + esc(NEWSLETTER_SOURCES[e.source] || e.source) +
        "</td><td>" + esc(shortDate(e.consentAt)) + '</td><td><button type="button" class="ad-btn ad-btn-small" data-newsletter-remove="' + esc(e.email) + '">Retirer</button></td></tr>';
    });
    return head + chips +
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>E-mail</th><th>Langue</th><th>Origine</th><th>Consentement</th><th></th></tr></thead><tbody>' +
      rows.join("") + "</tbody></table></div>" +
      (data.subscribers.length > 200 ? '<p class="ad-hint">Les 200 plus récentes ; l\'export CSV contient toute la liste.</p>' : "") +
      "</section>";
  }

  // Export CSV (séparateur virgule, UTF-8 avec BOM pour Excel).
  function newsletterCsv(subscribers) {
    var cell = function (v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; };
    var iso = function (ts) { return ts ? new Date(ts * 1000).toISOString() : ""; };
    var lines = [["email", "langue", "origine", "consentement", "inscription"].join(",")];
    subscribers.forEach(function (e) {
      lines.push([cell(e.email), cell(e.lang), cell(e.source), cell(iso(e.consentAt)), cell(iso(e.createdAt))].join(","));
    });
    return "\ufeff" + lines.join("\r\n") + "\r\n";
  }

  function wireNewsletter(data) {
    var csv = document.getElementById("ad-newsletter-csv");
    if (csv && data) {
      csv.addEventListener("click", function () {
        var blob = new Blob([newsletterCsv(data.subscribers)], { type: "text/csv;charset=utf-8" });
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "holypixx-newsletter-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(link);
        link.click();
        setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
      });
    }
    document.querySelectorAll("[data-newsletter-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var email = btn.getAttribute("data-newsletter-remove");
        confirmAction("Retirer " + email + " de la newsletter ? (à faire sur demande de la personne)", async function () {
          try {
            await api("DELETE", "/owner/newsletter", { email: email });
            toast("Adresse retirée de la newsletter.");
            renderOwner(true);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    });
  }

  function wireWaitlist() {
    document.querySelectorAll("[data-waitlist-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var email = btn.getAttribute("data-waitlist-remove");
        confirmAction("Retirer " + email + " de la liste d'attente ? (à faire sur demande de la personne)", async function () {
          try {
            await api("DELETE", "/owner/waitlist", { email: email });
            toast("Adresse retirée de la liste d'attente.");
            renderOwner(true);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    });
  }

  /* ---------- Admin : comptes photographes ---------- */

  function shortDate(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toLocaleDateString("fr-BE", { day: "numeric", month: "short", year: "numeric" });
  }

  // « aujourd'hui », « il y a 3 j », « il y a 2 mois ».
  function sinceText(ts) {
    if (!ts) return "jamais";
    var days = Math.floor((Date.now() / 1000 - ts) / 86400);
    if (days < 1) return "aujourd'hui";
    if (days < 60) return "il y a " + days + " j";
    return "il y a " + Math.floor(days / 30) + " mois";
  }

  var ACCOUNT_STATUS = {
    trialing: { text: "Essai", cls: "ad-acc-status-trial" },
    active: { text: "Actif", cls: "ad-acc-status-ok" },
    past_due: { text: "Paiement en retard", cls: "ad-acc-status-warn" },
    unpaid: { text: "Impayé", cls: "ad-acc-status-bad" },
    canceled: { text: "Résilié", cls: "ad-acc-status-muted" },
    incomplete: { text: "Paiement inachevé", cls: "ad-acc-status-warn" },
    incomplete_expired: { text: "Paiement abandonné", cls: "ad-acc-status-muted" },
  };

  // Catégorie d'un compte pour les filtres.
  function accountGroup(p) {
    var sub = p.subscription;
    if (p.isOwner) return "owner";
    if (sub.comped) return "free"; // offerte : ne paie pas
    if (sub.plan !== "free" && sub.status === "trialing") return "trial";
    if (sub.plan !== "free" && (sub.status === "active" || sub.status === "past_due")) return "paying";
    return "free";
  }

  // À surveiller : paiement en retard, résiliation programmée, ou plus
  // connecté depuis 30 jours.
  function accountNeedsAttention(p) {
    if (p.isOwner) return false;
    var sub = p.subscription;
    var idle = !p.lastLoginAt || Date.now() / 1000 - p.lastLoginAt > 30 * 86400;
    return sub.status === "past_due" || sub.status === "unpaid" || (sub.cancelAtPeriodEnd && sub.effectivePlan !== "free") || idle;
  }

  function accountRowHtml(p) {
    var sub = p.subscription;
    var name = [p.firstName, p.lastName].filter(Boolean).join(" ");
    var title = p.studioName || name || p.email;
    var who = [p.studioName && name ? name : "", p.email].filter(Boolean).join(" · ");

    var planCell;
    if (p.isOwner) {
      planCell = '<span class="ad-acc-plan ad-acc-plan-pro">Propriétaire</span>';
    } else {
      var status = ACCOUNT_STATUS[sub.status];
      var details = [];
      if (sub.plan !== "free" && sub.interval) details.push(sub.interval === "year" ? "Annuel" : "Mensuel");
      if (sub.founder) details.push("Fondateur");
      planCell =
        '<span class="ad-acc-plan ad-acc-plan-' + esc(sub.plan) + '">' + esc(sub.planLabel) + "</span>" +
        (sub.comped ? ' <span class="ad-acc-status ad-acc-status-ok">Offerte</span>'
          : sub.plan !== "free" && status ? ' <span class="ad-acc-status ' + status.cls + '">' + status.text + "</span>" : "") +
        (details.length ? '<span class="ad-acc-sub">' + esc(details.join(" · ")) + "</span>" : "");
    }

    var dates = [];
    if (!p.isOwner && sub.plan !== "free") {
      if (sub.startedAt) dates.push("Depuis le " + shortDate(sub.startedAt));
      if (sub.renewsAt && sub.effectivePlan !== "free") {
        if (sub.status === "trialing") dates.push("Essai jusqu'au " + shortDate(sub.renewsAt));
        else if (sub.cancelAtPeriodEnd) dates.push('<span class="ad-acc-warn">Se termine le ' + shortDate(sub.renewsAt) + "</span>");
        else dates.push((sub.interval === "year" ? "Renouvelé le " : "Prochain prélèvement le ") + shortDate(sub.renewsAt));
      }
    }

    var storage = p.storage || {};
    var pct = storage.quotaBytes ? Math.min(100, Math.round((storage.usedBytes / storage.quotaBytes) * 100)) : 0;
    var idle = !p.lastLoginAt || Date.now() / 1000 - p.lastLoginAt > 30 * 86400;

    return (
      '<tr data-group="' + accountGroup(p) + '" data-attention="' + (accountNeedsAttention(p) ? "1" : "0") + '" ' +
        'data-search="' + esc((title + " " + who).toLowerCase()) + '">' +
      '<td><span class="ad-acc-name">' + esc(title) + "</span>" +
        (who ? '<span class="ad-acc-sub">' + esc(who) + "</span>" : "") +
        '<span class="ad-acc-sub">Inscrit le ' + esc(shortDate(p.createdAt)) + "</span></td>" +
      "<td>" + planCell + "</td>" +
      "<td>" + (dates.length ? dates.map(function (d) { return '<span class="ad-acc-line">' + d + "</span>"; }).join("") : '<span class="ad-hint">—</span>') + "</td>" +
      '<td class="ad-acc-num">' + (sub.monthlyRevenueCents ? euros(sub.monthlyRevenueCents) + '<span class="ad-acc-sub">/ mois</span>' : '<span class="ad-hint">—</span>') + "</td>" +
      "<td>" + '<span class="ad-acc-line">' + p.galleriesCount + " galerie" + (p.galleriesCount > 1 ? "s" : "") + " · " + p.photosCount + " photo" + (p.photosCount > 1 ? "s" : "") + "</span>" +
        '<span class="ad-acc-sub' + (idle && !p.isOwner ? " ad-acc-warn" : "") + '">Connexion : ' + esc(sinceText(p.lastLoginAt)) + "</span></td>" +
      "<td>" + '<span class="ad-acc-line">' + esc(formatBytes(storage.usedBytes || 0)) + (storage.quotaBytes ? " / " + esc(formatBytes(storage.quotaBytes)) : "") + "</span>" +
        (storage.quotaBytes ? '<span class="ad-acc-meter"><span style="width:' + pct + '%"' + (pct >= 90 ? ' class="ad-acc-meter-full"' : "") + "></span></span>" : "") + "</td>" +
      '<td class="ad-acc-num">' + (p.salesCents ? euros(p.salesCents) : '<span class="ad-hint">—</span>') + "</td>" +
      "<td>" + (p.stripeChargesEnabled
          ? '<span class="ad-acc-status ad-acc-status-ok">Encaisse</span>'
          : p.stripeConnected ? '<span class="ad-acc-status ad-acc-status-warn">À finaliser</span>' : '<span class="ad-hint">—</span>') +
        (sub.stripeCustomerId
          ? '<a class="ad-acc-link" href="https://dashboard.stripe.com/customers/' + encodeURIComponent(sub.stripeCustomerId) + '" target="_blank" rel="noopener">Client Stripe ↗</a>'
          : "") + "</td>" +
      "</tr>"
    );
  }

  function accountsSummaryHtml(sum, photographers) {
    if (!sum) return "";
    // Même définition que le filtre « À surveiller » : retard de paiement,
    // résiliation programmée, ou plus de connexion depuis 30 jours.
    var watched = photographers.filter(accountNeedsAttention);
    var idle = watched.filter(function (p) { return !p.lastLoginAt || Date.now() / 1000 - p.lastLoginAt > 30 * 86400; }).length;
    var watchedParts = [
      sum.pastDue ? sum.pastDue + " en retard de paiement" : "",
      sum.cancelling ? sum.cancelling + " résiliation" + (sum.cancelling > 1 ? "s" : "") + " programmée" + (sum.cancelling > 1 ? "s" : "") : "",
      idle ? idle + " inactif" + (idle > 1 ? "s" : "") + " depuis 30 j" : "",
    ].filter(Boolean).join(" · ");
    return (
      '<div class="ad-stats">' +
      statTile("Abonnés payants", sum.paying, sum.accounts + " compte" + (sum.accounts > 1 ? "s" : "") + " au total" + (sum.comped ? " · " + sum.comped + " offert" + (sum.comped > 1 ? "s" : "") : ""), sum.paying ? "ad-stat-success" : "") +
      statTile("En essai gratuit", sum.trialing) +
      statTile("Revenu mensuel récurrent", euros(sum.monthlyRevenueCents), "annuels ramenés au mois") +
      statTile("Places Fondateurs", sum.founders + " / " + sum.foundersLimit) +
      statTile("À surveiller", watched.length, watchedParts, watched.length ? "ad-stat-warn" : "") +
      "</div>"
    );
  }

  function photographersTableHtml(photographers) {
    if (!photographers.length) return '<p class="ad-hint">Aucun compte pour l\'instant.</p>';
    // Worker pas encore redéployé : l'ancien format n'a pas ces champs.
    photographers.forEach(function (p) {
      if (!p.subscription) p.subscription = { plan: "free", planLabel: "—", effectivePlan: "free", status: "", monthlyRevenueCents: 0 };
      if (!p.storage) p.storage = { usedBytes: 0, quotaBytes: null };
    });
    var counts = { all: 0, paying: 0, trial: 0, free: 0, attention: 0 };
    photographers.forEach(function (p) {
      var g = accountGroup(p);
      counts.all += 1;
      if (counts[g] !== undefined) counts[g] += 1;
      if (accountNeedsAttention(p)) counts.attention += 1;
    });
    var filters = [["all", "Tous"], ["paying", "Payants"], ["trial", "En essai"], ["free", "Gratuits"], ["attention", "À surveiller"]];
    return (
      '<div class="ad-acc-toolbar">' +
        '<div class="ad-seg" id="ad-acc-filters" role="group" aria-label="Filtrer les comptes">' +
        filters.map(function (f, i) {
          return '<button type="button" class="ad-seg-btn" data-filter="' + f[0] + '" aria-pressed="' + (i === 0) + '">' +
            f[1] + ' <span class="ad-acc-count">' + counts[f[0]] + "</span></button>";
        }).join("") +
        "</div>" +
        '<input type="search" class="ad-acc-search" id="ad-acc-search" placeholder="Rechercher un studio, un e-mail…" aria-label="Rechercher un compte" />' +
      "</div>" +
      '<div class="ad-table-wrap"><table class="ad-table ad-acc-table" id="ad-acc-table"><thead><tr>' +
      "<th>Compte</th><th>Formule</th><th>Abonnement</th><th>Revenu</th><th>Activité</th><th>Stockage</th><th>Ventes</th><th>Stripe</th>" +
      "</tr></thead><tbody>" + photographers.map(accountRowHtml).join("") + "</tbody></table></div>" +
      '<p class="ad-hint" id="ad-acc-empty" hidden>Aucun compte ne correspond.</p>'
    );
  }

  function wireAccountsTable() {
    var table = document.getElementById("ad-acc-table");
    if (!table) return;
    var filter = "all";
    var search = document.getElementById("ad-acc-search");
    function apply() {
      var q = search.value.trim().toLowerCase();
      var shown = 0;
      table.querySelectorAll("tbody tr").forEach(function (tr) {
        var okFilter = filter === "all" || (filter === "attention" ? tr.getAttribute("data-attention") === "1" : tr.getAttribute("data-group") === filter);
        var ok = okFilter && (!q || tr.getAttribute("data-search").indexOf(q) !== -1);
        tr.hidden = !ok;
        if (ok) shown += 1;
      });
      document.getElementById("ad-acc-empty").hidden = shown > 0;
    }
    document.getElementById("ad-acc-filters").addEventListener("click", function (event) {
      var btn = event.target.closest("[data-filter]");
      if (!btn) return;
      filter = btn.getAttribute("data-filter");
      this.querySelectorAll("[data-filter]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      apply();
    });
    search.addEventListener("input", apply);
  }

  // Le trafic du site (visites, pages vues) et les sources de visiteurs
  // (Google, réseaux sociaux, direct…) ne sont pas suivis par ce Worker — ce
  // n'est pas son rôle, et un système maison referait moins bien ce que
  // Cloudflare Web Analytics fait déjà gratuitement pour un site déjà
  // hébergé chez Cloudflare. Tant que ce n'est pas branché, on explique
  // comment faire plutôt que d'inventer des chiffres.
  function trafficSectionHtml() {
    return (
      '<p class="ad-hint">Pas encore branché. Le trafic du site (visites, pages vues) et les sources de ' +
      'visiteurs (Google, réseaux sociaux, accès direct…) viennent de ' +
      '<strong>Cloudflare Web Analytics</strong> — gratuit, et déjà disponible sur votre compte Cloudflare ' +
      "puisque le site y est hébergé.</p>" +
      '<ol class="ad-owner-steps">' +
      '<li>Dashboard Cloudflare → <strong>Analytics &amp; Logs → Web Analytics</strong> → <strong>Add a site</strong>, ' +
      "choisissez holypixx.com.</li>" +
      "<li>Cloudflare donne une balise JavaScript à coller sur chaque page du site — transmettez-la, elle sera " +
      "intégrée au code.</li>" +
      "<li>Les statistiques (visiteurs, pages vues, pays, et les sources de trafic) apparaissent ensuite " +
      "directement dans le dashboard Cloudflare, généralement sous 24h.</li>" +
      "</ol>" +
      '<a class="ad-btn" href="https://dash.cloudflare.com/" target="_blank" rel="noopener">Ouvrir le dashboard Cloudflare →</a>' +
      '<p class="ad-hint" style="margin-top:1rem;">Pour le référencement (mots-clés, position sur Google…), ' +
      "même logique avec <strong>Google Search Console</strong> (gratuit) — à connecter séparément avec votre " +
      "propre compte Google, ça aussi je ne peux pas le faire à votre place.</p>"
    );
  }

  /* ---------- Suggestions : idées et demandes des photographes ---------- */

  var FEEDBACK_KINDS = [
    ["idea", "Nouvelle fonction", "New feature"],
    ["improvement", "Amélioration", "Improvement"],
    ["problem", "Un souci", "A problem"],
    ["other", "Autre", "Other"],
  ];
  var FEEDBACK_STATUS = {
    new: ["Reçue", "Received", ""],
    considering: ["À l'étude", "Under review", "ad-badge-selected"],
    planned: ["Prévue", "Planned", "ad-badge-soon"],
    done: ["Faite", "Done", "ad-badge-validated"],
    declined: ["Pas pour l'instant", "Not for now", "ad-badge-expired"],
  };
  function feedbackKindLabel(kind) {
    var k = FEEDBACK_KINDS.filter(function (x) { return x[0] === kind; })[0] || FEEDBACK_KINDS[0];
    return L(k[1], k[2]);
  }
  function feedbackStatusHtml(status) {
    var st = FEEDBACK_STATUS[status] || FEEDBACK_STATUS.new;
    return '<span class="ad-badge ' + st[2] + '">' + esc(L(st[0], st[1])) + "</span>";
  }
  function shortDate(ts) {
    return new Date(ts * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  }

  function setTabCount(tabId, count, label) {
    var tab = document.getElementById(tabId);
    if (!tab) return;
    var badge = tab.querySelector(".ad-tab-count");
    if (!count) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "ad-tab-count";
      tab.appendChild(badge);
    }
    badge.textContent = String(count);
    badge.setAttribute("aria-label", label);
  }
  function updateFeedbackBadge(data) {
    var replies = (data && data.unread) || 0;
    var news = (data && data.news && data.news.unseen) || 0;
    var n = replies + news;
    var label = replies && news
      ? L(replies + " réponse" + (replies > 1 ? "s" : "") + " et " + news + " nouveauté" + (news > 1 ? "s" : ""), replies + " repl" + (replies > 1 ? "ies" : "y") + " and " + news + " new feature" + (news > 1 ? "s" : ""),
          replies + (replies > 1 ? " antwoorden" : " antwoord") + " en " + news + " nieuwigheid" + (news > 1 ? "en" : ""))
      : news ? L(news + " nouveauté" + (news > 1 ? "s" : "") + " à découvrir", news + " new feature" + (news > 1 ? "s" : "") + " to discover", news + " nieuwigheid" + (news > 1 ? "en" : "") + " om te ontdekken")
      : L(replies + " réponse" + (replies > 1 ? "s" : "") + " à lire", replies + " repl" + (replies > 1 ? "ies" : "y") + " to read", replies + (replies > 1 ? " antwoorden" : " antwoord") + " te lezen");
    setTabCount("ad-tab-feedback", n, label);
  }
  function updateOwnerFeedbackBadge(data) {
    var n = (data && data.counts && data.counts.new) || 0;
    setTabCount("ad-tab-owner", n, n + " suggestion" + (n > 1 ? "s" : "") + " à lire");
  }

  /* ---------- Nouveautés de la plateforme (en tête de l'onglet Suggestions) ---------- */

  var NEWS_DAYS = 15;
  var NEWS_MAX = 6; // repliée : les 6 dernières (et toutes celles pas encore vues)
  var newsShowAll = false;
  var NEWS_KINDS = {
    feature: ["Nouveauté", "New", "Nieuw"], improvement: ["Amélioration", "Improvement", "Verbetering"],
    shortcut: ["Raccourci", "Shortcut", "Snelkoppeling"], fix: ["Correction", "Fix", "Oplossing"],
  };
  function newsKind(kind) {
    var k = NEWS_KINDS[kind] || NEWS_KINDS.feature;
    return L(k[0], k[1], k[2]);
  }
  function newsText(map) {
    return (map && (map[LANG] || map.fr)) || "";
  }
  function newsDay(ts) {
    var d = new Date(ts * 1000);
    var sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: sameYear ? undefined : "numeric" });
  }

  function newsSectionHtml(news) {
    var entries = (news && news.entries) || [];
    var seenAt = (news && news.seenAt) || 0;
    var limit = Date.now() / 1000 - NEWS_DAYS * 86400;
    var recent = entries.filter(function (e, i) { return e.publishedAt >= limit && (i < NEWS_MAX || e.publishedAt > seenAt); });
    var shown = newsShowAll ? entries : recent;
    var older = entries.length - recent.length;
    var days = [];
    shown.forEach(function (e) {
      var key = new Date(e.publishedAt * 1000).toDateString();
      var last = days[days.length - 1];
      if (last && last.key === key) last.items.push(e);
      else days.push({ key: key, at: e.publishedAt, items: [e] });
    });
    var body = days.length ? days.map(function (d) {
      return '<div class="ad-news-day"><p class="ad-news-date">' + esc(newsDay(d.at)) + '</p><ul class="ad-news-list">' + d.items.map(function (e) {
        var credit = e.mine ? L("Votre suggestion, réalisée : merci !", "Your suggestion, done: thank you!", "Jouw suggestie, gerealiseerd: bedankt!")
          : e.suggestedBy ? L("Suggestion de ", "Suggested by ", "Suggestie van ") + e.suggestedBy : "";
        return '<li class="ad-news-item ad-news-' + esc(e.kind) + (e.publishedAt > seenAt ? " is-new" : "") + '">' +
          '<div class="ad-news-head"><span class="ad-news-kind">' + esc(newsKind(e.kind)) + "</span>" +
          (e.publishedAt > seenAt ? '<span class="ad-badge ad-badge-due">' + L("Nouveau", "New", "Nieuw") + "</span>" : "") + "</div>" +
          '<p class="ad-news-title">' + esc(newsText(e.title)) + "</p>" +
          (newsText(e.body) ? '<p class="ad-news-body">' + esc(newsText(e.body)) + "</p>" : "") +
          (credit || e.link ? '<p class="ad-news-meta">' +
            (credit ? '<span class="ad-news-credit' + (e.mine ? " is-mine" : "") + '"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>' + esc(credit) + "</span>" : "") +
            (e.link ? '<a class="ad-news-link" href="' + esc(e.link) + '">' + L("Essayer", "Try it", "Uitproberen") + " &rarr;</a>" : "") + "</p>" : "") +
          "</li>";
      }).join("") + "</ul></div>";
    }).join("") : '<p class="ad-hint">' + L("Rien de neuf ces 15 derniers jours.", "Nothing new in the last 15 days.", "Niets nieuws de voorbije 15 dagen.") + "</p>";
    return '<section class="ad-news" id="ad-news" aria-labelledby="ad-news-h"><div class="ad-section-header"><h3 id="ad-news-h">' + L("Nouveautés", "What's new", "Nieuw") + "</h3>" +
      '<span class="ad-hint">' + (newsShowAll ? L("Tout l'historique", "Full history", "Volledige geschiedenis") : L("15 derniers jours", "Last 15 days", "Laatste 15 dagen")) + "</span></div>" +
      '<p class="ad-hint ad-news-lede">' + L("Ce qui a été ajouté ou amélioré sur Holypixx, souvent grâce à vos suggestions.", "What's been added or improved on Holypixx, often thanks to your suggestions.", "Wat er op Holypixx is toegevoegd of verbeterd, vaak dankzij jullie suggesties.") + "</p>" +
      body +
      (!newsShowAll && older ? '<button type="button" class="ad-link-btn ad-news-more" id="ad-news-more">' +
        L("Voir toutes les nouveautés (" + older + " de plus)", "See all updates (" + older + " more)", "Alle nieuwigheden bekijken (" + older + " meer)") + "</button>" : "") +
      "</section>";
  }

  async function renderFeedback(skipHash) {
    if (!skipHash && location.hash !== "#/suggestions") history.pushState(null, "", "#/suggestions");
    setActiveTab("feedback");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";
    var data;
    try {
      data = await api("GET", "/feedback");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Suggestions indisponibles", "Suggestions unavailable") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    paintFeedback(data, data.unread > 0);
    // Ouvrir l'onglet vaut lecture des réponses et des nouveautés.
    if (data.unread || (data.news && data.news.unseen)) api("POST", "/feedback/seen", {}).then(updateFeedbackBadge).catch(function () {});
  }

  function paintFeedback(data, highlightReplies) {
    var items = data.items || [];
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Nouveautés & suggestions", "News & suggestions", "Nieuw & suggesties") + "</h2>" +
      '<p class="ad-hint">' + L("Une option qui vous manque, une idée, un souci ? Dites-le-nous : chaque demande est lue, et la réponse arrive ici et par e-mail. Holypixx grandit avec vos besoins réels.",
        "A missing option, an idea, a problem? Tell us: every request is read, and the answer comes here and by email. Holypixx grows with your real needs.") + "</p></div></header>" +
      newsSectionHtml(data.news) +
      '<section><div class="ad-section-header"><h3>' + L("Nouvelle demande", "New request") + "</h3></div>" +
      '<form id="ad-fb-form" class="ad-fb-form" novalidate>' +
      '<div class="ad-bk-picks" role="radiogroup" aria-label="' + L("Type de demande", "Type of request") + '">' + FEEDBACK_KINDS.map(function (k, i) {
        return '<label class="ad-bk-pick"><input type="radio" name="kind" value="' + k[0] + '"' + (i === 0 ? " checked" : "") + " /><span>" + esc(L(k[1], k[2])) + "</span></label>";
      }).join("") + "</div>" +
      '<label class="ad-field"><span>' + L("En une phrase", "In one sentence") + '</span><input name="title" maxlength="120" required placeholder="' +
      L("ex. Pouvoir ajouter une vidéo dans la galerie du client", "e.g. Add a video to the client gallery") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Les détails", "Details") + " <em>" + L("(facultatif)", "(optional)") + '</em></span><textarea name="body" rows="5" maxlength="4000" placeholder="' +
      L("Ce que vous aimeriez faire, pour quel type de séance, comment vous faites aujourd'hui…", "What you would like to do, for which kind of session, how you do it today…") + '"></textarea></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary">' + L("Envoyer", "Send") + "</button></form></section>" +
      '<section><div class="ad-section-header"><h3>' + L("Vos demandes", "Your requests") + (items.length ? " (" + items.length + ")" : "") + "</h3></div>" +
      (items.length
        ? '<ul class="ad-fb-list">' + items.map(function (it) {
            return '<li class="ad-fb-item' + (highlightReplies && it.replyUnread ? " ad-fb-item-new" : "") + '">' +
              '<div class="ad-fb-head"><span class="ad-fb-kind">' + esc(feedbackKindLabel(it.kind)) + " · " + esc(shortDate(it.createdAt)) + "</span>" + feedbackStatusHtml(it.status) + "</div>" +
              '<p class="ad-fb-title">' + esc(it.title) + "</p>" +
              (it.body ? '<p class="ad-fb-body">' + esc(it.body) + "</p>" : "") +
              (it.reply
                ? '<div class="ad-fb-reply"><p class="ad-fb-reply-head">' + (highlightReplies && it.replyUnread ? '<span class="ad-badge ad-badge-due">' + L("Nouvelle réponse", "New reply") + "</span> " : "") +
                  L("Réponse de l'équipe Holypixx", "Reply from the Holypixx team") + (it.repliedAt ? " · " + esc(shortDate(it.repliedAt)) : "") + "</p><p>" + esc(it.reply) + "</p></div>"
                : "") +
              "</li>";
          }).join("") + "</ul>"
        : '<p class="ad-hint">' + L("Vous n'avez encore rien envoyé : la première idée est la bienvenue !", "Nothing sent yet: your first idea is welcome!") + "</p>") +
      "</section>";

    var more = document.getElementById("ad-news-more");
    if (more) more.addEventListener("click", function () {
      newsShowAll = true;
      var box = document.getElementById("ad-news");
      box.outerHTML = newsSectionHtml(data.news);
    });
    var form = document.getElementById("ad-fb-form");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var kind = form.querySelector('[name="kind"]:checked');
      var body = { kind: kind ? kind.value : "idea", title: form.elements.title.value.trim(), body: form.elements.body.value.trim() };
      if (!body.title) { toast(L("Résumez votre demande en une phrase.", "Sum up your request in one sentence."), true); form.elements.title.focus(); return; }
      var submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        var res = await api("POST", "/feedback", body);
        toast(L("Merci ! Votre demande est bien partie.", "Thank you! Your request has been sent."));
        paintFeedback(res, false);
      } catch (err) {
        toast(err.message, true);
        submit.disabled = false;
      }
    });
  }

  // Onglet Admin : les suggestions de tous les photographes.
  var ownerFeedbackFilter = "";
  function ownerFeedbackHtml(data) {
    if (!data) return "";
    var items = data.items || [];
    var counts = data.counts || {};
    var filter = ownerFeedbackFilter || (counts.new ? "new" : "all");
    var shown = filter === "all" ? items : items.filter(function (it) { return it.status === filter; });
    var chips = [["all", "Toutes", items.length]].concat(Object.keys(FEEDBACK_STATUS).map(function (k) { return [k, FEEDBACK_STATUS[k][0], counts[k] || 0]; }));
    return '<section id="ad-fb-owner"><div class="ad-section-header"><h3>Suggestions des photographes (' + items.length + ")</h3></div>" +
      '<p class="ad-hint">Leurs idées et demandes, en direct. Changez le statut et répondez : la réponse leur arrive par e-mail et dans leur onglet Nouveautés &amp; suggestions.</p>' +
      '<div class="ad-seg ad-fb-filters" role="group" aria-label="Filtrer les suggestions">' + chips.map(function (c) {
        return '<button type="button" class="ad-seg-btn" data-fb-filter="' + c[0] + '" aria-pressed="' + (filter === c[0]) + '">' + esc(c[1]) + " (" + c[2] + ")</button>";
      }).join("") + "</div>" +
      (shown.length
        ? '<ul class="ad-fb-list">' + shown.map(function (it) {
            return '<li class="ad-fb-item' + (it.status === "new" ? " ad-fb-item-new" : "") + '" data-fb-id="' + esc(it.id) + '">' +
              '<div class="ad-fb-head"><span class="ad-fb-kind">' + esc(feedbackKindLabel(it.kind)) + " · " + esc(shortDate(it.createdAt)) + " · " +
              esc(it.photographer.name) + ' · <a href="mailto:' + esc(it.photographer.email) + '">' + esc(it.photographer.email) + "</a></span>" + feedbackStatusHtml(it.status) + "</div>" +
              '<p class="ad-fb-title">' + esc(it.title) + "</p>" +
              (it.body ? '<p class="ad-fb-body">' + esc(it.body) + "</p>" : "") +
              '<form class="ad-fb-answer" novalidate>' +
              '<label class="ad-field"><span>Statut</span><select name="status">' + Object.keys(FEEDBACK_STATUS).map(function (k) {
                return '<option value="' + k + '"' + (k === it.status ? " selected" : "") + ">" + esc(FEEDBACK_STATUS[k][0]) + "</option>";
              }).join("") + "</select></label>" +
              '<label class="ad-field"><span>Réponse <em>' + (it.repliedAt ? "(envoyée le " + esc(shortDate(it.repliedAt)) + ")" : "(facultatif : envoyée par e-mail)") + '</em></span><textarea name="reply" rows="3" maxlength="4000">' + esc(it.reply) + "</textarea></label>" +
              '<button type="submit" class="ad-btn ad-btn-small">Enregistrer</button>' +
              '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-fb-announce="' + esc(it.id) + '">Annoncer dans les nouveautés</button></form></li>';
          }).join("") + "</ul>"
        : '<p class="ad-hint">Rien ici pour l\'instant.</p>') +
      "</section>";
  }

  function bindOwnerFeedback(data) {
    var box = document.getElementById("ad-fb-owner");
    if (!box) return;
    function repaint(next) {
      data = next;
      box.outerHTML = ownerFeedbackHtml(next);
      updateOwnerFeedbackBadge(next);
      bindOwnerFeedback(next);
    }
    box.querySelectorAll("[data-fb-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        ownerFeedbackFilter = btn.getAttribute("data-fb-filter");
        repaint(data);
      });
    });
    box.querySelectorAll("[data-fb-announce]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var it = data.items.filter(function (x) { return x.id === btn.getAttribute("data-fb-announce"); })[0];
        if (it) prefillNews({ title: { fr: it.title }, body: { fr: it.body ? it.body.slice(0, 400) : "" }, kind: it.kind === "problem" ? "fix" : it.kind === "improvement" ? "improvement" : "feature", feedbackId: it.id, credit: true });
      });
    });
    box.querySelectorAll(".ad-fb-answer").forEach(function (form) {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var id = form.closest("[data-fb-id]").getAttribute("data-fb-id");
        var before = (data.items.filter(function (it) { return it.id === id; })[0] || {}).reply || "";
        var reply = form.elements.reply.value.trim();
        try {
          var next = await api("POST", "/owner/feedback/" + encodeURIComponent(id), { status: form.elements.status.value, reply: reply });
          toast(reply && reply !== before ? "Réponse envoyée par e-mail." : "Statut enregistré.");
          repaint(next);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  // Nouveautés : publier, modifier, retirer (onglet Suggestions des photographes).
  var NEWS_LINKS = [["", "Aucun"], ["#/", "Galeries"], ["#/planning", "Planning"], ["#/clients", "Clients"], ["#/relances", "Relances"], ["#/reservations", "Réservations"],
    ["#/contrats", "Devis & contrats"], ["#/ventes", "Ventes"], ["#/statistiques", "Statistiques"], ["#/facturation", "Facturation"], ["#/boutique", "Boutique"],
    ["#/portfolio", "Portfolio"], ["#/bons-cadeaux", "Bons cadeaux"], ["#/abonnement", "Abonnement"], ["#/parametres", "Paramètres"], ["#/presse", "Salle de presse"], ["#/suggestions", "Nouveautés & suggestions"]];
  var newsEditing = "";

  function ownerNewsHtml(data, feedback) {
    if (!data) return "";
    var today = new Date().toISOString().slice(0, 10);
    var fbOptions = ((feedback && feedback.items) || []).map(function (it) {
      return '<option value="' + esc(it.id) + '">' + esc(shortDate(it.createdAt) + " · " + it.photographer.name + " · " + it.title.slice(0, 60)) + "</option>";
    }).join("");
    var langFields = [["fr", "Français"], ["en", "English"], ["nl", "Nederlands"]].map(function (l, i) {
      return '<details class="ad-news-lang"' + (i === 0 ? " open" : "") + "><summary>" + esc(l[1]) + (i ? " <em>(facultatif : sinon le français)</em>" : "") + "</summary>" +
        '<label class="ad-field"><span>Titre</span><input name="title_' + l[0] + '" maxlength="120"' + (i === 0 ? " required" : "") + " /></label>" +
        '<label class="ad-field"><span>Description</span><textarea name="body_' + l[0] + '" rows="3" maxlength="2000"></textarea></label></details>';
    }).join("");
    return '<section id="ad-news-owner"><div class="ad-section-header"><h3>Nouveautés de la plateforme (' + data.entries.length + ")</h3></div>" +
      '<p class="ad-hint">Affichées en tête de l\'onglet Nouveautés &amp; suggestions de chaque photographe, avec une pastille tant qu\'il ne les a pas vues. Reliez une suggestion réalisée : son auteur voit « Votre suggestion, réalisée », et les autres « Suggestion de … » si vous le cochez.</p>' +
      '<form id="ad-news-form" class="ad-news-form" novalidate><input type="hidden" name="id" />' +
      '<div class="ad-ml-row"><label class="ad-field"><span>Type</span><select name="kind"><option value="feature">Nouveauté</option><option value="improvement">Amélioration</option><option value="shortcut">Raccourci</option><option value="fix">Correction</option></select></label>' +
      '<label class="ad-field"><span>Date</span><input type="date" name="date" value="' + today + '" /></label>' +
      '<label class="ad-field"><span>Bouton « Essayer »</span><select name="link">' + NEWS_LINKS.map(function (x) { return '<option value="' + x[0] + '">' + esc(x[1]) + "</option>"; }).join("") + "</select></label></div>" +
      langFields +
      '<div class="ad-ml-row"><label class="ad-field ad-ml-wide"><span>Suggestion réalisée <em>(facultatif)</em></span><select name="feedbackId"><option value="">Aucune</option>' + fbOptions + "</select></label>" +
      '<label class="ad-sc-toggle"><input type="checkbox" name="credit" checked /> Nommer son auteur</label></div>' +
      '<div class="ad-ml-actions"><button type="submit" class="ad-btn ad-btn-primary" id="ad-news-submit">Publier</button><button type="button" class="ad-link-btn" id="ad-news-cancel" hidden>Annuler la modification</button></div></form>' +
      (data.entries.length ? '<ul class="ad-news-owner-list">' + data.entries.map(function (e) {
        return '<li data-news-id="' + esc(e.id) + '"><span class="ad-hint">' + esc(shortDate(e.publishedAt)) + " · " + esc(NEWS_KINDS[e.kind] ? NEWS_KINDS[e.kind][0] : e.kind) + (e.suggestedBy ? " · suggestion de " + esc(e.suggestedBy) : "") + "</span>" +
          "<strong>" + esc(e.title.fr) + "</strong>" + (!e.title.en || !e.title.nl ? ' <span class="ad-badge">' + (!e.title.en && !e.title.nl ? "FR seulement" : !e.title.en ? "sans EN" : "sans NL") + "</span>" : "") +
          '<span class="ad-news-owner-actions"><button type="button" class="ad-btn ad-btn-small" data-news-edit>Modifier</button><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-news-delete>Retirer</button></span></li>';
      }).join("") + "</ul>" : "") + "</section>";
  }

  function prefillNews(e) {
    var form = document.getElementById("ad-news-form");
    if (!form) return;
    form.reset();
    form.elements.id.value = e.id || "";
    form.elements.kind.value = e.kind || "feature";
    if (e.publishedAt) form.elements.date.value = new Date(e.publishedAt * 1000).toISOString().slice(0, 10);
    form.elements.link.value = e.link || "";
    ["fr", "en", "nl"].forEach(function (l) {
      form.elements["title_" + l].value = (e.title && e.title[l]) || "";
      form.elements["body_" + l].value = (e.body && e.body[l]) || "";
    });
    form.elements.feedbackId.value = e.feedbackId || "";
    form.elements.credit.checked = e.credit !== false;
    newsEditing = e.id || "";
    document.getElementById("ad-news-submit").textContent = e.id ? "Enregistrer la modification" : "Publier";
    document.getElementById("ad-news-cancel").hidden = !e.id;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    form.elements.title_fr.focus({ preventScroll: true });
  }

  function bindOwnerNews(data, feedback) {
    var box = document.getElementById("ad-news-owner");
    if (!box) return;
    var form = document.getElementById("ad-news-form");
    var repaint = function (next) {
      data = next;
      box.outerHTML = ownerNewsHtml(next, feedback);
      bindOwnerNews(next, feedback);
    };
    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var payload = {
        kind: f.kind.value, date: f.date.value, link: f.link.value, feedbackId: f.feedbackId.value, credit: f.credit.checked,
        title: { fr: f.title_fr.value, en: f.title_en.value, nl: f.title_nl.value },
        body: { fr: f.body_fr.value, en: f.body_en.value, nl: f.body_nl.value },
      };
      if (!payload.title.fr.trim()) { toast("Donnez un titre en français.", true); f.title_fr.focus(); return; }
      try {
        var next = await api("POST", "/owner/changelog" + (f.id.value ? "/" + encodeURIComponent(f.id.value) : ""), payload);
        toast(f.id.value ? "Nouveauté modifiée." : "Nouveauté publiée : elle apparaît dans l'onglet Nouveautés & suggestions de chaque photographe.");
        newsEditing = "";
        repaint(next);
      } catch (err) { toast(err.message, true); }
    });
    document.getElementById("ad-news-cancel").addEventListener("click", function () { prefillNews({}); });
    box.querySelectorAll("[data-news-edit]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest("[data-news-id]").getAttribute("data-news-id");
        prefillNews(data.entries.filter(function (e) { return e.id === id; })[0]);
      });
    });
    box.querySelectorAll("[data-news-delete]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest("[data-news-id]").getAttribute("data-news-id");
        confirmAction("Retirer cette nouveauté de l'onglet Nouveautés & suggestions de tous les photographes ?", async function () {
          try { repaint(await api("DELETE", "/owner/changelog/" + encodeURIComponent(id))); toast("Nouveauté retirée."); } catch (err) { toast(err.message, true); }
        });
      });
    });
  }

  async function renderOwner(skipHash) {
    if (!skipHash && location.hash !== "#/proprietaire") history.pushState(null, "", "#/proprietaire");
    setActiveTab("owner");
    el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';

    var statsData, photographersData, waitlistData, newsletterData, funnelData, feedbackData;
    // Les suggestions se chargent en même temps que le reste.
    var feedbackPending = api("GET", "/owner/feedback").catch(function () { return null; });
    var changelogPending = api("GET", "/owner/changelog").catch(function () { return null; });
    var changelogData;
    try {
      statsData = await api("GET", "/owner/stats");
      photographersData = await api("GET", "/owner/photographers");
      waitlistData = await api("GET", "/owner/waitlist").catch(function () { return null; });
      newsletterData = await api("GET", "/owner/newsletter").catch(function () { return null; });
      funnelData = await api("GET", "/owner/funnel?days=" + funnelDays).catch(function () { return null; });
      feedbackData = await feedbackPending;
      changelogData = await changelogPending;
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Admin</h2>' +
      '<p class="ad-hint">Vue d\'ensemble de toute la plateforme, tous comptes et galeries confondus. ' +
      "Visible uniquement par vous.</p>" +
      "</div></header>" +

      ownerStatsHtml(statsData) +
      ownerFeedbackHtml(feedbackData) +
      ownerNewsHtml(changelogData, feedbackData) +
      stripeConfigHtml(statsData.stripe) +

      funnelSectionHtml(funnelData) +

      '<section><div class="ad-section-header"><h3>Inscriptions par mois</h3></div>' +
      signupsTableHtml(statsData.signupsByMonth) +
      "</section>" +

      '<section><div class="ad-section-header"><h3>Comptes photographes (' +
      photographersData.photographers.length + ")</h3></div>" +
      accountsSummaryHtml(photographersData.summary, photographersData.photographers) +
      photographersTableHtml(photographersData.photographers) +
      "</section>" +

      waitlistSectionHtml(waitlistData) +
      newsletterSectionHtml(newsletterData) +

      ownerMusicSectionHtml() +

      '<section><div class="ad-section-header"><h3>Relances automatiques</h3></div>' +
      '<p class="ad-hint">Une passe tourne chaque jour sur le Worker (08:00 UTC) : rappel au client à J-7 et J-2 de l\'expiration tant que sa sélection n\'est pas validée, rappel au photographe à J-2. ' +
      "Chaque relance ne part qu'une fois. Vous pouvez lancer la passe tout de suite :</p>" +
      '<button type="button" class="ad-btn" id="ad-run-reminders">Lancer les relances maintenant</button>' +
      '<p class="ad-hint" id="ad-run-reminders-result"></p>' +
      "</section>" +

      '<section><div class="ad-section-header"><h3>Trafic du site &amp; sources de visiteurs</h3></div>' +
      trafficSectionHtml() +
      "</section>";

    wireOwnerMusic();
    wireAccountsTable();
    wireWaitlist();
    wireNewsletter(newsletterData);
    wireFunnel();
    if (feedbackData) { bindOwnerFeedback(feedbackData); updateOwnerFeedbackBadge(feedbackData); }
    if (changelogData) bindOwnerNews(changelogData, feedbackData);
    document.getElementById("ad-run-reminders").addEventListener("click", async function () {
      var btn = this;
      var out = document.getElementById("ad-run-reminders-result");
      btn.disabled = true;
      try {
        var result = await api("POST", "/owner/reminders/run");
        var n = result.sent.length;
        out.textContent =
          result.examined + " galerie" + (result.examined > 1 ? "s" : "") + " examinée" + (result.examined > 1 ? "s" : "") +
          " · " + n + " relance" + (n > 1 ? "s" : "") + " envoyée" + (n > 1 ? "s" : "") +
          (n ? " : " + result.sent.map(function (r) { return r.slug + " (" + r.kind + ")"; }).join(", ") : ".");
        toast("Passe de relances terminée.");
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Boutique de tirages (Prodigi) ---------- */

  var ORDER_STATUS_CLS = {
    paid: "ad-badge-soon", submitted: "ad-badge-soon", in_production: "ad-badge-soon",
    shipped: "ad-badge-selected", cancelled: "ad-badge-expired", failed: "ad-badge-due",
  };

  function centsFromEuros(value) {
    var n = parseFloat(String(value || "").replace(",", "."));
    return isFinite(n) ? Math.round(n * 100) : NaN;
  }

  function eurosInput(cents) {
    return ((cents || 0) / 100).toFixed(2);
  }

  // Statut d'une commande de tirages, dans la langue de l'espace.
  var ORDER_STATUS_EN = {
    pending_payment: "Awaiting payment", paid: "Paid", submitted: "Sent to the lab", in_production: "In production",
    shipped: "Shipped", cancelled: "Cancelled", failed: "To resubmit",
  };
  function orderStatusLabel(o) {
    return LANG !== "fr" && ORDER_STATUS_EN[o.status] ? T(ORDER_STATUS_EN[o.status], o.statusLabel) : o.statusLabel;
  }

  // Libellé des frais de paiement (« 2 % + 0,30 € ») à l'anglaise.
  function feeText(label) {
    if (LANG === "nl") return label === "aucun" ? T("none", label) : String(label || "").replace(/(\d+(?:,\d+)?) %/g, "$1%").replace(/(\d+,\d+) €/g, "€ $1");
    if (LANG !== "en") return label;
    if (label === "aucun") return "none";
    return String(label || "").replace(/(\d+(?:,\d+)?) %/g, function (m, n) { return n.replace(",", ".") + "%"; })
      .replace(/(\d+),(\d+) €/g, "€$1.$2");
  }

  function printOrdersTableHtml(orders, withGallery) {
    if (!orders || !orders.length) return '<p class="ad-hint" id="ad-print-orders-empty">' + L("Aucune commande de tirages pour l'instant.", "No print orders yet.") + "</p>";
    var rows = orders.map(function (o) {
      var count = o.lines.reduce(function (n, l) { return n + l.copies; }, 0);
      var detail = o.lines.map(function (l) { return l.copies + " × " + l.label + L(" (photo n° ", " (photo no. ") + l.photoNumber + ")"; }).join(", ");
      return (
        '<tr data-order-id="' + esc(o.id) + '">' +
        "<td>" + esc(formatDateTime(o.paidAt || o.createdAt)) + "</td>" +
        (withGallery ? '<td><button type="button" class="ad-link-btn" data-slug="' + esc(o.gallerySlug) + '">' + esc(o.galleryTitle) + "</button></td>" : "") +
        "<td>" + esc(o.recipient.name || "") + '<br /><span class="ad-hint">' + esc(o.clientEmail) + "</span></td>" +
        '<td title="' + esc(detail) + '">' + count + L(" article" + (count > 1 ? "s" : ""), count === 1 ? " item" : " items") + "</td>" +
        "<td>" + formatEuros(o.totalCents) + "</td>" +
        '<td><span class="ad-badge ' + (ORDER_STATUS_CLS[o.status] || "") + '">' + esc(orderStatusLabel(o)) + "</span>" +
        (o.error ? '<br /><span class="ad-hint ad-order-error">' + esc(o.error) + "</span>" : "") + "</td>" +
        "<td>" + (o.trackingUrl ? '<a href="' + esc(o.trackingUrl) + '" target="_blank" rel="noopener">' + L("Suivi", "Tracking") + "</a>" : "—") +
        (o.status === "failed" || o.status === "paid"
          ? ' <button type="button" class="ad-btn ad-btn-small" data-resubmit="' + esc(o.id) + '">' + L("Relancer au labo", "Resubmit to the lab") + "</button>"
          : "") +
        "</td>" +
        "</tr>"
      );
    });
    return (
      '<div class="ad-table-wrap"><table class="ad-table" id="ad-print-orders"><thead><tr>' +
      "<th>" + L("Quand", "When") + "</th>" + (withGallery ? "<th>" + L("Galerie", "Gallery") + "</th>" : "") + "<th>Client</th><th>" + L("Articles", "Items") + "</th><th>Total</th><th>" + L("Statut", "Status") + "</th><th>" + L("Expédition", "Shipping") + "</th>" +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>"
    );
  }

  function wireOrderResubmit(onDone) {
    document.querySelectorAll("[data-resubmit]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        btn.disabled = true;
        try {
          var result = await api("POST", "/print-orders/" + encodeURIComponent(btn.getAttribute("data-resubmit")) + "/submit");
          if (result.ok) toast(L("Commande transmise au laboratoire.", "Order sent to the lab."));
          else toast(L("Le laboratoire a encore refusé la commande : ", "The lab rejected the order again: ") + (result.error || L("raison inconnue", "unknown reason")), true);
          onDone();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  function gallerySectionShopHtml(data) {
    var photos = data.photos || [];
    var printable = photos.filter(function (p) { return Number(p.has_original) === 1; }).length;
    var on = Boolean(data.gallery.shop_enabled);
    return (
      '<section class="ad-gallery-shop"><div class="ad-section-header"><h3>' + L("Boutique de tirages", "Print shop") + "</h3></div>" +
      '<p class="ad-hint">' + L("Le client commande tirages, toiles ou cadres depuis sa galerie ; le paiement arrive sur votre compte Stripe et la commande part automatiquement au laboratoire Prodigi. Réglages et formats dans l'onglet ",
        "Your client orders prints, canvases or frames from their gallery; the payment goes to your Stripe account and the order goes to the Prodigi lab automatically. Settings and formats in the ") +
      '<button type="button" class="ad-link-btn" id="ad-goto-shop">' + L("Boutique", "Shop") + "</button>" + L(".", " tab.") + "</p>" +
      '<label class="ad-toggle"><input type="checkbox" id="ad-gallery-shop-toggle"' + (on ? " checked" : "") + " />" +
      "<span>" + L("Proposer des tirages sur cette galerie", "Offer prints on this gallery") + "</span></label>" +
      '<p class="ad-hint" id="ad-shop-printable">' + L(printable + " photo" + (printable > 1 ? "s" : "") + " sur " + photos.length + " disponible" + (printable > 1 ? "s" : "") + " en tirage. ",
        printable + " of " + photos.length + " photo" + (photos.length === 1 ? "" : "s") + " available as prints. ",
        printable + " van " + photos.length + (photos.length === 1 ? " foto" : " foto's") + " beschikbaar als afdruk. ") +
      (on
        ? L("Les photos importées tant que la boutique est ouverte gardent un fichier d'impression en pleine définition (jamais montré au client) ; réimportez les plus anciennes pour les proposer aussi.",
          "Photos uploaded while the shop is open keep a full-resolution print file (never shown to the client); re-upload older ones to offer them too.")
        : L("Ouvrez la boutique avant d'importer les photos : seules celles importées ensuite pourront être commandées.",
          "Open the shop before uploading the photos: only those uploaded afterwards can be ordered.")) +
      "</p>" +
      (on ? promoBlockHtml(data.gallery) : "") +
      "<h4>" + L("Commandes de cette galerie", "Orders from this gallery") + "</h4>" +
      printOrdersTableHtml(data.printOrders, false) +
      "</section>"
    );
  }

  // Campagnes de vente : promotion à durée limitée et panier en cours.
  function promoBlockHtml(gallery) {
    var sales = gallery.sales || { promo: null, percents: [10, 15, 20, 25, 30, 40, 50], cart: null };
    var promo = sales.promo;
    var html = '<div class="ad-promo"><h4>' + L("Promotion sur les tirages", "Print promotion") + "</h4>";
    if (sales.enabled === false) {
      // Campagnes réservées à Pro : une promotion déjà lancée peut être arrêtée.
      html += '<p class="ad-banner ad-banner-muted">' + L("Promotions à durée limitée et relances des paniers oubliés : les campagnes de vente sont incluses dans la formule Pro. ",
        "Limited-time promotions and abandoned-cart reminders: sales campaigns are part of the Pro plan. ") +
        '<button type="button" class="ad-link-btn" data-goto-plans>' + L("Voir les formules", "See the plans") + "</button></p>";
      if (promo) html += '<div class="ad-promo-actions"><button type="button" class="ad-btn" id="ad-promo-stop">' + L("Arrêter la promotion", "Stop the promotion") + "</button></div>";
      return html + "</div>";
    }
    if (promo) {
      html += '<p class="ad-promo-on"><strong>' + L("−" + promo.percent + " %", promo.percent + "% off",
        promo.percent + "% korting") + "</strong>" + L(" sur tous les tirages jusqu'au ", " all prints until ") + esc(formatDate(promo.endsAt)) +
        (promo.sentAt ? ' · <span class="ad-hint">' + L("annoncée au client le ", "announced to the client on ") + esc(formatDate(promo.sentAt)) + "</span>" : "") + "</p>" +
        '<div class="ad-promo-actions">' +
        (!promo.sentAt && gallery.client_email ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-promo-send">' + L("Annoncer au client par e-mail", "Announce it to the client by email") + "</button>" : "") +
        '<button type="button" class="ad-btn" id="ad-promo-stop">' + L("Arrêter la promotion", "Stop the promotion") + "</button></div>";
    } else {
      var defaultEnd = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      html += '<p class="ad-hint">' + L("Une remise sur tous les tirages de cette galerie, pour une durée limitée : prix barrés chez le client, remise appliquée au paiement. Jamais en dessous de votre coût labo.",
        "A discount on every print in this gallery, for a limited time: struck-through prices for the client, discount applied at payment. Never below your lab cost.") + "</p>" +
        '<div class="ad-promo-form"><label class="ad-field"><span>' + L("Remise", "Discount") + '</span><select id="ad-promo-percent">' +
        sales.percents.map(function (p) { return '<option value="' + p + '"' + (p === 20 ? " selected" : "") + ">" + L("−" + p + " %", p + "% off",
        p + "% korting") + "</option>"; }).join("") +
        '</select></label><label class="ad-field"><span>' + L("Jusqu'au (inclus)", "Until (inclusive)") + '</span><input type="date" id="ad-promo-end" value="' + defaultEnd + '" /></label>' +
        '<button type="button" class="ad-btn ad-btn-primary" id="ad-promo-start">' + L("Lancer la promotion", "Start the promotion") + "</button></div>";
    }
    if (sales.cart) {
      html += '<p class="ad-hint">' + L("Panier en cours chez le client : <strong>" + sales.cart.items + " article" + (sales.cart.items > 1 ? "s" : ""),
        "Client's cart in progress: <strong>" + sales.cart.items + (sales.cart.items === 1 ? " item" : " items"),
        "Winkelmandje van de klant in behandeling: <strong>" + sales.cart.items + (sales.cart.items === 1 ? " artikel" : " artikels")) +
        "</strong>" + L(" (mis à jour le ", " (updated on ") + esc(formatDate(sales.cart.updatedAt)) + ")" +
        (sales.cart.remindedAt ? L(" · rappel envoyé le ", " · reminder sent on ") + esc(formatDate(sales.cart.remindedAt)) : L(" · un rappel partira par e-mail après 24 h sans commande", " · a reminder email goes out after 24 h without an order")) + ".</p>";
    }
    return html + "</div>";
  }

  function wirePromoBlock(slug) {
    el.view.querySelectorAll("[data-goto-plans]").forEach(function (btn) {
      btn.addEventListener("click", function () { renderSubscription(); });
    });
    var start = document.getElementById("ad-promo-start");
    if (start) {
      start.addEventListener("click", async function () {
        var day = document.getElementById("ad-promo-end").value;
        // Fin de la journée choisie, heure de Bruxelles approximée (23:59 locale).
        var endsAt = Math.floor(new Date(day + "T23:59:00").getTime() / 1000);
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/promo", {
            percent: Number(document.getElementById("ad-promo-percent").value), endsAt: endsAt,
          });
          toast(L("Promotion lancée : les prix remisés s'affichent chez le client.", "Promotion started: the discounted prices show for the client."));
          renderDetail(slug, true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
    var stop = document.getElementById("ad-promo-stop");
    if (stop) {
      stop.addEventListener("click", async function () {
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/promo", { percent: 0 });
          toast(L("Promotion arrêtée.", "Promotion stopped."));
          renderDetail(slug, true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
    var send = document.getElementById("ad-promo-send");
    if (send) {
      send.addEventListener("click", async function () {
        send.disabled = true;
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/promo/send");
          toast(L("Promotion annoncée au client par e-mail.", "Promotion announced to the client by email."));
          renderDetail(slug, true);
        } catch (err) {
          toast(err.message, true);
          send.disabled = false;
        }
      });
    }
  }

  // Une ligne par produit de la boutique : seul le prix et l'activation se
  // modifient ici ; référence Prodigi et options restent celles choisies
  // dans les menus (affichées seulement pour un ajout en mode avancé).
  function productRowHtml(p) {
    var cost = p.costCents || 0;
    return (
      '<tr data-product-id="' + esc(p.id) + '" data-cost="' + cost + '">' +
      "<td><strong>" + esc(p.label) + "</strong>" +
      (p.fromCatalogue ? "" : '<br /><span class="ad-hint">' + L("Réf. ", "Ref. ") + esc(p.sku) + (Object.keys(p.attributes || {}).length ? " " + esc(JSON.stringify(p.attributes)) : "") + "</span>") +
      "</td>" +
      '<td class="ad-cost-cell" id="ad-quote-' + esc(p.id) + '">' + (cost ? formatEuros(cost) : '<span class="ad-hint">' + L("à estimer", "to estimate") + "</span>") + "</td>" +
      '<td><input type="text" class="ad-input ad-input-price" data-field="price" value="' + eurosInput(p.priceCents) + '" inputmode="decimal" aria-label="' + L("Prix pour le client", "Client price") + '" /></td>' +
      '<td class="ad-margin-cell">' + (cost ? marginHtml(netMarginFor(p.priceCents, cost)) : "—") + "</td>" +
      '<td><input type="checkbox" data-field="active"' + (p.active ? " checked" : "") + ' aria-label="' + L("Proposé aux clients", "Offered to clients") + '" /></td>' +
      '<td class="ad-row-actions"><button type="button" class="ad-btn ad-btn-small" data-save-product>' + L("Enregistrer", "Save") + "</button>" +
      ' <button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-delete-product>' + L("Supprimer", "Delete") + "</button></td>" +
      "</tr>"
    );
  }

  function marginHtml(cents) {
    return '<strong class="' + (cents > 0 ? "ad-margin-ok" : "ad-order-error") + '">' + formatEuros(cents) + "</strong>";
  }

  // Frais de paiement retenus sur une vente (même règle que worker/src/fees.js),
  // pour que la marge affichée soit celle qui arrive vraiment chez le photographe.
  var shopFeeRule = null;
  function paymentFeeFor(cents) {
    var rule = shopFeeRule;
    if (!rule || cents <= 0 || (!rule.percent && !rule.fixedCents)) return 0;
    return Math.max(0, Math.min(Math.round(cents * rule.percent / 100) + rule.fixedCents, cents - 1));
  }
  function netMarginFor(priceCents, costCents) {
    return priceCents - costCents - paymentFeeFor(priceCents);
  }
  // Prix client qui laisse au moins `marginCents` net, frais de paiement
  // compris, arrondi aux 10 centimes supérieurs.
  function priceForMargin(costCents, marginCents) {
    var price = costCents + marginCents;
    while (netMarginFor(price, costCents) < marginCents) price += 1;
    return Math.ceil(price / 10) * 10;
  }

  function productsTableHtml(products) {
    if (!products.length) return '<p class="ad-hint" id="ad-shop-no-products">' + L("Aucun produit pour l'instant : ajoutez-en avec les menus ci-dessus, ou en un clic avec « Ajouter les formats suggérés ».",
      "No products yet: add some with the menus above, or in one click with “Add the suggested formats”.") + "</p>";
    var groups = {};
    var order = [];
    products.forEach(function (p) {
      if (!groups[p.category]) { groups[p.category] = []; order.push(p.category); }
      groups[p.category].push(p);
    });
    return (
      '<div class="ad-table-wrap"><table class="ad-table ad-shop-products" id="ad-shop-products"><thead><tr>' +
      "<th>" + L("Produit", "Product") + "</th><th>" + L("Coût labo", "Lab cost") + "</th><th>" + L("Prix client (€)", "Client price (€)") + "</th><th>" + L("Votre marge", "Your margin") + "</th><th>" + L("Actif", "Active") + "</th><th></th>" +
      "</tr></thead><tbody>" +
      order.map(function (category) {
        return '<tr class="ad-cat-row"><th colspan="6">' + esc(category) + "</th></tr>" + groups[category].map(productRowHtml).join("");
      }).join("") +
      "</tbody></table></div>"
    );
  }

  // Formulaire d'ajout en menus déroulants : catégorie → produit → format
  // → finition, coût réel demandé à Prodigi à chaque choix, marge saisie,
  // prix client calculé.
  function pickerHtml(catalogue, connected) {
    // Worker pas encore mis à jour (ancienne version sans catalogue) : on
    // le dit plutôt que d'afficher des menus vides.
    if (!catalogue || !catalogue.length) {
      return '<p class="ad-hint" id="ad-shop-picker">' + L("Les menus d'ajout apparaîtront dès que le serveur de la galerie (Worker) sera mis à jour.", "The add menus will appear once the gallery server (Worker) is updated.") + "</p>";
    }
    return (
      '<div class="ad-picker" id="ad-shop-picker">' +
      '<div class="ad-picker-grid">' +
      '<label class="ad-field"><span>' + L("Catégorie", "Category") + '</span><select id="ad-pick-category">' +
      catalogue.map(function (c) { return '<option value="' + esc(c.key) + '">' + esc(c.label) + "</option>"; }).join("") +
      "</select></label>" +
      '<label class="ad-field"><span>' + L("Produit", "Product") + '</span><select id="ad-pick-product"></select></label>' +
      '<label class="ad-field"><span>' + L("Format", "Size") + '</span><select id="ad-pick-size"></select></label>' +
      '<label class="ad-field" id="ad-pick-option-wrap"><span id="ad-pick-option-label">' + L("Finition", "Finish") + '</span><select id="ad-pick-option"></select></label>' +
      "</div>" +
      '<p class="ad-hint" id="ad-pick-description"></p>' +
      '<p class="ad-pick-cost" id="ad-pick-cost">' + (connected ? "—" : L("Enregistrez d'abord votre clé Prodigi (plus haut) pour voir le coût de chaque produit.", "Save your Prodigi key first (above) to see the cost of each product.")) + "</p>" +
      '<div class="ad-picker-price">' +
      '<label class="ad-field"><span>' + L("Votre marge (€)", "Your margin (€)") + '</span><input type="text" id="ad-pick-margin" inputmode="decimal" placeholder="' + L("Ex. 10", "e.g. 10") + '" /></label>' +
      '<div class="ad-pick-total"><span>' + L("Prix pour le client", "Client price") + '</span><strong id="ad-pick-price">—</strong></div>' +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-pick-add" disabled>' + L("Ajouter à ma boutique", "Add to my shop") + "</button>" +
      "</div></div>"
    );
  }

  function wirePicker(catalogue, connected, onAdded) {
    if (!catalogue || !catalogue.length) return;
    var $ = function (id) { return document.getElementById(id); };
    var pick = { costCents: null, shipCents: 0, seq: 0, fillSeq: 0, sizes: null };
    var findCategory = function () { return catalogue.find(function (c) { return c.key === $("ad-pick-category").value; }); };
    var findProduct = function () {
      var cat = findCategory();
      return cat && cat.products.find(function (p) { return p.key === $("ad-pick-product").value; });
    };
    var options = function (list) {
      return list.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.label) + "</option>"; }).join("");
    };

    function refreshPrice() {
      var margin = centsFromEuros($("ad-pick-margin").value);
      var ok = pick.costCents !== null && !isNaN(margin) && margin >= 0;
      $("ad-pick-price").textContent = ok ? formatEuros(priceForMargin(pick.costCents, margin)) : "—";
      $("ad-pick-add").disabled = !ok;
    }

    async function requote() {
      pick.costCents = null;
      refreshPrice();
      if (!connected || !$("ad-pick-size").value) return;
      var seq = ++pick.seq;
      var product = findProduct();
      $("ad-pick-cost").textContent = L("Demande du coût au laboratoire…", "Asking the lab for the cost…");
      try {
        var q = await api("POST", "/shop/quote-item", {
          product: product.key,
          size: $("ad-pick-size").value,
          option: product.option ? $("ad-pick-option").value : "",
          countryCode: $("ad-shop-country").value,
        });
        if (seq !== pick.seq || !$("ad-pick-cost")) return; // un autre choix a été fait entre-temps, ou l'onglet a été quitté
        if (!q.available) {
          $("ad-pick-cost").innerHTML = '<span class="ad-order-error">' + L("Indisponible chez le labo dans cette version : ", "Not available from the lab in this version: ") + esc(q.error || "") + "</span>";
          return;
        }
        pick.costCents = q.itemsCents;
        pick.shipCents = q.shippingCents;
        $("ad-pick-cost").innerHTML =
          L("Coût labo : <strong>", "Lab cost: <strong>") + formatEuros(q.itemsCents) + "</strong>" + L(" le produit", " per item") +
          ' <span class="ad-hint">(+ ' + formatEuros(q.shippingCents) + L(" de livraison pour une commande d'un article, couverte par vos frais de port)", " shipping for a one-item order, covered by your shipping fee)") + "</span>";
        if (!$("ad-pick-margin").value) $("ad-pick-margin").value = eurosInput(Math.max(500, Math.ceil(q.itemsCents / 100) * 100));
        refreshPrice();
      } catch (err) {
        if (seq === pick.seq && $("ad-pick-cost")) $("ad-pick-cost").innerHTML = '<span class="ad-order-error">' + esc(err.message) + "</span>";
      }
    }

    // Formats que Prodigi propose vraiment pour ce produit (et cette
    // livraison), demandés une fois par produit et par pays. null : on ne
    // sait pas (pas de clé, ancien Worker, panne) — tous les formats restent
    // affichés et le devis tranchera.
    var availability = {};
    function availabilityFor(product) {
      if (!connected) return Promise.resolve(null);
      var key = product.key + "|" + $("ad-shop-country").value;
      if (!availability[key]) {
        availability[key] = api("POST", "/shop/availability", { product: product.key, countryCode: $("ad-shop-country").value })
          .then(function (r) { return r && r.sizes ? r.sizes : null; })
          .catch(function () { delete availability[key]; return null; });
      }
      return availability[key];
    }

    // Options valides pour le format choisi (ex. couleurs de cadre
    // réellement fabriquées dans ce format).
    function fillOptions() {
      var product = findProduct();
      if (!product.option) return;
      var info = pick.sizes && pick.sizes[$("ad-pick-size").value];
      var allowed = info && info.allowed;
      var choices = product.option.choices.filter(function (c) {
        return !allowed || allowed.indexOf(String(c.value).toLowerCase()) !== -1;
      });
      if (!choices.length) choices = product.option.choices;
      var current = $("ad-pick-option").value;
      $("ad-pick-option").innerHTML = options(choices);
      if (choices.some(function (c) { return c.value === current; })) $("ad-pick-option").value = current;
    }

    async function fillSizesAndOptions() {
      var product = findProduct();
      var seq = ++pick.fillSeq;
      var previousSize = $("ad-pick-size").value;
      var all = product.sizes.map(function (s) { return { value: s.key, label: s.label }; });
      $("ad-pick-description").textContent = product.description || "";
      $("ad-pick-option-wrap").hidden = !product.option;
      if (product.option) {
        $("ad-pick-option-label").textContent = product.option.label;
        $("ad-pick-option").innerHTML = options(product.option.choices);
      }
      $("ad-pick-size").innerHTML = options(all);
      if (all.some(function (s) { return s.value === previousSize; })) $("ad-pick-size").value = previousSize;
      pick.sizes = null;
      if (connected) {
        pick.seq++; // annule un devis encore en route pour l'ancien choix
        pick.costCents = null;
        refreshPrice();
        $("ad-pick-cost").textContent = L("Vérification des formats proposés par le labo…", "Checking the sizes offered by the lab…");
      }
      var sizeSelect = $("ad-pick-size");
      var sizes = await availabilityFor(product);
      // Un autre produit a été choisi entre-temps, ou l'onglet a été quitté
      // (menus retirés de la page) : cette réponse ne sert plus.
      if (seq !== pick.fillSeq || !document.body.contains(sizeSelect)) return;
      pick.sizes = sizes;
      var chosen = $("ad-pick-size").value; // a pu changer pendant la vérification
      if (sizes) {
        var offered = all.filter(function (s) { return !sizes[s.value] || sizes[s.value].available; });
        $("ad-pick-size").innerHTML = options(offered);
        if (!offered.length) {
          $("ad-pick-cost").innerHTML = '<span class="ad-order-error">' + L("Le labo ne propose aucun format de ce produit pour une livraison dans ce pays.", "The lab offers no size of this product for delivery to this country.") + "</span>";
          return;
        }
      }
      if (Array.prototype.some.call($("ad-pick-size").options, function (o) { return o.value === chosen; })) {
        $("ad-pick-size").value = chosen;
      }
      fillOptions();
      requote();
    }

    function fillProducts() {
      var cat = findCategory();
      $("ad-pick-product").innerHTML = options(cat.products.map(function (p) { return { value: p.key, label: p.label }; }));
      fillSizesAndOptions();
    }

    $("ad-pick-category").addEventListener("change", fillProducts);
    $("ad-pick-product").addEventListener("change", fillSizesAndOptions);
    $("ad-pick-size").addEventListener("change", function () { fillOptions(); requote(); });
    $("ad-pick-option").addEventListener("change", requote);
    $("ad-shop-country").addEventListener("change", fillSizesAndOptions);
    $("ad-pick-margin").addEventListener("input", refreshPrice);
    $("ad-pick-add").addEventListener("click", async function () {
      var product = findProduct();
      var margin = centsFromEuros($("ad-pick-margin").value);
      this.disabled = true;
      try {
        await api("POST", "/shop/products", {
          product: product.key,
          size: $("ad-pick-size").value,
          option: product.option ? $("ad-pick-option").value : "",
          priceCents: priceForMargin(pick.costCents, margin),
          costCents: pick.costCents,
          shipCostCents: pick.shipCents,
        });
        toast(L("Produit ajouté à votre boutique.", "Product added to your shop."));
        onAdded();
      } catch (err) {
        toast(err.message, true);
        this.disabled = false;
      }
    });
    fillProducts();
  }

  async function renderShop(skipHash) {
    if (!skipHash && location.hash !== "#/boutique") history.pushState(null, "", "#/boutique");
    setActiveTab("shop");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";

    var data, ordersData;
    try {
      data = await api("GET", "/shop");
      ordersData = await api("GET", "/print-orders");
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }
    var s = data.settings;
    shopFeeRule = s.paymentFee || null;
    var activeCount = data.products.filter(function (p) { return p.active; }).length;
    var check = function (ok, text) { return '<li class="' + (ok ? "ad-step-ok" : "ad-step-todo") + '">' + (ok ? "✓ " : "○ ") + text + "</li>"; };
    var countryOptions = Object.keys(data.countries).map(function (code) {
      return '<option value="' + code + '"' + (code === "BE" ? " selected" : "") + ">" + esc(data.countries[code]) + "</option>";
    }).join("");

    data.products.forEach(function (p) { if (!p.category) p.category = L("Mes produits", "My products"); });
    var maxShip = data.products.reduce(function (m, p) { return Math.max(m, p.shipCostCents || 0); }, 0);

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Boutique de tirages", "Print shop") + "</h2>" +
      '<p class="ad-hint">' + L("Vos clients commandent tirages, toiles et cadres directement depuis leur galerie. Le paiement arrive sur votre compte Stripe, la commande part automatiquement chez <strong>Prodigi</strong>, qui imprime et expédie. Prodigi vous facture son prix ; la différence avec votre prix de vente est votre marge.",
        "Your clients order prints, canvases and frames right from their gallery. The payment goes to your Stripe account, the order goes automatically to <strong>Prodigi</strong>, which prints and ships. Prodigi bills you its price; the difference with your selling price is your margin.") + "</p>" +
      "</div></header>" +

      '<section><div class="ad-section-header"><h3>' + L("Avant d'ouvrir la boutique", "Before opening the shop") + "</h3></div>" +
      '<ul class="ad-shop-steps" id="ad-shop-steps">' +
      check(s.connected, L("Clé d'API Prodigi enregistrée", "Prodigi API key saved") + (s.connected ? " (" + esc(s.keyHint) + ", " + (s.environment === "live" ? "production" : L("mode test", "test mode")) + ")" : "")) +
      check(s.stripeReady, L("Paiement en ligne Stripe actif — ", "Stripe online payment active — ") + '<button type="button" class="ad-link-btn" id="ad-goto-billing">' + L("onglet Facturation", "Billing tab") + "</button>") +
      check(activeCount > 0, L("Au moins un format proposé (" + activeCount + " actif" + (activeCount > 1 ? "s" : "") + ")", "At least one format offered (" + activeCount + " active)",
        "Minstens één formaat aangeboden (" + activeCount + " actief)")) +
      check(false, L("Puis, sur chaque galerie : « Proposer des tirages sur cette galerie »", "Then, on each gallery: “Offer prints on this gallery”")) +
      "</ul></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Compte Prodigi", "Prodigi account") + "</h3></div>" +
      '<ol class="ad-owner-steps">' +
      "<li>" + L("Créez un compte gratuit sur ", "Create a free account on ") + '<a href="https://dashboard.prodigi.com/register" target="_blank" rel="noopener">dashboard.prodigi.com</a>.</li>' +
      "<li>" + L("Commencez en <strong>mode test</strong> avec la clé <em>Sandbox</em> : elle figure dans l'e-mail de bienvenue de Prodigi, ou sur le tableau de bord de test ",
        "Start in <strong>test mode</strong> with the <em>Sandbox</em> key: it's in Prodigi's welcome email, or on the test dashboard ") +
      '<a href="https://sandbox-beta-dashboard.pwinty.com" target="_blank" rel="noopener">sandbox-beta-dashboard.pwinty.com</a>' +
      L(" (mêmes identifiants) → Settings → Integrations → API. Rien n'est imprimé ni facturé.", " (same credentials) → Settings → Integrations → API. Nothing is printed or billed.") + "</li>" +
      "<li>" + L("Attention : la clé affichée sur dashboard.prodigi.com est la clé <em>Live</em>, refusée en mode test. Quand tout est prêt, ajoutez un moyen de paiement chez Prodigi, collez cette clé Live et passez en production.",
        "Careful: the key shown on dashboard.prodigi.com is the <em>Live</em> key, refused in test mode. When everything is ready, add a payment method at Prodigi, paste that Live key and switch to production.") + "</li>" +
      "</ol>" +
      '<form id="ad-shop-settings">' +
      '<label class="ad-field"><span>' + L("Clé d'API Prodigi", "Prodigi API key") + "</span>" +
      '<input type="password" name="apiKey" autocomplete="off" placeholder="' +
      (s.connected ? L("Clé enregistrée (" + esc(s.keyHint) + ") — laissez vide pour la garder", "Key saved (" + esc(s.keyHint) + ") — leave empty to keep it",
        "Sleutel opgeslagen (" + esc(s.keyHint) + ") — laat leeg om hem te behouden") : L("Collez votre clé d'API Prodigi", "Paste your Prodigi API key")) + '" /></label>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Environnement", "Environment") + '</span><select name="environment">' +
      '<option value="sandbox"' + (s.environment !== "live" ? " selected" : "") + ">" + L("Test (sandbox) — rien n'est imprimé", "Test (sandbox) — nothing is printed") + "</option>" +
      '<option value="live"' + (s.environment === "live" ? " selected" : "") + ">" + L("Production — commandes réelles", "Production — real orders") + "</option>" +
      "</select></label>" +
      '<label class="ad-field"><span>' + L("Frais de port facturés au client — Europe (€)", "Shipping charged to the client — Europe (€)") + "</span>" +
      '<input type="text" name="shipping" inputmode="decimal" value="' + eurosInput(s.shippingCents) + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>' + L("Frais de port hors d'Europe (€) <em>(laisser vide pour ne livrer qu'en Europe)</em>", "Shipping outside Europe (€) <em>(leave empty to ship within Europe only)</em>") + "</span>" +
      '<input type="text" name="shippingWorld" inputmode="decimal" placeholder="' + L("ex. 14,90", "e.g. 14.90") + '" value="' +
      (s.shippingWorldCents === null || s.shippingWorldCents === undefined ? "" : eurosInput(s.shippingWorldCents)) + '" /></label>' +
      '<p class="ad-hint">' + L("États-Unis, Canada, Australie, Nouvelle-Zélande, Japon, Singapour, Hong Kong, Corée du Sud, Émirats : Prodigi imprime sur place ou au plus près. Comparez le coût de livraison en choisissant un de ces pays ci-dessous avant de fixer ce forfait.",
        "United States, Canada, Australia, New Zealand, Japan, Singapore, Hong Kong, South Korea, UAE: Prodigi prints locally or as close as possible. Check the shipping cost by choosing one of these countries below before setting this rate.") + "</p>" +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-shop-settings-save">' + L("Enregistrer", "Save") + "</button>" +
      (s.connected ? ' <button type="button" class="ad-btn" id="ad-shop-clear-key">' + L("Retirer la clé", "Remove the key") + "</button>" : "") +
      "</form></section>" +

      '<section><div class="ad-section-header"><h3>' + L("Ajouter un produit", "Add a product") + "</h3>" +
      '<button type="button" class="ad-btn" id="ad-shop-suggested">' + L("Ajouter les formats suggérés", "Add the suggested formats") + "</button></div>" +
      '<p class="ad-hint">' + L("Choisissez dans les menus : le coût réel chez Prodigi s'affiche aussitôt, vous indiquez votre marge, le prix client se calcule tout seul. Le labo recadre la photo au format choisi.",
        "Choose from the menus: Prodigi's real cost shows right away, you enter your margin, the client price is worked out for you. The lab crops the photo to the chosen size.") + "</p>" +
      '<div class="ad-shop-quote-bar"><label>' + L("Coûts calculés pour une livraison en ", "Costs calculated for delivery to ") + '<select id="ad-shop-country">' + countryOptions + "</select></label></div>" +
      pickerHtml(data.catalogue, s.connected) +
      "</section>" +

      '<section><div class="ad-section-header"><h3>' + L("Mes produits", "My products") + "</h3>" +
      '<button type="button" class="ad-btn" id="ad-shop-quote"' + (s.connected && data.products.length ? "" : " disabled") + ">" + L("Mettre à jour les coûts labo", "Update lab costs") + "</button></div>" +
      '<p class="ad-hint">' + L("Prix TTC payé par le client. Votre marge = prix client − coût du produit chez le labo", "Price paid by the client, VAT included. Your margin = client price − the lab's product cost") +
      (s.paymentFee && s.paymentFee.label !== "aucun" ? L(" − frais de paiement (", " − payment fees (") + esc(feeText(s.paymentFee.label)) + L(", comptés comme si le produit était commandé seul)", ", counted as if the product were ordered alone)") : "") +
      L(" ; la livraison est couverte à part par vos frais de port (", "; shipping is covered separately by your shipping fee (") + formatEuros(s.shippingCents) + L(" par commande).", " per order).") +
      (maxShip ? L(" Dernier devis : le labo facture jusqu'à ", " Latest quote: the lab charges up to ") + formatEuros(maxShip) + L(" de livraison pour un article.", " shipping for one item.") : "") + "</p>" +
      productsTableHtml(data.products) +
      '<details class="ad-advanced"><summary>' + L("Mode avancé : ajouter une référence Prodigi hors catalogue", "Advanced: add a Prodigi reference outside the catalogue") + "</summary>" +
      '<p class="ad-hint">' + L("Pour un produit absent des menus : sa référence (SKU) et ses options sont celles du ", "For a product missing from the menus: its reference (SKU) and options are those of the ") +
      '<a href="https://www.prodigi.com/products/" target="_blank" rel="noopener">' + L("catalogue Prodigi", "Prodigi catalogue") + "</a>.</p>" +
      '<div class="ad-advanced-grid" id="ad-shop-new">' +
      '<label class="ad-field"><span>' + L("Libellé", "Label") + '</span><input type="text" class="ad-input" data-field="label" placeholder="' + L("Ex. Tirage 13 × 18 cm", "e.g. 5 × 7 in print") + '" maxlength="100" /></label>' +
      '<label class="ad-field"><span>' + L("Référence (SKU)", "Reference (SKU)") + '</span><input type="text" class="ad-input ad-input-mono" data-field="sku" placeholder="GLOBAL-PHO-5x7" maxlength="80" /></label>' +
      '<label class="ad-field"><span>Options (JSON)</span><input type="text" class="ad-input ad-input-mono" data-field="attributes" placeholder="{}" /></label>' +
      '<label class="ad-field"><span>' + L("Prix client (€)", "Client price (€)") + '</span><input type="text" class="ad-input ad-input-price" data-field="price" placeholder="9.00" inputmode="decimal" /></label>' +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-shop-add">' + L("Ajouter", "Add") + "</button>" +
      "</div></details>" +
      "</section>" +

      '<section><div class="ad-section-header"><h3>' + L("Commandes", "Orders") + "</h3></div>" +
      printOrdersTableHtml(ordersData.orders, true) +
      "</section>";

    document.getElementById("ad-goto-billing").addEventListener("click", function () { renderBilling(); });

    document.getElementById("ad-shop-settings").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var shipping = centsFromEuros(form.shipping.value);
      if (isNaN(shipping) || shipping < 0) return toast(L("Frais de port invalides.", "Invalid shipping fee."), true);
      var shippingWorld = form.shippingWorld.value.trim() ? centsFromEuros(form.shippingWorld.value) : null;
      if (shippingWorld !== null && (isNaN(shippingWorld) || shippingWorld < 0)) return toast(L("Frais de port hors Europe invalides.", "Invalid shipping fee outside Europe."), true);
      try {
        await api("POST", "/shop/settings", {
          apiKey: form.apiKey.value.trim(),
          environment: form.environment.value,
          shippingCents: shipping,
          shippingWorldCents: shippingWorld,
        });
        toast(L("Réglages de la boutique enregistrés.", "Shop settings saved."));
        renderShop(true);
      } catch (err) {
        toast(err.message, true);
      }
    });

    var clearKey = document.getElementById("ad-shop-clear-key");
    if (clearKey) {
      clearKey.addEventListener("click", function () {
        confirmAction(L("Retirer la clé Prodigi ? La boutique sera fermée sur toutes vos galeries tant qu'aucune clé n'est enregistrée.", "Remove the Prodigi key? The shop will be closed on all your galleries until a key is saved."), async function () {
          try {
            await api("POST", "/shop/settings", { clearKey: true, environment: s.environment, shippingCents: s.shippingCents });
            toast(L("Clé Prodigi retirée.", "Prodigi key removed."));
            renderShop(true);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    }

    document.getElementById("ad-shop-suggested").addEventListener("click", async function () {
      try {
        var result = await api("POST", "/shop/products/suggested");
        toast(result.added ? result.added + L(" format(s) ajouté(s) — vérifiez les prix.", " format(s) added — check the prices.") : L("Tous les formats suggérés sont déjà là.", "All the suggested formats are already there."));
        renderShop(true);
      } catch (err) {
        toast(err.message, true);
      }
    });

    wirePicker(data.catalogue, s.connected, function () { renderShop(true); });

    document.getElementById("ad-shop-add").addEventListener("click", async function () {
      var row = document.getElementById("ad-shop-new");
      var get = function (f) { return row.querySelector('[data-field="' + f + '"]').value.trim(); };
      try {
        var attributes;
        try {
          attributes = JSON.parse(get("attributes") || "{}");
        } catch (e) {
          throw new Error(L("Options : JSON invalide (ex. {\"finish\": \"lustre\"})", "Options: invalid JSON (e.g. {\"finish\": \"lustre\"})"));
        }
        var price = centsFromEuros(get("price"));
        if (isNaN(price)) throw new Error(L("Prix invalide.", "Invalid price."));
        await api("POST", "/shop/products", { label: get("label"), sku: get("sku"), attributes: attributes, priceCents: price });
        toast(L("Produit ajouté.", "Product added."));
        renderShop(true);
      } catch (err) {
        toast(err.message, true);
      }
    });

    var productsTable = document.getElementById("ad-shop-products");
    if (productsTable) {
      productsTable.addEventListener("input", function (event) {
        var row = event.target.closest("tr[data-product-id]");
        if (!row || event.target.getAttribute("data-field") !== "price") return;
        var cost = Number(row.getAttribute("data-cost")) || 0;
        var price = centsFromEuros(event.target.value);
        if (cost && !isNaN(price)) row.querySelector(".ad-margin-cell").innerHTML = marginHtml(netMarginFor(price, cost));
      });
      productsTable.addEventListener("click", async function (event) {
        var row = event.target.closest("tr[data-product-id]");
        if (!row) return;
        var id = row.getAttribute("data-product-id");
        if (event.target.closest("[data-save-product]")) {
          var price = centsFromEuros(row.querySelector('[data-field="price"]').value);
          if (isNaN(price)) return toast(L("Prix invalide.", "Invalid price."), true);
          try {
            await api("PUT", "/shop/products/" + encodeURIComponent(id), {
              priceCents: price,
              active: row.querySelector('[data-field="active"]').checked,
            });
            toast(L("Produit enregistré.", "Product saved."));
            renderShop(true);
          } catch (err) {
            toast(err.message, true);
          }
        }
        if (event.target.closest("[data-delete-product]")) {
          confirmAction(L("Retirer ce produit de votre boutique ? Les commandes déjà passées ne changent pas.", "Remove this product from your shop? Orders already placed don't change."), async function () {
            try {
              await api("DELETE", "/shop/products/" + encodeURIComponent(id));
              toast(L("Produit retiré.", "Product removed."));
              renderShop(true);
            } catch (err) {
              toast(err.message, true);
            }
          });
        }
      });
    }

    document.getElementById("ad-shop-quote").addEventListener("click", async function () {
      var btn = this;
      btn.disabled = true;
      btn.textContent = L("Mise à jour…", "Updating…");
      try {
        var result = await api("POST", "/shop/quote", { countryCode: document.getElementById("ad-shop-country").value });
        result.quotes.forEach(function (q) {
          var cell = document.getElementById("ad-quote-" + q.productId);
          if (!cell) return;
          var row = cell.closest("tr");
          if (q.error) {
            cell.innerHTML = '<span class="ad-order-error">' + esc(q.error) + "</span>";
            row.querySelector(".ad-margin-cell").textContent = "—";
          } else {
            row.setAttribute("data-cost", q.itemsCents);
            cell.innerHTML = formatEuros(q.itemsCents) + '<br /><span class="ad-hint">+ ' + formatEuros(q.shippingCents) + L(" livraison", " shipping") + "</span>";
            row.querySelector(".ad-margin-cell").innerHTML = marginHtml(q.marginCents);
          }
        });
        toast(L("Coûts labo mis à jour.", "Lab costs updated."));
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = L("Mettre à jour les coûts labo", "Update lab costs");
      }
    });

    wireOrderResubmit(function () { renderShop(true); });
  }

  /* ---------- Vue : vérifier une photo suspecte ---------- */
  // Compare une image retrouvée ailleurs (réseaux sociaux, un site…) aux
  // empreintes invisibles de toutes les galeries du compte, sans savoir à
  // l'avance de laquelle elle pourrait venir. Même moteur que detect.mjs en
  // ligne de commande (POST /local/detect), simplement accessible d'un clic.

  function detectResultHtml(data) {
    if (data.status === "match") {
      return (
        '<div class="ad-detect-result ad-detect-match">' +
        '<p class="ad-detect-badge ad-detect-badge-ok">' + L("✓ Origine identifiée", "✓ Source identified") + "</p>" +
        "<h3>" + esc(data.gallery.title) + "</h3>" +
        (data.gallery.clientName ? "<p>" + esc(data.gallery.clientName) + "</p>" : "") +
        '<p class="ad-hint">' + L("Photo n° ", "Photo no. ") + (data.photo.position + 1) +
        L(" · fiabilité : signal/bruit ", " · reliability: signal/noise ") + data.snr.toFixed(2) + ", " + data.matchingBits + L("/32 bits concordants", "/32 matching bits") + "</p>" +
        "</div>"
      );
    }
    if (data.status === "no-match") {
      return (
        '<div class="ad-detect-result">' +
        '<p class="ad-detect-badge">' + L("Aucune correspondance fiable", "No reliable match") + "</p>" +
        '<p class="ad-hint">' + L("Cette image ne semble pas venir de vos galeries, ou a été trop dégradée pour l'affirmer avec certitude ",
          "This image doesn't seem to come from your galleries, or is too degraded to say for sure ") +
        L("(signal/bruit ", "(signal/noise ") + data.snr.toFixed(2) + ", " + data.matchingBits + L("/32 bits — seuils : ", "/32 bits — thresholds: ") +
        data.thresholds.snr + L(" et ", " and ") + data.thresholds.bits + "/32).</p>" +
        "</div>"
      );
    }
    if (data.status === "too-small") {
      return (
        '<div class="ad-detect-result"><p class="ad-detect-badge">' + L("Image trop petite", "Image too small") + "</p>" +
        '<p class="ad-hint">' + L("Elle ne peut pas porter une empreinte lisible.", "It can't carry a readable fingerprint.") + "</p></div>"
      );
    }
    if (data.status === "no-prints") {
      return '<div class="ad-detect-result"><p class="ad-hint">' + L("Aucune de vos photos n’a encore d’empreinte enregistrée.", "None of your photos has a recorded fingerprint yet.") + "</p></div>";
    }
    return '<div class="ad-detect-result"><p class="ad-hint">' + L("Résultat inattendu.", "Unexpected result.") + "</p></div>";
  }

  function renderDetect(skipHash) {
    if (!skipHash && location.hash !== "#/detect") history.pushState(null, "", "#/detect");
    el.view.innerHTML =
      '<button type="button" class="ad-back" id="ad-detect-back">' + L("&larr; Toutes les galeries", "&larr; All galleries") + "</button>" +
      '<header class="ad-detail-header"><div><h2>' + L("Vérifier une photo", "Check a photo") + "</h2>" +
      '<p class="ad-hint">' + L("Une image retrouvée ailleurs (réseaux sociaux, un site…) vous semble provenir de l’une de vos galeries ? Déposez-la ici : elle est comparée aux empreintes invisibles de toutes vos photos, sans jamais quitter votre ordinateur.",
        "Found an image elsewhere (social media, a website…) that looks like it came from one of your galleries? Drop it here: it's compared with the invisible fingerprints of all your photos, without ever leaving your computer.") + "</p></div></header>" +
      '<section class="ad-dropzone" id="ad-detect-dropzone">' +
      "<p>" + L("<strong>Glissez une photo ici</strong>, ou", "<strong>Drag a photo here</strong>, or") + "</p>" +
      '<label class="ad-btn ad-btn-primary">' + L("Choisir un fichier", "Choose a file") + '<input type="file" id="ad-detect-file-input" accept="image/*" hidden /></label>' +
      "</section>" +
      '<div id="ad-detect-result"></div>';

    document.getElementById("ad-detect-back").addEventListener("click", function () {
      renderList();
    });

    var resultBox = document.getElementById("ad-detect-result");
    var dropzone = document.getElementById("ad-detect-dropzone");

    async function analyze(file) {
      resultBox.innerHTML = '<p class="ad-loading">' + L("Analyse en cours…", "Analysing…") + "</p>";
      var form = new FormData();
      form.append("file", file, file.name);
      try {
        var response = await fetch("/local/detect", { method: "POST", body: form });
        var data = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(serverText(data.error) || L("Échec de l'analyse", "Analysis failed"));
        resultBox.innerHTML = detectResultHtml(data);
      } catch (err) {
        resultBox.innerHTML = '<div class="ad-error-panel"><h2>' + L("Analyse impossible", "Analysis not possible") + "</h2><p>" + esc(err.message) + "</p></div>";
      }
    }

    document.getElementById("ad-detect-file-input").addEventListener("change", function (event) {
      var file = event.target.files[0];
      event.target.value = "";
      if (file) analyze(file);
    });

    dropzone.addEventListener("dragover", function (event) {
      event.preventDefault();
      dropzone.classList.add("ad-dropzone-active");
    });
    dropzone.addEventListener("dragleave", function () {
      dropzone.classList.remove("ad-dropzone-active");
    });
    dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      dropzone.classList.remove("ad-dropzone-active");
      var file = event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) analyze(file);
    });
  }

  /* ---------- Vue : détail d'une galerie ---------- */

  // La vignette est reconstituée à partir des tuiles de niveau « aperçu »
  // (une grille 2×2 par défaut) — les mêmes tuiles que charge la galerie
  // cliente, lues ici via le serveur d'administration plutôt qu'une session
  // client. Pas de fichier « miniature » à part : une seule source de vérité.
  function isSelected(photo) {
    return Number(photo.selected) === 1;
  }

  function hasComment(photo) {
    return Boolean(photo.comment && photo.comment.trim());
  }

  var TAG_LABELS = { green: "Validée", yellow: "À retoucher", red: "À écarter" };
  var TAG_LABELS_EN = { green: "Approved", yellow: "To retouch", red: "Set aside" };
  function tagLabel(tag) {
    return LANG === "fr" ? TAG_LABELS[tag] || "" : T(TAG_LABELS_EN[tag] || "", TAG_LABELS[tag]) || "";
  }

  function marksOf(photo) {
    return Array.isArray(photo.marks) ? photo.marks : [];
  }

  function hasClientNotes(photo) {
    return isSelected(photo) || hasComment(photo) || Boolean(photo.tag) || marksOf(photo).length > 0;
  }

  // Légende des codes couleur posés par le client sur cette galerie —
  // seulement s'il en a posé au moins un.
  function tagLegendHtml(photos) {
    var counts = { green: 0, yellow: 0, red: 0 };
    photos.forEach(function (p) {
      if (counts.hasOwnProperty(p.tag)) counts[p.tag]++;
    });
    if (!counts.green && !counts.yellow && !counts.red) return "";
    return (
      '<p class="ad-tag-legend" id="ad-tag-legend">' +
      ["green", "yellow", "red"].map(function (tag) {
        return '<span class="ad-tag-legend-' + tag + '">' + counts[tag] + " " + tagLabel(tag).toLowerCase() + (LANG === "fr" && counts[tag] > 1 && tag !== "yellow" && tag !== "red" ? "s" : "") + "</span>";
      }).join("") +
      "</p>"
    );
  }

  // Photo en grand (tuiles plein écran, lues via le serveur d'administration)
  // avec les repères du client posés par-dessus et leurs notes numérotées.
  function openPhotoModal(photo) {
    var modal = document.getElementById("ad-photo-modal");
    var body = document.getElementById("ad-photo-modal-body");
    var cells = "";
    for (var row = 0; row < photo.rows; row++) {
      for (var col = 0; col < photo.cols; col++) {
        cells += '<img src="/local/tiles/' + esc(photo.id) + "/1/" + col + "/" + row + '" alt="" />';
      }
    }
    var marks = marksOf(photo);
    var pins = marks.map(function (m, i) {
      return '<span class="ad-pin" style="left:' + (Number(m.x) * 100).toFixed(2) + "%;top:" + (Number(m.y) * 100).toFixed(2) + '%" title="' + esc(m.note || "") + '"><span>' + (i + 1) + "</span></span>";
    }).join("");
    document.getElementById("ad-photo-modal-title").textContent = L("Photo n° ", "Photo no. ") + (photo.position + 1);
    body.innerHTML =
      '<div class="ad-photo-meta">' +
      (isSelected(photo) ? '<span class="ad-badge ad-badge-selected">' + L("♥ Sélectionnée", "♥ Selected") + "</span>" : "") +
      (photo.tag ? '<span class="ad-badge ad-badge-tag-' + photo.tag + '">' + tagLabel(photo.tag) + "</span>" : "") +
      "<span>" + photo.width + " × " + photo.height + "</span>" +
      "</div>" +
      '<div class="ad-photo-large" style="aspect-ratio:' + photo.width + "/" + photo.height +
      ";grid-template-columns:repeat(" + photo.cols + ",1fr);grid-template-rows:repeat(" + photo.rows + ',1fr)">' +
      cells + '<div class="ad-photo-large-pins">' + pins + "</div></div>" +
      (hasComment(photo) ? "<p><strong>" + L("Remarque :", "Note:") + "</strong> " + L("« " + esc(photo.comment.trim()) + " »", "“" + esc(photo.comment.trim()) + "”") + "</p>" : "") +
      (marks.length
        ? '<ol class="ad-photo-notes" id="ad-photo-notes">' +
          marks.map(function (m) { return "<li>" + (m.note ? esc(m.note) : "<em>" + L("Sans note", "No note") + "</em>") + "</li>"; }).join("") +
          "</ol>"
        : '<p class="ad-hint">' + L("Aucun repère posé par le client sur cette photo.", "The client placed no markers on this photo.") + "</p>");
    openModal("ad-photo-modal");
  }

  // Noms de fichiers sans extension : Lightroom retrouve ainsi aussi bien le
  // JPEG envoyé que le RAW du même nom. Un nom par photo, sans doublon.
  function lightroomNames(photos) {
    var seen = {};
    var names = [];
    photos.forEach(function (p) {
      var name = String(p.source_name || "").replace(/\.[A-Za-z0-9]{2,5}$/, "").trim();
      if (name && !seen[name]) { seen[name] = true; names.push(name); }
    });
    return names;
  }

  function photoThumb(photo) {
    var cols = state.config.previewCols || 2;
    var rows = state.config.previewRows || 2;
    var cells = "";
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < cols; col++) {
        cells += '<img loading="lazy" src="/local/tiles/' + esc(photo.id) + "/0/" + col + "/" + row + '" alt="" />';
      }
    }
    var selected = isSelected(photo);
    var commented = hasComment(photo);
    var markCount = marksOf(photo).length;
    var presentation = state.current && state.current.gallery && state.current.gallery.presentation;
    var isCover = Boolean(presentation && presentation.coverPhotoId === photo.id);
    return (
      '<div class="ad-photo' + (selected ? " ad-photo-selected" : "") + '" data-photo-id="' + esc(photo.id) + '">' +
      '<div class="ad-photo-frame" title="' + esc(photo.source_name ? photo.source_name + L(" — voir en grand", " — view large") : L("Voir en grand", "View large")) + '" style="aspect-ratio:' + photo.width + "/" + photo.height +
      ";grid-template-columns:repeat(" + cols + ",1fr);grid-template-rows:repeat(" + rows + ',1fr)">' +
      cells +
      '<span class="ad-photo-dims">' + L("n° ", "no. ") + (photo.position + 1) + " · " + photo.width + "×" + photo.height + "</span>" +
      (selected ? '<span class="ad-photo-heart" title="' + L("Sélectionnée par le client", "Selected by the client") + '">♥</span>' : "") +
      (commented ? '<span class="ad-photo-comment" title="' + esc(photo.comment) + '">💬</span>' : "") +
      (photo.tag && tagLabel(photo.tag)
        ? '<span class="ad-photo-tag ad-photo-tag-' + photo.tag + '" title="' + tagLabel(photo.tag) + '"></span>'
        : "") +
      (markCount ? '<span class="ad-photo-marks" title="' + L(markCount + " repère" + (markCount > 1 ? "s" : "") + " annoté(s)", markCount + " annotated marker" + (markCount === 1 ? "" : "s"),
        markCount + (markCount === 1 ? " markering met aantekening" : " markeringen met aantekening")) + '">📍 ' + markCount + "</span>" : "") +
      "</div>" +
      '<button type="button" class="ad-photo-cover' + (isCover ? " ad-photo-cover-on" : "") + '" title="' + (isCover ? L("Photo de couverture", "Cover photo") : L("Choisir comme photo de couverture", "Use as cover photo")) + '" aria-label="' + (isCover ? L("Photo de couverture", "Cover photo") : L("Choisir comme photo de couverture", "Use as cover photo")) + '" aria-pressed="' + isCover + '">★</button>' +
      '<button type="button" class="ad-photo-remove" title="' + L("Supprimer cette photo", "Delete this photo") + '" aria-label="' + L("Supprimer cette photo", "Delete this photo") + '">&times;</button>' +
      "</div>"
    );
  }

  // Pour les évènements « view », « select », « deselect » et « comment », le
  // détail consigné est l'identifiant technique de la photo — on l'affiche
  // plutôt sous la forme lisible « Photo n° X » quand on peut la retrouver.
  var PHOTO_ID_EVENTS = new Set(["view", "select", "deselect", "comment", "tag", "mark"]);

  // Pour « capture_suspected », « print » et « devtools », le détail est la
  // raison technique du déclenchement, et la photo (si une était ouverte)
  // est référencée séparément par photo_id.
  var CAPTURE_EVENTS = new Set(["capture_suspected", "print", "devtools"]);
  var CAPTURE_REASON_LABELS = {
    "impr-ecran": "Touche Impr. écran",
    "capture-macos": "Raccourci de capture (macOS)",
    "enregistrer": "Tentative d'enregistrement",
    "perte-focus": "Changement de fenêtre",
    "onglet-masque": "Onglet mis en arrière-plan",
    "absence-breve": "Raccourci de capture (Cmd/Win + Maj)",
  };
  // Ces raisons précises sont celles qui déclenchent une alerte par e-mail
  // au photographe (voir worker/src/viewer.js) : on le signale ici.
  var EMAIL_ALERT_REASONS = new Set(["impr-ecran", "capture-macos", "absence-breve"]);
  var CAPTURE_REASON_LABELS_EN = {
    "impr-ecran": "Print Screen key", "capture-macos": "Screenshot shortcut (macOS)", "enregistrer": "Save attempt",
    "perte-focus": "Window switch", "onglet-masque": "Tab moved to the background", "absence-breve": "Screenshot shortcut (Cmd/Win + Shift)",
  };

  function logRow(entry, photosById) {
    var label = EVENT_LABELS[entry.event] || entry.event;
    if (entry.event === "capture_suspected" && EMAIL_ALERT_REASONS.has(entry.detail)) {
      label = "🔔 " + label + L(" (e-mail envoyé)", " (email sent)");
    }
    var cls = /failed|expired|capture/.test(entry.event) ? "ad-log-warn" : "";
    var detail = entry.detail || "";
    if (PHOTO_ID_EVENTS.has(entry.event) && photosById[detail]) {
      detail = L("Photo n° ", "Photo no. ") + (photosById[detail].position + 1);
    } else if (CAPTURE_EVENTS.has(entry.event)) {
      detail = (LANG === "fr" ? CAPTURE_REASON_LABELS[detail] : CAPTURE_REASON_LABELS_EN[detail] ? T(CAPTURE_REASON_LABELS_EN[detail], CAPTURE_REASON_LABELS[detail]) : "") || detail;
      if (entry.photo_id && photosById[entry.photo_id]) {
        detail += (detail ? " — " : "") + L("Photo n° ", "Photo no. ") + (photosById[entry.photo_id].position + 1);
      }
    }
    return (
      '<tr class="' + cls + '">' +
      "<td>" + esc(formatDateTime(entry.ts)) + "</td>" +
      "<td>" + esc(label) + "</td>" +
      "<td>" + esc(detail) + "</td>" +
      "</tr>"
    );
  }

  function backgroundSwatchesHtml(gallery) {
    var activeColor = gallery.login_background_type === "color" ? (gallery.login_background_color || "") : null;
    return BACKGROUND_PRESETS.map(function (preset) {
      var active = activeColor !== null && activeColor === preset.color;
      var style = preset.color ? "background:" + preset.color + ";" : "background:linear-gradient(135deg,#f7f2ec,#efe6db);";
      return (
        '<button type="button" class="ad-bg-swatch' + (active ? " ad-bg-swatch-active" : "") + '" ' +
        'data-color="' + esc(preset.color) + '" title="' + esc(preset.label) + '" style="' + style + '">' +
        '<span class="ad-bg-swatch-label">' + esc(preset.label) + "</span>" +
        "</button>"
      );
    }).join("");
  }

  function formatEuros(cents) {
    var amount = ((cents || 0) / 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return LANG === "en" ? "€" + amount : LANG === "nl" ? "€ " + amount : amount + " €";
  }

  function dueWhatText(extraCount, optionsCount) {
    var parts = [];
    if (extraCount > 0) parts.push(extraCount + (extraCount === 1 ? " photo" : " photos"));
    if (optionsCount > 0) parts.push(optionsCount + " option" + (optionsCount > 1 ? "s" : ""));
    return parts.join(" + ");
  }

  function quotaSummaryHtml(gallery, payments) {
    var html = "";
    var due = gallery.due_extra_count || 0;
    if (gallery.included_photos === null || gallery.included_photos === undefined) {
      html += '<p class="ad-hint">' + L("Aucun forfait défini pour l'instant — les coups de cœur du client ne déclenchent aucun supplément.", "No package set yet — the client's favourites don't trigger any extras.") + "</p>";
    } else {
      var selected = gallery.selected_count || 0;
      var included = gallery.included_photos;
      var paid = gallery.paid_extra_count || 0;
      html += '<p class="ad-quota-count">' + selected + " / " + included + L(" photo" + (included > 1 ? "s" : "") + " incluse" + (included > 1 ? "s" : ""), (included === 1 ? " photo" : " photos") + " included",
        (included === 1 ? " foto" : " foto's") + " inbegrepen") + "</p>";
      if (due > 0) {
        html +=
          '<p class="ad-quota-due">' +
          "+" + due + L(" supplément" + (due > 1 ? "s" : ""), due === 1 ? " extra" : " extras") + " × " + formatEuros(gallery.extra_photo_price_cents) +
          " = <strong>" + formatEuros(gallery.due_extras_cents) + L(" à régler", " due") + "</strong>" +
          "</p>";
      }
      if (paid > 0) {
        html +=
          '<p class="ad-quota-paid">✓ ' + paid + L(" supplément" + (paid > 1 ? "s" : "") + " déjà réglé" + (paid > 1 ? "s" : ""),
            (paid === 1 ? " extra" : " extras") + " already paid",
        (paid === 1 ? " extra foto" : " extra foto's") + " al betaald") + "</p>";
      }
    }

    // Options payantes cochées par le client (catalogue : Paramètres).
    var options = gallery.options || { enabled: true, chosen: [] };
    var unpaid = options.chosen.filter(function (c) { return !c.paid; });
    if (options.chosen.length) {
      html += '<ul class="ad-options-chosen">' + options.chosen.map(function (c) {
        return "<li><span>" + esc(c.label) + (c.quantity > 1 ? " × " + c.quantity : "") + "</span>" +
          "<span>" + formatEuros(c.unitCents * c.quantity) + "</span>" +
          (c.paid ? '<span class="ad-badge ad-badge-selected">' + L("Réglée", "Paid") + "</span>"
            : '<span class="ad-badge ad-badge-awaiting">' + L("À régler", "Due") + "</span>") + "</li>";
      }).join("") + "</ul>";
    }
    html += '<label class="ad-toggle ad-options-toggle"><input type="checkbox" id="ad-gallery-options"' + (options.enabled ? " checked" : "") + " />" +
      "<span>" + L("Proposer vos options payantes dans cette galerie", "Offer your paid options in this gallery") + "</span></label>";

    if ((gallery.due_total_cents || 0) > 0) {
      if (unpaid.length && due > 0) {
        html += '<p class="ad-quota-due">' + L("Total à régler : ", "Total due: ") + "<strong>" + formatEuros(gallery.due_total_cents) + "</strong></p>";
      } else if (unpaid.length) {
        html += '<p class="ad-quota-due">' + L("Options à régler : ", "Options due: ") + "<strong>" + formatEuros(gallery.due_total_cents) + "</strong></p>";
      }
      // Une demande en espèces ou par virement en cours a déjà son bouton
      // « Marquer comme reçu » dans l'historique, juste en dessous.
      var awaiting = (payments || []).some(function (p) { return p.status === "awaiting" && p.kind !== "print"; });
      if (!awaiting) {
        html += '<p class="ad-hint ad-settle-hint">' + L("Déjà réglé directement avec vous ?", "Already settled directly with you?") + "</p>" +
          settleButtonsHtml({ slug: gallery.slug, title: gallery.title, dueTotalCents: gallery.due_total_cents, what: dueWhatText(due, unpaid.length), clientEmail: gallery.client_email });
      }
    }
    return html;
  }

  // « 3 photos + Retouche avancée × 2 » : ce que couvre un paiement.
  function paymentWhatHtml(p) {
    var parts = [];
    if (p.extra_count > 0) parts.push(p.extra_count + (p.extra_count === 1 ? " photo" : " photos"));
    var options = [];
    try { options = JSON.parse(p.options_json || "[]"); } catch (err) { options = []; }
    options.forEach(function (o) { parts.push(o.label + (o.quantity > 1 ? " × " + o.quantity : "")); });
    return esc(parts.join(" + ") || "—");
  }

  function paymentsHistoryHtml(payments) {
    if (!payments || !payments.length) return "";
    var methodLabel = { cash: L("en espèces", "in cash"), transfer: L("par virement", "by transfer") };
    var rows = payments.map(function (p) {
      var offline = p.method === "cash" || p.method === "transfer";
      var statusLabel = p.status === "paid" ? L("Réglé", "Paid") + (offline ? " " + methodLabel[p.method] : "")
        : p.status === "awaiting" ? L("À recevoir ", "To collect ") + methodLabel[p.method]
        : L("En attente", "Pending");
      var statusCls = p.status === "paid" ? "ad-badge-selected" : p.status === "awaiting" ? "ad-badge-awaiting" : "";
      var actions = p.status === "awaiting"
        ? '<div class="ad-offline-actions">' +
          '<button type="button" class="ad-btn ad-btn-primary ad-btn-small" data-offline-received="' + esc(p.id) + '">' + L("Marquer comme reçu", "Mark as received") + "</button>" +
          '<button type="button" class="ad-link-btn" data-offline-cancel="' + esc(p.id) + '">' + L("Annuler la demande", "Cancel the request") + "</button></div>"
        : "";
      var invoiceCell = p.invoice_id
        ? '<a href="/local/invoices/' + encodeURIComponent(p.invoice_id) + '" target="_blank" rel="noopener">' +
          esc(p.invoice_number) + "</a>" +
          (p.invoice_emailed_to ? ' <span class="ad-hint">(' + L("envoyée à ", "sent to ") + esc(p.invoice_emailed_to) + ")</span>" : "")
        : "—";
      return (
        "<tr>" +
        "<td>" + esc(formatDateTime(p.paid_at || p.created_at)) + "</td>" +
        "<td>" + (p.kind === "print" ? L("Tirages", "Prints") : paymentWhatHtml(p)) + "</td>" +
        "<td>" + formatEuros(p.amount_cents) +
        (p.fee_cents ? '<br><span class="ad-hint">' + L("dont " + formatEuros(p.fee_cents) + " de frais de paiement", "incl. " + formatEuros(p.fee_cents) + " payment fees",
        "incl. " + formatEuros(p.fee_cents) + " betaalkosten") + "</span>" : "") + "</td>" +
        "<td><span class=\"ad-badge " + statusCls + "\">" + statusLabel + "</span>" + actions + "</td>" +
        "<td>" + invoiceCell + "</td>" +
        "</tr>"
      );
    });
    return (
      '<div class="ad-table-wrap"><table class="ad-table"><thead><tr>' +
      "<th>" + L("Quand", "When") + "</th><th>" + L("Objet", "For") + "</th><th>" + L("Montant", "Amount") + "</th><th>" + L("Statut", "Status") + "</th><th>" + L("Facture", "Invoice") + "</th>" +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>"
    );
  }

  /* ---------- Style de la galerie : cartes, aperçu au survol, polices ---------- */

  var previewFontsLoaded = false;
  function loadPreviewFonts() {
    if (previewFontsLoaded) return;
    previewFontsLoaded = true;
    // Une feuille par police : une police indisponible n'empêche pas les autres.
    Object.keys(GALLERY_FONTS).forEach(function (key) {
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=" + GALLERY_FONTS[key][1] + "&display=swap";
      document.head.appendChild(link);
    });
  }
  function fontStackOf(key) {
    var f = GALLERY_FONTS[key];
    return f ? '"' + f[0] + '", ' + f[2] : "inherit";
  }
  function galleryStyleOf(key) {
    return GALLERY_STYLES.filter(function (s) { return s.key === key; })[0] || GALLERY_STYLES[0];
  }
  // Variables CSS d'un aperçu : palette du style, polices choisies (ou celles du style).
  function styleVarsAttr(s, titleFont, bodyFont) {
    var title = GALLERY_FONTS[titleFont] ? titleFont : s.fonts[0];
    var body = GALLERY_FONTS[bodyFont] ? bodyFont : s.fonts[1];
    return ' style="' + esc([
      "--st-bg:" + s.bg, "--st-head:" + s.head, "--st-ink:" + s.ink, "--st-muted:" + s.muted,
      "--st-accent:" + s.accent, "--st-tile:" + s.tile, "--st-radius:" + s.radius + "px",
      "--st-title:" + fontStackOf(title), "--st-body:" + fontStackOf(body),
    ].join(";")) + '"' + (GALLERY_FONTS[title][3] === "script" ? " data-script" : "");
  }
  function styleMiniHtml(s, titleFont, bodyFont) {
    return '<span class="ad-style-mini ad-style-' + s.key + '"' + styleVarsAttr(s, titleFont, bodyFont) + ' aria-hidden="true">' +
      '<span class="ad-style-mini-head"><span class="ad-style-mini-eyebrow">Studio</span><span class="ad-style-mini-title">Léa &amp; Tom</span></span>' +
      '<span class="ad-style-mini-grid"><i></i><i></i><i></i><i></i><i></i><i></i></span></span>';
  }
  function styleCardsHtml(active, titleFont, bodyFont) {
    return GALLERY_STYLES.map(function (s) {
      var on = s.key === active;
      return '<button type="button" class="ad-style-card' + (on ? " ad-style-card-active" : "") + '" data-style="' + s.key + '" aria-pressed="' + on + '">' +
        styleMiniHtml(s, on ? titleFont : "", on ? bodyFont : "") +
        '<span class="ad-style-name">' + esc(s.label) + "</span>" +
        '<span class="ad-style-ideal">' + esc(s.ideal) + "</span></button>";
    }).join("");
  }
  // Petite vignette d'une photo (tuiles d'aperçu 2×2, comme la grille).
  function tileThumbHtml(photo) {
    var cols = state.config.previewCols || 2;
    var rows = state.config.previewRows || 2;
    var cells = "";
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < cols; col++) cells += '<img src="/local/tiles/' + esc(photo.id) + "/0/" + col + "/" + row + '" alt="" />';
    }
    return '<span class="ad-tile-thumb" style="grid-template-columns:repeat(' + cols + ",1fr);grid-template-rows:repeat(" + rows + ',1fr)">' + cells + "</span>";
  }
  function fontOptionsHtml(keys, current, styleKey, part) {
    var groups = LANG === "fr" ? { serif: "Avec empattements", sans: "Sans empattements", script: "Manuscrites" } : { serif: T("Serif"), sans: T("Sans serif"), script: T("Handwritten") };
    var themeFont = galleryStyleOf(styleKey).fonts[part];
    var html = '<option value="">' + L("Celle du style (", "The style's (") + esc(GALLERY_FONTS[themeFont][0]) + ")</option>";
    Object.keys(groups).forEach(function (g) {
      var inGroup = keys.filter(function (k) { return GALLERY_FONTS[k][3] === g; });
      if (!inGroup.length) return;
      html += '<optgroup label="' + groups[g] + '">' + inGroup.map(function (k) {
        return '<option value="' + k + '"' + (k === current ? " selected" : "") + ' style="font-family:' + esc(fontStackOf(k)) + '">' + esc(GALLERY_FONTS[k][0]) + "</option>";
      }).join("") + "</optgroup>";
    });
    return html;
  }

  // Fenêtre d'aperçu au survol (ou au focus clavier) d'une carte de style :
  // la galerie du client en miniature, avec ses vraies photos.
  function bindStylePreview(container, context) {
    var pop = document.getElementById("ad-style-pop");
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "ad-style-pop";
      pop.className = "ad-style-pop";
      pop.setAttribute("role", "tooltip");
      pop.hidden = true;
      document.body.appendChild(pop);
    }
    var timer = null;
    function show(card) {
      var s = galleryStyleOf(card.getAttribute("data-style"));
      var c = context();
      var photos = (c.photos || []).slice(0, 6);
      var thumbs = photos.length
        ? photos.map(function (p) { return '<span class="ad-style-pop-photo" style="aspect-ratio:' + p.width + "/" + p.height + '">' + tileThumbHtml(p) + "</span>"; }).join("")
        : "<i></i><i></i><i></i><i></i><i></i><i></i>";
      pop.innerHTML =
        '<div class="ad-style-pop-page ad-style-' + s.key + '"' + styleVarsAttr(s, c.titleFont, c.bodyFont) + ">" +
        '<div class="ad-style-pop-head">' +
        '<span class="ad-style-pop-eyebrow">' + esc(c.studio || L("Votre studio", "Your studio")) + "</span>" +
        '<span class="ad-style-pop-title">' + esc(c.title || "Léa & Tom") + "</span>" +
        (c.client ? '<span class="ad-style-pop-sub">Galerie de ' + esc(c.client) + "</span>" : "") +
        '<span class="ad-style-pop-intro">' + esc(c.intro || L("Merci pour ces beaux moments partagés. Choisissez vos photos préférées en cliquant sur le cœur.", "Thank you for these lovely moments together. Choose your favourite photos by clicking the heart.")) + "</span>" +
        "</div>" +
        '<div class="ad-style-pop-grid' + (photos.length ? "" : " ad-style-pop-grid-empty") + '">' + thumbs + "</div></div>" +
        '<p class="ad-style-pop-cap"><strong>' + esc(s.label) + "</strong>" + L(" · idéal pour ", " · ideal for ") + esc(s.ideal.toLowerCase()) + "</p>";
      pop.hidden = false;
      var r = card.getBoundingClientRect();
      var w = pop.offsetWidth;
      var h = pop.offsetHeight;
      // À droite de la carte, sinon à gauche, sinon dessous.
      var left;
      var top;
      if (r.right + 14 + w <= window.innerWidth - 8) { left = r.right + 14; top = r.top + r.height / 2 - h / 2; }
      else if (r.left - 14 - w >= 8) { left = r.left - 14 - w; top = r.top + r.height / 2 - h / 2; }
      else { left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)); top = r.bottom + 10 > window.innerHeight - h - 8 ? r.top - h - 10 : r.bottom + 10; }
      pop.style.left = Math.round(left) + "px";
      pop.style.top = Math.round(Math.max(8, Math.min(window.innerHeight - h - 8, top))) + "px";
    }
    function hide() {
      clearTimeout(timer);
      pop.hidden = true;
    }
    container.querySelectorAll(".ad-style-card").forEach(function (card) {
      card.addEventListener("mouseenter", function () { clearTimeout(timer); timer = setTimeout(function () { show(card); }, 140); });
      card.addEventListener("mouseleave", hide);
      card.addEventListener("focus", function () { show(card); });
      card.addEventListener("blur", hide);
      card.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
    });
    return hide;
  }

  function presentationSectionHtml(data) {
    var p = data.gallery.presentation || { theme: "classique", titleFont: "", bodyFont: "", intro: "", coverPhotoId: "", headerVideo: "" };
    var cover = data.photos.filter(function (x) { return x.id === p.coverPhotoId; })[0];
    var mode = p.headerVideo ? "video" : (cover ? "cover" : "none");
    return '<section class="ad-style-section" id="ad-style-section">' +
      '<div class="ad-section-header"><h3>' + L("Style de la galerie", "Gallery style") + "</h3></div>" +
      '<p class="ad-hint">' + L("Survolez un style pour le voir avec vos photos, cliquez pour l'appliquer. Votre client le découvre à sa prochaine visite.",
        "Hover a style to see it with your photos, click to apply it. Your client sees it on their next visit.") + "</p>" +
      '<div class="ad-style-cards" id="ad-style-cards">' + styleCardsHtml(p.theme, p.titleFont, p.bodyFont) + "</div>" +
      '<div class="ad-style-fonts">' +
      '<label class="ad-field"><span>' + L("Police des titres", "Heading font") + '</span><select id="ad-title-font">' + fontOptionsHtml(TITLE_FONT_KEYS, p.titleFont, p.theme, 0) + "</select></label>" +
      '<label class="ad-field"><span>' + L("Police du texte d'accompagnement", "Welcome text font") + '</span><select id="ad-body-font">' + fontOptionsHtml(BODY_FONT_KEYS, p.bodyFont, p.theme, 1) + "</select></label>" +
      '<p class="ad-style-sample" id="ad-style-sample"' + styleVarsAttr(galleryStyleOf(p.theme), p.titleFont, p.bodyFont) + ">" +
      '<span class="ad-style-sample-title">' + esc(data.gallery.title) + "</span>" +
      '<span class="ad-style-sample-body">' + esc(p.intro || L("Merci pour ces beaux moments partagés : voici vos photos.", "Thank you for these lovely moments together: here are your photos.")) + "</span></p>" +
      "</div>" +
      '<form id="ad-presentation-form" class="ad-presentation-form" novalidate>' +
      '<div class="ad-intro-saved" id="ad-intro-saved-box">' + introSavedHtml(data.introTexts || []) + "</div>" +
      '<label class="ad-field"><span>' + L("Texte d'accompagnement <em>(facultatif, sous le titre)</em>", "Welcome text <em>(optional, under the title)</em>") + "</span>" +
      '<textarea name="intro" rows="3" maxlength="600" placeholder="' + L("Merci pour cette belle journée ! Voici vos photos : choisissez vos préférées en cliquant sur le cœur.", "Thank you for a wonderful day! Here are your photos: choose your favourites by clicking the heart.") + '">' + esc(p.intro) + "</textarea></label>" +
      '<div class="ad-intro-keep">' +
      '<label class="ad-toggle"><input type="checkbox" name="keepIntro" /><span>' + L("Enregistrer ce texte pour mes prochaines galeries", "Save this text for my next galleries") + "</span></label>" +
      '<label class="ad-field ad-intro-keep-name" hidden><span>' + L("Nom dans le menu <em>(facultatif)</em>", "Name in the menu <em>(optional)</em>") + "</span>" +
      '<input type="text" name="introLabel" maxlength="60" placeholder="' + L("Noël 2026", "Christmas 2026") + '" /></label>' +
      "</div>" +
      '<div class="ad-style-header">' +
      '<span class="ad-style-header-title">' + L("En-tête de la galerie", "Gallery header") + "</span>" +
      '<div class="ad-seg" role="group" aria-label="' + L("En-tête de la galerie", "Gallery header") + '">' +
      '<button type="button" class="ad-seg-btn" data-header-mode="none" aria-pressed="' + (mode === "none") + '">' + L("Sans", "None") + "</button>" +
      '<button type="button" class="ad-seg-btn" data-header-mode="cover" aria-pressed="' + (mode === "cover") + '">' + L("Photo de couverture", "Cover photo") + "</button>" +
      '<button type="button" class="ad-seg-btn" data-header-mode="video" aria-pressed="' + (mode === "video") + '">' + L("Vidéo", "Video") + "</button></div>" +
      '<div class="ad-style-cover" data-header-panel="cover"' + (mode === "cover" ? "" : " hidden") + ">" +
      (cover ? '<span class="ad-style-cover-thumb" style="aspect-ratio:' + cover.width + "/" + cover.height + '">' + tileThumbHtml(cover) + "</span>" : "") +
      '<span class="ad-hint">' + (cover ? L("La photo n° " + (cover.position + 1) + " ouvre la galerie, en grand. ", "Photo no. " + (cover.position + 1) + " opens the gallery, large. ",
        "Foto nr. " + (cover.position + 1) + " opent de galerij, groot. ") : "") +
      L("Pour en choisir une autre, cliquez sur l'étoile ★ d'une photo ci-dessous.", "To pick another one, click the ★ star on a photo below.") +
      (data.photos.length && !cover ? L(" Sans choix, la première photo sera utilisée.", " If you don't choose, the first photo is used.") : "") + "</span></div>" +
      '<div data-header-panel="video"' + (mode === "video" ? "" : " hidden") + ">" +
      '<label class="ad-field"><span>' + L("Lien de la vidéo <em>(YouTube ou Vimeo)</em>", "Video link <em>(YouTube or Vimeo)</em>") + '</span><input name="headerVideo" inputmode="url" placeholder="' + L("https://vimeo.com/… ou https://youtu.be/…", "https://vimeo.com/… or https://youtu.be/…") + '" value="' + esc(p.headerVideo) + '" /></label>' +
      '<p class="ad-hint">' + L("Le film du mariage, la bande-annonce de la séance… en tête de galerie. Une vidéo non répertoriée fonctionne aussi.", "The wedding film, the session trailer… at the top of the gallery. An unlisted video works too.") + "</p></div>" +
      "</div>" +
      '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary">' + L("Enregistrer le texte et l'en-tête", "Save the text and header") + "</button></div>" +
      "</form>" +
      '<div class="ad-style-header ad-language">' +
      '<span class="ad-style-header-title">' + L("Langue pour votre client", "Language for your client") + "</span>" +
      '<div class="ad-seg" role="group" aria-label="' + L("Langue pour votre client", "Language for your client") + '">' +
      '<button type="button" class="ad-seg-btn" data-language="fr" aria-pressed="' + (p.language !== "en" && p.language !== "nl") + '">Français</button>' +
      '<button type="button" class="ad-seg-btn" data-language="en" aria-pressed="' + (p.language === "en") + '">English</button>' +
      '<button type="button" class="ad-seg-btn" data-language="nl" aria-pressed="' + (p.language === "nl") + '">Nederlands</button></div>' +
      '<p class="ad-hint">' + L("La page de la galerie, les e-mails que reçoit votre client (relances, livraison, commandes de tirages), la boutique et ses factures. Votre texte d'accompagnement s'affiche tel que vous l'écrivez.",
        "The gallery page, the emails your client receives (reminders, delivery, print orders), the shop and its invoices. Your welcome text shows exactly as you write it.") + "</p>" +
      "</div></section>";
  }

  // Branche la section « Style de la galerie » d'une galerie ouverte.
  // Menu des textes d'accompagnement enregistrés (vide : rien n'est montré,
  // la case « Enregistrer ce texte » suffit à démarrer).
  function introSavedHtml(texts) {
    if (!texts.length) return "";
    return '<label class="ad-field"><span>' + L("Mes textes enregistrés", "My saved texts") + "</span>" +
      '<span class="ad-intro-saved-row"><select id="ad-intro-saved">' +
      '<option value="">' + L("Choisir un texte déjà écrit…", "Pick a text you already wrote…") + "</option>" +
      texts.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.label) + "</option>"; }).join("") +
      "</select>" +
      '<button type="button" class="ad-link-btn ad-link-danger" id="ad-intro-delete" hidden>' + L("Retirer du menu", "Remove from the menu") + "</button></span></label>";
  }

  function bindPresentation(slug, data) {
    var p = data.gallery.presentation || {};
    var path = "/galleries/" + encodeURIComponent(slug) + "/presentation";
    var save = async function (fields, message) {
      try {
        await api("POST", path, fields);
        if (message) toast(message);
        return true;
      } catch (err) {
        toast(err.message, true);
        return false;
      }
    };
    loadPreviewFonts();
    var cards = document.getElementById("ad-style-cards");
    var form = document.getElementById("ad-presentation-form");
    var titleSelect = document.getElementById("ad-title-font");
    var bodySelect = document.getElementById("ad-body-font");
    var hidePreview = bindStylePreview(cards, function () {
      return {
        studio: (state.me && state.me.studioName) || "", title: data.gallery.title, client: data.gallery.client_name,
        intro: form.elements.intro.value.trim(), photos: data.photos, titleFont: titleSelect.value, bodyFont: bodySelect.value,
      };
    });
    cards.addEventListener("click", async function (e) {
      var card = e.target.closest(".ad-style-card");
      if (!card || card.classList.contains("ad-style-card-active")) return;
      hidePreview();
      var theme = card.getAttribute("data-style");
      if (await save({ theme: theme }, L("Style « " + galleryStyleOf(theme).label + " » appliqué.", "“" + galleryStyleOf(theme).label + "” style applied.",
        "“" + galleryStyleOf(theme).label + "” toegepast."))) renderDetail(slug, true);
    });
    var syncSample = function () {
      var sample = document.getElementById("ad-style-sample");
      var fresh = document.createElement("div");
      fresh.innerHTML = "<p" + styleVarsAttr(galleryStyleOf(p.theme), titleSelect.value, bodySelect.value) + "></p>";
      sample.setAttribute("style", fresh.firstChild.getAttribute("style"));
      sample.toggleAttribute("data-script", fresh.firstChild.hasAttribute("data-script"));
    };
    titleSelect.addEventListener("change", function () { syncSample(); save({ titleFont: titleSelect.value }, L("Police des titres enregistrée.", "Heading font saved.")); });
    bodySelect.addEventListener("change", function () { syncSample(); save({ bodyFont: bodySelect.value }, L("Police du texte enregistrée.", "Text font saved.")); });
    var syncIntroSample = function () {
      document.querySelector("#ad-style-sample .ad-style-sample-body").textContent = form.elements.intro.value.trim() || L("Merci pour ces beaux moments partagés : voici vos photos.", "Thank you for these lovely moments together: here are your photos.");
    };
    form.elements.intro.addEventListener("input", syncIntroSample);

    // Textes enregistrés : choisir = le texte s'affiche et s'applique
    // aussitôt à la galerie ; « Retirer du menu » ; case pour garder le
    // texte en cours au moment d'enregistrer.
    var introTexts = data.introTexts || [];
    var savedBox = document.getElementById("ad-intro-saved-box");
    var keepName = form.querySelector(".ad-intro-keep-name");
    form.elements.keepIntro.addEventListener("change", function () {
      keepName.hidden = !form.elements.keepIntro.checked;
      if (!keepName.hidden) form.elements.introLabel.focus();
    });
    var repaintSaved = function () { savedBox.innerHTML = introSavedHtml(introTexts); };
    savedBox.addEventListener("change", async function (e) {
      if (e.target.id !== "ad-intro-saved") return;
      var chosen = introTexts.filter(function (t) { return t.id === e.target.value; })[0];
      document.getElementById("ad-intro-delete").hidden = !chosen;
      if (!chosen) return;
      form.elements.intro.value = chosen.body;
      syncIntroSample();
      if (await save({ intro: chosen.body }, L("Texte « " + chosen.label + " » appliqué à la galerie.", "Text “" + chosen.label + "” applied to the gallery.",
        "Tekst “" + chosen.label + "” toegepast op de galerij."))) {
        p.intro = chosen.body;
        api("POST", "/intro-texts/" + encodeURIComponent(chosen.id) + "/used").catch(function () {});
      }
    });
    savedBox.addEventListener("click", async function (e) {
      if (e.target.id !== "ad-intro-delete") return;
      var select = document.getElementById("ad-intro-saved");
      var chosen = introTexts.filter(function (t) { return t.id === select.value; })[0];
      if (!chosen || !confirm(L("Retirer « " + chosen.label + " » de vos textes enregistrés ? Les galeries qui l'utilisent le gardent.", "Remove “" + chosen.label + "” from your saved texts? Galleries using it keep it.",
        "“" + chosen.label + "” verwijderen uit je bewaarde teksten? Galerijen die hem gebruiken, behouden hem."))) return;
      try {
        introTexts = (await api("DELETE", "/intro-texts/" + encodeURIComponent(chosen.id))).texts;
        repaintSaved();
        toast(L("Texte retiré du menu.", "Text removed from the menu."));
      } catch (err) {
        toast(err.message, true);
      }
    });
    var mode = form.querySelector('[data-header-mode][aria-pressed="true"]').getAttribute("data-header-mode");
    form.querySelectorAll("[data-header-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        mode = btn.getAttribute("data-header-mode");
        form.querySelectorAll("[data-header-mode]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
        form.querySelectorAll("[data-header-panel]").forEach(function (panel) { panel.hidden = panel.getAttribute("data-header-panel") !== mode; });
        if (mode === "video") form.elements.headerVideo.focus();
      });
    });
    document.querySelectorAll("#ad-style-section [data-language]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        if (btn.getAttribute("aria-pressed") === "true") return;
        var language = btn.getAttribute("data-language");
        var savedText = language === "en" ? L("Galerie en anglais pour votre client.", "Gallery in English for your client.")
          : language === "nl" ? L("Galerie en néerlandais pour votre client.", "Gallery in Dutch for your client.")
          : L("Galerie en français pour votre client.", "Gallery in French for your client.");
        if (await save({ language: language }, savedText)) {
          document.querySelectorAll("#ad-style-section [data-language]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
          p.language = language;
        }
      });
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fields = { intro: form.elements.intro.value };
      if (mode === "none") { fields.coverPhotoId = ""; fields.headerVideo = ""; }
      if (mode === "cover") {
        fields.headerVideo = "";
        if (!p.coverPhotoId && data.photos.length) fields.coverPhotoId = data.photos[0].id;
      }
      if (mode === "video") {
        if (!form.elements.headerVideo.value.trim()) { toast(L("Collez le lien de la vidéo (YouTube ou Vimeo).", "Paste the video link (YouTube or Vimeo)."), true); return; }
        fields.headerVideo = form.elements.headerVideo.value;
      }
      if (form.elements.keepIntro.checked) {
        if (!form.elements.intro.value.trim()) { toast(L("Écrivez d'abord le texte à garder pour vos prochaines galeries.", "Write the text to keep for your next galleries first."), true); return; }
        try {
          await api("POST", "/intro-texts", { body: form.elements.intro.value, label: form.elements.introLabel.value });
        } catch (err) {
          toast(err.message, true);
          return;
        }
      }
      var kept = form.elements.keepIntro.checked;
      if (await save(fields, kept ? L("Texte et en-tête enregistrés. Le texte est aussi dans votre menu « Mes textes enregistrés ».", "Text and header saved. The text is also in your “My saved texts” menu.")
        : L("Texte et en-tête enregistrés.", "Text and header saved."))) renderDetail(slug, true);
    });
  }

  function layoutOptionsHtml(gallery) {
    var active = gallery.layout || "grille";
    return LAYOUT_OPTIONS.map(function (opt) {
      var isActive = opt.value === active;
      return (
        '<button type="button" class="ad-layout-option' + (isActive ? " ad-layout-option-active" : "") + '" ' +
        'data-layout="' + esc(opt.value) + '">' +
        '<span class="ad-layout-name">' + esc(opt.label) + "</span>" +
        '<span class="ad-layout-hint">' + esc(opt.hint) + "</span>" +
        "</button>"
      );
    }).join("");
  }

  /* ---------- Galerie de démonstration (créée à l'inscription) ---------- */
  // Un guide en tête de la fiche : l'ouvrir comme un client, tenter une
  // capture, lire la sélection de la cliente simulée. Les photos arrivent
  // en arrière-plan juste après l'inscription : on suit leur arrivée.

  var demoPoll = null;

  function demoGuideHtml(data) {
    var g = data.gallery;
    var expected = data.demoExpected || 0;
    var ready = data.photos.length;
    var preparing = expected > 0 && ready < expected;
    var selected = data.photos.filter(isSelected).length;
    var openable = /^https?:/.test(data.link || "");
    return (
      '<section class="ad-demo" id="ad-demo">' +
      '<div class="ad-demo-head">' +
      '<p class="ad-demo-kicker">' + L("Galerie de démonstration", "Demo gallery") + "</p>" +
      "<h3>" + L("Voici exactement ce que vit votre client.", "This is exactly what your client experiences.") + "</h3>" +
      "<p>" + L("Des photos libres de droits, protégées comme le seront les vôtres : découpées en tuiles, filigranées au nom de votre studio, marquées d'une empreinte invisible. Cette galerie ne compte pas dans votre formule.",
        "Royalty-free photos, protected just like yours will be: cut into tiles, watermarked with your studio's name, marked with an invisible fingerprint. This gallery doesn't count towards your plan.") + "</p>" +
      "</div>" +
      (preparing
        ? '<p class="ad-demo-progress" role="status"><span class="ad-demo-spinner" aria-hidden="true"></span><span>' +
          L("Préparation des photos : ", "Preparing the photos: ") + ready + " / " + expected + "…</span></p>"
        : (expected && !selected && Date.now() / 1000 - (g.created_at || 0) < 300
          ? '<p class="ad-demo-progress" role="status"><span class="ad-demo-spinner" aria-hidden="true"></span><span>' + L("La famille Martin fait sa sélection…", "The Martins are making their selection…") + "</span></p>"
          : "")) +
      '<ol class="ad-demo-steps">' +
      "<li><strong>" + L("Ouvrez-la comme votre client", "Open it as your client") + "</strong>" +
      "<span>" + L("Le lien et le mot de passe, tels que vous les enverrez :", "The link and password, just as you'll send them:") + "</span>" +
      '<div class="ad-demo-access">' +
      '<div class="ad-copy-row"><input type="text" readonly value="' + esc(data.link) + '" id="ad-demo-link" aria-label="' + L("Lien", "Link") + '" />' +
      (openable ? '<a class="ad-btn ad-btn-primary" href="' + esc(data.link) + '" target="_blank" rel="noopener">' + L("Ouvrir", "Open") + "</a>" : '<button type="button" class="ad-btn" data-copy="ad-demo-link">' + L("Copier", "Copy") + "</button>") +
      "</div>" +
      (g.demo_password
        ? '<div class="ad-copy-row"><input type="text" readonly value="' + esc(g.demo_password) + '" id="ad-demo-password" aria-label="' + L("Mot de passe", "Password") + '" />' +
          '<button type="button" class="ad-btn" data-copy="ad-demo-password">' + L("Copier le mot de passe", "Copy password") + "</button></div>"
        : "") +
      "</div></li>" +
      "<li><strong>" + L("Essayez de la copier", "Try to copy it") + "</strong>" +
      "<span>" + L("Dans la galerie, appuyez sur Impr. écran (⌘ Maj 4 sur Mac) : l'image se voile et l'alerte arrive dans votre boîte e-mail. Le clic droit, lui, n'offre rien à enregistrer.",
        "In the gallery, press Print Screen (⌘ Shift 4 on a Mac): the image is veiled and the alert lands in your inbox. Right-click offers nothing to save.") + "</span></li>" +
      "<li><strong>" + L("Lisez la sélection de la famille Martin", "Read the Martins' selection") + "</strong>" +
      "<span>" + (selected
        ? L(selected + " coups de cœur pour un forfait de " + (g.included_photos || 0) + " photos : " + (g.due_extra_count || 0) + " suppléments, " + formatEuros(g.due_total_cents || 0) + ", à régler en ligne. Son commentaire et ses codes couleur sont sur les photos, plus bas.",
            selected + " favourites for a " + (g.included_photos || 0) + "-photo package: " + (g.due_extra_count || 0) + " extras, " + formatEuros(g.due_total_cents || 0) + ", to be paid online. Their note and colour codes are on the photos below.",
        selected + " favorieten voor een pakket van " + (g.included_photos || 0) + " foto's: " + (g.due_extra_count || 0) + " extra foto's, " + formatEuros(g.due_total_cents || 0) + ", online te betalen. Hun notitie en kleurcodes staan bij de foto's hieronder.")
        : L("Dès que les photos sont prêtes, la famille fait sa sélection : coups de cœur, commentaire, codes couleur.", "As soon as the photos are ready, the family makes their selection: favourites, a note, colour codes.")) +
      "</span></li>" +
      "<li><strong>" + L("Changez le style", "Change the style") + "</strong>" +
      "<span>" + L("Choisissez un autre style ou une autre mise en page plus bas, puis rechargez la galerie client.", "Pick another style or layout below, then reload the client gallery.") + "</span></li>" +
      "</ol>" +
      '<div class="ad-demo-foot">' +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-demo-create">' + L("Créer ma première vraie galerie", "Create my first real gallery") + "</button>" +
      '<button type="button" class="ad-link-btn" id="ad-demo-delete">' + L("Supprimer la démo", "Delete the demo") + "</button>" +
      "</div>" +
      "</section>"
    );
  }

  function wireDemoGuide(slug, data) {
    if (demoPoll) { clearTimeout(demoPoll); demoPoll = null; }
    if (!data.gallery.demo) return;
    document.getElementById("ad-demo-create").addEventListener("click", openCreateModal);
    document.getElementById("ad-demo-delete").addEventListener("click", function () {
      confirmAction(L("Supprimer la galerie de démonstration ? Vous pourrez en recréer une depuis l'onglet Galeries tant que vous n'en avez aucune.",
        "Delete the demo gallery? You can create a new one from the Galleries tab while you have no galleries."), async function () {
        try {
          await api("DELETE", "/galleries/" + encodeURIComponent(slug));
          toast(L("Démo supprimée.", "Demo deleted."));
          renderList();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
    // Photos encore en route (juste après l'inscription) : on suit leur
    // arrivée sur la ligne de progression seulement, puis on recharge la
    // fiche une seule fois, quand la famille a fait sa sélection — jamais
    // pendant que le photographe remplit un champ.
    var expected = data.demoExpected || 0;
    var startedAt = (data.gallery.created_at || 0) * 1000;
    var settled = function (d) { return d.photos.length >= expected && d.photos.some(isSelected); };
    if (!expected || settled(data) || Date.now() - startedAt > 5 * 60 * 1000) return;
    var hash = location.hash;
    var tick = async function () {
      demoPoll = null;
      if (location.hash !== hash) return;
      var fresh;
      try {
        fresh = await api("GET", "/galleries/" + encodeURIComponent(slug));
      } catch (err) {
        fresh = null;
      }
      if (location.hash !== hash) return;
      var done = fresh && (settled(fresh) || Date.now() - startedAt > 5 * 60 * 1000);
      var typing = document.activeElement && el.view.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (done && !typing) return renderDetail(slug, true, { keepScroll: true });
      var line = document.querySelector("#ad-demo .ad-demo-progress");
      if (line && fresh) {
        line.lastChild.textContent = fresh.photos.length < expected
          ? L("Préparation des photos : ", "Preparing the photos: ") + fresh.photos.length + " / " + expected + "…"
          : L("La famille Martin fait sa sélection…", "The Martins are making their selection…");
      }
      demoPoll = setTimeout(tick, 3000);
    };
    demoPoll = setTimeout(tick, 3000);
  }

  async function renderDetail(slug, skipHash, options) {
    var hash = "#/g/" + encodeURIComponent(slug);
    if (!skipHash && location.hash !== hash) history.pushState(null, "", hash);
    setActiveTab("galleries");
    // Rechargement discret (suivi de la démo) : ni écran d'attente, ni saut.
    var keepScroll = options && options.keepScroll ? window.scrollY : null;
    if (keepScroll === null) el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…") + "</p>";
    var data;
    try {
      data = await api("GET", "/galleries/" + encodeURIComponent(slug));
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }
    state.current = data;

    var photosById = {};
    data.photos.forEach(function (p) {
      photosById[p.id] = p;
    });

    var status = galleryStatus(data.gallery);
    el.view.innerHTML =
      '<button type="button" class="ad-back" id="ad-back">' + L("&larr; Toutes les galeries", "&larr; All galleries") + "</button>" +
      '<header class="ad-detail-header">' +
      "<div>" +
      "<h2>" + esc(data.gallery.title) + "</h2>" +
      '<p class="ad-card-sub">' + (data.gallery.client_name ? clLink(data.gallery.client_name, data.gallery.client_email) + " · " : "") + esc(data.gallery.slug) + "</p>" +
      (data.gallery.demo ? "" : '<label class="ad-session-type">' + L("Type de séance", "Session type") +
        '<select id="ad-session-type">' + sessionTypeOptions(data.gallery.session_type || "", data.gallery.session_type_guess
          ? L("Deviné : ", "Guessed: ") + sessionTypeLabel(data.gallery.session_type_guess) : L("À classer", "To classify")) + "</select></label>") +
      (data.gallery.selection_done_at
        ? '<p class="ad-validated" id="ad-selection-validated">' + L("✓ Sélection validée par le client le ", "✓ Selection confirmed by the client on ") + formatDateTime(data.gallery.selection_done_at) + "</p>"
        : '<p class="ad-hint" id="ad-selection-pending">' + L("Sélection pas encore validée par le client", "Selection not yet confirmed by the client") +
          (data.gallery.expires_at
            ? L(" — relances automatiques à J-7 et J-2 de l'expiration", " — automatic reminders 7 and 2 days before expiry") +
              (data.gallery.client_email ? "" : L(" (aucun e-mail client renseigné : seule la relance qui vous est destinée à J-2 partira)", " (no client email on file: only your own reminder 2 days before will go out)"))
            : L(" — sans date d'expiration, aucune relance automatique ne part", " — with no expiry date, no automatic reminder goes out")) +
          ".</p>") +
      "</div>" +
      (status.label ? '<span class="ad-badge ' + status.cls + '">' + esc(status.label) + "</span>" : "") +
      "</header>" +
      (data.gallery.demo ? demoGuideHtml(data) : "") +
      '<section class="ad-share">' +
      '<label class="ad-field"><span>' + L("Lien", "Link") + '</span><div class="ad-copy-row">' +
      '<input type="text" readonly value="' + esc(data.link) + '" id="ad-detail-link" />' +
      '<button type="button" class="ad-btn" data-copy="ad-detail-link">' + L("Copier", "Copy") + "</button>" +
      '<button type="button" class="ad-btn" id="ad-preview" title="' + L("Voir la galerie comme votre client, sans mot de passe et sans rien enregistrer", "See the gallery as your client does, with no password and nothing saved") + '">' + L("Aperçu client ↗", "Client preview ↗") + "</button>" +
      "</div></label>" +
      (data.gallery.demo ? "" : '<div class="ad-send-row"><button type="button" class="ad-btn" id="ad-send-gallery">' + L("Envoyer au client par e-mail", "Email it to the client") + "</button>" +
        '<span class="ad-hint">' + (data.gallery.invite_sent_at
          ? L("Envoyée le ", "Sent on ") + esc(formatDateTime(data.gallery.invite_sent_at)) + (data.gallery.client_email ? " · " + esc(data.gallery.client_email) : "")
          : L("Le lien et le mot de passe, dans un e-mail à votre nom.", "The link and the password, in an email in your name.")) + "</span></div>") +
      '<p class="ad-hint">' + (data.gallery.demo && data.gallery.demo_password
        ? L("Le mot de passe de cette démo est affiché plus haut. ", "This demo's password is shown above. ")
        : L("Le mot de passe n'est plus récupérable ici : il n'a été affiché qu'à la création. ", "The password can't be retrieved here: it was only shown when the gallery was created. ")) +
      '<button type="button" class="ad-link-btn" id="ad-new-password">' + L("Générer un nouveau mot de passe", "Generate a new password") + "</button></p>" +
      "</section>" +
      '<section class="ad-quota">' +
      '<div class="ad-section-header"><h3>' + L("Forfait et suppléments", "Package and extras") + "</h3></div>" +
      '<p class="ad-hint">' + L("Le nombre de photos déjà payées par le client, et le prix de chaque photo au-delà. Calculé automatiquement à partir de ses coups de cœur — réglable en ligne par le client une fois votre compte Stripe actif (écran Facturation).",
        "The number of photos the client has already paid for, and the price of each photo beyond that. Worked out automatically from their favourites — payable online by the client once your Stripe account is active (Billing screen).") +
      (data.gallery.extras_online === false ? L(" Le paiement en ligne des suppléments est inclus à partir de la formule Essentiel : d'ici là, le montant dû s'affiche et se règle directement avec vous.",
        " Online payment for extras comes with the Essentials plan: until then, the amount due is shown and settled directly with you.") : "") + "</p>" +
      '<form class="ad-field-row" id="ad-quota-form">' +
      '<label class="ad-field"><span>' + L("Photos incluses", "Photos included") + "</span>" +
      '<input type="number" name="includedPhotos" min="0" step="1" placeholder="' + L("aucun forfait", "no package") + '" value="' +
      (data.gallery.included_photos === null || data.gallery.included_photos === undefined ? "" : data.gallery.included_photos) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Prix du supplément (par photo, en €)", "Extra photo price (per photo, in €)") + "</span>" +
      '<input type="number" name="extraPhotoPrice" min="0" step="0.01" value="' +
      ((data.gallery.extra_photo_price_cents || 0) / 100) + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary" id="ad-quota-save">' + L("Enregistrer", "Save") + "</button>" +
      "</form>" +
      '<div id="ad-quota-summary">' + quotaSummaryHtml(data.gallery, data.payments) + "</div>" +
      (data.payments && data.payments.length
        ? '<h4 class="ad-payments-heading">' + L("Historique des paiements", "Payment history") + "</h4>" + paymentsHistoryHtml(data.payments)
        : "") +
      "</section>" +
      '<section class="ad-background">' +
      '<div class="ad-section-header"><h3>' + L("Arrière-plan de l'écran de connexion client", "Client sign-in screen background") + "</h3></div>" +
      '<p class="ad-hint">' + L("Ce que voit le client avant même d'entrer son mot de passe. Jamais une de ses photos — uniquement une couleur ou une image que vous importez vous-même.",
        "What your client sees before even entering their password. Never one of their photos — only a colour or an image you upload yourself.") + "</p>" +
      '<div class="ad-bg-swatches" id="ad-bg-swatches">' + backgroundSwatchesHtml(data.gallery) + "</div>" +
      '<div class="ad-bg-custom">' +
      '<label class="ad-bg-color-label">' + L("Couleur personnalisée", "Custom colour") + '<input type="color" id="ad-bg-color-picker" value="' +
      esc(data.gallery.login_background_color || "#f7f2ec") + '" /></label>' +
      '<label class="ad-btn">' + L("Importer une image", "Upload an image") + '<input type="file" id="ad-bg-file-input" accept="image/*" hidden /></label>' +
      "</div>" +
      (data.gallery.login_background_type === "image"
        ? '<img class="ad-bg-preview" alt="' + L("Arrière-plan actuel", "Current background") + '" src="' +
          esc(state.config.api) + "/api/gallery/" + esc(data.gallery.slug) + "/background-image?t=" + Date.now() + '" />'
        : "") +
      "</section>" +
      presentationSectionHtml(data) +
      '<section class="ad-layout">' +
      '<div class="ad-section-header"><h3>' + L("Mise en page de la galerie", "Gallery layout") + "</h3></div>" +
      '<p class="ad-hint">' + L("Comment les photos s'affichent chez le client — à choisir selon le type de séance.", "How the photos are shown to your client — choose it by type of session.") + "</p>" +
      '<div class="ad-layout-options" id="ad-layout-options">' + layoutOptionsHtml(data.gallery) + "</div>" +
      "</section>" +
      musicSectionHtml(data.gallery) +
      deliverySectionHtml(data.gallery, data.photos) +
      gallerySectionShopHtml(data) +
      '<section class="ad-dropzone" id="ad-dropzone">' +
      "<p>" + L("<strong>Glissez vos photos ici</strong>, ou", "<strong>Drag your photos here</strong>, or") + "</p>" +
      '<label class="ad-btn ad-btn-primary">' + L("Choisir des fichiers", "Choose files") + '<input type="file" id="ad-file-input" accept="image/*" multiple hidden /></label>' +
      '<div id="ad-upload-queue" class="ad-upload-queue" data-slug="' + esc(slug) + '"></div>' +
      "</section>" +
      '<section><div class="ad-section-header">' +
      '<h3 id="ad-photos-heading">Photos (' + data.photos.length + ")</h3>" +
      '<div class="ad-photos-actions">' +
      (data.photos.some(isSelected)
        ? '<label class="ad-photos-filter"><input type="checkbox" id="ad-filter-selected" />' +
          "<span>" + L("Afficher uniquement la sélection du client (", "Show only the client's selection (") + data.photos.filter(isSelected).length + ")</span></label>"
        : "") +
      (data.photos.some(isSelected)
        ? '<button type="button" class="ad-btn" id="ad-copy-lightroom" title="' + L("Noms de fichiers de la sélection, à coller dans le filtre de bibliothèque de Lightroom", "File names of the selection, to paste into Lightroom's library filter") + '">' + L("Copier pour Lightroom", "Copy for Lightroom") + "</button>"
        : "") +
      (data.photos.some(hasClientNotes)
        ? '<button type="button" class="ad-btn" id="ad-copy-notes">' + L("Copier les notes du client", "Copy the client's notes") + "</button>"
        : "") +
      "</div>" +
      "</div>" +
      tagLegendHtml(data.photos) +
      '<div class="ad-photos" id="ad-photos">' + data.photos.map(photoThumb).join("") + "</div>" +
      "</section>" +
      "<section><h3>" + L("Journal d'accès", "Access log") + "</h3>" +
      (data.log.length
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + L("Quand", "When") + "</th><th>" + L("Évènement", "Event") + "</th><th>" + L("Détail", "Detail") + "</th></tr></thead><tbody>" +
          data.log.map(function (entry) { return logRow(entry, photosById); }).join("") + "</tbody></table></div>"
        : '<p class="ad-hint">' + L("Aucun accès enregistré pour l'instant.", "No access recorded yet.") + "</p>") +
      "</section>" +
      '<section class="ad-danger"><h3>' + L("Zone sensible", "Danger zone") + "</h3>" +
      '<button type="button" class="ad-btn ad-btn-danger" id="ad-delete-gallery">' + L("Supprimer cette galerie", "Delete this gallery") + "</button>" +
      '<p class="ad-hint">' + L("Supprime la galerie, ses photos et son journal — sans confirmation possible ensuite.", "Deletes the gallery, its photos and its log — this can't be undone.") + "</p>" +
      "</section>";

    document.getElementById("ad-back").addEventListener("click", function () {
      renderList();
    });
    var filterSelected = document.getElementById("ad-filter-selected");
    if (filterSelected) {
      filterSelected.addEventListener("change", function () {
        document.getElementById("ad-photos").classList.toggle("ad-photos-filtered", filterSelected.checked);
      });
    }
    var copyLightroomBtn = document.getElementById("ad-copy-lightroom");
    if (copyLightroomBtn) {
      copyLightroomBtn.addEventListener("click", function () {
        var chosen = data.photos.filter(isSelected);
        var names = lightroomNames(chosen);
        var missing = chosen.length - names.length;
        if (!names.length) {
          toast(L("Ces photos ont été envoyées avant que Holypixx garde le nom des fichiers : renvoyez-les pour pouvoir copier leurs noms.",
            "These photos were uploaded before Holypixx kept file names: upload them again to copy their names."), true);
          return;
        }
        navigator.clipboard.writeText(names.join(", ")).then(function () {
          toast(L(names.length + " nom" + (names.length > 1 ? "s" : "") + " copié" + (names.length > 1 ? "s" : "") +
            " : dans Lightroom, Bibliothèque › Texte › Nom de fichier › Contient, puis collez." +
            (missing ? " (" + missing + " photo" + (missing > 1 ? "s" : "") + " sans nom de fichier, envoyée" + (missing > 1 ? "s" : "") + " plus tôt.)" : ""),
            names.length + " name" + (names.length === 1 ? "" : "s") + " copied: in Lightroom, Library › Text › Filename › Contains, then paste." +
            (missing ? " (" + missing + " photo" + (missing === 1 ? "" : "s") + " without a file name, uploaded earlier.)" : ""),
        names.length + (names.length === 1 ? " naam" : " namen") + " gekopieerd: in Lightroom, Bibliotheek › Tekst › Bestandsnaam › Bevat, en dan plakken." + (missing ? " (" + missing + (missing === 1 ? " foto" : " foto's") + " zonder bestandsnaam, eerder geüpload.)" : "")));
        }).catch(function () {
          toast(L("Impossible de copier les noms de fichiers.", "Couldn't copy the file names."), true);
        });
      });
    }
    var copyNotesBtn = document.getElementById("ad-copy-notes");
    if (copyNotesBtn) {
      copyNotesBtn.addEventListener("click", function () {
        var selectedCount = data.photos.filter(isSelected).length;
        var noted = data.photos.filter(hasClientNotes);
        var lines = noted.map(function (p) {
          var line = L("Photo n° ", "Photo no. ") + (p.position + 1) + (p.source_name ? " · " + p.source_name : "") + (isSelected(p) ? L(" (sélectionnée)", " (selected)") : "");
          if (p.tag && tagLabel(p.tag)) line += " [" + tagLabel(p.tag) + "]";
          if (hasComment(p)) line += L(" — « " + p.comment.trim() + " »", " — “" + p.comment.trim() + "”");
          marksOf(p).forEach(function (m, i) {
            line += "\n    " + L("Repère ", "Marker ") + (i + 1) + " (" + Math.round(Number(m.x) * 100) + L(" % / ", "% / ") + Math.round(Number(m.y) * 100) + L(" %)", "%)") + (m.note ? L(" : ", ": ") + m.note : "");
          });
          return line;
        });
        var text =
          L("Notes du client — ", "Client notes — ") + data.gallery.title + " (" + data.gallery.slug + ")\n" +
          L(selectedCount + " photo(s) sur " + data.photos.length + " sélectionnée(s)", selectedCount + " of " + data.photos.length + " photo(s) selected",
        selectedCount + " van " + data.photos.length + " foto('s) geselecteerd") + "\n\n" +
          lines.join("\n");
        navigator.clipboard.writeText(text).then(function () {
          toast(L("Notes copiées (", "Notes copied (") + noted.length + (noted.length === 1 ? " photo)." : " photos)."));
        }).catch(function () {
          toast(L("Impossible de copier les notes.", "Couldn't copy the notes."), true);
        });
      });
    }
    document.getElementById("ad-delete-gallery").addEventListener("click", function () {
      confirmAction(L("Supprimer définitivement « " + data.gallery.title + " » et ses " + data.photos.length + " photo(s) ?",
        "Permanently delete “" + data.gallery.title + "” and its " + data.photos.length + " photo(s)?",
        "“" + data.gallery.title + "” en de " + data.photos.length + " foto('s) definitief verwijderen?"), async function () {
        try {
          await api("DELETE", "/galleries/" + encodeURIComponent(slug));
          toast(L("Galerie supprimée.", "Gallery deleted."));
          renderList();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
    document.getElementById("ad-bg-swatches").addEventListener("click", async function (event) {
      var btn = event.target.closest(".ad-bg-swatch");
      if (!btn) return;
      var color = btn.getAttribute("data-color");
      try {
        if (color) await api("POST", "/galleries/" + encodeURIComponent(slug) + "/background/color", { color: color });
        else await api("DELETE", "/galleries/" + encodeURIComponent(slug) + "/background");
        toast(L("Arrière-plan mis à jour.", "Background updated."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      }
    });
    document.getElementById("ad-bg-color-picker").addEventListener("change", async function (event) {
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/background/color", { color: event.target.value });
        toast(L("Arrière-plan mis à jour.", "Background updated."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      }
    });
    document.getElementById("ad-bg-file-input").addEventListener("change", async function (event) {
      var file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      var form = new FormData();
      form.append("file", file, file.name);
      try {
        var response = await fetch("/local/galleries/" + encodeURIComponent(slug) + "/background/image", {
          method: "POST",
          body: form,
        });
        var result = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(serverText(result.error) || L("Échec de l'envoi", "Upload failed"));
        toast(L("Arrière-plan mis à jour.", "Background updated."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      }
    });
    document.getElementById("ad-quota-form").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.target;
      var saveBtn = document.getElementById("ad-quota-save");
      saveBtn.disabled = true;
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/quota", {
          includedPhotos: form.includedPhotos.value.trim() || undefined,
          extraPhotoPrice: form.extraPhotoPrice.value.trim() || undefined,
        });
        toast(L("Forfait mis à jour.", "Package updated."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = false;
      }
    });
    // Supplément réglé en espèces ou par virement : reçu, ou demande annulée.
    document.getElementById("ad-gallery-options").addEventListener("change", async function (event) {
      var box = event.target;
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/options", { enabled: box.checked });
        toast(box.checked ? L("Options proposées dans cette galerie.", "Options offered in this gallery.") : L("Options retirées de cette galerie.", "Options removed from this gallery."));
        renderDetail(slug, true);
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message, true);
      }
    });
    el.view.querySelector(".ad-quota").addEventListener("click", async function (event) {
      var settle = event.target.closest("[data-settle]");
      if (settle) return settleSupplementFrom(settle, function () { renderDetail(slug, true); });
      var received = event.target.closest("[data-offline-received]");
      var cancel = event.target.closest("[data-offline-cancel]");
      if (!received && !cancel) return;
      var id = (received || cancel).getAttribute(received ? "data-offline-received" : "data-offline-cancel");
      if (cancel && !confirm(L("Annuler cette demande de règlement ? Le client pourra en refaire une depuis sa galerie.", "Cancel this payment request? The client can make a new one from their gallery."))) return;
      (received || cancel).disabled = true;
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/payments/" + encodeURIComponent(id) + (received ? "/received" : "/cancel"));
        toast(received ? L("Paiement reçu : suppléments réglés, facture envoyée au client.", "Payment received: extras paid, invoice sent to the client.") : L("Demande annulée.", "Request cancelled."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
        (received || cancel).disabled = false;
      }
    });
    bindPresentation(slug, data);
    document.getElementById("ad-layout-options").addEventListener("click", async function (event) {
      var btn = event.target.closest(".ad-layout-option");
      if (!btn || btn.classList.contains("ad-layout-option-active")) return;
      var layout = btn.getAttribute("data-layout");
      try {
        await api("POST", "/galleries/" + encodeURIComponent(slug) + "/layout", { layout: layout });
        toast(L("Mise en page mise à jour.", "Layout updated."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
      }
    });
    document.getElementById("ad-music-file-input").addEventListener("change", async function (event) {
      var file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      var stateBox = document.getElementById("ad-music-state");
      stateBox.textContent = L("Envoi de « " + file.name + " »…", "Uploading “" + file.name + "”…",
        "“" + file.name + "”…");
      var form = new FormData();
      form.append("file", file, file.name);
      try {
        var response = await fetch("/local/galleries/" + encodeURIComponent(slug) + "/music", {
          method: "POST",
          body: form,
        });
        var result = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(serverText(result.error) || L("Échec de l'envoi", "Upload failed"));
        toast(L("Musique enregistrée.", "Music saved."));
        renderDetail(slug, true);
      } catch (err) {
        toast(err.message, true);
        renderDetail(slug, true);
      }
    });
    wireMusicSection(slug, data.gallery);
    wireDeliverySection(slug);
    wirePromoBlock(slug);
    var shopToggle = document.getElementById("ad-gallery-shop-toggle");
    if (shopToggle) {
      shopToggle.addEventListener("change", async function () {
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/shop", { enabled: shopToggle.checked });
          toast(shopToggle.checked ? L("Boutique de tirages ouverte sur cette galerie.", "Print shop open on this gallery.") : L("Boutique de tirages fermée sur cette galerie.", "Print shop closed on this gallery."));
          renderDetail(slug, true);
        } catch (err) {
          shopToggle.checked = !shopToggle.checked;
          toast(err.message, true);
        }
      });
    }
    wireOrderResubmit(function () { renderDetail(slug, true); });
    var gotoShop = document.getElementById("ad-goto-shop");
    if (gotoShop) gotoShop.addEventListener("click", function () { renderShop(); });
    var musicRemove = document.getElementById("ad-music-remove");
    if (musicRemove) {
      musicRemove.addEventListener("click", function () {
        confirmAction(L("Retirer la musique de cette galerie ?", "Remove the music from this gallery?"), async function () {
          try {
            await api("DELETE", "/galleries/" + encodeURIComponent(slug) + "/music");
            toast(L("Musique retirée.", "Music removed."));
            renderDetail(slug, true);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    }
    var sessionTypeSelect = document.getElementById("ad-session-type");
    if (sessionTypeSelect) {
      sessionTypeSelect.addEventListener("change", async function () {
        try {
          await api("POST", "/galleries/" + encodeURIComponent(slug) + "/session-type", { sessionType: sessionTypeSelect.value });
          toast(L("Type de séance enregistré.", "Session type saved."));
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
    // Aperçu client : la fenêtre s'ouvre tout de suite (sinon le navigateur
    // la bloquerait), puis reçoit le lien d'aperçu une fois la clé obtenue.
    document.getElementById("ad-preview").addEventListener("click", async function () {
      var win = window.open("", "_blank");
      try {
        var data = await api("POST", "/galleries/" + encodeURIComponent(slug) + "/preview", {});
        if (win) {
          win.opener = null;
          win.location.href = new URL(data.url, location.href).href;
        } else {
          location.href = data.url;
        }
      } catch (err) {
        if (win) win.close();
        toast(err.message, true);
      }
    });
    var sendBtn = document.getElementById("ad-send-gallery");
    if (sendBtn) {
      sendBtn.addEventListener("click", function () {
        openSendGallery({
          slug: slug, title: data.gallery.title, email: data.gallery.client_email, sentAt: data.gallery.invite_sent_at,
          onSent: function () { renderDetail(slug, true); },
        });
      });
    }
    document.getElementById("ad-new-password").addEventListener("click", function () {
      confirmAction(L("Générer un nouveau mot de passe ? L'ancien cessera aussitôt de fonctionner.", "Generate a new password? The old one stops working immediately."), async function () {
        try {
          var result = await api("POST", "/galleries/" + encodeURIComponent(slug) + "/password");
          document.getElementById("ad-password-value").value = result.password;
          openModal("ad-password-modal");
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    uploads.titles[slug] = data.gallery.title;
    wireUploads(slug, data.photos.length + pendingUploadsFor(slug));
    attachUploadRows(slug);
    renderUploadPanel();
    wirePhotoRemoval(slug, data.photos);
    wireDemoGuide(slug, data);
    if (keepScroll !== null) window.scrollTo(0, keepScroll);
  }

  function wirePhotoRemoval(slug, photos) {
    document.getElementById("ad-photos").addEventListener("click", function (event) {
      var frame = event.target.closest(".ad-photo-frame");
      if (frame) {
        var id = frame.closest(".ad-photo").getAttribute("data-photo-id");
        var photo = photos.find(function (p) { return p.id === id; });
        if (photo) openPhotoModal(photo);
        return;
      }
      var star = event.target.closest(".ad-photo-cover");
      if (star) {
        var coverId = star.closest(".ad-photo").getAttribute("data-photo-id");
        if (star.classList.contains("ad-photo-cover-on")) return;
        api("POST", "/galleries/" + encodeURIComponent(slug) + "/presentation", { coverPhotoId: coverId })
          .then(function () {
            var presentation = state.current.gallery.presentation || {};
            toast(presentation.headerVideo
              ? L("Photo de couverture choisie. La vidéo reste en tête tant qu'elle est renseignée (en-tête « Photo de couverture » pour l'afficher).", "Cover photo chosen. The video stays at the top as long as it is set (choose the “Cover photo” header to show the photo).")
              : L("Photo de couverture choisie : elle ouvre la galerie.", "Cover photo chosen: it now opens the gallery."));
            renderDetail(slug, true);
          })
          .catch(function (err) { toast(err.message, true); });
        return;
      }
      var btn = event.target.closest(".ad-photo-remove");
      if (!btn) return;
      var card = btn.closest(".ad-photo");
      var photoId = card.getAttribute("data-photo-id");
      confirmAction(L("Supprimer cette photo de la galerie ?", "Remove this photo from the gallery?"), async function () {
        try {
          await api("DELETE", "/galleries/" + encodeURIComponent(slug) + "/photos/" + encodeURIComponent(photoId));
          card.remove();
          toast(L("Photo supprimée.", "Photo removed."));
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  /* ---------- Envoi de photos ---------- */

  function wireUploads(slug, startPosition) {
    var dropzone = document.getElementById("ad-dropzone");
    var fileInput = document.getElementById("ad-file-input");
    var nextPosition = startPosition;

    function handleFiles(fileList) {
      var files = Array.from(fileList).filter(function (f) {
        return f.type.indexOf("image/") === 0;
      });
      if (files.length === 0) return;
      queueUploads(slug, files, nextPosition);
      nextPosition += files.length;
    }

    fileInput.addEventListener("change", function () {
      handleFiles(fileInput.files);
      fileInput.value = "";
    });

    ["dragenter", "dragover"].forEach(function (type) {
      dropzone.addEventListener(type, function (e) {
        e.preventDefault();
        dropzone.classList.add("ad-dropzone-active");
      });
    });
    ["dragleave", "drop"].forEach(function (type) {
      dropzone.addEventListener(type, function (e) {
        e.preventDefault();
        dropzone.classList.remove("ad-dropzone-active");
      });
    });
    dropzone.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });
  }

  /* ---------- Envois de photos en arrière-plan ----------
   * Une seule file pour tout l'espace photographe, indépendante de l'écran
   * affiché : on lance l'envoi dans une galerie puis on travaille ailleurs
   * (autre galerie, réservations…) pendant qu'il continue. Un panneau en bas
   * de l'écran suit les envois ; la fiche de la galerie retrouve ses lignes
   * en cours quand on y revient. Deux photos à la fois, toutes galeries
   * confondues, pour ne pas surcharger le serveur de traitement. Seul un
   * rechargement ou la fermeture de la page les interromprait : le
   * navigateur le signale alors. */

  var uploads = { jobs: [], queue: [], active: 0, titles: {}, collapsed: false };

  function uploadJobFor(slug) {
    for (var i = 0; i < uploads.jobs.length; i++) {
      var job = uploads.jobs[i];
      if (job.slug === slug && !job.settled) return job;
    }
    var created = { slug: slug, title: uploads.titles[slug] || slug, items: [], settled: false };
    uploads.jobs.push(created);
    return created;
  }

  function uploadPending(item) {
    return item.status !== "done" && item.status !== "failed";
  }

  // Photos de cette galerie encore à envoyer : la suivante se place après.
  function pendingUploadsFor(slug) {
    var n = 0;
    uploads.jobs.forEach(function (job) {
      if (job.slug === slug) job.items.forEach(function (item) { if (uploadPending(item)) n++; });
    });
    return n;
  }

  // positions : place d'origine de chaque photo (nouvel essai), sinon à la suite.
  function queueUploads(slug, files, startPosition, positions) {
    var job = uploadJobFor(slug);
    files.forEach(function (file, index) {
      var row = document.createElement("div");
      row.className = "ad-upload-item";
      row.innerHTML =
        '<span class="ad-upload-name">' + esc(file.name) + "</span>" +
        '<div class="ad-upload-bar"><div class="ad-upload-fill"></div></div>' +
        '<span class="ad-upload-state">' + L("en attente", "waiting") + "</span>";
      var item = { job: job, file: file, row: row, status: "waiting", position: positions ? positions[index] : startPosition + index };
      job.items.push(item);
      uploads.queue.push(item);
    });
    attachUploadRows(slug);
    renderUploadPanel();
    pumpUploads();
  }

  function fillUpload(item, ratio, label) {
    item.row.querySelector(".ad-upload-fill").style.width = Math.round(ratio * 100) + "%";
    item.row.querySelector(".ad-upload-state").textContent = label;
  }

  // Partage équitable : la photo suivante vient de la galerie qui a le
  // moins d'envois en cours — un petit envoi dans une autre galerie n'attend
  // pas la fin d'une grosse séance.
  function nextQueuedUpload() {
    var best = -1;
    for (var i = 0; i < uploads.queue.length; i++) {
      if (best === -1 || (uploads.queue[i].job.active || 0) < (uploads.queue[best].job.active || 0)) best = i;
    }
    return uploads.queue.splice(best, 1)[0];
  }

  function pumpUploads() {
    while (uploads.active < UPLOAD_CONCURRENCY && uploads.queue.length) {
      var item = nextQueuedUpload();
      uploads.active++;
      item.job.active = (item.job.active || 0) + 1;
      runUpload(item).then(function (done) {
        uploads.active--;
        done.job.active--;
        settleUploadJob(done.job);
        pumpUploads();
        renderUploadPanel();
      });
    }
  }

  function runUpload(item) {
    var slug = item.job.slug;
    item.status = "uploading";
    fillUpload(item, 0, L("envoi…", "uploading…"));
    return uploadPhotoWithRetry(slug, item.file, item.position, function (ratio) {
      item.status = ratio < 1 ? "uploading" : "processing";
      fillUpload(item, ratio * 0.5, ratio < 1 ? L("envoi…", "uploading…") : L("traitement…", "processing…"));
    }, function () {
      item.status = "retrying";
      fillUpload(item, 0, L("nouvel essai…", "retrying…"));
    })
      .then(function (result) {
        item.status = "done";
        fillUpload(item, 1, L("terminé", "done"));
        item.row.classList.add("ad-upload-done");
        // Fiche de cette galerie affichée : la vignette apparaît aussitôt
        // (sauf si la liste relue entre-temps la contient déjà).
        var photosSection = document.getElementById("ad-photos");
        var queue = document.getElementById("ad-upload-queue");
        if (photosSection && queue && queue.getAttribute("data-slug") === slug && result && result.photo &&
            !photosSection.querySelector('[data-photo-id="' + result.photo.id + '"]')) {
          photosSection.insertAdjacentHTML("beforeend", photoThumb(result.photo));
          var heading = document.getElementById("ad-photos-heading");
          if (heading) heading.textContent = "Photos (" + photosSection.querySelectorAll(".ad-photo").length + ")";
        }
        setTimeout(function () { item.row.remove(); }, 2500);
        // Salle de presse affichée : la grille se met à jour (une fois par salve).
        if (pressState.slug === slug && pressState.tab === "photos") {
          clearTimeout(pressState.uploadTimer);
          pressState.uploadTimer = setTimeout(pressRefresh, 1200);
        }
        return item;
      })
      .catch(function (err) {
        item.status = "failed";
        item.error = err.message;
        fillUpload(item, 1, L("échec", "failed"));
        item.row.classList.add("ad-upload-failed");
        item.row.title = err.message;
        // La raison, lisible sans survoler (téléphone compris).
        var reason = document.createElement("span");
        reason.className = "ad-upload-reason";
        reason.textContent = err.message;
        item.row.appendChild(reason);
        return item;
      });
  }

  // Galerie terminée : bilan (avec son nom si on est ailleurs), bouton
  // « Réessayer » s'il y a des échecs, retrait du panneau sinon.
  function settleUploadJob(job) {
    if (job.settled || job.items.some(uploadPending)) return;
    job.settled = true;
    var failed = job.items.filter(function (item) { return item.status === "failed"; });
    var succeeded = job.items.length - failed.length;
    var queue = document.getElementById("ad-upload-queue");
    var here = queue && queue.getAttribute("data-slug") === job.slug;
    var where = here ? "" : L(" — « " + job.title + " »", " — “" + job.title + "”");
    if (failed.length === 0) {
      toast(L(succeeded + " photo(s) envoyée(s)", succeeded + (succeeded === 1 ? " photo uploaded" : " photos uploaded"),
        succeeded + (succeeded === 1 ? " foto geüpload" : " foto's geüpload")) + where + ".");
      setTimeout(function () {
        uploads.jobs = uploads.jobs.filter(function (j) { return j !== job; });
        renderUploadPanel();
      }, 4000);
    } else {
      toast(L(succeeded + " envoyée(s), " + failed.length + " en échec", succeeded + " uploaded, " + failed.length + " failed",
        succeeded + " geüpload, " + failed.length + " mislukt") + where +
        L(" — la raison est indiquée sous chaque photo.", " — the reason is shown under each photo."), true);
    }
    attachUploadRows(job.slug);
  }

  function retryFailedUploads(job) {
    var failed = job.items.filter(function (item) { return item.status === "failed"; });
    failed.forEach(function (item) { item.row.remove(); });
    uploads.jobs = uploads.jobs.filter(function (j) { return j !== job; });
    queueUploads(job.slug, failed.map(function (item) { return item.file; }), 0, failed.map(function (item) { return item.position; }));
  }

  // Fiche de la galerie (re)dessinée : ses lignes d'envoi y reviennent.
  function attachUploadRows(slug) {
    var queue = document.getElementById("ad-upload-queue");
    if (!queue || queue.getAttribute("data-slug") !== slug) return;
    // Une ligne « terminé » encore affichée y reste (elle s'efface seule).
    var shown = new Set(Array.prototype.slice.call(queue.children));
    queue.textContent = "";
    uploads.jobs.forEach(function (job) {
      if (job.slug !== slug) return;
      job.items.forEach(function (item) {
        if (item.status !== "done" || shown.has(item.row)) queue.appendChild(item.row);
      });
      if (job.settled && job.items.some(function (item) { return item.status === "failed"; })) {
        var failedCount = job.items.filter(function (item) { return item.status === "failed"; }).length;
        var retry = document.createElement("button");
        retry.type = "button";
        retry.className = "ad-btn ad-upload-retry";
        retry.textContent = L("Réessayer les " + failedCount + " photo" + (failedCount > 1 ? "s" : "") + " en échec",
          "Retry " + failedCount + " failed photo" + (failedCount > 1 ? "s" : ""),
        "Opnieuw proberen: " + failedCount + (failedCount > 1 ? " mislukte foto's" : " mislukte foto"));
        retry.addEventListener("click", function () { retryFailedUploads(job); });
        queue.appendChild(retry);
      }
    });
  }

  // Panneau en bas de l'écran : un envoi par galerie, sauf celle affichée
  // (sa fiche montre déjà le détail).
  var uploadPanelFrame = 0;
  function renderUploadPanel() {
    if (uploadPanelFrame) return;
    uploadPanelFrame = requestAnimationFrame(function () {
      uploadPanelFrame = 0;
      drawUploadPanel();
    });
  }

  function drawUploadPanel() {
    var panel = document.getElementById("ad-uploads-panel");
    if (!panel) {
      panel = document.createElement("aside");
      panel.id = "ad-uploads-panel";
      panel.className = "ad-uploads-panel";
      panel.setAttribute("aria-live", "polite");
      document.body.appendChild(panel);
      panel.addEventListener("click", function (event) {
        var toggle = event.target.closest("[data-uploads-toggle]");
        var retry = event.target.closest("[data-uploads-retry]");
        if (toggle) {
          uploads.collapsed = !uploads.collapsed;
          drawUploadPanel();
        } else if (retry) {
          var job = uploads.jobs[Number(retry.getAttribute("data-uploads-retry"))];
          if (job) retryFailedUploads(job);
        }
      });
    }
    var queue = document.getElementById("ad-upload-queue");
    var shownSlug = queue ? queue.getAttribute("data-slug") : null;
    var jobs = uploads.jobs.filter(function (job) { return job.slug !== shownSlug; });
    if (!jobs.length) {
      panel.hidden = true;
      return;
    }
    var pending = 0;
    var rows = jobs.map(function (job) {
      var total = job.items.length;
      var done = job.items.filter(function (item) { return item.status === "done"; }).length;
      var failed = job.items.filter(function (item) { return item.status === "failed"; }).length;
      var left = total - done - failed;
      pending += left;
      var status = left
        ? done + " / " + total + L(" envoyée" + (total > 1 ? "s" : ""), " uploaded")
        : failed ? L("terminé", "finished") : L("terminé ✓", "finished ✓");
      return '<li class="ad-uploads-job' + (failed ? " ad-uploads-job-failed" : "") + (left ? "" : " ad-uploads-job-done") + '">' +
        '<a href="#/g/' + encodeURIComponent(job.slug) + '" class="ad-uploads-title">' + esc(job.title) + "</a>" +
        '<span class="ad-uploads-count">' + status + (failed ? " · " + failed + L(" en échec", " failed") : "") + "</span>" +
        '<div class="ad-upload-bar"><div class="ad-upload-fill" style="width:' + Math.round(((done + failed) / total) * 100) + '%"></div></div>' +
        (failed && !left ? '<button type="button" class="ad-link-btn" data-uploads-retry="' + uploads.jobs.indexOf(job) + '">' + L("Réessayer", "Retry") + "</button>" : "") +
        "</li>";
    }).join("");
    panel.hidden = false;
    panel.classList.toggle("ad-uploads-collapsed", uploads.collapsed);
    panel.innerHTML =
      '<button type="button" class="ad-uploads-head" data-uploads-toggle aria-expanded="' + !uploads.collapsed + '">' +
      "<span>" + (pending
        ? L("Envoi de " + pending + " photo" + (pending > 1 ? "s" : "") + " en cours", "Uploading " + pending + " photo" + (pending > 1 ? "s" : ""),
        pending + (pending > 1 ? " foto's" : " foto") + " uploaden")
        : L("Envois terminés", "Uploads finished")) + "</span>" +
      '<span aria-hidden="true">' + (uploads.collapsed ? "▴" : "▾") + "</span></button>" +
      (uploads.collapsed ? "" : '<ul class="ad-uploads-list">' + rows + "</ul>" +
        (pending ? '<p class="ad-uploads-hint">' + L("Vous pouvez continuer à travailler : ne rechargez pas et ne fermez pas cette page.", "You can keep working: don't reload or close this page.") + "</p>" : ""));
  }

  // Fermer ou recharger la page couperait les envois : le navigateur demande.
  window.addEventListener("beforeunload", function (event) {
    var busy = uploads.jobs.some(function (job) { return job.items.some(uploadPending); });
    if (!busy) return;
    event.preventDefault();
    event.returnValue = "";
  });
  window.addEventListener("popstate", renderUploadPanel);
  // Changement d'écran (onglet, fiche) : le panneau montre ou cache la
  // galerie qu'on quitte ou qu'on ouvre.
  if (el.view && window.MutationObserver) new MutationObserver(renderUploadPanel).observe(el.view, { childList: true });


  document.getElementById("ad-check-photo").addEventListener("click", function () {
    renderDetect();
  });

  /* ---------- Création de galerie ---------- */
  // Le bouton « + Nouvelle galerie » lui-même est rendu dans renderList
  // (onglet Galeries) — ce formulaire reste partagé par toute l'appli.

  document.getElementById("ad-create-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    var errorBox = document.getElementById("ad-create-error");
    var submitBtn = document.getElementById("ad-create-submit");
    errorBox.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = L("Création…", "Creating…");

    var payload = {
      title: form.title.value.trim(),
      clientName: form.clientName.value.trim(),
      clientEmail: form.clientEmail.value.trim(),
      slug: form.slug.value.trim(),
      password: form.password.value.trim(),
      expires: form.expires.value || undefined,
      includedPhotos: form.includedPhotos.value.trim() || undefined,
      extraPhotoPrice: form.extraPhotoPrice.value.trim() || undefined,
      theme: form.theme.value || undefined,
      language: form.language.value === "en" || form.language.value === "nl" ? form.language.value : undefined,
      sessionType: form.sessionType.value || undefined,
    };

    try {
      var created = await api("POST", "/galleries", payload);
      closeModal("ad-create-modal");
      if (galleryForBooking) {
        var bookingId = galleryForBooking;
        galleryForBooking = "";
        await api("POST", "/booking/bookings/" + encodeURIComponent(bookingId) + "/gallery", { slug: created.slug || payload.slug })
          .catch(function (err) { toast(err.message, true); });
      }
      document.getElementById("ad-created-link").value = created.link;
      document.getElementById("ad-created-password").value = created.password;
      document.getElementById("ad-created-hint").hidden = created.link.indexOf("http") === 0;
      openModal("ad-created-modal");
      renderDetail(created.slug || payload.slug);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = L("Créer la galerie", "Create gallery");
    }
  });

  /* ---------- Connexion ---------- */

  document.getElementById("ad-show-signup").addEventListener("click", function () {
    showLoginCard("ad-signup-card");
  });
  document.getElementById("ad-show-login").addEventListener("click", function () {
    showLoginCard("ad-login-card");
  });
  document.getElementById("ad-show-forgot").addEventListener("click", function () {
    showLoginCard("ad-forgot-card");
  });
  document.getElementById("ad-forgot-back").addEventListener("click", function () {
    showLoginCard("ad-login-card");
  });

  document.getElementById("ad-signup-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    var errorBox = document.getElementById("ad-signup-error");
    var submitBtn = document.getElementById("ad-signup-submit");
    errorBox.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = L("Création…", "Creating…");

    try {
      var response = await fetch("/local/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: form.email.value.trim(),
          password: form.password.value,
          studioName: form.studioName.value.trim(),
          firstName: form.firstName.value.trim(),
          lastName: form.lastName.value.trim(),
          acceptTerms: form.acceptTerms.checked,
          referralCode: referralCode(),
          language: LANG,
          signupPage: signupArrival().page,
          signupSource: signupArrival().source,
        }),
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(serverText(data.error || "Inscription refusée"));
      try { localStorage.removeItem(REFERRAL_KEY); } catch (err) { /* rien à effacer */ }
      form.reset();
      // Premier écran : la galerie de démonstration, guide en tête.
      if (data.demoSlug) history.replaceState(null, "", location.pathname + "#/g/" + encodeURIComponent(data.demoSlug));
      showApp(data.photographer);
      bootstrap();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = L("Créer mon compte", "Create my account");
    }
  });

  document.getElementById("ad-login-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    var errorBox = document.getElementById("ad-login-error");
    var submitBtn = document.getElementById("ad-login-submit");
    errorBox.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = L("Connexion…", "Signing in…");

    try {
      var response = await fetch("/local/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value }),
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(serverText(data.error || "Connexion refusée"));
      form.reset();
      showApp(data.photographer);
      bootstrap();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = L("Se connecter", "Sign in");
    }
  });

  document.getElementById("ad-forgot-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    var messageBox = document.getElementById("ad-forgot-message");
    var submitBtn = document.getElementById("ad-forgot-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = L("Envoi…", "Sending…");

    try {
      var response = await fetch("/local/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.email.value.trim() }),
      });
      var data = await response.json().catch(function () { return {}; });
      // Toujours le même message, que le compte existe ou non — c'est le
      // Worker qui applique cette règle, l'interface ne fait que la refléter.
      messageBox.textContent = serverText(data.message || "Si un compte existe avec cette adresse, un lien vient d'être envoyé.");
      messageBox.hidden = false;
      form.reset();
    } catch (err) {
      messageBox.textContent = L("Connexion au serveur d'administration perdue.", "Lost connection to the admin server.");
      messageBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = L("Recevoir un lien", "Send me a link");
    }
  });

  var resetToken = new URLSearchParams(location.search).get("reset");

  document.getElementById("ad-reset-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.target;
    var errorBox = document.getElementById("ad-reset-error");
    var submitBtn = document.getElementById("ad-reset-submit");
    errorBox.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = L("Validation…", "Saving…");

    try {
      var response = await fetch("/local/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: resetToken, password: form.password.value }),
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(serverText(data.error || "Réinitialisation refusée"));
      form.reset();
      // Le lien ne doit plus jamais réapparaître dans l'URL (partagée,
      // mise en favori, historique du navigateur…) une fois utilisé.
      history.replaceState(null, "", location.pathname + location.hash);
      showApp(data.photographer);
      bootstrap();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = L("Valider le nouveau mot de passe", "Save new password");
    }
  });

  document.getElementById("ad-logout").addEventListener("click", async function () {
    try {
      await fetch("/local/auth/logout", { method: "POST" });
    } catch (err) {
      /* la déconnexion locale (écran de connexion) reste utile même si l'appel échoue */
    }
    showLogin();
  });

  /* ---------- Écoles, crèches et clubs (module photo de groupe) ---------- */

  var YEAR_STATUS = {
    draft: { text: "En préparation", cls: "ad-acc-status-muted" },
    open: { text: "En vente", cls: "ad-acc-status-ok" },
    closed: { text: "Ventes closes", cls: "ad-acc-status-warn" },
    archived: { text: "Archivée", cls: "ad-acc-status-muted" },
  };

  function schoolKindOf(data, kind) {
    return data.kinds[kind] || data.kinds.ecole;
  }

  // Date (epoch) → valeur d'un champ <input type="date"> (heure belge ≈ UTC).
  function dateInputValue(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toISOString().slice(0, 10);
  }

  // Année affichée par défaut : la plus récente.
  function currentYearOf(school) {
    return school.years[0] || null;
  }

  async function renderSchool(skipHash) {
    var groupMatch = /^#\/scolaire\/groupe\/([^/]+)$/.exec(location.hash);
    if (groupMatch) return renderSchoolGroup(decodeURIComponent(groupMatch[1]));
    var match = /^#\/scolaire\/([^/]+)(?:\/([^/]+))?$/.exec(location.hash);
    var schoolId = match ? decodeURIComponent(match[1]) : "";
    var yearId = match && match[2] ? decodeURIComponent(match[2]) : "";
    if (!skipHash && location.hash.indexOf("#/scolaire") !== 0) history.pushState(null, "", "#/scolaire");
    setActiveTab("school");
    el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    var data;
    try {
      data = await api("GET", "/school");
    } catch (err) {
      toast(err.message, true);
      return renderList();
    }
    if (!data.access.allowed) return renderSchoolTeaser(data);
    var school = schoolId && data.schools.find(function (s) { return s.id === schoolId; });
    if (school) return renderSchoolDetail(data, school, yearId);
    renderSchoolList(data);
  }

  function renderSchoolTeaser(data) {
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Écoles, crèches et clubs</h2>' +
      '<p class="ad-hint">Vendez vos photos de groupe : établissements, classes ou équipes, fiches parents avec QR, espace famille et commande groupée.</p></div></header>' +
      '<section class="ad-sc-teaser">' +
      "<p>Le module " + (data.access.launched ? "est" : "sera") + " inclus dans ces formules :</p>" +
      "<ul><li><strong>Scolaire</strong> : sans abonnement, 5 % sur les ventes scolaires, frais bancaires compris.</li>" +
      "<li><strong>Essentiel et Pro</strong> : votre abonnement, plus 5 % sur les ventes scolaires.</li>" +
      "<li><strong>Studio</strong> : 490 € par an, tout Pro plus le scolaire, sans commission.</li></ul>" +
      (data.access.launched
        ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-sc-to-plans">Voir les formules</button>'
        : '<p class="ad-hint">Bientôt disponible.</p>') +
      "</section>";
    var btn = document.getElementById("ad-sc-to-plans");
    if (btn) btn.addEventListener("click", function () { renderSubscription(); });
  }

  function schoolFormHtml(data, school) {
    var s = school || { kind: "ecole", name: "", address: "", contactName: "", contactEmail: "", contactPhone: "" };
    return (
      '<form class="ad-sc-form" id="ad-sc-form">' +
      '<div class="ad-seg" role="radiogroup" aria-label="Type d\'établissement">' +
      Object.keys(data.kinds).map(function (k) {
        return '<button type="button" class="ad-seg-btn" data-kind="' + k + '" aria-pressed="' + (s.kind === k) + '">' + esc(data.kinds[k].label) + "</button>";
      }).join("") +
      "</div>" +
      '<input type="hidden" name="kind" value="' + esc(s.kind) + '" />' +
      '<label class="ad-field"><span>Nom</span><input type="text" name="name" required maxlength="120" value="' + esc(s.name) + '" placeholder="École communale de Rotheux" /></label>' +
      '<label class="ad-field"><span>Adresse <em>(livraison des commandes groupées)</em></span><input type="text" name="address" maxlength="240" value="' + esc(s.address) + '" /></label>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Contact <em>(direction, responsable)</em></span><input type="text" name="contactName" maxlength="120" value="' + esc(s.contactName) + '" /></label>' +
      '<label class="ad-field"><span>Téléphone</span><input type="tel" name="contactPhone" maxlength="40" value="' + esc(s.contactPhone) + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>E-mail du contact</span><input type="email" name="contactEmail" maxlength="200" value="' + esc(s.contactEmail) + '" /></label>' +
      '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary">' + (school ? "Enregistrer" : "Ajouter l'établissement") + "</button>" +
      (school ? "" : '<button type="button" class="ad-btn" id="ad-sc-cancel">Annuler</button>') + "</div>" +
      "</form>"
    );
  }

  function wireSchoolForm(onSubmit) {
    var form = document.getElementById("ad-sc-form");
    form.querySelector(".ad-seg").addEventListener("click", function (event) {
      var btn = event.target.closest("[data-kind]");
      if (!btn) return;
      form.kind.value = btn.getAttribute("data-kind");
      this.querySelectorAll("[data-kind]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
    });
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await onSubmit({
          kind: form.kind.value, name: form.name.value, address: form.address.value,
          contactName: form.contactName.value, contactEmail: form.contactEmail.value, contactPhone: form.contactPhone.value,
        });
      } catch (err) {
        toast(err.message, true);
        submit.disabled = false;
      }
    });
  }

  // Fiches parents (une par enfant : portrait, code, QR, date limite), pour
  // toute l'année ou un seul groupe. Le code d'accès est attribué au premier
  // téléchargement, puis ne change plus.
  function couponsSectionHtml(year, group, kind, childCount) {
    var base = "/local/school/years/" + encodeURIComponent(year.id) + "/coupons?" + (group ? "group=" + encodeURIComponent(group.id) + "&" : "");
    // Classe, section, équipe : toutes féminines, « son » devant une voyelle.
    var groupName = kind.group.toLowerCase();
    var vowel = /^[aeéèêiîouy]/.test(groupName);
    return (
      '<section class="ad-sc-coupons"><div class="ad-section-header"><h3>Fiches parents' + (group ? "" : " · toutes les " + esc(kind.groups.toLowerCase())) + "</h3></div>" +
      '<p class="ad-hint">Une fiche par enfant : son portrait, ' + (group ? (vowel ? "l'" : "la ") : (vowel ? "son " : "sa ")) + esc(groupName) +
      ", la date limite, un code d'accès personnel et un QR code qui ouvre l'espace famille. À distribuer par l'établissement.</p>" +
      // Sans enfant, le serveur refuse les fiches : un lien de téléchargement
      // n'afficherait qu'un échec muet dans le navigateur.
      (childCount
        ? '<div class="ad-sc-actions">' +
          '<a class="ad-btn ad-btn-primary" href="' + base + 'format=pdf" download>PDF à imprimer (A4, 4 par feuille)</a>' +
          '<a class="ad-btn" href="' + base + 'format=lab" download>Images 10×15 pour le labo (ZIP)</a></div>'
        : '<p class="ad-hint ad-acc-warn">Les fiches seront prêtes dès que les photos d\'au moins une ' + esc(kind.group.toLowerCase()) +
          " auront été importées et regroupées par enfant.</p>") +
      '<p class="ad-hint">Le PDF regroupe les fiches ' + (group ? "" : esc(kind.group.toLowerCase()) + " par " + esc(kind.group.toLowerCase()) + ", ") +
      "chacune précédée d'une feuille-paquet (liste des enfants à cocher à la distribution) ; les images 10×15 se tirent comme des photos, rangées par dossier.</p>" +
      (year.orderDeadline ? "" : '<p class="ad-hint ad-acc-warn">Aucune date de commande groupée n\'est fixée : elle n\'apparaîtra pas sur les fiches.</p>') +
      "</section>"
    );
  }

  function renderSchoolList(data) {
    var cards = data.schools.map(function (s) {
      var kind = schoolKindOf(data, s.kind);
      var year = currentYearOf(s);
      var status = year && YEAR_STATUS[year.status];
      return (
        '<div class="ad-card" tabindex="0" role="link" data-school="' + esc(s.id) + '">' +
        '<p class="ad-sc-kind">' + esc(kind.label) + "</p>" +
        "<h3>" + esc(s.name) + "</h3>" +
        '<p class="ad-card-sub">' + (s.address ? esc(s.address) : "&nbsp;") + "</p>" +
        '<div class="ad-card-meta"><span>' + (year ? esc(year.label) + " · " + year.groups.length + " " + esc(year.groups.length > 1 ? kind.groups.toLowerCase() : kind.group.toLowerCase()) : "Aucune année") + "</span>" +
        (status ? '<span class="ad-acc-status ' + status.cls + '">' + status.text + "</span>" : "") + "</div>" +
        "</div>"
      );
    });
    el.view.innerHTML =
      '<div class="ad-section-header"><h2>Écoles, crèches et clubs</h2>' +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-sc-new">+ Nouvel établissement</button></div>' +
      '<div id="ad-sc-new-panel" hidden></div>' +
      (data.schools.length
        ? '<div class="ad-grid">' + cards.join("") + "</div>"
        : '<div class="ad-empty"><h2>Aucun établissement pour le moment</h2>' +
          "<p>Ajoutez une école, une crèche ou un club : vous y créerez ensuite ses classes, sections ou équipes pour l'année.</p></div>");

    el.view.querySelectorAll("[data-school]").forEach(function (card) {
      function open() {
        history.pushState(null, "", "#/scolaire/" + encodeURIComponent(card.getAttribute("data-school")));
        renderSchool(true);
      }
      card.addEventListener("click", open);
      card.addEventListener("keydown", function (e) { if (e.key === "Enter") open(); });
    });
    document.getElementById("ad-sc-new").addEventListener("click", function () {
      var panel = document.getElementById("ad-sc-new-panel");
      panel.hidden = false;
      panel.innerHTML = '<section><h3>Nouvel établissement</h3>' + schoolFormHtml(data, null) + "</section>";
      panel.querySelector('[name="name"]').focus();
      document.getElementById("ad-sc-cancel").addEventListener("click", function () { panel.hidden = true; panel.innerHTML = ""; });
      wireSchoolForm(async function (fields) {
        var created = await api("POST", "/school/schools", fields);
        toast("Établissement ajouté.");
        history.pushState(null, "", "#/scolaire/" + encodeURIComponent(created.id));
        renderSchool(true);
      });
    });
  }

  function renderSchoolDetail(data, school, yearId) {
    var kind = schoolKindOf(data, school.kind);
    var year = school.years.find(function (y) { return y.id === yearId; }) || currentYearOf(school);
    var yearsNav = school.years.map(function (y) {
      return '<button type="button" class="ad-seg-btn" data-year="' + esc(y.id) + '" aria-pressed="' + (year && y.id === year.id) + '">' + esc(y.label) + "</button>";
    }).join("");

    var groupsHtml = "";
    if (year) {
      groupsHtml = year.groups.length
        ? '<ul class="ad-sc-groups">' + year.groups.map(function (g) {
            return (
              '<li data-group="' + esc(g.id) + '">' +
              '<input type="text" class="ad-sc-in" data-field="name" maxlength="60" value="' + esc(g.name) + '" aria-label="Nom" />' +
              '<input type="text" class="ad-sc-in ad-sc-in-muted" data-field="leader" maxlength="80" value="' + esc(g.leader) + '" placeholder="' + esc(kind.leader) + '" aria-label="' + esc(kind.leader) + '" />' +
              '<button type="button" class="ad-btn ad-sc-open" data-open-group>' +
              (g.photoCount ? g.childrenCount + " enfant" + (g.childrenCount > 1 ? "s" : "") + " · " + g.photoCount + " photo" + (g.photoCount > 1 ? "s" : "") : "Importer les photos") +
              "</button>" +
              '<button type="button" class="ad-link-btn ad-sc-del" data-del-group aria-label="Supprimer ' + esc(g.name) + '">Supprimer</button>' +
              "</li>"
            );
          }).join("") + "</ul>"
        : '<p class="ad-hint">Aucun groupe pour cette année. Ajoutez-les ci-dessous, un par ligne.</p>';
    }

    el.view.innerHTML =
      '<p class="ad-sc-back"><button type="button" class="ad-link-btn" id="ad-sc-back">← Tous les établissements</button></p>' +
      '<header class="ad-detail-header"><div><p class="ad-sc-kind">' + esc(kind.label) + "</p><h2>" + esc(school.name) + "</h2>" +
      '<p class="ad-hint">' + esc([school.address, school.contactName, school.contactEmail, school.contactPhone].filter(Boolean).join(" · ") || "Coordonnées à compléter") + "</p></div>" +
      '<button type="button" class="ad-btn" id="ad-sc-edit">Modifier</button></header>' +
      '<div id="ad-sc-edit-panel" hidden></div>' +

      '<section><div class="ad-section-header"><h3>' + esc(kind.period) + "</h3>" +
      '<div class="ad-sc-years"><div class="ad-seg" id="ad-sc-years" role="group" aria-label="' + esc(kind.period) + '">' + yearsNav + "</div>" +
      '<button type="button" class="ad-btn" id="ad-sc-new-year">+ ' + (school.years.length ? "Année suivante" : "Nouvelle année") + "</button></div></div>" +
      (year
        ? '<div class="ad-field-row ad-sc-year-fields">' +
          '<label class="ad-field"><span>Statut</span><select id="ad-sc-status">' +
          Object.keys(YEAR_STATUS).map(function (k) { return '<option value="' + k + '"' + (year.status === k ? " selected" : "") + ">" + YEAR_STATUS[k].text + "</option>"; }).join("") +
          "</select></label>" +
          '<label class="ad-field"><span>Commande groupée jusqu\'au <em>(livrée à l\'établissement)</em></span><input type="date" id="ad-sc-deadline" value="' + dateInputValue(year.orderDeadline) + '" /></label>' +
          '<label class="ad-field"><span>Commande à domicile jusqu\'au <em>(facultatif)</em></span><input type="date" id="ad-sc-late" value="' + dateInputValue(year.lateDeadline) + '" /></label>' +
          "</div>" +
          '<label class="ad-sc-toggle ad-sc-reminders"><input type="checkbox" id="ad-sc-reminders"' + (year.familyReminders ? " checked" : "") + " /> " +
          "Rappeler par e-mail les familles qui n\'ont pas encore commandé (7 et 2 jours avant la date limite)</label>"
        : '<p class="ad-hint">Créez l\'année en cours pour y ajouter les ' + esc(kind.groups.toLowerCase()) + ".</p>") +
      "</section>" +

      (year
        ? '<section><div class="ad-section-header"><h3>' + esc(kind.groups) + " · " + esc(year.label) + " (" + year.groups.length + ")</h3></div>" +
          groupsHtml +
          '<form id="ad-sc-add-groups" class="ad-sc-add">' +
          '<label class="ad-field"><span>Ajouter des ' + esc(kind.groups.toLowerCase()) + ' <em>(une par ligne)</em></span>' +
          '<textarea name="names" rows="3" placeholder="' + esc(school.kind === "club" ? "U7\nU9\nU11" : school.kind === "creche" ? "Bébés\nMoyens\nGrands" : "M1\nM2\nP1") + '"></textarea></label>' +
          '<button type="submit" class="ad-btn ad-btn-primary">Ajouter</button></form>' +
          '<p class="ad-hint ad-sc-next">Ouvrez chaque ' + esc(kind.group.toLowerCase()) + " pour importer ses photos : Holypixx les regroupe par enfant d'après l'heure de prise de vue.</p>" +
          "</section>" +
          couponsSectionHtml(year, null, kind, year.groups.reduce(function (n, g) { return n + (g.childrenCount || 0); }, 0)) +
          '<div id="ad-sc-shop"><p class="ad-loading">Chargement de la boutique…</p></div>'
        : "") +

      '<section class="ad-sc-danger"><div class="ad-section-header"><h3>Supprimer</h3></div>' +
      '<p class="ad-hint">Supprime l\'établissement avec toutes ses années et ses ' + esc(kind.groups.toLowerCase()) + ".</p>" +
      '<div class="ad-sc-actions"><button type="button" class="ad-btn ad-btn-danger" id="ad-sc-delete">Supprimer l\'établissement</button>' +
      '<span id="ad-sc-delete-confirm" hidden><button type="button" class="ad-btn ad-btn-danger" id="ad-sc-delete-yes">Oui, supprimer définitivement</button> ' +
      '<button type="button" class="ad-btn" id="ad-sc-delete-no">Annuler</button></span></div></section>';

    function reload(newYearId) {
      history.replaceState(null, "", "#/scolaire/" + encodeURIComponent(school.id) + (newYearId ? "/" + encodeURIComponent(newYearId) : ""));
      renderSchool(true);
    }

    document.getElementById("ad-sc-back").addEventListener("click", function () {
      history.pushState(null, "", "#/scolaire");
      renderSchool(true);
    });
    document.getElementById("ad-sc-edit").addEventListener("click", function () {
      var panel = document.getElementById("ad-sc-edit-panel");
      panel.hidden = !panel.hidden;
      if (panel.hidden) return;
      panel.innerHTML = "<section>" + schoolFormHtml(data, school) + "</section>";
      wireSchoolForm(async function (fields) {
        await api("POST", "/school/schools/" + encodeURIComponent(school.id), fields);
        toast("Établissement enregistré.");
        reload(year && year.id);
      });
    });
    var yearsSeg = document.getElementById("ad-sc-years");
    yearsSeg.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-year]");
      if (btn) reload(btn.getAttribute("data-year"));
    });
    document.getElementById("ad-sc-new-year").addEventListener("click", async function () {
      this.disabled = true;
      try {
        var created = await api("POST", "/school/schools/" + encodeURIComponent(school.id) + "/years", {});
        toast("Année " + created.label + " créée" + (school.years.length ? ", avec les " + kind.groups.toLowerCase() + " de l'an dernier." : "."));
        reload(created.id);
      } catch (err) {
        toast(err.message, true);
        this.disabled = false;
      }
    });

    if (year) {
      async function saveYear(patch) {
        try {
          await api("POST", "/school/years/" + encodeURIComponent(year.id), patch);
          toast("Enregistré.");
        } catch (err) {
          toast(err.message, true);
        }
      }
      document.getElementById("ad-sc-status").addEventListener("change", function () { saveYear({ status: this.value }); });
      document.getElementById("ad-sc-deadline").addEventListener("change", function () { saveYear({ orderDeadline: this.value }); });
      document.getElementById("ad-sc-late").addEventListener("change", function () { saveYear({ lateDeadline: this.value }); });
      document.getElementById("ad-sc-reminders").addEventListener("change", function () { saveYear({ familyReminders: this.checked }); });

      el.view.querySelectorAll("[data-group]").forEach(function (li) {
        var id = li.getAttribute("data-group");
        li.querySelectorAll(".ad-sc-in").forEach(function (input) {
          input.addEventListener("change", async function () {
            var patch = {};
            patch[input.getAttribute("data-field")] = input.value;
            try {
              await api("POST", "/school/groups/" + encodeURIComponent(id), patch);
              toast("Enregistré.");
            } catch (err) {
              toast(err.message, true);
            }
          });
        });
        li.querySelector("[data-open-group]").addEventListener("click", function () {
          history.pushState(null, "", "#/scolaire/groupe/" + encodeURIComponent(id));
          renderSchool(true);
        });
        li.querySelector("[data-del-group]").addEventListener("click", async function () {
          try {
            await api("DELETE", "/school/groups/" + encodeURIComponent(id));
            reload(year.id);
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
      loadSchoolShop(year, kind);
      document.getElementById("ad-sc-add-groups").addEventListener("submit", async function (event) {
        event.preventDefault();
        var names = this.names.value.split(/\n/).map(function (n) { return n.trim(); }).filter(Boolean);
        if (!names.length) return;
        try {
          await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/groups", { names: names });
          toast(names.length + " " + (names.length > 1 ? kind.groups.toLowerCase() + " ajoutées" : kind.group.toLowerCase() + " ajoutée") + ".");
          reload(year.id);
        } catch (err) {
          toast(err.message, true);
        }
      });
    }

    document.getElementById("ad-sc-delete").addEventListener("click", function () {
      document.getElementById("ad-sc-delete-confirm").hidden = false;
      this.hidden = true;
    });
    document.getElementById("ad-sc-delete-no").addEventListener("click", function () {
      document.getElementById("ad-sc-delete-confirm").hidden = true;
      document.getElementById("ad-sc-delete").hidden = false;
    });
    document.getElementById("ad-sc-delete-yes").addEventListener("click", async function () {
      try {
        await api("DELETE", "/school/schools/" + encodeURIComponent(school.id));
        toast("Établissement supprimé.");
        history.pushState(null, "", "#/scolaire");
        renderSchool(true);
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  /* ---------- Boutique d'une année : gamme, prix, commandes ---------- */

  var SCHOOL_SCOPES = { portrait: "Portrait de l'enfant", group: "Photo de groupe", all: "Toutes les photos de l'enfant (pack)" };

  async function loadSchoolShop(year, kind) {
    var host = document.getElementById("ad-sc-shop");
    if (!host) return;
    var shop;
    try {
      shop = await api("GET", "/school/years/" + encodeURIComponent(year.id) + "/shop");
    } catch (err) {
      host.innerHTML = '<p class="ad-hint ad-acc-warn">' + esc(err.message) + "</p>";
      return;
    }
    // On a pu changer de vue pendant le chargement : la section n'existe plus.
    if (!host.isConnected) return;
    renderSchoolShop(host, year, kind, shop);
  }

  function schoolProductRowHtml(p, shop) {
    return (
      '<li data-product="' + esc(p.id) + '"' + (p.active ? "" : ' class="ad-sc-off"') + ">" +
      '<div class="ad-sc-prod-main">' +
      '<input type="text" class="ad-sc-in" data-pfield="name" maxlength="80" value="' + esc(p.name) + '" aria-label="Nom du produit" />' +
      '<input type="text" class="ad-sc-in ad-sc-in-muted" data-pfield="description" maxlength="240" value="' + esc(p.description) + '" placeholder="Contenu, format…" aria-label="Description" />' +
      "</div>" +
      '<span class="ad-sc-tag">' + esc(shop.kinds[p.kind] || p.kind) + " · " + esc(p.scope === "group" ? "groupe" : p.scope === "all" ? "pack toutes les photos" : "portrait") + "</span>" +
      '<label class="ad-sc-price"><input type="text" inputmode="decimal" class="ad-sc-in" data-pfield="price" value="' + eurosInput(p.priceCents).replace(".", ",") + '" aria-label="Prix en euros" /> €</label>' +
      '<label class="ad-sc-toggle"><input type="checkbox" data-pfield="active"' + (p.active ? " checked" : "") + " /> En vente</label>" +
      '<span class="ad-sc-move" role="group" aria-label="Ordre d\'affichage"><button type="button" class="ad-link-btn" data-move="-1" aria-label="Monter ' + esc(p.name) + '">↑</button>' +
      '<button type="button" class="ad-link-btn" data-move="1" aria-label="Descendre ' + esc(p.name) + '">↓</button></span>' +
      '<button type="button" class="ad-link-btn ad-sc-del" data-del-product aria-label="Supprimer ' + esc(p.name) + '">Supprimer</button>' +
      '<div class="ad-sc-prod-lab">' + (p.preview ? '<img class="ad-sc-prod-thumb" src="' + esc(labPreviewUrl(p.preview)) + '" alt="Visuel de la planche" loading="lazy" />' : "") + (p.kind === "numerique"
        ? '<span class="ad-hint">Labo : rien à imprimer (téléchargé par la famille)</span>'
        : '<span class="' + (p.labItems.length ? "ad-hint" : "ad-hint ad-acc-warn") + '">Labo : ' + esc(labItemsSummary(p.labItems)) + "</span> " +
          '<button type="button" class="ad-link-btn" data-lab-product>' + (p.labItems.length ? "Modifier" : "Indiquer") + "</button>") +
      '<div class="ad-sc-lab-editor" hidden></div></div>' +
      "</li>"
    );
  }

  var PAPER_NAMES = { 1: "brillant", 2: "lustré" };
  var schoolLabCatalogue = null;

  function labPreviewUrl(path) {
    return path ? state.config.api + path : "";
  }

  function labItemsSummary(items) {
    if (!items || !items.length) return "à indiquer (ce que BePhoto imprime pour un exemplaire)";
    return items.map(function (i) {
      return i.quantity + "× " + (i.label || "produit " + i.idproduct) + " " + (PAPER_NAMES[i.idpaper] || "");
    }).join(" + ");
  }

  // Nom court d'un élément de composition (résumé, nom de fichier au labo).
  function labLabel(entry) {
    return entry.planche ? "Planche " + entry.sheet + " n°" + entry.idproduct : entry.name;
  }

  function labEntry(idproduct) {
    if (!schoolLabCatalogue) return null;
    return schoolLabCatalogue.planches.concat(schoolLabCatalogue.others).find(function (c) { return c.idproduct === idproduct; }) || null;
  }

  // Coût labo d'une composition : fourchette (paliers de la grille pour les
  // planches, prix du papier pour les autres produits), ou null si inconnu.
  function labCostRange(items) {
    var min = 0, max = 0;
    for (var k = 0; k < items.length; k++) {
      var entry = labEntry(items[k].idproduct);
      if (!entry) return null;
      if (entry.planche) {
        min += entry.minCents * items[k].quantity;
        max += entry.maxCents * items[k].quantity;
      } else {
        var price = entry.prices.find(function (pr) { return pr.idpaper === items[k].idpaper; });
        if (!price) return null;
        min += price.cents * items[k].quantity;
        max += price.cents * items[k].quantity;
      }
    }
    return { min: min, max: max };
  }

  function eurosRange(r) {
    return r.min === r.max ? formatEuros(r.min) : formatEuros(r.min) + " à " + formatEuros(r.max);
  }

  // Menu déroulant illustré : un bouton qui montre le choix (vignette, nom,
  // détail) et une liste à vignettes. Clavier : flèches, Entrée, Échap.
  function visualSelect(host, opts) {
    var current = opts.value;
    host.className = "ad-vsel";
    function itemHtml(o) {
      return (o.img ? '<img src="' + esc(o.img) + '" alt="" loading="lazy" />' : '<span class="ad-vsel-noimg" aria-hidden="true"></span>') +
        '<span class="ad-vsel-text"><strong>' + esc(o.label) + "</strong>" + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</span>";
    }
    var selected = function () { return opts.options.find(function (o) { return o.value === current; }); };
    var groups = [];
    opts.options.forEach(function (o) {
      var g = groups.find(function (x) { return x.name === (o.group || ""); });
      if (!g) groups.push(g = { name: o.group || "", items: [] });
      g.items.push(o);
    });
    host.innerHTML =
      '<button type="button" class="ad-vsel-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="' + esc(opts.ariaLabel) + '"></button>' +
      '<div class="ad-vsel-pop" hidden><ul role="listbox" tabindex="-1" aria-label="' + esc(opts.ariaLabel) + '">' +
      groups.map(function (g) {
        return (g.name ? '<li class="ad-vsel-group" role="presentation">' + esc(g.name) + "</li>" : "") +
          g.items.map(function (o) {
            return '<li role="option" tabindex="-1" data-value="' + esc(String(o.value)) + '" aria-selected="' + (o.value === current) + '">' + itemHtml(o) + "</li>";
          }).join("");
      }).join("") + "</ul></div>";
    var btn = host.querySelector(".ad-vsel-btn");
    var pop = host.querySelector(".ad-vsel-pop");
    var optionsEls = Array.prototype.slice.call(host.querySelectorAll('[role="option"]'));
    function paint() {
      var o = selected();
      btn.innerHTML = (o ? itemHtml(o) : '<span class="ad-vsel-noimg" aria-hidden="true"></span><span class="ad-vsel-text"><strong>' + esc(opts.placeholder) + "</strong></span>") + '<span class="ad-vsel-caret" aria-hidden="true">▾</span>';
      optionsEls.forEach(function (li) { li.setAttribute("aria-selected", String(li.getAttribute("data-value") === String(current))); });
    }
    function outside(event) { if (!host.contains(event.target)) close(); }
    function open() {
      pop.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("mousedown", outside);
      var target = optionsEls.find(function (li) { return li.getAttribute("aria-selected") === "true"; }) || optionsEls[0];
      if (target) target.focus();
    }
    function close(refocus) {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("mousedown", outside);
      if (refocus) btn.focus();
    }
    function choose(li) {
      var o = opts.options.find(function (x) { return String(x.value) === li.getAttribute("data-value"); });
      current = o.value;
      paint();
      close(true);
      opts.onChange(o.value);
    }
    btn.addEventListener("click", function () { if (pop.hidden) open(); else close(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "ArrowDown") { e.preventDefault(); open(); } });
    optionsEls.forEach(function (li, i) {
      li.addEventListener("click", function () { choose(li); });
      li.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" && optionsEls[i + 1]) { e.preventDefault(); optionsEls[i + 1].focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); (optionsEls[i - 1] || btn).focus(); }
        else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(li); }
        else if (e.key === "Escape" || e.key === "Tab") { close(e.key === "Escape"); }
      });
    });
    paint();
  }

  // Composition labo d'un produit : ce que BePhoto imprime pour UN
  // exemplaire. Les planches (montages composés par le labo à partir d'une
  // seule photo) se choisissent sur leur visuel ; coût et marge s'affichent.
  async function openLabEditor(li, product, onSaved) {
    var box = li.querySelector(".ad-sc-lab-editor");
    if (!box.hidden) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<p class="ad-loading">Catalogue BePhoto…</p>';
    if (!schoolLabCatalogue) {
      try {
        schoolLabCatalogue = await api("GET", "/school/lab/catalogue");
      } catch (err) {
        box.innerHTML = '<p class="ad-hint ad-acc-warn">' + esc(err.message) + "</p>";
        return;
      }
    }
    var cat = schoolLabCatalogue;
    var options = cat.planches.map(function (c) {
      return { value: c.idproduct, label: c.name, sub: "Sur " + c.sheet + " · n° " + c.idproduct + " · " + eurosRange({ min: c.minCents, max: c.maxCents }), img: labPreviewUrl(c.preview), group: "Planches composées par le labo" };
    }).concat(cat.others.map(function (c) {
      var prices = c.prices.map(function (pr) { return pr.cents; });
      return { value: c.idproduct, label: c.name, sub: "n° " + c.idproduct + (c.dimensions ? " · " + c.dimensions + " mm" : "") + (prices.length ? " · " + eurosRange({ min: Math.min.apply(null, prices), max: Math.max.apply(null, prices) }) : ""), img: "", group: c.montage ? "Montages de votre compte BePhoto" : "Tirages et autres produits BePhoto", montage: Boolean(c.montage) };
    }).sort(function (x, y) { return (y.montage ? 1 : 0) - (x.montage ? 1 : 0); }));
    var rows = product.labItems.length ? product.labItems.map(function (i) { return Object.assign({}, i); }) : [{ idproduct: 0, idpaper: 1, quantity: 1 }];
    function draw() {
      var filled = rows.filter(function (r) { return r.idproduct; });
      var cost = filled.length ? labCostRange(filled) : null;
      box.innerHTML =
        '<p class="ad-hint">Pour <strong>un</strong> exemplaire de « ' + esc(product.name) + " », BePhoto imprime :</p>" +
        (cat.warning ? '<p class="ad-hint ad-acc-warn">' + esc(cat.warning) + "</p>" : "") +
        rows.map(function (r, i) {
          var entry = labEntry(r.idproduct);
          var papers = entry && !entry.planche && entry.prices.length ? entry.prices : [{ idpaper: 1 }, { idpaper: 2 }];
          return '<div class="ad-sc-lab-row" data-row="' + i + '">' +
            '<input type="number" min="1" max="50" value="' + r.quantity + '" data-f="quantity" aria-label="Quantité" />' +
            '<span aria-hidden="true">×</span>' +
            '<div data-vsel></div>' +
            '<select data-f="idpaper" aria-label="Papier">' + papers.map(function (pp) {
              return '<option value="' + pp.idpaper + '"' + (pp.idpaper === r.idpaper ? " selected" : "") + ">" + esc((PAPER_NAMES[pp.idpaper] || "papier " + pp.idpaper) + (pp.cents !== undefined ? " · " + formatEuros(pp.cents) : "")) + "</option>";
            }).join("") + "</select>" +
            '<button type="button" class="ad-link-btn ad-sc-del" data-remove-row aria-label="Retirer">Retirer</button></div>';
        }).join("") +
        '<div class="ad-sc-actions"><button type="button" class="ad-link-btn" data-add-row>+ Ajouter une planche ou un tirage</button>' +
        (cost ? '<span class="ad-hint" data-lab-cost>Coût labo ≈ ' + eurosRange(cost) + " · marge ≈ " + eurosRange({ min: product.priceCents - cost.max, max: product.priceCents - cost.min }) +
          " (selon la taille du lot, avant pochette et livraison)</span>" : "") +
        "</div>" +
        (cat.connected ? "" : '<p class="ad-hint">Sans compte BePhoto connecté, seules les planches de la grille publique sont proposées.</p>') +
        '<div class="ad-sc-actions"><button type="button" class="ad-btn ad-btn-primary" data-save-lab>Enregistrer</button>' +
        '<button type="button" class="ad-btn" data-cancel-lab>Annuler</button></div>';
      box.querySelectorAll(".ad-sc-lab-row").forEach(function (rowEl) {
        var i = Number(rowEl.getAttribute("data-row"));
        visualSelect(rowEl.querySelector("[data-vsel]"), {
          options: options, value: rows[i].idproduct || null, placeholder: "Choisir une planche ou un tirage…", ariaLabel: "Produit BePhoto",
          onChange: function (value) {
            rows[i].idproduct = value;
            var entry = labEntry(value);
            rows[i].label = entry ? labLabel(entry) : "";
            if (entry && !entry.planche && entry.prices.length && !entry.prices.some(function (pp) { return pp.idpaper === rows[i].idpaper; })) rows[i].idpaper = entry.prices[0].idpaper;
            draw();
          },
        });
        rowEl.querySelectorAll("[data-f]").forEach(function (input) {
          input.addEventListener("change", function () {
            rows[i][input.getAttribute("data-f")] = Number(input.value);
            draw();
          });
        });
        rowEl.querySelector("[data-remove-row]").addEventListener("click", function () { rows.splice(i, 1); draw(); });
      });
      box.querySelector("[data-add-row]").addEventListener("click", function () { rows.push({ idproduct: 0, idpaper: 1, quantity: 1 }); draw(); });
      box.querySelector("[data-cancel-lab]").addEventListener("click", function () { box.hidden = true; });
      box.querySelector("[data-save-lab]").addEventListener("click", async function () {
        var items = rows.filter(function (r) { return r.idproduct; }).map(function (r) {
          var entry = labEntry(r.idproduct);
          return { idproduct: r.idproduct, idpaper: r.idpaper, quantity: r.quantity, label: entry ? labLabel(entry) : r.label || "" };
        });
        try {
          await api("POST", "/school/products/" + encodeURIComponent(product.id) + "/lab", { items: items });
          toast("Composition labo enregistrée.");
          onSaved();
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
    draw();
  }

  /* ---------- Envois au labo : lots, compte BePhoto ---------- */

  var BATCH_STATUS = {
    ready: { text: "Prêt", cls: "ad-acc-status-trial" },
    sending: { text: "Envoi en cours", cls: "ad-acc-status-warn" },
    priced: { text: "Prix à confirmer", cls: "ad-acc-status-warn" },
    sent: { text: "Parti", cls: "ad-acc-status-ok" },
  };
  var LAB_SHIPPING = {
    school: "Livrer à l'établissement",
    account: "Livrer à l'adresse de mon compte BePhoto",
    pickup: "Enlèvement chez BePhoto",
    home: "Une commande par famille, livrée chez elle",
  };

  // Montant insécable (le symbole ne passe pas seul à la ligne).
  function labEuros(cents) { return formatEuros(cents).replace(/ /g, "\u00a0"); }

  // Prix annoncé par BePhoto (avant confirmation, puis total facturé).
  function labTotalText(t) {
    if (!t) return "";
    var plural = function (n, word) { return n + " " + word + (n > 1 ? "s" : ""); };
    var what = t.envelopes ? plural(t.envelopes, "enveloppe") : t.orders > 1 ? plural(t.orders, "commande") : "";
    if (t.totalCents !== null && t.totalCents !== undefined) {
      return "Total BePhoto : " + labEuros(t.totalCents) + (t.envelopes ? " · " + plural(t.envelopes, "enveloppe") : "");
    }
    return "Prix BePhoto : tirages " + labEuros(t.productsCents) +
      (t.feesCents ? " + frais d'enveloppes " + labEuros(t.feesCents) + " (" + plural(t.feeEnvelopeCount, "enveloppe") + " sous le minimum du compte)" : "") +
      ", hors livraison" + (what ? " · " + what : "");
  }

  async function loadSchoolLab(year, kind) {
    var host = document.getElementById("ad-sc-lab");
    if (!host) return;
    var data;
    try {
      data = await api("GET", "/school/years/" + encodeURIComponent(year.id) + "/batches");
    } catch (err) {
      host.innerHTML = '<p class="ad-hint ad-acc-warn">' + esc(err.message) + "</p>";
      return;
    }
    if (!host.isConnected) return;
    renderSchoolLab(host, year, kind, data);
  }

  function renderSchoolLab(host, year, kind, data) {
    var base = "/local/school/years/" + encodeURIComponent(year.id) + "/production?batch=";
    var connected = data.lab.connected;
    var pendingCard = function (delivery, title, hint) {
      var p = data.pending[delivery];
      return '<div class="ad-sc-pending">' +
        "<div><strong>" + esc(title) + "</strong><span>" + (p.lines
          ? p.quantity + " article" + (p.quantity > 1 ? "s" : "") + " · " + p.children + " enfant" + (p.children > 1 ? "s" : "") + " · " + p.orders + " commande" + (p.orders > 1 ? "s" : "")
          : "Rien en attente") + "</span>" + (hint ? '<span class="ad-hint">' + esc(hint) + "</span>" : "") + "</div>" +
        '<button type="button" class="ad-btn' + (p.lines ? " ad-btn-primary" : "") + '" data-new-batch="' + delivery + '"' + (p.lines ? "" : " disabled") + ">Préparer un lot</button></div>";
    };
    var shipSelect = function (b) {
      var choices = (data.schoolAddress ? ["school"] : []).concat(["account", "pickup"]);
      return '<label class="ad-sc-ship"><span class="ad-visually-hidden">Livraison du lot ' + b.number + '</span><select data-ship="' + esc(b.id) + '">' +
        choices.map(function (c) { return '<option value="' + c + '">' + esc(LAB_SHIPPING[c]) + "</option>"; }).join("") + "</select></label>";
    };
    var rows = data.batches.map(function (b) {
      var st = BATCH_STATUS[b.status] || BATCH_STATUS.ready;
      var labRef = b.labOrders.length > 1 ? b.labOrders.length + " commandes BePhoto" : "BePhoto n° " + esc(b.labOrderId);
      var statusText = b.status === "sent"
        ? "Parti le " + new Date(b.sentAt * 1000).toLocaleDateString("fr-BE") + (b.lab === "bephoto" ? " · " + labRef : " · à la main") +
          (b.labTotal ? "<br />" + esc(labTotalText(b.labTotal)) : "")
        : b.status === "sending" ? "Transmission : " + b.progress.sent + " / " + b.progress.total + " étapes"
        : b.status === "priced" ? esc(labTotalText(b.labTotal)) + (b.shipping && LAB_SHIPPING[b.shipping] ? "<br />" + esc(LAB_SHIPPING[b.shipping]) : "") +
          (b.labTotal && b.labTotal.feeEnvelopes && b.labTotal.feeEnvelopes.length
            ? '<details class="ad-sc-fees"><summary>Enveloppes sous le minimum</summary><ul>' + b.labTotal.feeEnvelopes.map(function (f) {
                return "<li>" + esc(f.label) + " · " + f.prints + " tirage" + (f.prints > 1 ? "s" : "") + " · " + labEuros(f.feeCents) + "</li>";
              }).join("") + "</ul></details>"
            : "")
        : "Prêt à partir";
      var actions = '<a class="ad-link-btn" href="' + base + encodeURIComponent(b.id) + '" download>Fichier (ZIP)</a>';
      if (b.status === "ready") {
        if (connected) {
          actions += (b.delivery === "school" ? " " + shipSelect(b) : "") +
            ' <button type="button" class="ad-link-btn" data-estimate="' + esc(b.id) + '">Estimer le prix</button>' +
            ' <button type="button" class="ad-btn ad-btn-primary ad-sc-mini" data-send-batch="' + esc(b.id) + '" data-number="' + b.number + '">Envoyer à BePhoto</button>';
        }
        actions += ' <button type="button" class="ad-link-btn" data-mark-sent="' + esc(b.id) + '">Marquer comme parti</button>' +
          ' <button type="button" class="ad-link-btn ad-sc-del" data-cancel-batch="' + esc(b.id) + '">Annuler</button>';
      } else if (b.status === "sending") {
        actions += ' <button type="button" class="ad-btn ad-btn-primary ad-sc-mini" data-send-batch="' + esc(b.id) + '" data-number="' + b.number + '">Reprendre l\'envoi</button>';
      } else if (b.status === "priced") {
        actions += ' <button type="button" class="ad-btn ad-btn-primary ad-sc-mini" data-confirm-batch="' + esc(b.id) + '" data-number="' + b.number + '">Confirmer la commande</button>' +
          ' <button type="button" class="ad-link-btn ad-sc-del" data-cancel-batch="' + esc(b.id) + '">Annuler</button>';
      }
      return "<tr><td><strong>Lot " + b.number + "</strong></td>" +
        "<td>" + (b.delivery === "home" ? "À domicile" : "École") + "</td>" +
        '<td class="ad-num">' + b.quantity + "</td>" +
        '<td class="ad-num">' + b.children + "</td>" +
        '<td><span class="ad-acc-status ' + st.cls + '">' + st.text + '</span> <span class="ad-hint" data-batch-status="' + esc(b.id) + '">' + statusText + "</span>" +
        (b.error ? '<br /><span class="ad-hint ad-acc-warn">' + esc(b.error) + "</span>" : "") + "</td>" +
        '<td class="ad-sc-batch-actions">' + actions + "</td></tr>";
    }).join("");

    host.innerHTML =
      '<section class="ad-sc-shop"><div class="ad-section-header"><h3>Envois au labo · ' + esc(year.label) + "</h3></div>" +
      '<p class="ad-hint">Conseil du labo : regroupez les commandes une ou deux fois pendant la vente (toutes les deux semaines, par exemple) plutôt que de les envoyer une à une. Un article ne part qu\'une fois : il entre dans un seul lot.</p>' +
      '<div class="ad-sc-pendings">' +
      pendingCard("school", "À livrer à l'établissement", connected ? "Une enveloppe par enfant, triée par classe" : "") +
      pendingCard("home", "À livrer à domicile", connected ? "Une commande BePhoto par famille, livrée chez elle" : "Adresse des familles dans le fichier du lot") +
      "</div>" +
      (data.unmappedProducts.length
        ? '<p class="ad-hint ad-acc-warn">Pour envoyer à BePhoto, indiquez ce que le labo imprime pour : ' + esc(data.unmappedProducts.join(", ")) + " (Gamme et prix → Labo).</p>"
        : "") +
      (data.batches.length
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Lot</th><th>Livraison</th><th class="ad-num">Articles</th><th class="ad-num">Enfants</th><th>Statut</th><th><span class="ad-visually-hidden">Actions</span></th></tr></thead><tbody>' + rows + "</tbody></table></div>"
        : '<p class="ad-hint">Aucun lot pour l\'instant.</p>') +
      '<div class="ad-sc-labacct">' +
      (connected
        ? "<p><strong>Compte BePhoto connecté</strong> · " + (data.lab.method === "key" ? "par clé d'API" : esc(data.lab.email)) + ' <button type="button" class="ad-link-btn" id="ad-sc-lab-off">Déconnecter</button></p>' +
          '<p class="ad-hint">Vos lots partent directement chez BePhoto, qui vous facture l\'impression : pour l\'établissement, une enveloppe par enfant, triée par classe, avec son nom sur l\'étiquette ; à domicile, une commande par famille, livrée à son adresse, avec le nom de l\'enfant au dos des photos. BePhoto annonce son prix avant toute impression : rien ne part sans votre confirmation.</p>' +
          (data.lab.method === "password" ? '<p class="ad-hint">Conseil : demandez une clé d\'API à BePhoto, puis reconnectez-vous avec elle. Holypixx ne gardera plus votre mot de passe.</p>' : "")
        : '<form id="ad-sc-lab-form" class="ad-sc-lab-form" data-mode="key"><p><strong>Connecter votre compte BePhoto</strong> <span class="ad-hint">(facultatif)</span></p>' +
          '<p class="ad-hint">Pour envoyer vos lots directement au labo. BePhoto fournit une clé d\'API sur demande, pour votre compte. Elle est chiffrée et ne s\'affiche plus jamais ; c\'est vous que BePhoto facture.</p>' +
          '<label class="ad-field" data-lab-mode="key"><span>Clé d\'API BePhoto</span><input type="password" name="apiKey" required autocomplete="off" spellcheck="false" /></label>' +
          '<label class="ad-field" data-lab-mode="password" hidden><span>E-mail du compte BePhoto</span><input type="email" name="email" autocomplete="off" /></label>' +
          '<label class="ad-field" data-lab-mode="password" hidden><span>Mot de passe</span><input type="password" name="password" autocomplete="new-password" /></label>' +
          '<div class="ad-sc-lab-form-actions"><button type="submit" class="ad-btn">Connecter</button> <button type="button" class="ad-link-btn" id="ad-sc-lab-mode">Pas encore de clé ? Utiliser l\'e-mail et le mot de passe</button></div></form>') +
      "</div></section>";

    function refresh() { loadSchoolLab(year, kind); }
    function statusEl(id) { return host.querySelector('[data-batch-status="' + id + '"]'); }

    // Rappelle l'envoi jusqu'au bout, ou jusqu'au prix à confirmer.
    async function runSend(id, number, body) {
      var status = statusEl(id);
      for (var guard = 0; guard < 2000; guard++) {
        var step = await api("POST", "/school/batches/" + encodeURIComponent(id) + "/send", body || {});
        if (status) status.textContent = step.done ? "Terminé" : step.awaiting ? "Prix reçu" : "Transmission : " + step.sent + " / " + step.total + " étapes";
        if (step.done) { toast("Lot " + number + " confirmé chez BePhoto : il part en production."); return; }
        if (step.awaiting) { toast("Lot " + number + " transmis. Vérifiez le prix annoncé par BePhoto, puis confirmez."); return; }
      }
    }

    host.querySelectorAll("[data-new-batch]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        btn.disabled = true;
        try {
          var created = await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/batches", { delivery: btn.getAttribute("data-new-batch") });
          toast("Lot " + created.number + " préparé.");
          refresh();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
    host.querySelectorAll("[data-mark-sent]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        try {
          await api("POST", "/school/batches/" + encodeURIComponent(btn.getAttribute("data-mark-sent")), { status: "sent" });
          refresh();
        } catch (err) { toast(err.message, true); }
      });
    });
    host.querySelectorAll("[data-cancel-batch]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        if (btn.getAttribute("data-confirm") !== "1") {
          btn.setAttribute("data-confirm", "1");
          btn.textContent = "Confirmer l'annulation";
          return;
        }
        try {
          await api("DELETE", "/school/batches/" + encodeURIComponent(btn.getAttribute("data-cancel-batch")));
          toast("Lot annulé : ses articles sont de nouveau en attente.");
          refresh();
        } catch (err) { toast(err.message, true); }
      });
    });
    var shippingFor = function (id) {
      var select = host.querySelector('[data-ship="' + id + '"]');
      return select ? { shipping: select.value } : {};
    };
    host.querySelectorAll("[data-estimate]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-estimate");
        var status = statusEl(id);
        btn.disabled = true;
        if (status) status.textContent = "Estimation chez BePhoto…";
        try {
          var e = await api("POST", "/school/batches/" + encodeURIComponent(id) + "/estimate", shippingFor(id));
          if (status) status.textContent = "Estimation : tirages " + labEuros(e.productsCents) + " + livraison " + labEuros(e.shippingCents) +
            " = " + labEuros(e.totalCents) + (e.estimated < e.orders ? " (" + e.estimated + " commandes sur " + e.orders + ")" : "") +
            (e.envelopes ? ", hors frais d'enveloppes éventuels" : "") + ".";
        } catch (err) {
          if (status) status.textContent = "Prêt à partir";
          toast(err.message, true);
        }
        btn.disabled = false;
      });
    });
    host.querySelectorAll("[data-send-batch]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-send-batch");
        btn.disabled = true;
        try {
          await runSend(id, btn.getAttribute("data-number"), shippingFor(id));
        } catch (err) {
          toast(err.message, true);
        }
        refresh();
      });
    });
    host.querySelectorAll("[data-confirm-batch]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-confirm-batch");
        if (btn.getAttribute("data-confirm") !== "1") {
          btn.setAttribute("data-confirm", "1");
          btn.textContent = "Sûr ? BePhoto imprime et vous facture";
          return;
        }
        btn.disabled = true;
        try {
          await api("POST", "/school/batches/" + encodeURIComponent(id) + "/confirm", {});
          await runSend(id, btn.getAttribute("data-number"));
        } catch (err) {
          toast(err.message, true);
        }
        refresh();
      });
    });
    var form = document.getElementById("ad-sc-lab-form");
    var modeBtn = document.getElementById("ad-sc-lab-mode");
    if (modeBtn) modeBtn.addEventListener("click", function () {
      var mode = form.getAttribute("data-mode") === "key" ? "password" : "key";
      form.setAttribute("data-mode", mode);
      form.querySelectorAll("[data-lab-mode]").forEach(function (label) {
        var on = label.getAttribute("data-lab-mode") === mode;
        label.hidden = !on;
        label.querySelector("input").required = on;
      });
      modeBtn.textContent = mode === "key" ? "Pas encore de clé ? Utiliser l'e-mail et le mot de passe" : "J'ai une clé d'API BePhoto";
    });
    if (form) form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await api("POST", "/school/lab", form.getAttribute("data-mode") === "key"
          ? { apiKey: form.apiKey.value }
          : { email: form.email.value, password: form.password.value });
        schoolLabCatalogue = null;
        toast("Compte BePhoto connecté.");
        refresh();
      } catch (err) {
        toast(err.message, true);
        submit.disabled = false;
      }
    });
    var off = document.getElementById("ad-sc-lab-off");
    if (off) off.addEventListener("click", async function () {
      try {
        await api("DELETE", "/school/lab");
        schoolLabCatalogue = null;
        toast("Compte BePhoto déconnecté.");
        refresh();
      } catch (err) { toast(err.message, true); }
    });
  }

  // Rappels envoyés aux familles pour l'année (schoolreminders.js).
  function remindersLineHtml(shop) {
    if (!shop.familyReminders) return '<p class="ad-hint" id="ad-sc-reminders-stats">Rappels aux familles désactivés pour cette année.</p>';
    var r = shop.reminders || {};
    var parts = [["j7", "à 7 jours"], ["j2", "à 2 jours"], ["late2", "avant la fin des commandes à domicile"]]
      .filter(function (k) { return r[k[0]]; })
      .map(function (k) { return r[k[0]].families + " famille" + (r[k[0]].families > 1 ? "s" : "") + " " + k[1]; });
    return '<p class="ad-hint" id="ad-sc-reminders-stats">' + (parts.length
      ? "Rappels envoyés : " + esc(parts.join(", ")) + "."
      : "Rappels aux familles : le premier part 7 jours avant la date limite, aux familles qui ont ouvert leur espace sans commander.") + "</p>";
  }

  function renderSchoolShop(host, year, kind, shop) {
    var t = shop.totals;
    var groupWord = kind.group.toLowerCase();
    var productsHtml = shop.products.length
      ? '<ul class="ad-sc-products">' + shop.products.map(function (p) { return schoolProductRowHtml(p, shop); }).join("") + "</ul>"
      : '<div class="ad-sc-empty-shop"><p>Aucun produit pour cette année. Partez d\'une gamme type (pochettes, tirages, fichier numérique, photo de groupe) et ajustez les prix, ou créez vos produits un à un.</p>' +
        '<button type="button" class="ad-btn ad-btn-primary" id="ad-sc-starter">Créer la gamme de départ</button></div>';

    var groupRows = shop.groups.map(function (g) {
      var pct = g.children ? Math.round((g.childrenOrdered / g.children) * 100) : 0;
      return (
        "<tr><td>" + esc(g.name) + "</td>" +
        '<td><span class="ad-sc-meter" aria-hidden="true"><span style="width:' + pct + '%"></span></span> ' + g.childrenOrdered + " / " + g.children + "</td>" +
        '<td class="ad-num">' + g.orders + "</td>" +
        '<td class="ad-num">' + formatEuros(g.amountCents) + "</td>" +
        '<td class="ad-num">' + (g.orders ? '<a class="ad-link-btn" href="/local/school/years/' + encodeURIComponent(year.id) + "/production?group=" + encodeURIComponent(g.id) + '" download>Fichier</a>' : "") + "</td></tr>"
      );
    }).join("");

    var orderRows = shop.orders.map(function (o) {
      return (
        "<tr><td>" + esc(new Date(o.paidAt * 1000).toLocaleDateString("fr-BE")) + "</td>" +
        "<td>" + esc(o.email) + "</td>" +
        "<td>" + (o.delivery === "home" ? "À domicile" + (o.shippingName ? " · " + esc(o.shippingName) : "") : "École") + "</td>" +
        '<td class="ad-num">' + o.lines + "</td>" +
        '<td class="ad-num">' + formatEuros(o.amountCents) + "</td></tr>"
      );
    }).join("");

    host.innerHTML =
      '<section class="ad-sc-shop" id="ad-sc-range"><div class="ad-section-header"><h3>Gamme et prix · ' + esc(year.label) + "</h3></div>" +
      '<p class="ad-hint">Ce que les familles peuvent commander, sur un portrait de leur enfant ou sur la photo de ' + esc(groupWord) + '. Prix TTC, payés en ligne ; les montants arrivent sur votre compte Stripe.</p>' +
      productsHtml +
      '<form id="ad-sc-add-product" class="ad-sc-prod-form">' +
      '<label class="ad-field"><span>Type</span><select name="kind">' +
      Object.keys(shop.kinds).map(function (k) { return '<option value="' + k + '">' + esc(shop.kinds[k]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>Sur</span><select name="scope">' +
      Object.keys(SCHOOL_SCOPES).map(function (k) { return '<option value="' + k + '">' + esc(k === "group" ? "Photo de " + groupWord : SCHOOL_SCOPES[k]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>Nom</span><input type="text" name="name" required maxlength="80" placeholder="Pochette Duo" /></label>' +
      '<label class="ad-field"><span>Contenu <em>(facultatif)</em></span><input type="text" name="description" maxlength="240" placeholder="2 tirages 13×18" /></label>' +
      '<label class="ad-field"><span>Prix (€)</span><input type="text" name="price" required inputmode="decimal" placeholder="18,00" /></label>' +
      '<button type="submit" class="ad-btn">+ Ajouter</button></form>' +
      '<p class="ad-hint">Les familles voient la gamme dans cet ordre (flèches ↑ ↓ pour mettre en avant ce que vous voulez vendre d\'abord). ' +
      "« Toutes les photos de l'enfant (pack) » : tous ses portraits en fichiers numériques, ou un tirage de chacun, en un clic pour les parents, au prix que vous fixez.</p>" +
      '<div class="ad-sc-shipping"><label class="ad-field"><span>Frais de port, commande à domicile <em>(après la commande groupée)</em></span>' +
      '<span class="ad-sc-price"><input type="text" inputmode="decimal" id="ad-sc-shipping" value="' + eurosInput(shop.homeShippingCents).replace(".", ",") + '" /> €</span></label>' +
      '<p class="ad-hint">Jusqu\'à la date de commande groupée, tout est livré à l\'établissement, sans frais. Ensuite, et jusqu\'à la date de commande à domicile, les familles paient ces frais et donnent leur adresse.</p></div>' +
      "</section>" +

      '<section class="ad-sc-shop" id="ad-sc-orders"><div class="ad-section-header"><h3>Commandes · ' + esc(year.label) + "</h3>" +
      (t.orders ? '<a class="ad-btn ad-btn-primary" href="/local/school/years/' + encodeURIComponent(year.id) + '/production" download>Fichier de production (ZIP)</a>' : "") + "</div>" +
      '<div class="ad-sc-kpis">' +
      '<div><strong>' + t.orders + "</strong><span>commande" + (t.orders > 1 ? "s" : "") + "</span></div>" +
      '<div><strong>' + t.families + "</strong><span>famille" + (t.families > 1 ? "s" : "") + "</span></div>" +
      '<div><strong>' + formatEuros(t.amountCents) + "</strong><span>encaissé</span></div>" +
      '<div><strong>' + formatEuros(t.amountCents - t.feeCents) + "</strong><span>pour vous, après frais</span></div>" +
      "</div>" +
      (shop.groups.length
        ? '<div class="ad-table-wrap"><table class="ad-table ad-sc-group-table"><thead><tr><th>' + esc(kind.group) + "</th><th>Enfants ayant commandé</th>" +
          '<th class="ad-num">Commandes</th><th class="ad-num">Montant</th><th class="ad-num"><span class="ad-visually-hidden">Production</span></th></tr></thead><tbody>' + groupRows + "</tbody></table></div>"
        : "") +
      (shop.orders.length
        ? '<h4 class="ad-sc-subhead">Dernières commandes</h4><div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>Date</th><th>E-mail</th><th>Livraison</th>' +
          '<th class="ad-num">Articles</th><th class="ad-num">Montant</th></tr></thead><tbody>' + orderRows + "</tbody></table></div>"
        : '<p class="ad-hint">Aucune commande pour l\'instant. Elles apparaîtront ici dès que les familles auront payé.</p>') +
      '<p class="ad-hint">Le fichier de production range les fichiers d\'impression par ' + esc(groupWord) + " puis par enfant, avec un récapitulatif (CSV) et la liste de distribution.</p>" +
      remindersLineHtml(shop) +
      "</section>" +
      '<div id="ad-sc-lab"></div>';

    function refresh() { loadSchoolShop(year, kind); }
    loadSchoolLab(year, kind);

    var starter = document.getElementById("ad-sc-starter");
    if (starter) starter.addEventListener("click", async function () {
      this.disabled = true;
      try {
        await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/starter-products", {});
        toast("Gamme de départ créée : ajustez les prix à votre convenance.");
        refresh();
      } catch (err) {
        toast(err.message, true);
        this.disabled = false;
      }
    });

    host.querySelectorAll("[data-product]").forEach(function (li) {
      var id = li.getAttribute("data-product");
      var labBtn = li.querySelector("[data-lab-product]");
      if (labBtn) labBtn.addEventListener("click", function () {
        openLabEditor(li, shop.products.find(function (p) { return p.id === id; }), refresh);
      });
      li.querySelectorAll("[data-pfield]").forEach(function (input) {
        input.addEventListener("change", async function () {
          var field = input.getAttribute("data-pfield");
          var patch = {};
          patch[field] = field === "active" ? input.checked : input.value;
          try {
            await api("POST", "/school/products/" + encodeURIComponent(id), patch);
            if (field === "active") li.classList.toggle("ad-sc-off", !input.checked);
            toast("Enregistré.");
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
      li.querySelectorAll("[data-move]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var ids = shop.products.map(function (p) { return p.id; });
          var from = ids.indexOf(id);
          var to = from + Number(btn.getAttribute("data-move"));
          if (from === -1 || to < 0 || to >= ids.length) return;
          ids.splice(to, 0, ids.splice(from, 1)[0]);
          try {
            await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/products/order", { ids: ids });
            refresh();
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
      li.querySelector("[data-del-product]").addEventListener("click", async function () {
        try {
          await api("DELETE", "/school/products/" + encodeURIComponent(id));
          refresh();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    document.getElementById("ad-sc-add-product").addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = this;
      try {
        await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/products", {
          kind: form.kind.value, scope: form.scope.value, name: form.name.value, description: form.description.value, price: form.price.value,
        });
        toast("Produit ajouté.");
        refresh();
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById("ad-sc-shipping").addEventListener("change", async function () {
      try {
        await api("POST", "/school/years/" + encodeURIComponent(year.id) + "/shipping", { price: this.value });
        toast("Frais de port enregistrés.");
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  /* ---------- Groupe scolaire : import et regroupement par enfant ---------- */

  function schoolThumb(photo, selected) {
    var cols = state.config.previewCols || 2;
    var rows = state.config.previewRows || 2;
    var cells = "";
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < cols; col++) {
        cells += '<img loading="lazy" src="/local/tiles/' + esc(photo.id) + "/0/" + col + "/" + row + '" alt="" />';
      }
    }
    var time = photo.takenAt ? new Date(photo.takenAt).toISOString().slice(11, 19) : "";
    return (
      '<button type="button" class="ad-sc-thumb' + (selected ? " ad-sc-thumb-on" : "") + '" data-photo="' + esc(photo.id) + '" aria-pressed="' + Boolean(selected) + '"' +
      ' title="' + esc((photo.sourceName || "") + (time ? " · " + time : "")) + '">' +
      '<span class="ad-sc-thumb-img" style="aspect-ratio:' + photo.width + "/" + photo.height + ";grid-template-columns:repeat(" + cols + ",1fr);grid-template-rows:repeat(" + rows + ',1fr)">' + cells + "</span>" +
      (time ? '<span class="ad-sc-thumb-time">' + time + "</span>" : "") +
      "</button>"
    );
  }

  var schoolSelection = { groupId: "", ids: [] };

  async function renderSchoolGroup(groupId) {
    setActiveTab("school");
    if (schoolSelection.groupId !== groupId) schoolSelection = { groupId: groupId, ids: [] };
    var data;
    try {
      data = await api("GET", "/school/groups/" + encodeURIComponent(groupId));
    } catch (err) {
      toast(err.message, true);
      history.replaceState(null, "", "#/scolaire");
      return renderSchool(true);
    }
    var kind = data.kinds[data.school.kind] || data.kinds.ecole;
    var selected = {};
    schoolSelection.ids = schoolSelection.ids.filter(function (id) { return data.photos.some(function (p) { return p.id === id; }); });
    schoolSelection.ids.forEach(function (id) { selected[id] = true; });
    var groupPhotos = data.photos.filter(function (p) { return p.role === "group"; });
    var unsorted = data.photos.filter(function (p) { return p.role !== "group" && !p.childId; });
    var byChild = {};
    data.photos.forEach(function (p) {
      if (p.childId && p.role !== "group") (byChild[p.childId] = byChild[p.childId] || []).push(p);
    });
    var undatedCount = unsorted.filter(function (p) { return !p.takenAt; }).length;

    function thumbs(list) {
      return '<div class="ad-sc-thumbs">' + list.map(function (p) { return schoolThumb(p, selected[p.id]); }).join("") + "</div>";
    }
    function childLabel(c) {
      return "Enfant " + c.number + (c.firstName ? " · " + c.firstName : "");
    }

    var childrenHtml = data.children.map(function (c, i) {
      var prev = data.children[i - 1];
      return (
        '<article class="ad-sc-child" data-child="' + esc(c.id) + '">' +
        '<header><span class="ad-sc-child-num">' + c.number + "</span>" +
        '<input type="text" class="ad-sc-in" data-child-name maxlength="60" value="' + esc(c.firstName) + '" placeholder="Prénom (facultatif)" aria-label="Prénom de l\'enfant ' + c.number + '" />' +
        '<span class="ad-hint">' + (byChild[c.id] || []).length + " photo" + ((byChild[c.id] || []).length > 1 ? "s" : "") + "</span>" +
        (c.code ? '<span class="ad-sc-code" title="Code d\'accès de la famille">' + esc(c.code) + "</span>" : "") +
        (prev ? '<button type="button" class="ad-link-btn" data-merge="' + esc(prev.id) + '" title="Même enfant : réunir avec ' + esc(childLabel(prev)) + '">Fusionner avec le n° ' + prev.number + "</button>" : "") +
        "</header>" + thumbs(byChild[c.id] || []) + "</article>"
      );
    }).join("");

    var moveOptions = '<option value="">Déplacer vers…</option>' +
      '<option value="new">Un nouvel enfant</option>' +
      '<option value="group">' + esc(kind.groupPhoto) + "</option>" +
      '<option value="unsorted">À trier</option>' +
      data.children.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(childLabel(c)) + "</option>"; }).join("");

    el.view.innerHTML =
      '<p class="ad-sc-back"><button type="button" class="ad-link-btn" id="ad-sc-back-school">← ' + esc(data.school.name) + " · " + esc(data.year.label) + "</button></p>" +
      '<header class="ad-detail-header"><div><p class="ad-sc-kind">' + esc(kind.group) + "</p><h2>" + esc(data.group.name) + "</h2>" +
      '<p class="ad-hint">' + esc([data.group.leader, data.photos.length + " photo" + (data.photos.length > 1 ? "s" : ""),
        data.children.length + " enfant" + (data.children.length > 1 ? "s" : "")].filter(Boolean).join(" · ")) + "</p></div></header>" +

      '<section class="ad-dropzone" id="ad-sc-drop">' +
      "<p><strong>Glissez les photos de " + esc(kind.group.toLowerCase()) + " " + esc(data.group.name) + "</strong> (portraits et " + esc(kind.groupPhoto.toLowerCase()) + "), ou</p>" +
      '<div class="ad-sc-actions" style="justify-content:center">' +
      '<label class="ad-btn ad-btn-primary">Choisir des photos<input type="file" id="ad-sc-files" accept="image/jpeg,image/*" multiple hidden /></label>' +
      '<label class="ad-btn">Choisir un dossier<input type="file" id="ad-sc-folder" webkitdirectory multiple hidden /></label></div>' +
      '<p class="ad-hint ad-sc-drop-hint">Gardez les fichiers d\'origine de l\'appareil : leur heure de prise de vue sert à reconnaître chaque enfant.</p>' +
      '<div class="ad-sc-progress" id="ad-sc-progress" hidden><div class="ad-sc-progress-bar"><span id="ad-sc-progress-fill"></span></div><p class="ad-hint" id="ad-sc-progress-text"></p></div>' +
      "</section>" +

      '<div class="ad-sc-toolbar" id="ad-sc-toolbar"' + (schoolSelection.ids.length ? "" : " hidden") + '>' +
      '<span id="ad-sc-sel-count"></span>' +
      '<select id="ad-sc-move" aria-label="Déplacer les photos choisies">' + moveOptions + "</select>" +
      '<button type="button" class="ad-btn ad-btn-danger" id="ad-sc-sel-delete">Supprimer</button>' +
      '<button type="button" class="ad-link-btn" id="ad-sc-sel-clear">Annuler</button></div>' +

      (unsorted.length
        ? '<section class="ad-sc-unsorted"><div class="ad-section-header"><h3>À trier (' + unsorted.length + ")</h3>" +
          (unsorted.length > undatedCount ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-sc-arrange">Regrouper par enfant</button>' : "") + "</div>" +
          (undatedCount ? '<p class="ad-hint">' + undatedCount + " photo" + (undatedCount > 1 ? "s n'ont" : " n'a") + " pas d'heure de prise de vue : choisissez-les puis « Déplacer vers… ».</p>" : "") +
          thumbs(unsorted) + "</section>"
        : "") +

      '<section><div class="ad-section-header"><h3>' + esc(kind.groupPhoto) + " (" + groupPhotos.length + ")</h3></div>" +
      (groupPhotos.length ? thumbs(groupPhotos)
        : '<p class="ad-hint">Choisissez la ou les photos de groupe dans la grille, puis « Déplacer vers… » ' + esc(kind.groupPhoto.toLowerCase()) + ". Toutes les familles du groupe la verront.</p>") +
      "</section>" +

      (data.children.length ? couponsSectionHtml({ id: data.year.id, orderDeadline: data.year.orderDeadline }, data.group, kind, data.children.length) : "") +
      '<section><div class="ad-section-header"><h3>Enfants (' + data.children.length + ")</h3></div>" +
      (data.children.length
        ? '<p class="ad-hint">Vérifiez d\'un coup d\'œil : chaque carte doit montrer un seul enfant. Cliquez sur des photos pour les choisir et les déplacer ; deux cartes du même enfant se fusionnent.</p>' +
          '<div class="ad-sc-children">' + childrenHtml + "</div>" +
          '<details class="ad-sc-names"><summary>Coller la liste des prénoms</summary>' +
          '<p class="ad-hint">Un enfant par ligne, dans l\'ordre des numéros (enfant 1, enfant 2…). Copiez la colonne des prénoms de la liste de la ' + esc(kind.group.toLowerCase()) +
          ', ou de votre tableur : « Léo », « Léo Martin » ou « Léo;Martin ». Une ligne vide garde le prénom déjà saisi.</p>' +
          '<textarea id="ad-sc-names-text" rows="6" placeholder="Léo&#10;Emma Martin&#10;Jules"></textarea>' +
          '<button type="button" class="ad-btn" id="ad-sc-names-save">Nommer les enfants</button></details>'
        : '<p class="ad-hint">Les enfants apparaîtront ici une fois les photos importées et regroupées.</p>') +
      "</section>";

    function updateToolbar() {
      var n = schoolSelection.ids.length;
      document.getElementById("ad-sc-toolbar").hidden = n === 0;
      document.getElementById("ad-sc-sel-count").textContent = n + " photo" + (n > 1 ? "s choisies" : " choisie");
    }
    updateToolbar();

    function reload() { renderSchoolGroup(groupId); }

    document.getElementById("ad-sc-back-school").addEventListener("click", function () {
      history.pushState(null, "", "#/scolaire/" + encodeURIComponent(data.school.id) + "/" + encodeURIComponent(data.year.id));
      renderSchool(true);
    });

    el.view.querySelectorAll("[data-photo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-photo");
        var at = schoolSelection.ids.indexOf(id);
        if (at === -1) schoolSelection.ids.push(id);
        else schoolSelection.ids.splice(at, 1);
        btn.classList.toggle("ad-sc-thumb-on", at === -1);
        btn.setAttribute("aria-pressed", String(at === -1));
        updateToolbar();
      });
    });
    document.getElementById("ad-sc-sel-clear").addEventListener("click", function () {
      schoolSelection.ids = [];
      reload();
    });
    document.getElementById("ad-sc-move").addEventListener("change", async function () {
      var to = this.value;
      if (!to) return;
      try {
        await api("POST", "/school/groups/" + encodeURIComponent(groupId) + "/assign", { photoIds: schoolSelection.ids, to: to });
        schoolSelection.ids = [];
        reload();
      } catch (err) {
        toast(err.message, true);
        this.value = "";
      }
    });
    document.getElementById("ad-sc-sel-delete").addEventListener("click", async function () {
      var ids = schoolSelection.ids.slice();
      this.disabled = true;
      try {
        for (var i = 0; i < ids.length; i++) {
          await api("DELETE", "/galleries/" + encodeURIComponent(data.group.gallerySlug) + "/photos/" + encodeURIComponent(ids[i]));
        }
        toast(ids.length + " photo" + (ids.length > 1 ? "s supprimées." : " supprimée."));
        schoolSelection.ids = [];
        reload();
      } catch (err) {
        toast(err.message, true);
        this.disabled = false;
      }
    });
    var namesSave = document.getElementById("ad-sc-names-save");
    if (namesSave) {
      namesSave.addEventListener("click", async function () {
        namesSave.disabled = true;
        try {
          var result = await api("POST", "/school/groups/" + encodeURIComponent(groupId) + "/names", { text: document.getElementById("ad-sc-names-text").value });
          toast(result.named + " enfant" + (result.named > 1 ? "s nommés" : " nommé") + (result.extra ? " · " + result.extra + " ligne" + (result.extra > 1 ? "s" : "") + " en trop, ignorée" + (result.extra > 1 ? "s" : "") + " (plus de prénoms que d'enfants)" : "") + ".");
          renderSchoolGroup(groupId);
        } catch (err) {
          namesSave.disabled = false;
          toast(err.message, true);
        }
      });
    }
    var arrange = document.getElementById("ad-sc-arrange");
    if (arrange) arrange.addEventListener("click", async function () {
      this.disabled = true;
      try {
        var result = await api("POST", "/school/groups/" + encodeURIComponent(groupId) + "/arrange", {});
        toast(result.created + " enfant" + (result.created > 1 ? "s trouvés." : " trouvé."));
        reload();
      } catch (err) {
        toast(err.message, true);
        this.disabled = false;
      }
    });
    el.view.querySelectorAll("[data-child]").forEach(function (card) {
      var childId = card.getAttribute("data-child");
      card.querySelector("[data-child-name]").addEventListener("change", async function () {
        try {
          await api("POST", "/school/children/" + encodeURIComponent(childId), { firstName: this.value });
          toast("Prénom enregistré.");
        } catch (err) {
          toast(err.message, true);
        }
      });
      var merge = card.querySelector("[data-merge]");
      if (merge) merge.addEventListener("click", async function () {
        try {
          await api("POST", "/school/children/" + encodeURIComponent(childId) + "/merge", { into: merge.getAttribute("data-merge") });
          reload();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    // Envoi : trois photos à la fois, puis regroupement automatique.
    async function uploadAll(files) {
      files = Array.prototype.filter.call(files, function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name); });
      if (!files.length) return;
      var box = document.getElementById("ad-sc-progress");
      var fill = document.getElementById("ad-sc-progress-fill");
      var label = document.getElementById("ad-sc-progress-text");
      box.hidden = false;
      var done = 0, failed = 0, next = 0, base = data.photos.length;
      function show() {
        fill.style.width = Math.round(((done + failed) / files.length) * 100) + "%";
        label.textContent = (done + failed) + " / " + files.length + " photos traitées" + (failed ? " · " + failed + " en échec" : "");
      }
      show();
      async function worker() {
        while (next < files.length) {
          var file = files[next];
          var position = base + next;
          next += 1;
          var form = new FormData();
          form.append("file", file, file.name);
          form.append("position", String(position));
          try {
            var response = await fetch("/local/school/groups/" + encodeURIComponent(groupId) + "/photos", { method: "POST", body: form });
            if (!response.ok) throw new Error(((await response.json().catch(function () { return {}; })).error) || "HTTP " + response.status);
            done += 1;
          } catch (err) {
            failed += 1;
            console.error(file.name, err);
          }
          show();
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      try {
        var result = await api("POST", "/school/groups/" + encodeURIComponent(groupId) + "/arrange", {});
        toast(done + " photo" + (done > 1 ? "s importées" : " importée") + ", " + result.created + " enfant" + (result.created > 1 ? "s trouvés." : " trouvé.") +
          (failed ? " " + failed + " en échec : réessayez-les." : ""), Boolean(failed));
      } catch (err) {
        toast(err.message, true);
      }
      reload();
    }
    document.getElementById("ad-sc-files").addEventListener("change", function () { uploadAll(this.files); });
    document.getElementById("ad-sc-folder").addEventListener("change", function () { uploadAll(this.files); });
    var drop = document.getElementById("ad-sc-drop");
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("ad-dropzone-active"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("ad-dropzone-active"); });
    drop.addEventListener("drop", function (e) {
      e.preventDefault();
      drop.classList.remove("ad-dropzone-active");
      uploadAll(e.dataTransfer.files);
    });
  }

  /* ---------- Réservations (formules, créneaux, séances réservées) ---------- */

  var BOOKING_ZONE = "Europe/Brussels";
  var BOOKING_STATUS = {
    confirmed: ["Confirmée", "ad-badge-validated"],
    pending: ["Paiement en cours", "ad-badge-soon"],
    cancelled: ["Annulée", "ad-badge-expired"],
    conflict: ["Acompte à rembourser", "ad-badge-due"],
  };
  // formOpen : formulaire de création ouvert ; draft : réglages de départ
  // (prestation enregistrée choisie dans « Type de séance »).
  var bookingState = { data: null, editingOfferId: "", slotMode: "times", formOpen: false, draft: null, flow: null };
  // Galerie créée depuis une séance : rattachée à la réservation une fois créée.
  var galleryForBooking = "";

  function bookingDay(ts) {
    return new Date(ts * 1000).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: BOOKING_ZONE });
  }
  function bookingTime(ts) {
    return new Date(ts * 1000).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: BOOKING_ZONE }).replace(":", " h ");
  }
  function durationText(minutes) {
    if (minutes < 60) return minutes + " min";
    var m = minutes % 60;
    return Math.floor(minutes / 60) + " h" + (m ? " " + String(m).padStart(2, "0") : "");
  }
  // « 30 », « 30,5 », « 30.50 € » → centimes ; NaN si illisible.
  function bookingCents(value) {
    var clean = String(value || "").replace(/[€\s]/g, "").replace(",", ".");
    if (!clean) return 0;
    return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN;
  }
  function bookingEurosInput(cents) {
    return cents ? (cents / 100).toFixed(2).replace(".", ",").replace(",00", "") : "";
  }

  // « 5 photos 90 € / 10 photos 120 € » pour une formule à plusieurs tarifs.
  function bookingTiersText(tiers) {
    return (tiers || []).map(function (t) {
      return (t.label ? t.label + " : " : "") + t.photos + " photo" + (t.photos > 1 ? "s" : "") + " " + formatEuros(t.priceCents);
    }).join(" / ");
  }

  function offerMetaText(o) {
    var tiered = o.tiers && o.tiers.length;
    return [
      durationText(o.durationMin),
      tiered ? bookingTiersText(o.tiers) : (o.priceCents ? formatEuros(o.priceCents) : ""),
      o.depositCents ? "acompte " + formatEuros(o.depositCents) : "sans acompte",
      o.location,
    ].filter(Boolean).join(" · ");
  }

  function bookingTierRowHtml(t) {
    t = t || { label: "", photos: "", priceCents: 0 };
    return '<div class="ad-bk-tier">' +
      '<input data-tier="label" maxlength="40" placeholder="Nom (facultatif)" value="' + esc(t.label || "") + '" aria-label="Nom du tarif (facultatif)" />' +
      '<label class="ad-bk-tier-num"><input data-tier="photos" inputmode="numeric" maxlength="3" placeholder="10" value="' + esc(t.photos || "") + '" aria-label="Nombre de photos" /><span>photos</span></label>' +
      '<label class="ad-bk-tier-num"><input data-tier="price" inputmode="decimal" placeholder="120" value="' + esc(bookingEurosInput(t.priceCents)) + '" aria-label="Prix en euros" /><span>€</span></label>' +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-tier-remove aria-label="Retirer ce tarif">×</button>' +
      "</div>";
  }

  function bookingImageUrl(imageId) {
    return "/local/booking/images/" + encodeURIComponent(imageId);
  }

  function offerImageFieldHtml(imageId) {
    return '<div class="ad-bk-image" id="ad-bk-image">' +
      '<input type="hidden" name="imageId" value="' + esc(imageId || "") + '" />' +
      '<div class="ad-bk-image-preview">' + (imageId ? '<img src="' + esc(bookingImageUrl(imageId)) + '" alt="" />' : '<span>Aucune image</span>') + "</div>" +
      '<div class="ad-bk-image-side">' +
      '<span class="ad-bk-image-title">Image d\'illustration <em>(facultatif)</em></span>' +
      '<span class="ad-hint">Elle accompagne la formule sur votre mini-site : le décor, une photo de la séance de l\'an dernier… JPEG, PNG ou WebP.</span>' +
      '<div class="ad-bk-image-actions">' +
      '<label class="ad-btn ad-btn-small ad-bk-image-pick"><input type="file" accept="image/jpeg,image/png,image/webp" id="ad-bk-image-file" />' + (imageId ? "Changer l\'image" : "Choisir une image") + "</label>" +
      (imageId ? '<button type="button" class="ad-link-btn" id="ad-bk-image-remove">Retirer</button>' : "") +
      "</div></div></div>";
  }

  // Une prestation enregistrée porte-t-elle déjà ce nom ?
  function bookingTemplateNamed(title) {
    var key = String(title || "").trim().toLowerCase();
    return ((bookingState.data && bookingState.data.templates) || []).filter(function (t) { return t.title.toLowerCase() === key; })[0] || null;
  }

  function offerFormHtml(o) {
    o = o || { title: "", durationMin: 60, priceCents: 0, depositCents: 0, tiers: [], location: "", description: "", included: "", dressCode: "", prep: "", imageId: "" };
    var editing = Boolean(o.id);
    var tiered = Boolean(o.tiers && o.tiers.length);
    var tierRows = tiered ? o.tiers : [null, null];
    // Nouvelle formule : enregistrée comme prestation par défaut ; formule
    // existante : cochée si une prestation du même nom existe déjà.
    var save = editing ? Boolean(bookingTemplateNamed(o.title)) : true;
    return '<form id="ad-bk-offer-form" class="ad-bk-offer-form" novalidate>' +
      offerImageFieldHtml(o.imageId) +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Nom de la formule</span><input name="title" maxlength="80" required placeholder="ex. Mini-séance de Noël" value="' + esc(o.title) + '" /></label>' +
      '<label class="ad-field"><span>Durée <em>(minutes)</em></span><input name="durationMin" type="number" min="5" max="720" step="5" required value="' + esc(o.durationMin) + '" /></label>' +
      "</div>" +
      '<div class="ad-bk-pricing">' +
      '<div class="ad-seg" role="group" aria-label="Tarif">' +
      '<button type="button" class="ad-seg-btn" data-bk-pricing="single" aria-pressed="' + !tiered + '">Prix unique</button>' +
      '<button type="button" class="ad-seg-btn" data-bk-pricing="tiers" aria-pressed="' + tiered + '">Plusieurs tarifs selon le nombre de photos</button>' +
      "</div>" +
      '<div class="ad-field-row" data-bk-pricing-panel="single"' + (tiered ? " hidden" : "") + ">" +
      '<label class="ad-field"><span>Prix de la séance <em>(€, facultatif)</em></span><input name="price" inputmode="decimal" placeholder="ex. 90" value="' + esc(tiered ? "" : bookingEurosInput(o.priceCents)) + '" /></label>' +
      "</div>" +
      '<div class="ad-bk-tiers-box" data-bk-pricing-panel="tiers"' + (tiered ? "" : " hidden") + ">" +
      '<div class="ad-bk-tiers" id="ad-bk-tiers">' + tierRows.map(bookingTierRowHtml).join("") + "</div>" +
      '<button type="button" class="ad-link-btn" id="ad-bk-tier-add">+ Ajouter un tarif</button>' +
      '<p class="ad-hint">Vos clients choisissent leur tarif en réservant, par exemple 5, 10 ou 15 photos. L\'acompte ci-dessous vaut pour tous les tarifs.</p>' +
      "</div>" +
      '<label class="ad-field"><span>Acompte payé en ligne <em>(€, 0 = sans acompte)</em></span><input name="deposit" inputmode="decimal" placeholder="ex. 30" value="' + esc(bookingEurosInput(o.depositCents)) + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>Lieu <em>(facultatif)</em></span><input name="location" maxlength="160" placeholder="ex. Studio, rue de la Station 12, Liège" value="' + esc(o.location) + '" /></label>' +
      '<label class="ad-field"><span>Description <em>(facultatif, visible par vos clients)</em></span><textarea name="description" rows="3" maxlength="1000" placeholder="L\'ambiance de la séance, le décor, pour qui elle est pensée…">' + esc(o.description) + "</textarea></label>" +
      '<div class="ad-field-row ad-bk-notes">' +
      '<label class="ad-field"><span>Compris dans votre forfait <em>(une ligne par élément)</em></span><textarea name="included" rows="4" maxlength="1000" placeholder="10 photos retouchées&#10;Galerie privée en ligne&#10;Accessoires et tenues bébé fournis">' + esc(o.included || "") + "</textarea></label>" +
      '<label class="ad-field"><span>Conseil vestimentaire <em>(facultatif)</em></span><textarea name="dressCode" rows="4" maxlength="1000" placeholder="Tons doux et unis, sans logo ni grosse inscription. Prévoyez une tenue de rechange pour les plus petits.">' + esc(o.dressCode || "") + "</textarea></label>" +
      "</div>" +
      // Liste récapitulative : envoyée en un clic depuis la réservation,
      // quelques jours avant la séance (suivi de la séance).
      '<label class="ad-field"><span>Liste récapitulative avant la séance <em>(une ligne par point, envoyée depuis la réservation)</em></span>' +
      '<textarea name="prep" rows="5" maxlength="3000" placeholder="2 ou 3 tenues aux couleurs douces, sans logo&#10;Ambiance : lumière naturelle, plaid et coussins fournis&#10;Un doudou ou un objet qui compte pour vous&#10;Arrivez 10 minutes avant, bébé nourri et au chaud">' + esc(o.prep || "") + "</textarea></label>" +
      // Modèle de contrat proposé à l'envoi depuis une réservation.
      (bookingState.data && bookingState.data.contractsEnabled
        ? '<label class="ad-field"><span>Contrat proposé <em>(envoyé depuis la réservation)</em></span><select name="contractTemplateId">' +
          contractTemplateOptions(bookingState.data.contractTemplates, o.contractTemplateId || "", "Conditions par défaut") + "</select>" +
          ((bookingState.data.contractTemplates || []).length ? "" : '<span class="ad-hint">Créez vos modèles (grossesse, mariage…) dans l\'onglet Devis et contrats.</span>') + "</label>"
        : "") +
      '<label class="ad-check ad-bk-save"><input type="checkbox" name="saveTemplate"' + (save ? " checked" : "") + " />" +
      "<span><strong>Sauvegarder le réglage de cette prestation</strong>" +
      '<span class="ad-hint">Vous la retrouverez dans « Type de séance » pour la remettre en ligne sans tout reparamétrer.</span></span></label>' +
      '<div class="ad-sc-actions">' +
      '<button type="submit" class="ad-btn ad-btn-primary">' + (editing ? "Enregistrer la formule" : "Ajouter la formule") + "</button>" +
      ((editing || bookingState.data && bookingState.data.offers.length) ? '<button type="button" class="ad-btn" id="ad-bk-offer-cancel">Annuler</button>' : "") +
      "</div></form>";
  }

  function templateMetaText(t) {
    var tiered = t.tiers && t.tiers.length;
    return [
      durationText(t.durationMin),
      tiered ? "à partir de " + formatEuros(t.tiers[0].priceCents) : (t.priceCents ? formatEuros(t.priceCents) : ""),
    ].filter(Boolean).join(" · ");
  }

  // « Type de séance » : partir d'une prestation enregistrée, ou en créer une.
  function offerStarterHtml(data) {
    var templates = data.templates || [];
    return '<div class="ad-bk-starter">' +
      '<label class="ad-field"><span>Type de séance</span><select id="ad-bk-template">' +
      '<option value="">' + (templates.length ? "Choisir une prestation enregistrée…" : "Aucune prestation enregistrée pour l\'instant") + "</option>" +
      templates.map(function (t) {
        return '<option value="' + esc(t.id) + '">' + esc(t.title) + " · " + esc(templateMetaText(t)) + "</option>";
      }).join("") + "</select></label>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-bk-new">Créer une nouvelle prestation</button>' +
      "</div>" +
      (templates.length
        ? '<details class="ad-advanced ad-bk-templates"><summary>Prestations enregistrées (' + templates.length + ")</summary><ul>" +
          templates.map(function (t) {
            return '<li>' + (t.imageId ? '<img src="' + esc(bookingImageUrl(t.imageId)) + '" alt="" loading="lazy" />' : '<span class="ad-bk-thumb-empty" aria-hidden="true"></span>') +
              '<span><strong>' + esc(t.title) + '</strong><span class="ad-hint">' + esc(templateMetaText(t)) + "</span></span>" +
              '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-bk-template-delete="' + esc(t.id) + '">Supprimer</button></li>';
          }).join("") + "</ul></details>"
        : '<p class="ad-hint">Cochez « Sauvegarder le réglage de cette prestation » en la créant : elle s\'ajoutera à cette liste.</p>');
  }

  function offersSectionHtml(data) {
    var rows = data.offers.map(function (o) {
      var slotsLeft = data.slots.filter(function (s) { return s.offerId === o.id && !s.bookingId && s.startsAt > Date.now() / 1000; }).length;
      return '<li class="ad-bk-offer' + (o.active ? "" : " ad-bk-offer-off") + '" data-offer-id="' + esc(o.id) + '">' +
        (o.imageId ? '<img class="ad-bk-thumb" src="' + esc(bookingImageUrl(o.imageId)) + '" alt="" loading="lazy" />' : '<span class="ad-bk-thumb ad-bk-thumb-empty" aria-hidden="true"></span>') +
        '<div class="ad-bk-offer-main"><strong>' + esc(o.title) + "</strong>" +
        '<span class="ad-hint">' + esc(offerMetaText(o)) + "</span>" +
        '<span class="ad-hint">' + slotsLeft + " créneau" + (slotsLeft > 1 ? "x" : "") + " libre" + (slotsLeft > 1 ? "s" : "") +
        (o.depositCents && !data.stripeReady ? " · en attente du paiement en ligne" : "") + "</span></div>" +
        '<label class="ad-sc-toggle"><input type="checkbox" data-bk-active ' + (o.active ? "checked" : "") + " /> Proposée</label>" +
        '<button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-bk-open-slots>Ouvrir des créneaux</button>' +
        '<button type="button" class="ad-btn ad-btn-small" data-bk-edit>Modifier</button>' +
        '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-bk-delete>Supprimer</button>' +
        "</li>";
    }).join("");
    var editing = bookingState.editingOfferId && data.offers.filter(function (o) { return o.id === bookingState.editingOfferId; })[0];
    var draft = bookingState.draft;
    var creating = bookingState.formOpen || !data.offers.length;
    return '<section id="ad-bk-offers"><div class="ad-section-header"><h3>Formules de séance</h3></div>' +
      (rows ? '<ul class="ad-bk-offers">' + rows + "</ul>" : '<p class="ad-hint">Une formule décrit ce que vos clients réservent : séance famille d\'1 h, mini-séance de Noël de 20 min… Commencez par en créer une.</p>') +
      (editing
        ? '<h4 class="ad-sc-subhead">Modifier « ' + esc(editing.title) + " »</h4>" + offerFormHtml(editing)
        : offerStarterHtml(data) +
          (creating
            ? '<h4 class="ad-sc-subhead">' + (draft ? "Nouvelle formule à partir de « " + esc(draft.title) + " »" : "Nouvelle prestation") + "</h4>" +
              offerFormHtml(draft ? {
                title: draft.title, durationMin: draft.durationMin, priceCents: draft.priceCents, depositCents: draft.depositCents,
                tiers: draft.tiers, location: draft.location, description: draft.description, included: draft.included,
                dressCode: draft.dressCode, prep: draft.prep || "", contractTemplateId: draft.contractTemplateId || "", imageId: draft.imageId,
              } : null)
            : "")) +
      "</section>";
  }

  /* ---------- Créneaux : ouvrir une date ou une période, plusieurs séances ---------- */

  var WEEKDAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  var MAX_RANGE_DAYS = 92;

  // Mêmes règles que le Worker (booking.js, datesBetween).
  function slotDates(from, until, weekdays) {
    var parse = function (v) {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
      return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    };
    var start = parse(from);
    var end = until ? parse(until) : start;
    if (start === null || end === null || end < start || (end - start) / 86400000 >= MAX_RANGE_DAYS) return [];
    var out = [];
    for (var t = start; t <= end; t += 86400000) {
      var wd = new Date(t).getUTCDay() || 7;
      if (!until || weekdays.indexOf(wd) !== -1) out.push(new Date(t).toISOString().slice(0, 10));
    }
    return out;
  }
  function slotTimesList(value) {
    return String(value || "").split(/[,;\s]+/).map(function (t) { return t.replace(/h/i, ":").replace(/:$/, ":00"); })
      .filter(function (t) { return /^\d{1,2}:\d{2}$/.test(t); });
  }
  function seriesCount(from, to, every, length) {
    var mins = function (v) { var m = /^(\d{1,2}):(\d{2})$/.exec(v || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    var a = mins(from), b = mins(to), step = Number(every) || length;
    if (a === null || b === null || b <= a || !(step >= 5)) return 0;
    var n = 0;
    for (var t = a; t + Math.max(length, 1) <= b; t += step) n++;
    return n;
  }

  function slotsSectionHtml(data) {
    if (!data.offers.length) return "";
    var today = new Date().toLocaleDateString("en-CA", { timeZone: BOOKING_ZONE });
    var bookingsById = {};
    data.bookings.forEach(function (b) { bookingsById[b.id] = b; });
    var offersById = {};
    data.offers.forEach(function (o) { offersById[o.id] = o; });
    var future = data.slots.filter(function (s) { return s.startsAt > Date.now() / 1000; });
    // Mois → jours → créneaux.
    var months = [];
    var byMonth = {};
    future.forEach(function (s) {
      var key = new Date(s.startsAt * 1000).toLocaleDateString("en-CA", { timeZone: BOOKING_ZONE });
      var mk = key.slice(0, 7);
      if (!byMonth[mk]) { byMonth[mk] = { days: [], byDay: {}, free: 0 }; months.push(mk); }
      var m = byMonth[mk];
      if (!m.byDay[key]) { m.byDay[key] = []; m.days.push(key); }
      m.byDay[key].push(s);
      if (!s.bookingId && !s.busy) m.free++;
    });
    var series = bookingState.slotMode === "series";
    var chosen = (bookingState.slotOffers || []).filter(function (id) { return offersById[id]; });
    if (!chosen.length) chosen = [data.offers[0].id];
    var fieldsTimes = '<div class="ad-bk-slot-fields" data-bk-fields="times"' + (series ? " hidden" : "") + ">" +
      '<label class="ad-field ad-bk-times"><span>Heure(s) <em>(séparées par des virgules)</em></span><input name="times" placeholder="ex. 10:00, 14:30" /></label></div>';
    var fieldsSeries = '<div class="ad-bk-slot-fields" data-bk-fields="series"' + (series ? "" : " hidden") + ">" +
      '<label class="ad-field"><span>De</span><input type="time" name="from" value="10:00" /></label>' +
      '<label class="ad-field"><span>À</span><input type="time" name="to" value="16:00" /></label>' +
      '<label class="ad-field"><span>Toutes les <em>(min)</em></span><input type="number" name="every" min="5" max="720" step="5" placeholder="durée" /></label></div>';
    return '<section id="ad-bk-slots"><div class="ad-section-header"><h3>Créneaux</h3></div>' +
      '<p class="ad-hint">Vos clients voient vos créneaux dans un agenda : ils cliquent sur une date et choisissent l\'heure. Ouvrez une date, ou toute une période d\'un coup (par exemple tous les samedis de décembre à 10 h et 14 h). Heure de Bruxelles.</p>' +
      '<form id="ad-bk-slot-form" class="ad-bk-slot-form" novalidate>' +
      '<fieldset class="ad-bk-fs"><legend>1. Pour quelle' + (data.offers.length > 1 ? "(s) séance(s)" : " séance") + " ?</legend>" +
      '<div class="ad-bk-picks">' + data.offers.map(function (o) {
        return '<label class="ad-bk-pick"><input type="checkbox" name="offerIds" value="' + esc(o.id) + '"' + (chosen.indexOf(o.id) !== -1 ? " checked" : "") + " />" +
          "<span>" + esc(o.title) + " <em>(" + esc(durationText(o.durationMin)) + ")</em></span></label>";
      }).join("") + "</div>" +
      (data.offers.length > 1 ? '<p class="ad-hint">Plusieurs séances au même horaire : la première réservée prend la place, les autres disparaissent de l\'agenda.</p>' : "") +
      "</fieldset>" +
      '<fieldset class="ad-bk-fs"><legend>2. Quels jours ?</legend>' +
      '<div class="ad-bk-slot-fields">' +
      '<label class="ad-field"><span>Le <em>(ou du)</em></span><input type="date" name="date" min="' + today + '" required /></label>' +
      '<label class="ad-field"><span>Au <em>(facultatif : pour une période)</em></span><input type="date" name="until" min="' + today + '" /></label></div>' +
      '<div class="ad-bk-weekdays" id="ad-bk-weekdays" role="group" aria-label="Jours de la semaine de la période" data-off="1">' +
      WEEKDAYS.map(function (d, i) {
        return '<label class="ad-bk-wd"><input type="checkbox" name="wd" value="' + (i + 1) + '" checked /><span>' + d + "</span></label>";
      }).join("") + '<span class="ad-hint">Avec une période : seulement les jours cochés.</span></div>' +
      "</fieldset>" +
      '<fieldset class="ad-bk-fs"><legend>3. À quelles heures ?</legend>' +
      '<div class="ad-seg" role="group" aria-label="Type d\'horaires">' +
      '<button type="button" class="ad-seg-btn" data-bk-mode="times" aria-pressed="' + !series + '">Horaires précis</button>' +
      '<button type="button" class="ad-seg-btn" data-bk-mode="series" aria-pressed="' + series + '">Plage découpée (mini-séances)</button></div>' +
      fieldsTimes + fieldsSeries + "</fieldset>" +
      '<label class="ad-check ad-bk-private-check"><input type="checkbox" name="private" /> <span>Créneau privé <em>— invisible sur votre agenda public, réservable seulement par le lien que vous envoyez à un client</em></span></label>' +
      '<div class="ad-bk-slot-submit"><p class="ad-bk-slot-preview" id="ad-bk-slot-preview" aria-live="polite"></p>' +
      '<button type="submit" class="ad-btn ad-btn-primary">Ouvrir les créneaux</button></div>' +
      "</form>" +
      bookForClientHtml(data) +
      privateSlotHtml(data) +
      (months.length
        ? '<p class="ad-hint ad-bk-book-hint">Sur un horaire libre : <strong>+</strong> le réserve au nom d\'un client, le <strong>lien</strong> en fait un créneau privé à lui envoyer, que lui seul peut réserver.</p>' +
          months.map(function (mk, mi) {
            var m = byMonth[mk];
            var p = mk.split("-").map(Number);
            var monthLabel = new Date(Date.UTC(p[0], p[1] - 1, 1)).toLocaleDateString("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" });
            return '<details class="ad-bk-month"' + (mi === 0 || months.length < 3 ? " open" : "") + '><summary><strong>' + esc(monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)) + "</strong>" +
              ' <span class="ad-hint">' + m.free + " créneau" + (m.free > 1 ? "x" : "") + " libre" + (m.free > 1 ? "s" : "") + "</span></summary>" +
              '<div class="ad-bk-days">' + m.days.map(function (key) { return slotDayHtml(key, m.byDay[key], data, offersById, bookingsById); }).join("") + "</div></details>";
          }).join("")
        : '<p class="ad-hint">Aucun créneau ouvert pour l\'instant.</p>') +
      "</section>";
  }

  function bindSlotForm(form, data) {
    var f = form.elements;
    var preview = document.getElementById("ad-bk-slot-preview");
    var weekdays = document.getElementById("ad-bk-weekdays");
    function mode() { return bookingState.slotMode === "series" ? "series" : "times"; }
    function checkedValues(name) {
      return Array.prototype.filter.call(form.querySelectorAll('[name="' + name + '"]'), function (i) { return i.checked; }).map(function (i) { return i.value; });
    }
    function read() {
      var offerIds = checkedValues("offerIds");
      var until = f.until.value && f.until.value !== f.date.value ? f.until.value : "";
      var wd = checkedValues("wd").map(Number);
      var dates = slotDates(f.date.value, until, wd);
      var body = { offerIds: offerIds, date: f.date.value };
      if (until) { body.until = until; body.weekdays = wd; }
      var perOffer = [];
      if (mode() === "series") {
        body.from = f.from.value;
        body.to = f.to.value;
        if (f.every.value) body.every = Number(f.every.value);
        perOffer = offerIds.map(function (id) {
          var o = data.offers.filter(function (x) { return x.id === id; })[0];
          return seriesCount(f.from.value, f.to.value, f.every.value, o ? o.durationMin : 0);
        });
      } else {
        body.times = slotTimesList(f.times.value);
        perOffer = offerIds.map(function () { return body.times.length; });
      }
      if (f.private.checked) body.private = true;
      var total = perOffer.reduce(function (n, k) { return n + k * dates.length; }, 0);
      return { body: body, dates: dates, perOffer: perOffer, total: total, until: until };
    }
    function refresh() {
      weekdays.setAttribute("data-off", f.until.value && f.until.value !== f.date.value ? "0" : "1");
      var r = read();
      var parts = [];
      if (!r.body.offerIds.length) { preview.textContent = "Cochez au moins une séance."; return; }
      if (!f.date.value) { preview.textContent = ""; return; }
      if (!r.dates.length) { preview.textContent = r.until ? "Aucun jour dans cette période (" + MAX_RANGE_DAYS + " jours au plus)." : ""; return; }
      var perDay = r.perOffer.reduce(function (n, k) { return n + k; }, 0);
      if (!perDay) { preview.textContent = mode() === "series" ? "Aucune séance ne tient dans cette plage horaire." : "Indiquez une ou plusieurs heures."; return; }
      parts.push(r.dates.length + " jour" + (r.dates.length > 1 ? "s" : ""));
      parts.push(perDay + " créneau" + (perDay > 1 ? "x" : "") + " par jour");
      preview.textContent = "→ " + r.total + " créneau" + (r.total > 1 ? "x" : "") + " à ouvrir (" + parts.join(" × ") + ")" + (r.total > 400 ? " : c'est trop d'un coup, 400 au plus." : ".");
    }
    form.addEventListener("input", refresh);
    form.addEventListener("change", refresh);
    form.querySelectorAll("[data-bk-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        bookingState.slotMode = btn.getAttribute("data-bk-mode");
        form.querySelectorAll("[data-bk-mode]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
        form.querySelectorAll("[data-bk-fields]").forEach(function (box) { box.hidden = box.getAttribute("data-bk-fields") !== mode(); });
        refresh();
      });
    });
    refresh();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var r = read();
      var body = r.body;
      bookingState.slotOffers = body.offerIds;
      if (!body.offerIds.length) { toast("Cochez au moins une séance.", true); return; }
      if (!body.date) { toast("Choisissez une date.", true); f.date.focus(); return; }
      if (mode() === "times" && !body.times.length) { toast("Indiquez une ou plusieurs heures (ex. 10:00, 14:30).", true); f.times.focus(); return; }
      var before = {};
      data.slots.forEach(function (sl) { before[sl.id] = true; });
      bookingCall("POST", "/slots", body, function (res) {
        return res.created
          ? res.created + " créneau" + (res.created > 1 ? "x" : "") + (body.private ? " privé" + (res.created > 1 ? "s" : "") : "") + (res.created > 1 ? " ouverts" : " ouvert") +
            (res.skipped ? " (" + res.skipped + " déjà ouvert" + (res.skipped > 1 ? "s" : "") + ")" : "") + "."
          : "Ces créneaux étaient déjà ouverts.";
      }).then(function (ok) {
        // Un seul créneau privé ouvert : son lien s'affiche aussitôt.
        var fresh = ok && body.private ? bookingState.data.slots.filter(function (sl) { return sl.private && !before[sl.id]; }) : [];
        if (fresh.length !== 1) return;
        bookingState.linkFor = fresh[0].id;
        paintBooking(bookingState.data);
        var panel = document.getElementById("ad-bk-link");
        if (panel) panel.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
  }

  function slotDayHtml(key, slots, data, offersById, bookingsById) {
    // Le nom de la formule n'est utile que si plusieurs se partagent la journée.
    var mixed = slots.some(function (s) { return s.offerId !== slots[0].offerId; });
    var single = !mixed && offersById[slots[0].offerId];
    var free = slots.filter(function (s) { return !s.bookingId; });
    return '<div class="ad-bk-day"><h4>' + esc(bookingDay(slots[0].startsAt)) + (single && data.offers.length > 1 ? ' <span class="ad-hint">· ' + esc(single.title) + "</span>" : "") +
      (free.length > 1 ? ' <button type="button" class="ad-link-btn ad-bk-day-clear" data-bk-day-clear="' + esc(key) + '">Retirer les ' + free.length + " créneaux libres</button>" : "") +
      '</h4><ul class="ad-bk-chips">' + slots.map(function (s) {
      var b = s.bookingId ? bookingsById[s.bookingId] : null;
      var o = offersById[s.offerId];
      var label = bookingTime(s.startsAt) + (mixed && o ? " · " + o.title : "");
      if (b) return '<li class="ad-bk-chip ad-bk-chip-booked" title="' + esc(o ? o.title : "") + '">' + esc(label) + " · " + esc(b.clientName) + "</li>";
      if (s.busy) {
        return '<li class="ad-bk-chip ad-bk-chip-busy" title="Une autre séance est réservée à cette heure : ce créneau n\'est plus proposé">' + esc(label) +
          ' <span class="ad-bk-chip-for">· pris</span><button type="button" data-bk-slot-delete="' + esc(s.id) + '" aria-label="Supprimer le créneau de ' + esc(label) + '">×</button></li>';
      }
      return '<li class="ad-bk-chip' + (s.private ? " ad-bk-chip-private" : "") + (bookingState.bookFor === s.id || bookingState.linkFor === s.id ? " ad-bk-chip-active" : "") +
        '" title="' + esc((o ? o.title : "") + (s.private ? " · créneau privé" + (s.privateName || s.privateEmail ? " pour " + (s.privateName || s.privateEmail) : "") : "")) + '">' +
        (s.private ? '<span class="ad-bk-chip-lock"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' : "") + esc(label) +
        (s.private && (s.privateName || s.privateEmail) ? '<span class="ad-bk-chip-for"> · ' + esc(s.privateName || s.privateEmail) + "</span>" : "") +
        '<button type="button" class="ad-bk-chip-link" data-bk-slot-link="' + esc(s.id) + '" aria-label="' + (s.private ? "Lien privé du créneau de " : "Créneau privé : lien pour un client, ") + esc(label) + '" title="' + (s.private ? "Lien privé" : "Créneau privé, à envoyer à un client") + '"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></button>' +
        '<button type="button" class="ad-bk-chip-book" data-bk-slot-book="' + esc(s.id) + '" aria-label="Réserver le créneau de ' + esc(label) + ' pour un client" title="Réserver pour un client"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' +
        '<button type="button" data-bk-slot-delete="' + esc(s.id) + '" aria-label="Supprimer le créneau de ' + esc(label) + '">×</button></li>';
    }).join("") + "</ul></div>";
  }

  // Réserver un créneau libre au nom d'un client (fiches clients ou saisie).
  function bookForClientHtml(data) {
    var slot = bookingState.bookFor && data.slots.filter(function (s) { return s.id === bookingState.bookFor && !s.bookingId; })[0];
    if (!slot) return "";
    var offer = data.offers.filter(function (o) { return o.id === slot.offerId; })[0] || { title: "", tiers: [], durationMin: 0 };
    var tiers = offer.tiers || [];
    return '<form id="ad-bk-book" class="ad-bk-book" novalidate>' +
      '<div class="ad-bk-book-head"><h4>Réserver pour un client</h4>' +
      '<p class="ad-hint">' + esc(bookingDay(slot.startsAt)) + " à " + esc(bookingTime(slot.startsAt)) + " · " + esc(offer.title) +
      (offer.durationMin ? " (" + esc(durationText(offer.durationMin)) + ")" : "") + "</p></div>" +
      '<div data-cpick="bk"></div>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Client</span><input name="name" maxlength="100" required placeholder="ex. Camille Dubois" autocomplete="off" /></label>' +
      '<label class="ad-field"><span>E-mail</span><input type="email" name="email" maxlength="200" required placeholder="camille@exemple.be" autocomplete="off" /></label>' +
      '<label class="ad-field"><span>Téléphone <em>(facultatif)</em></span><input type="tel" name="phone" maxlength="30" autocomplete="off" /></label>' +
      "</div>" +
      (tiers.length
        ? '<label class="ad-field"><span>Tarif</span><select name="tier">' + tiers.map(function (t, i) {
            return '<option value="' + i + '">' + esc(t.photos + " photo" + (t.photos > 1 ? "s" : "") + (t.label ? " — " + t.label : "") + " · " + formatEuros(t.priceCents)) + "</option>";
          }).join("") + "</select></label>"
        : "") +
      '<label class="ad-check"><input type="checkbox" name="notify" checked /> <span>Envoyer la confirmation au client <em>(e-mail avec l\'invitation pour son agenda, et un rappel la veille)</em></span></label>' +
      '<p class="ad-hint">Pas d\'acompte en ligne : à régler avec vous, ou par une facture (onglet Facturation).</p>' +
      '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary">Réserver ce créneau</button>' +
      '<button type="button" class="ad-btn" id="ad-bk-book-cancel">Annuler</button></div></form>';
  }

  /* ---------- Où vos clients réservent : page seule, mini-site, partage ---------- */

  var page0 = { enabled: false, onSite: true, miniSitePublished: false, hasAddress: false, handle: "", url: "", embedUrl: "", scriptUrl: "", website: "", phone: "", qr: null };
  function bookingPage(data) { return data.page || page0; }
  // Les clients peuvent-ils réserver quelque part ?
  function bookingOpen(data) {
    var page = bookingPage(data);
    return page.enabled || (data.portfolio.published && page.onSite);
  }
  // Là où un client réserve : la page seule d'abord, sinon le mini-site.
  function bookingEntry(data) {
    var page = bookingPage(data);
    if (page.enabled && page.url) return page.url;
    return data.portfolio.published && page.onSite ? data.portfolio.url : "";
  }

  function bookingButtonCode(url) {
    return '<a href="' + url + '" target="_blank" rel="noopener" style="display:inline-block;padding:14px 28px;border-radius:999px;' +
      'background:#a46a57;color:#ffffff;font:500 16px/1.2 -apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;text-decoration:none">Réserver une séance</a>';
  }
  function bookingEmbedCode(page) {
    return '<div data-holypixx-reservation="' + page.handle + '"></div>\n<script src="' + page.scriptUrl + '" async></' + 'script>';
  }
  function qrSvgString(qr) {
    var size = qr.size + 8;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ' + size + " " + size + '" shape-rendering="crispEdges">' +
      '<rect x="-4" y="-4" width="' + size + '" height="' + size + '" fill="#fff"/><path fill="#111" d="' + qr.path + '"/></svg>';
  }

  function shareSectionHtml(data) {
    var page = bookingPage(data);
    var published = data.portfolio.published;
    var editableAddress = !published;
    var copyRow = function (id, value, label) {
      return '<div class="ad-bk-link-row"><input class="ad-bk-link-url" id="' + id + '" readonly value="' + esc(value) + '" aria-label="' + esc(label) + '" />' +
        '<button type="button" class="ad-btn" data-copy="' + id + '">Copier</button></div>';
    };
    return '<section id="ad-bk-share"><div class="ad-section-header"><h3>Où vos clients réservent</h3></div>' +
      '<p class="ad-hint">Votre agenda peut vivre sur votre mini-site, sur une page de réservation à part (sans mini-site : idéale si vous avez déjà votre propre site), ou les deux.</p>' +
      '<form id="ad-bk-share-form" class="ad-bk-share-form" novalidate>' +
      '<label class="ad-toggle"><input type="checkbox" name="enabled"' + (page.enabled ? " checked" : "") + ' /><span><strong>Page de réservation</strong> — un lien à partager, un bouton ou l\'agenda à intégrer sur votre site</span></label>' +
      '<label class="ad-toggle"><input type="checkbox" name="onSite"' + (page.onSite && published ? " checked" : "") + (published ? "" : " disabled") + ' /><span><strong>Mini-site</strong> — la section « Réserver » de votre portfolio' +
      (published ? "" : ' <em>(mini-site pas encore publié)</em>') + "</span></label>" +
      (!bookingOpen(data) ? '<p class="ad-banner ad-banner-muted">Pour l\'instant, personne ne peut réserver en ligne.</p>' : "") +
      (page.enabled
        ? '<div class="ad-bk-share-grid"><div class="ad-bk-share-main">' +
          '<h4>Votre lien</h4>' + copyRow("ad-bk-share-url", page.url, "Lien de votre page de réservation") +
          '<p class="ad-bk-share-actions"><a class="ad-link-btn" href="' + esc(page.url) + '" target="_blank" rel="noopener">Ouvrir la page</a></p>' +
          '<h4>Sur votre site</h4>' +
          '<p class="ad-hint">Un bouton qui ouvre votre page de réservation :</p>' +
          copyRow("ad-bk-share-button", bookingButtonCode(page.url), "Code du bouton") +
          '<p class="ad-hint">Ou votre agenda directement dans une page de votre site (WordPress, Wix, Squarespace… : un bloc « HTML personnalisé » ou « Code ») :</p>' +
          copyRow("ad-bk-share-embed", bookingEmbedCode(page), "Code de l\'agenda intégré") +
          "</div>" +
          (page.qr ? '<div class="ad-bk-share-qr"><div class="ad-bk-qr" aria-label="QR code de votre page de réservation" role="img">' + qrSvgString(page.qr) + "</div>" +
            '<button type="button" class="ad-link-btn" id="ad-bk-qr-download">Télécharger le QR code</button><p class="ad-hint">Pour vos cartes de visite, flyers et réseaux.</p></div>' : "") +
          "</div>" +
          '<details class="ad-advanced"' + (page.hasAddress ? "" : " open") + '><summary>Adresse, site et téléphone</summary>' +
          (editableAddress
            ? '<label class="ad-field"><span>Identifiant de la page <em>(dans le lien : …?s=identifiant)</em></span><div class="ad-subdomain-row"><span class="ad-subdomain-suffix">?s=</span><input name="handle" maxlength="30" value="' + esc(page.handle) + '" autocapitalize="off" autocomplete="off" spellcheck="false" /></div></label>'
            : '<p class="ad-hint">L\'adresse est celle de votre mini-site (<strong>' + esc(page.handle) + "</strong>) : elle se change dans l\'onglet Portfolio.</p>") +
          '<div class="ad-field-row">' +
          '<label class="ad-field"><span>Votre site <em>(lien « Retour au site »)</em></span><input name="website" type="url" maxlength="200" placeholder="https://www.monstudio.be" value="' + esc(page.website) + '" /></label>' +
          '<label class="ad-field"><span>Téléphone <em>(affiché)</em></span><input name="phone" type="tel" maxlength="30" value="' + esc(page.phone) + '" /></label>' +
          "</div>" +
          '<button type="submit" class="ad-btn">Enregistrer</button></details>'
        : "") +
      "</form></section>";
  }

  function bindShareSection(data) {
    var form = document.getElementById("ad-bk-share-form");
    if (!form) return;
    var page = bookingPage(data);
    function save(extra, okMessage) {
      // Mini-site pas encore publié : la case est grisée, le réglage reste tel quel.
      var body = { enabled: form.elements.enabled.checked, onSite: form.elements.onSite.disabled ? page.onSite : form.elements.onSite.checked };
      Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
      return bookingCall("POST", "/page", body, okMessage).then(function (ok) {
        var box = document.getElementById("ad-bk-share");
        if (box) box.scrollIntoView({ block: "nearest" });
        return ok;
      });
    }
    form.elements.enabled.addEventListener("change", function () {
      save({}, form.elements.enabled.checked ? "Page de réservation ouverte : partagez son lien." : "Page de réservation fermée.");
    });
    form.elements.onSite.addEventListener("change", function () {
      save({}, form.elements.onSite.checked ? "Réservation affichée sur votre mini-site." : "Réservation retirée de votre mini-site.");
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var extra = { website: form.elements.website.value.trim(), phone: form.elements.phone.value.trim() };
      if (form.elements.handle) extra.handle = form.elements.handle.value.trim().toLowerCase();
      save(extra, "Page de réservation enregistrée.");
    });
    form.querySelectorAll("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-copy"));
        var done = function () { toast("Copié."); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(input.value).then(done, function () { input.select(); document.execCommand("copy"); done(); });
        } else { input.select(); document.execCommand("copy"); done(); }
      });
    });
    var qrBtn = document.getElementById("ad-bk-qr-download");
    if (qrBtn && page.qr) {
      qrBtn.addEventListener("click", function () {
        var url = URL.createObjectURL(new Blob([qrSvgString(page.qr)], { type: "image/svg+xml" }));
        var a = document.createElement("a");
        a.href = url;
        a.download = "reservation-" + page.handle + "-qr.svg";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      });
    }
  }

  // Créneau privé : son lien secret, à copier ou à envoyer à un client.
  function privateSlotHtml(data) {
    var slot = bookingState.linkFor && data.slots.filter(function (s) { return s.id === bookingState.linkFor && !s.bookingId && s.private; })[0];
    if (!slot) return "";
    var offer = data.offers.filter(function (o) { return o.id === slot.offerId; })[0] || { title: "", durationMin: 0 };
    var published = bookingOpen(data);
    return '<form id="ad-bk-link" class="ad-bk-book" novalidate>' +
      '<div class="ad-bk-book-head"><h4>Créneau privé</h4>' +
      '<p class="ad-hint">' + esc(bookingDay(slot.startsAt)) + " à " + esc(bookingTime(slot.startsAt)) + " · " + esc(offer.title) +
      (offer.durationMin ? " (" + esc(durationText(offer.durationMin)) + ")" : "") + "</p></div>" +
      '<p class="ad-hint">Invisible sur votre mini-site : seul le client qui a le lien peut le réserver. Il choisit son tarif et règle l\'acompte comme d\'habitude.' +
      (offer.active === false ? " La formule n\'est pas proposée sur votre mini-site, mais elle reste réservable par ce lien." : "") + "</p>" +
      (published ? "" : '<p class="ad-banner ad-banner-muted">Ouvrez d\'abord votre page de réservation (en bas de cette page) ou publiez votre mini-site : c\'est là que le lien mène.</p>') +
      '<div class="ad-bk-link-row"><input class="ad-bk-link-url" readonly value="' + esc(slot.privateUrl) + '" aria-label="Lien privé du créneau" />' +
      '<button type="button" class="ad-btn" id="ad-bk-link-copy">Copier le lien</button></div>' +
      '<h5 class="ad-bk-link-sub">Envoyer le lien par e-mail</h5>' +
      '<div data-cpick="link"></div>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Client <em>(facultatif)</em></span><input name="name" maxlength="100" placeholder="ex. Camille Dubois" autocomplete="off" value="' + esc(slot.privateName) + '" /></label>' +
      '<label class="ad-field"><span>E-mail</span><input type="email" name="email" maxlength="200" placeholder="camille@exemple.be" autocomplete="off" value="' + esc(slot.privateEmail) + '" /></label>' +
      "</div>" +
      '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary"' + (published ? "" : " disabled") + ">Envoyer le lien</button>" +
      '<button type="button" class="ad-btn" id="ad-bk-link-close">Fermer</button>' +
      '<span class="ad-bk-link-more"><button type="button" class="ad-link-btn" id="ad-bk-link-renew">Nouveau lien</button>' +
      '<button type="button" class="ad-link-btn" id="ad-bk-link-public">Rendre public</button></span></div></form>';
  }

  async function renderBooking(skipHash) {
    if (!skipHash && location.hash !== "#/reservations") history.pushState(null, "", "#/reservations");
    setActiveTab("booking");
    if (!bookingState.data) el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    var data;
    try {
      data = await api("GET", "/booking");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>Réservations indisponibles</h2><p>' + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/reservations") return;
    paintBooking(data);
  }

  function paintBooking(data) {
    bookingState.data = data;
    var nowTs = Date.now() / 1000;
    var upcoming = data.bookings.filter(function (b) { return b.startsAt >= nowTs - 3600 && b.status !== "cancelled"; });
    // Séances passées dont le suivi n'est pas fini (galerie pas encore envoyée).
    var toFinish = data.bookings.filter(function (b) { return b.startsAt < nowTs - 3600 && b.status === "confirmed" && !followUpDone(b); }).reverse();
    var past = data.bookings.filter(function (b) {
      return (b.startsAt < nowTs - 3600 || b.status === "cancelled") && toFinish.indexOf(b) === -1;
    }).reverse();
    var todo = followUpCounts(upcoming, toFinish, data);
    var todoParts = [];
    if (todo.contract) todoParts.push(todo.contract + " contrat" + (todo.contract > 1 ? "s" : "") + " à envoyer");
    if (todo.waiting) todoParts.push(todo.waiting + " en attente de signature");
    if (todo.prep) todoParts.push(todo.prep + " liste" + (todo.prep > 1 ? "s" : "") + " récapitulative" + (todo.prep > 1 ? "s" : ""));
    if (todo.gallery) todoParts.push(todo.gallery + " galerie" + (todo.gallery > 1 ? "s" : "") + " à envoyer ou livrer");
    var freeSlots = data.slots.filter(function (s) { return !s.bookingId && s.startsAt > nowTs; }).length;
    var depositsAhead = upcoming.filter(function (b) { return b.status === "confirmed"; })
      .reduce(function (sum, b) { return sum + b.depositCents; }, 0);

    var notices = "";
    if (!data.enabled) {
      notices += '<p class="ad-banner ad-banner-muted">La réservation en ligne est incluse dans la formule Pro. ' +
        '<button type="button" class="ad-link-btn" data-bk-goto="subscription">Voir les formules</button></p>';
    } else {
      if (!bookingOpen(data)) {
        notices += '<p class="ad-banner ad-banner-muted">Vos clients ne peuvent pas encore réserver en ligne : ouvrez votre page de réservation (sans mini-site, ci-dessous), ou publiez votre mini-site. ' +
          '<button type="button" class="ad-link-btn" data-bk-goto="share">Où vos clients réservent</button></p>';
      }
      if (!data.stripeReady && data.offers.some(function (o) { return o.depositCents > 0; })) {
        notices += '<p class="ad-banner ad-banner-muted">Les formules avec acompte seront proposées dès que le paiement en ligne sera activé. Celles sans acompte sont déjà réservables. ' +
          '<button type="button" class="ad-link-btn" data-bk-goto="billing">Onglet Facturation</button></p>';
      }
    }

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Réservations</h2>' +
      '<p class="ad-hint">Vos clients choisissent un créneau sur votre page de réservation ou votre mini-site, et règlent l\'acompte en ligne ; vous recevez la réservation par e-mail, avec l\'invitation pour votre agenda.</p></div>' +
      (bookingEntry(data) ? '<a class="ad-btn" href="' + esc(bookingEntry(data)) + '" target="_blank" rel="noopener">Voir la page de réservation</a>' : "") +
      "</header>" +
      notices +
      (data.enabled
        ? '<div class="ad-stats">' +
          salesStatHtml("Séances à venir", String(upcoming.filter(function (b) { return b.status === "confirmed"; }).length), "") +
          salesStatHtml("Créneaux libres", String(freeSlots), "") +
          salesStatHtml("Acomptes encaissés", depositsAhead ? formatEuros(depositsAhead) : "—", "Séances à venir") +
          "</div>" +
          (todoParts.length ? '<p class="ad-flow-todo"><strong>À faire</strong> ' + esc(todoParts.join(" · ")) + "</p>" : "") +
          '<section id="ad-bk-upcoming"><div class="ad-section-header"><h3>Prochaines séances</h3></div>' +
          (upcoming.length ? sessionsHtml(upcoming, data, true) : '<p class="ad-hint">Aucune séance réservée pour l\'instant. Ouvrez des créneaux ci-dessous : ils apparaissent aussitôt sur votre mini-site.</p>') +
          "</section>" +
          (toFinish.length
            ? '<section id="ad-bk-finish"><div class="ad-section-header"><h3>Séances à finaliser</h3></div>' +
              '<p class="ad-hint">Séances passées dont les photos ne sont pas encore livrées : créez la galerie, ajoutez les photos, envoyez-la d\'un clic.</p>' +
              sessionsHtml(toFinish, data, false) + "</section>"
            : "") +
          (past.length ? '<details class="ad-advanced ad-bk-past" id="ad-bk-past"' + (bookingState.pastOpen ? " open" : "") + '><summary>Séances passées et annulées (' + past.length + ")</summary>" + sessionsHtml(past, data, false) + "</details>" : "") +
          offersSectionHtml(data) +
          slotsSectionHtml(data) +
          shareSectionHtml(data)
        : "");

    bindBooking(data);
  }

  async function bookingCall(method, path, body, okMessage) {
    try {
      var data = await api(method, "/booking" + path, body);
      if (okMessage) toast(typeof okMessage === "function" ? okMessage(data) : okMessage);
      paintBooking(data);
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }

  function bindBooking(data) {
    bindShareSection(data);
    bindFollowUp(data);
    // Les séances passées restent dépliées d'un affichage à l'autre.
    var pastBox = document.getElementById("ad-bk-past");
    if (pastBox) pastBox.addEventListener("toggle", function () { bookingState.pastOpen = pastBox.open; });
    el.view.querySelectorAll("[data-bk-goto]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = btn.getAttribute("data-bk-goto");
        if (target === "share") { var box = document.getElementById("ad-bk-share"); if (box) box.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
        if (target === "subscription") renderSubscription();
        else if (target === "portfolio") renderPortfolio();
        else renderBilling();
      });
    });

    var offerForm = document.getElementById("ad-bk-offer-form");
    if (offerForm) {
      offerForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = offerForm.elements;
        var tieredMode = offerForm.querySelector('[data-bk-pricing="tiers"]').getAttribute("aria-pressed") === "true";
        var priceCents = tieredMode ? 0 : bookingCents(f.price.value);
        var depositCents = bookingCents(f.deposit.value);
        if (isNaN(priceCents) || isNaN(depositCents)) { toast("Montant illisible : écrivez par exemple 30 ou 30,50.", true); return; }
        // Plusieurs tarifs : les lignes laissées vides sont ignorées.
        var tiers = [];
        if (tieredMode) {
          var problem = "";
          offerForm.querySelectorAll(".ad-bk-tier").forEach(function (row) {
            var label = row.querySelector('[data-tier="label"]').value.trim();
            var photosRaw = row.querySelector('[data-tier="photos"]').value.trim();
            var priceRaw = row.querySelector('[data-tier="price"]').value.trim();
            if (!label && !photosRaw && !priceRaw) return;
            var photos = Number(photosRaw);
            var cents = bookingCents(priceRaw);
            if (!problem && !(Number.isInteger(photos) && photos >= 1)) problem = "Indiquez le nombre de photos de chaque tarif.";
            if (!problem && (isNaN(cents) || cents < 100)) problem = "Indiquez le prix de chaque tarif, par exemple 120 ou 120,50.";
            tiers.push({ label: label, photos: photos, priceCents: cents });
          });
          if (problem) { toast(problem, true); return; }
          if (!tiers.length) { toast("Ajoutez au moins un tarif, ou choisissez « Prix unique ».", true); return; }
        }
        if (offerForm.getAttribute("data-uploading")) { toast("L'image est encore en cours d'envoi.", true); return; }
        var body = {
          title: f.title.value, durationMin: Number(f.durationMin.value), priceCents: priceCents, depositCents: depositCents,
          tiers: tiers, location: f.location.value, description: f.description.value,
          included: f.included.value, dressCode: f.dressCode.value, prep: f.prep.value, imageId: f.imageId.value,
          contractTemplateId: f.contractTemplateId ? f.contractTemplateId.value : undefined,
          saveTemplate: f.saveTemplate.checked,
        };
        var editing = bookingState.editingOfferId;
        var saved = body.saveTemplate;
        var ok = await bookingCall("POST", editing ? "/offers/" + encodeURIComponent(editing) : "/offers", body, function (res) {
          if (res.templateError) return res.templateError;
          return (editing ? "Formule enregistrée" : "Formule ajoutée") + (saved ? " et prestation sauvegardée." : ".");
        });
        if (ok) {
          bookingState.editingOfferId = "";
          bookingState.formOpen = false;
          bookingState.draft = null;
          paintBooking(bookingState.data);
        }
      });
    }
    if (offerForm) {
      // Prix unique ou plusieurs tarifs : un seul des deux panneaux visible.
      offerForm.querySelectorAll("[data-bk-pricing]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var mode = btn.getAttribute("data-bk-pricing");
          offerForm.querySelectorAll("[data-bk-pricing]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
          offerForm.querySelectorAll("[data-bk-pricing-panel]").forEach(function (panel) { panel.hidden = panel.getAttribute("data-bk-pricing-panel") !== mode; });
          if (mode === "tiers") { var first = offerForm.querySelector('.ad-bk-tier [data-tier="photos"]'); if (first) first.focus(); }
        });
      });
      var tierBox = document.getElementById("ad-bk-tiers");
      var addTier = document.getElementById("ad-bk-tier-add");
      var syncTierAdd = function () { addTier.hidden = tierBox.children.length >= 6; };
      addTier.addEventListener("click", function () {
        tierBox.insertAdjacentHTML("beforeend", bookingTierRowHtml());
        tierBox.lastElementChild.querySelector('[data-tier="photos"]').focus();
        syncTierAdd();
      });
      tierBox.addEventListener("click", function (e) {
        var remove = e.target.closest("[data-tier-remove]");
        if (!remove) return;
        remove.closest(".ad-bk-tier").remove();
        if (!tierBox.children.length) tierBox.insertAdjacentHTML("beforeend", bookingTierRowHtml());
        syncTierAdd();
      });
      syncTierAdd();
    }
    var cancelEdit = document.getElementById("ad-bk-offer-cancel");
    if (cancelEdit) cancelEdit.addEventListener("click", function () {
      bookingState.editingOfferId = "";
      bookingState.formOpen = false;
      bookingState.draft = null;
      paintBooking(data);
    });

    // Type de séance : une prestation enregistrée pré-remplit le formulaire.
    var templateSelect = document.getElementById("ad-bk-template");
    var openForm = function (draft) {
      bookingState.formOpen = true;
      bookingState.draft = draft;
      paintBooking(data);
      var form = document.getElementById("ad-bk-offer-form");
      if (form) { form.scrollIntoView({ block: "start", behavior: "smooth" }); form.elements.title.focus({ preventScroll: true }); }
    };
    if (templateSelect) {
      if (bookingState.draft) templateSelect.value = bookingState.draft.id || "";
      templateSelect.addEventListener("change", function () {
        var t = (data.templates || []).filter(function (x) { return x.id === templateSelect.value; })[0];
        if (t) openForm(t);
      });
    }
    var newOffer = document.getElementById("ad-bk-new");
    if (newOffer) newOffer.addEventListener("click", function () { openForm(null); });
    el.view.querySelectorAll("[data-bk-template-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-bk-template-delete");
        var t = (data.templates || []).filter(function (x) { return x.id === id; })[0];
        confirmAction("Supprimer la prestation enregistrée « " + t.title + " » ? Les formules déjà en ligne ne changent pas.", function () {
          if (bookingState.draft && bookingState.draft.id === id) bookingState.draft = null;
          bookingCall("DELETE", "/templates/" + encodeURIComponent(id), null, "Prestation supprimée.");
        });
      });
    });

    // Image d'illustration : envoyée dès qu'elle est choisie (réduite par le
    // serveur), puis enregistrée avec la formule.
    var imageBox = document.getElementById("ad-bk-image");
    if (imageBox && offerForm) {
      var setImage = function (imageId) {
        var fresh = document.createElement("div");
        fresh.innerHTML = offerImageFieldHtml(imageId);
        imageBox.replaceWith(fresh.firstChild);
        imageBox = document.getElementById("ad-bk-image");
        bindImage();
      };
      var bindImage = function () {
        var file = document.getElementById("ad-bk-image-file");
        var remove = document.getElementById("ad-bk-image-remove");
        if (remove) remove.addEventListener("click", function () { setImage(""); });
        file.addEventListener("change", async function () {
          var chosen = file.files && file.files[0];
          if (!chosen) return;
          if (chosen.size > 40 * 1024 * 1024) { toast("Image trop lourde (40 Mo maximum).", true); return; }
          var body = new FormData();
          body.append("file", chosen);
          offerForm.setAttribute("data-uploading", "1");
          imageBox.classList.add("ad-bk-image-busy");
          imageBox.querySelector(".ad-bk-image-preview").innerHTML = "<span>Envoi…</span>";
          try {
            var response = await fetch("/local/booking/images", { method: "POST", body: body });
            var result = await response.json().catch(function () { return {}; });
            if (!response.ok) throw new Error(result.error || "L'image n'a pas pu être envoyée.");
            offerForm.removeAttribute("data-uploading");
            setImage(result.imageId);
          } catch (err) {
            offerForm.removeAttribute("data-uploading");
            toast(err.message, true);
            setImage(offerForm.elements.imageId.value);
          }
        });
      };
      bindImage();
    }

    el.view.querySelectorAll(".ad-bk-offer").forEach(function (row) {
      var id = row.getAttribute("data-offer-id");
      row.querySelector("[data-bk-active]").addEventListener("change", function (e) {
        bookingCall("POST", "/offers/" + encodeURIComponent(id), { active: e.target.checked },
          e.target.checked ? "Formule proposée sur votre mini-site." : "Formule retirée de votre mini-site.");
      });
      // Ouvrir des créneaux pour cette séance : le formulaire, déjà réglé.
      row.querySelector("[data-bk-open-slots]").addEventListener("click", function () {
        bookingState.slotOffers = [id];
        paintBooking(data);
        var form = document.getElementById("ad-bk-slot-form");
        if (form) { form.scrollIntoView({ block: "start", behavior: "smooth" }); form.elements.date.focus({ preventScroll: true }); }
      });
      row.querySelector("[data-bk-edit]").addEventListener("click", function () {
        bookingState.editingOfferId = id;
        paintBooking(data);
        var form = document.getElementById("ad-bk-offer-form");
        if (form) { form.scrollIntoView({ block: "center" }); form.elements.title.focus(); }
      });
      row.querySelector("[data-bk-delete]").addEventListener("click", function () {
        var offer = data.offers.filter(function (o) { return o.id === id; })[0];
        confirmAction("Supprimer la formule « " + offer.title + " » et ses créneaux libres ?", function () {
          bookingCall("DELETE", "/offers/" + encodeURIComponent(id), null, "Formule supprimée.");
        });
      });
    });

    var slotForm = document.getElementById("ad-bk-slot-form");
    if (slotForm) bindSlotForm(slotForm, data);
    el.view.querySelectorAll("[data-bk-day-clear]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-bk-day-clear");
        var ids = data.slots.filter(function (sl) {
          return !sl.bookingId && new Date(sl.startsAt * 1000).toLocaleDateString("en-CA", { timeZone: BOOKING_ZONE }) === key;
        }).map(function (sl) { return sl.id; });
        confirmAction("Retirer les " + ids.length + " créneaux libres de cette journée ? Les séances déjà réservées restent.", function () {
          bookingCall("POST", "/slots/remove", { ids: ids }, function (res) { return res.removed + " créneau" + (res.removed > 1 ? "x retirés" : " retiré") + "."; });
        });
      });
    });
    el.view.querySelectorAll("[data-bk-slot-book]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        bookingState.bookFor = btn.getAttribute("data-bk-slot-book");
        bookingState.linkFor = "";
        paintBooking(data);
        var panel = document.getElementById("ad-bk-book");
        if (panel) {
          panel.scrollIntoView({ block: "center", behavior: "smooth" });
          panel.querySelector(".ad-cpick-btn").focus({ preventScroll: true });
        }
      });
    });
    el.view.querySelectorAll("[data-bk-slot-link]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-bk-slot-link");
        var slot = data.slots.filter(function (s) { return s.id === id; })[0];
        bookingState.bookFor = "";
        bookingState.linkFor = id;
        if (slot && !slot.private) {
          var ok = await bookingCall("POST", "/slots/" + encodeURIComponent(id) + "/private", { private: true },
            "Créneau privé : il n'est plus visible sur votre mini-site.");
          if (!ok) { bookingState.linkFor = ""; return; }
        } else {
          paintBooking(data);
        }
        var panel = document.getElementById("ad-bk-link");
        if (panel) {
          panel.scrollIntoView({ block: "center", behavior: "smooth" });
          document.getElementById("ad-bk-link-copy").focus({ preventScroll: true });
        }
      });
    });
    var linkForm = document.getElementById("ad-bk-link");
    if (linkForm) {
      var linkId = bookingState.linkFor;
      mountClientPicker(linkForm.querySelector("[data-cpick]"), { form: linkForm, fields: { name: "name", email: "email" } });
      document.getElementById("ad-bk-link-copy").addEventListener("click", function () {
        var input = linkForm.querySelector(".ad-bk-link-url");
        var done = function () { toast("Lien copié : collez-le dans un SMS, un e-mail ou un message."); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(input.value).then(done, function () { input.select(); document.execCommand("copy"); done(); });
        } else {
          input.select();
          document.execCommand("copy");
          done();
        }
      });
      document.getElementById("ad-bk-link-close").addEventListener("click", function () {
        bookingState.linkFor = "";
        paintBooking(data);
      });
      document.getElementById("ad-bk-link-public").addEventListener("click", function () {
        confirmAction("Rendre ce créneau public ? Il réapparaît sur votre mini-site, et le lien privé ne fonctionne plus.", function () {
          bookingState.linkFor = "";
          bookingCall("POST", "/slots/" + encodeURIComponent(linkId) + "/private", { private: false }, "Créneau de nouveau visible sur votre mini-site.");
        });
      });
      document.getElementById("ad-bk-link-renew").addEventListener("click", function () {
        confirmAction("Créer un nouveau lien ? L'ancien ne fonctionnera plus.", function () {
          bookingCall("POST", "/slots/" + encodeURIComponent(linkId) + "/private", { private: true, renew: true }, "Nouveau lien créé.");
        });
      });
      linkForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = linkForm.elements;
        var body = { name: f.name.value.trim(), email: f.email.value.trim() };
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) { toast("Indiquez l'e-mail du client.", true); f.email.focus(); return; }
        var submit = linkForm.querySelector("[type=submit]");
        submit.disabled = true;
        var ok = await bookingCall("POST", "/slots/" + encodeURIComponent(linkId) + "/invite", body, "Lien envoyé à " + body.email + ".");
        if (!ok) submit.disabled = false;
      });
    }
    var bookForm = document.getElementById("ad-bk-book");
    if (bookForm) {
      mountClientPicker(bookForm.querySelector("[data-cpick]"), { form: bookForm, fields: { name: "name", email: "email", phone: "phone" } });
      document.getElementById("ad-bk-book-cancel").addEventListener("click", function () {
        bookingState.bookFor = "";
        paintBooking(data);
      });
      bookForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = bookForm.elements;
        var body = { name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), notify: f.notify.checked };
        if (f.tier) body.tier = Number(f.tier.value);
        if (!body.name) { toast("Indiquez le nom du client.", true); f.name.focus(); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) { toast("Indiquez l'e-mail du client.", true); f.email.focus(); return; }
        var submit = bookForm.querySelector("[type=submit]");
        submit.disabled = true;
        var slotId = bookingState.bookFor;
        bookingState.bookFor = "";
        var ok = await bookingCall("POST", "/slots/" + encodeURIComponent(slotId) + "/book", body,
          "Séance réservée pour " + body.name + (body.notify ? " : la confirmation lui est envoyée." : "."));
        if (!ok) { bookingState.bookFor = slotId; submit.disabled = false; }
      });
    }
    el.view.querySelectorAll("[data-bk-slot-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        bookingCall("DELETE", "/slots/" + encodeURIComponent(btn.getAttribute("data-bk-slot-delete")), null, "Créneau supprimé.");
      });
    });
    el.view.querySelectorAll("[data-bk-cancel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-bk-cancel");
        var b = data.bookings.filter(function (x) { return x.id === id; })[0];
        confirmAction("Annuler la séance de " + b.clientName + " (" + bookingDay(b.startsAt) + ", " + bookingTime(b.startsAt) + ") ? Le client est prévenu par e-mail" +
          (b.depositCents ? " ; remboursez l'acompte depuis votre tableau de bord Stripe." : "."), function () {
          bookingCall("POST", "/bookings/" + encodeURIComponent(id) + "/cancel", {}, "Séance annulée, le client est prévenu.");
        });
      });
    });
  }

  /* ---------- Suivi d'une séance : de la réservation à la livraison ---------- */

  // Chaque séance confirmée porte sa « piste » : fiche client, contrat,
  // liste récapitulative, galerie, livraison. L'étape à faire maintenant est
  // mise en avant ; chacune se règle d'un clic, sans quitter l'onglet.
  function flowDay(ts) {
    return ts ? new Date(ts * 1000).toLocaleDateString("fr-BE", { day: "numeric", month: "short", timeZone: BOOKING_ZONE }) : "";
  }

  function followSteps(b, data) {
    var f = b.followUp;
    var past = b.startsAt < Date.now() / 1000;
    var c = f.contract;
    var g = f.gallery;
    var steps = [];
    steps.push({ key: "client", label: "Fiche client", state: "done", text: "Créée à la réservation",
      actions: ['<a class="ad-btn ad-btn-small ad-btn-ghost" href="' + clHref(b.clientEmail) + '">Ouvrir la fiche</a>'] });

    var contract = { key: "contract", label: "Contrat", actions: [] };
    if (!data.contractsEnabled) {
      contract.state = "off"; contract.text = "Inclus dans la formule Pro";
    } else if (!c || c.status === "cancelled" || c.status === "declined") {
      contract.state = past ? "skip" : "todo";
      contract.text = c && c.status === "declined" ? "Refusé par le client" : past ? "Aucun contrat" : "À envoyer";
      contract.actions.push(flowBtn("Envoyer le contrat", "contract", b.id));
    } else if (c.status === "draft") {
      contract.state = "todo"; contract.text = "Brouillon n° " + c.number;
      contract.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-open-contract="' + esc(c.id) + '" data-flow-main>Relire et envoyer</button>');
    } else if (c.status === "sent" || c.status === "viewed") {
      contract.state = "wait";
      contract.text = (c.status === "viewed" ? "Lu le " + flowDay(c.viewedAt) : "Envoyé le " + flowDay(c.sentAt)) + ", pas encore signé" +
        (f.contractRemindedAt ? " · relancé le " + flowDay(f.contractRemindedAt) : "");
      var canRemind = !f.contractRemindAt || f.contractRemindAt <= Date.now() / 1000;
      contract.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-remind="' + esc(b.id) + '"' + (canRemind ? " data-flow-main" : " disabled title=\"Une relance par jour au plus\"") + ">Relancer</button>");
    } else if (c.status === "signed" && c.depositCents && !c.paidAt) {
      contract.state = "wait"; contract.text = "Signé le " + flowDay(c.signedAt) + " · acompte de " + formatEuros(c.depositCents) + " en attente";
    } else {
      contract.state = "done"; contract.text = "Signé le " + flowDay(c.signedAt) + (c.paidAt && c.depositCents ? " · acompte reçu" : "");
      contract.actions.push('<a class="ad-btn ad-btn-small ad-btn-ghost" href="/local/contracts/' + encodeURIComponent(c.id) + '/pdf" download>PDF signé</a>');
    }
    steps.push(contract);

    var prep = { key: "prep", label: "Liste récapitulative", actions: [] };
    if (f.prepSentAt) {
      prep.state = "done"; prep.text = "Envoyée le " + flowDay(f.prepSentAt);
      prep.actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-flow="prep" data-flow-id="' + esc(b.id) + '">Renvoyer</button>');
    } else {
      prep.state = past ? "skip" : "todo"; prep.text = past ? "Pas envoyée" : "Tenues, ambiance, à prévoir";
      prep.actions.push(flowBtn("Envoyer la liste", "prep", b.id));
    }
    steps.push(prep);

    var gallery = { key: "gallery", label: "Galerie", actions: [] };
    if (!g) {
      gallery.state = past ? "todo" : "later"; gallery.text = past ? "À créer" : "Après la séance";
      gallery.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-create-gallery="' + esc(b.id) + '"' + (past ? " data-flow-main" : "") + ">Créer la galerie</button>");
      if (f.galleryChoices.length) gallery.actions.push(flowBtn("Associer une galerie", "gallery", b.id, true));
    } else {
      var open = '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-flow-goto-gallery="' + esc(g.slug) + '">Ouvrir</button>';
      if (g.inviteSentAt) {
        gallery.state = "done"; gallery.text = "« " + g.title + " » envoyée le " + flowDay(g.inviteSentAt);
        gallery.actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-flow-send-gallery="' + esc(b.id) + '">Renvoyer</button>', open);
      } else if (!g.photoCount) {
        gallery.state = "wait"; gallery.text = "« " + g.title + " » : ajoutez les photos";
        gallery.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-goto-gallery="' + esc(g.slug) + '" data-flow-main>Ajouter les photos</button>');
      } else {
        gallery.state = "todo"; gallery.text = "« " + g.title + " » · " + g.photoCount + " photo" + (g.photoCount > 1 ? "s" : "");
        gallery.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-send-gallery="' + esc(b.id) + '" data-flow-main>Envoyer au client</button>', open);
      }
    }
    steps.push(gallery);

    var delivery = { key: "delivery", label: "Livraison", actions: [] };
    if (g && g.deliveryOpen) {
      delivery.state = "done"; delivery.text = "Photos HD livrées" + (g.deliveryOpenedAt ? " le " + flowDay(g.deliveryOpenedAt) : "");
    } else if (g && g.inviteSentAt) {
      delivery.state = "todo"; delivery.text = "Photos définitives à déposer";
      delivery.actions.push('<button type="button" class="ad-btn ad-btn-small" data-flow-goto-gallery="' + esc(g.slug) + '" data-flow-main>Préparer la livraison</button>');
    } else {
      delivery.state = "later"; delivery.text = "Après la galerie";
    }
    steps.push(delivery);

    // Le prochain geste : la première étape à faire ou en attente.
    var next = steps.filter(function (st) { return st.state === "todo" || st.state === "wait"; })[0];
    if (next) next.next = true;
    return steps;
  }

  // Modèle de contrat proposé pour une séance : celui de sa formule.
  function flowTemplateId(b, data) {
    var offer = data.offers.filter(function (o) { return o.id === b.offerId; })[0];
    var id = offer && offer.contractTemplateId;
    return id && (data.contractTemplates || []).some(function (t) { return t.id === id; }) ? id : "";
  }
  // Acompte suggéré par le modèle, moins celui déjà réglé à la réservation.
  function flowDeposit(b, data, templateId, priceCents) {
    var t = (data.contractTemplates || []).filter(function (x) { return x.id === templateId; })[0];
    if (!t || !t.depositPercent || !priceCents) return 0;
    var paid = b.paidAt && b.depositCents ? b.depositCents : 0;
    return Math.max(0, Math.round(priceCents * t.depositPercent / 100 / 100) * 100 - paid);
  }

  function flowBtn(label, kind, id, ghost) {
    return '<button type="button" class="ad-btn ad-btn-small' + (ghost ? " ad-btn-ghost" : "") + '" data-flow="' + kind + '" data-flow-id="' + esc(id) + '"' + (ghost ? "" : " data-flow-main") + ">" + esc(label) + "</button>";
  }

  var FLOW_MARK = {
    done: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>',
    wait: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2 1.3"/></svg>',
  };
  var FLOW_STATE_LABEL = { done: "fait", wait: "en attente", todo: "à faire", skip: "passé", later: "plus tard", off: "non inclus" };

  function followTrackHtml(b, data) {
    var steps = followSteps(b, data);
    return '<ol class="ad-flow">' + steps.map(function (st, i) {
      var actions = st.actions.map(function (html) {
        // Le bouton principal du prochain geste prend la couleur d'action.
        return st.next ? html.replace('class="ad-btn ad-btn-small"', 'class="ad-btn ad-btn-small ad-btn-primary"') : html;
      }).join("");
      return '<li class="ad-flow-step is-' + st.state + (st.next ? " is-next" : "") + '" data-step="' + st.key + '">' +
        '<span class="ad-flow-mark">' + (FLOW_MARK[st.state] || '<span class="ad-flow-num">' + (i + 1) + "</span>") + "</span>" +
        '<span class="ad-flow-body"><span class="ad-flow-label">' + esc(st.label) + '<span class="ad-visually-hidden"> (' + FLOW_STATE_LABEL[st.state] + ")</span></span>" +
        '<span class="ad-flow-text">' + esc(st.text) + "</span>" +
        (actions ? '<span class="ad-flow-actions">' + actions + "</span>" : "") + "</span></li>";
    }).join("") + "</ol>";
  }

  function flowPanelHtml(b, data) {
    var open = bookingState.flow;
    if (!open || open.id !== b.id) return "";
    var f = b.followUp;
    var first = String(b.clientName || "").split(/\s+/)[0];
    if (open.kind === "contract") {
      if (!data.contractsEnabled) return "";
      var paidDeposit = b.paidAt && b.depositCents ? b.depositCents : 0;
      return '<form class="ad-flow-panel" data-flow-form="contract" novalidate>' +
        '<div class="ad-bk-book-head"><h4>Contrat pour ' + esc(b.clientName) + "</h4>" +
        '<p class="ad-hint">« ' + esc(b.offerTitle) + " », " + esc(bookingDay(b.startsAt)) + " à " + esc(bookingTime(b.startsAt)) +
        ". " + esc(first || "Votre client") + " le lit, le signe en ligne" +
        " et règle l'acompte s'il y en a un.</p></div>" +
        ((data.contractTemplates || []).length
          ? '<label class="ad-field"><span>Modèle de contrat</span><select name="template">' +
            contractTemplateOptions(data.contractTemplates, flowTemplateId(b, data), "Conditions par défaut") + "</select></label>"
          : '<p class="ad-hint">Astuce : enregistrez un modèle par type de séance (grossesse, mariage…) dans l\'onglet Devis et contrats, il sera proposé ici.</p>') +
        '<div class="ad-field-row">' +
        '<label class="ad-field"><span>Prix de la séance <em>(€)</em></span><input name="price" inputmode="decimal" value="' + esc(bookingEurosInput(b.priceCents)) + '" placeholder="ex. 180" /></label>' +
        '<label class="ad-field"><span>Acompte à la signature <em>(€, 0 = aucun)</em></span><input name="deposit" inputmode="decimal" value="' +
        esc(bookingEurosInput(flowDeposit(b, data, flowTemplateId(b, data), b.priceCents))) + '" placeholder="0" /></label>' +
        "</div>" +
        (paidDeposit ? '<p class="ad-hint">L\'acompte de ' + formatEuros(paidDeposit) + " réglé à la réservation est rappelé dans le contrat : il n'est pas redemandé.</p>" : "") +
        '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary">Envoyer le contrat</button>' +
        '<button type="button" class="ad-btn" data-flow-draft>Relire dans l\'éditeur d\'abord</button>' +
        '<button type="button" class="ad-btn ad-btn-ghost" data-flow-close>Fermer</button></div></form>';
    }
    if (open.kind === "prep") {
      var offer = data.offers.filter(function (o) { return o.id === b.offerId; })[0];
      return '<form class="ad-flow-panel" data-flow-form="prep" novalidate>' +
        '<div class="ad-bk-book-head"><h4>Liste récapitulative pour ' + esc(b.clientName) + "</h4>" +
        '<p class="ad-hint">Envoyée par e-mail avec le jour, l\'heure et le lieu de la séance. Modifiez-la librement pour ce client.</p></div>' +
        '<label class="ad-field"><span>À prévoir <em>(une ligne par point)</em></span><textarea name="prep" rows="6" maxlength="3000" placeholder="2 ou 3 tenues aux couleurs douces, sans logo&#10;Ambiance : lumière naturelle, plaid fourni&#10;Arrivez 10 minutes avant">' + esc(f.prep) + "</textarea></label>" +
        '<label class="ad-field"><span>Petit mot <em>(facultatif)</em></span><textarea name="note" rows="2" maxlength="2000" placeholder="Hâte de vous retrouver samedi !"></textarea></label>' +
        (offer ? '<label class="ad-check"><input type="checkbox" name="saveToOffer"' + (f.offerPrep ? "" : " checked") + ' /> <span>Garder cette liste pour la formule « ' + esc(offer.title) + " » <em>(proposée à chaque réservation)</em></span></label>" : "") +
        '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary">Envoyer à ' + esc(first || "votre client") + "</button>" +
        '<button type="button" class="ad-btn ad-btn-ghost" data-flow-close>Fermer</button></div></form>';
    }
    if (open.kind === "gallery") {
      return '<form class="ad-flow-panel" data-flow-form="gallery" novalidate>' +
        '<div class="ad-bk-book-head"><h4>Galerie de cette séance</h4>' +
        '<p class="ad-hint">Galeries déjà créées pour ' + esc(b.clientName) + ".</p></div>" +
        '<label class="ad-field"><span>Galerie</span><select name="slug">' + f.galleryChoices.map(function (g) {
          return '<option value="' + esc(g.slug) + '">' + esc(g.title) + " — créée le " + esc(flowDay(g.createdAt)) + "</option>";
        }).join("") + "</select></label>" +
        '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary">Associer</button>' +
        '<button type="button" class="ad-btn ad-btn-ghost" data-flow-close>Fermer</button></div></form>';
    }
    return "";
  }

  function sessionCardHtml(b, data, actionable) {
    var status = BOOKING_STATUS[b.status] || [b.status, ""];
    return '<li class="ad-bk-session" data-booking="' + esc(b.id) + '">' +
      '<div class="ad-bk-session-head">' +
      '<div class="ad-bk-session-when"><strong>' + esc(bookingDay(b.startsAt)) + "</strong>" +
      "<span>" + esc(bookingTime(b.startsAt)) + " · " + esc(durationText(b.durationMin)) + "</span></div>" +
      '<div class="ad-bk-session-what"><span class="ad-acc-name">' + esc(b.offerTitle) + "</span>" +
      (b.photos ? '<span class="ad-acc-sub">' + esc(b.photos + " photo" + (b.photos > 1 ? "s" : "") + (b.tierLabel ? " (" + b.tierLabel + ")" : "")) + "</span>" : "") +
      (b.priceCents ? '<span class="ad-acc-sub">' + formatEuros(b.priceCents) + (b.depositCents ? " · acompte " + formatEuros(b.depositCents) + (b.paidAt ? " réglé" : "") : "") + "</span>" : "") +
      (b.location ? '<span class="ad-acc-sub">' + esc(b.location) + "</span>" : "") + "</div>" +
      '<div class="ad-bk-session-who"><span class="ad-acc-name">' + clLink(b.clientName, b.clientEmail) + "</span>" +
      '<a class="ad-acc-sub" href="mailto:' + esc(b.clientEmail) + '">' + esc(b.clientEmail) + "</a>" +
      (b.clientPhone ? '<a class="ad-acc-sub" href="tel:' + esc(b.clientPhone.replace(/\s/g, "")) + '">' + esc(b.clientPhone) + "</a>" : "") +
      (b.message ? '<span class="ad-bk-message">« ' + esc(b.message) + " »</span>" : "") + "</div>" +
      '<div class="ad-bk-session-side"><span class="ad-badge ' + status[1] + '">' + esc(status[0]) + "</span>" +
      '<span class="ad-bk-session-more">' + (b.status === "confirmed" && (b.priceCents || b.depositCents)
        ? '<button type="button" class="ad-link-btn" data-invoice-from="booking" data-invoice-id="' + esc(b.id) + '">Facturer</button>' : "") +
      (actionable && b.status !== "cancelled" ? '<button type="button" class="ad-link-btn ad-link-danger" data-bk-cancel="' + esc(b.id) + '">Annuler</button>' : "") +
      "</span></div></div>" +
      (b.followUp ? followTrackHtml(b, data) + flowPanelHtml(b, data) : "") +
      "</li>";
  }

  function sessionsHtml(list, data, actionable) {
    return '<ul class="ad-bk-sessions">' + list.map(function (b) { return sessionCardHtml(b, data, actionable); }).join("") + "</ul>";
  }

  // Une séance passée reste « à finaliser » jusqu'à la livraison des photos
  // définitives, ou trois semaines après l'envoi de la galerie (pour qui ne
  // livre pas de fichiers HD à part).
  function followUpDone(b) {
    var g = b.followUp && b.followUp.gallery;
    return Boolean(g && (g.deliveryOpen || (g.inviteSentAt && g.inviteSentAt < Date.now() / 1000 - 21 * 86400)));
  }

  // Ce qui attend le photographe, toutes séances confondues.
  function followUpCounts(upcoming, toFinish, data) {
    var n = { contract: 0, waiting: 0, prep: 0, gallery: 0 };
    upcoming.concat(toFinish).forEach(function (b) {
      if (!b.followUp) return;
      followSteps(b, data).forEach(function (st) {
        if (st.key === "contract" && st.state === "todo") n.contract++;
        if (st.key === "contract" && st.state === "wait") n.waiting++;
        if (st.key === "prep" && st.state === "todo") n.prep++;
        if ((st.key === "gallery" || st.key === "delivery") && st.state === "todo") n.gallery++;
      });
    });
    return n;
  }

  function bindFollowUp(data) {
    var byId = {};
    data.bookings.forEach(function (b) { byId[b.id] = b; });
    var view = el.view;
    view.querySelectorAll("[data-flow]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-flow-id");
        var kind = btn.getAttribute("data-flow");
        var same = bookingState.flow && bookingState.flow.id === id && bookingState.flow.kind === kind;
        bookingState.flow = same ? null : { id: id, kind: kind };
        paintBooking(data);
        var panel = view.querySelector('[data-booking="' + id + '"] .ad-flow-panel');
        if (panel) {
          panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
          var field = panel.querySelector("textarea, input, select");
          if (field) field.focus({ preventScroll: true });
        }
      });
    });
    view.querySelectorAll("[data-flow-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { bookingState.flow = null; paintBooking(data); });
    });
    view.querySelectorAll("[data-flow-remind]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var b = byId[btn.getAttribute("data-flow-remind")];
        btn.disabled = true;
        bookingCall("POST", "/bookings/" + encodeURIComponent(b.id) + "/contract/remind", {}, "Rappel envoyé à " + b.clientEmail + ".")
          .then(function (ok) { if (!ok) btn.disabled = false; });
      });
    });
    view.querySelectorAll("[data-flow-open-contract]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        contractsState.openId = btn.getAttribute("data-flow-open-contract");
        renderContracts();
      });
    });
    view.querySelectorAll("[data-flow-goto-gallery]").forEach(function (btn) {
      btn.addEventListener("click", function () { renderDetail(btn.getAttribute("data-flow-goto-gallery")); });
    });
    view.querySelectorAll("[data-flow-create-gallery]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var b = byId[btn.getAttribute("data-flow-create-gallery")];
        openCreateModal();
        var form = document.getElementById("ad-create-form");
        form.title.value = b.offerTitle + " — " + b.clientName;
        form.clientName.value = b.clientName;
        form.clientEmail.value = b.clientEmail;
        if (b.photos) form.includedPhotos.value = String(b.photos);
        // Une fois créée, la galerie est rattachée à la séance.
        galleryForBooking = b.id;
      });
    });
    view.querySelectorAll("[data-flow-send-gallery]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var b = byId[btn.getAttribute("data-flow-send-gallery")];
        var g = b.followUp.gallery;
        openSendGallery({
          slug: g.slug, title: g.title, email: b.clientEmail, sentAt: g.inviteSentAt,
          onSent: function () { renderBooking(true); },
        });
      });
    });

    var form = view.querySelector(".ad-flow-panel");
    if (!form) return;
    var b = byId[bookingState.flow.id];
    var kind = form.getAttribute("data-flow-form");
    var path = "/bookings/" + encodeURIComponent(b.id);
    if (kind === "contract") {
      var readAmounts = function () {
        var price = bookingCents(form.elements.price.value);
        var deposit = bookingCents(form.elements.deposit.value);
        if (isNaN(price) || isNaN(deposit)) { toast("Montant illisible : écrivez par exemple 180 ou 180,50.", true); return null; }
        return { priceCents: price, depositCents: deposit, templateId: form.elements.template ? form.elements.template.value : "" };
      };
      // Changer de modèle (ou de prix) recalcule l'acompte suggéré.
      var refreshDeposit = function () {
        if (!form.elements.template) return;
        var price = bookingCents(form.elements.price.value);
        if (isNaN(price)) return;
        form.elements.deposit.value = bookingEurosInput(flowDeposit(b, data, form.elements.template.value, price));
      };
      if (form.elements.template) form.elements.template.addEventListener("change", refreshDeposit);
      form.elements.price.addEventListener("change", refreshDeposit);
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var amounts = readAmounts();
        if (!amounts) return;
        var submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        bookingState.flow = null;
        var ok = await bookingCall("POST", path + "/contract", Object.assign({ send: true }, amounts), "Contrat envoyé à " + b.clientEmail + ".");
        if (!ok) { bookingState.flow = { id: b.id, kind: "contract" }; submit.disabled = false; }
      });
      form.querySelector("[data-flow-draft]").addEventListener("click", async function () {
        var amounts = readAmounts();
        if (!amounts) return;
        try {
          var res = await api("POST", "/booking" + path + "/contract", Object.assign({ send: false }, amounts));
          bookingState.flow = null;
          bookingState.data = res;
          contractsState.openId = res.contractId;
          renderContracts();
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
    if (kind === "prep") {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        var body = { prep: form.elements.prep.value, note: form.elements.note.value, saveToOffer: Boolean(form.elements.saveToOffer && form.elements.saveToOffer.checked) };
        bookingState.flow = null;
        var ok = await bookingCall("POST", path + "/prep", body, "Liste récapitulative envoyée à " + b.clientEmail + ".");
        if (!ok) { bookingState.flow = { id: b.id, kind: "prep" }; submit.disabled = false; }
      });
    }
    if (kind === "gallery") {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        bookingState.flow = null;
        await bookingCall("POST", path + "/gallery", { slug: form.elements.slug.value }, "Galerie associée à la séance.");
      });
    }
  }

  /* ---------- Envoyer une galerie au client (lien et mot de passe) ---------- */

  // Partagée par le suivi des séances et la page d'une galerie. Le mot de
  // passe n'est connu qu'en empreinte : un nouveau est créé à l'envoi (le
  // plus simple), ou le photographe redonne celui qu'il a déjà transmis.
  var sendGalleryState = null;
  function openSendGallery(opts) {
    sendGalleryState = opts;
    var form = document.getElementById("ad-send-gallery-form");
    form.reset();
    document.getElementById("ad-send-gallery-name").textContent = opts.title;
    form.email.value = opts.email || "";
    form.mode.value = opts.sentAt ? "current" : "new";
    syncSendGalleryMode();
    var sent = document.getElementById("ad-send-gallery-sent");
    sent.hidden = !opts.sentAt;
    if (opts.sentAt) sent.textContent = L("Déjà envoyée le ", "Already sent on ") + formatDateTime(opts.sentAt) + ".";
    document.getElementById("ad-send-gallery-error").hidden = true;
    openModal("ad-send-gallery-modal");
    (form.email.value ? form.querySelector('[name="mode"]:checked') : form.email).focus();
  }
  function syncSendGalleryMode() {
    var form = document.getElementById("ad-send-gallery-form");
    var current = form.mode.value === "current";
    var box = document.getElementById("ad-send-gallery-current");
    box.hidden = !current;
    form.password.required = current;
  }
  (function () {
    var form = document.getElementById("ad-send-gallery-form");
    if (!form) return;
    form.addEventListener("change", function (e) { if (e.target.name === "mode") syncSendGalleryMode(); });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!sendGalleryState) return;
      var errorBox = document.getElementById("ad-send-gallery-error");
      var submit = document.getElementById("ad-send-gallery-submit");
      errorBox.hidden = true;
      var fresh = form.mode.value === "new";
      if (!fresh && !form.password.value.trim()) {
        errorBox.textContent = L("Indiquez le mot de passe actuel, ou choisissez d'en créer un nouveau.", "Enter the current password, or choose to create a new one.");
        errorBox.hidden = false;
        return;
      }
      submit.disabled = true;
      try {
        var res = await api("POST", "/galleries/" + encodeURIComponent(sendGalleryState.slug) + "/send", {
          email: form.email.value.trim(), note: form.note.value, newPassword: fresh, password: fresh ? "" : form.password.value.trim(),
        });
        closeModal("ad-send-gallery-modal");
        toast(L("Galerie envoyée à ", "Gallery sent to ") + res.to + (res.password ? L(" · nouveau mot de passe : ", " · new password: ") + res.password : "") + ".");
        var done = sendGalleryState.onSent;
        sendGalleryState = null;
        if (done) done(res);
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.hidden = false;
      } finally {
        submit.disabled = false;
      }
    });
  })();

  /* ---------- Sélecteur de fiche client (factures, devis, galeries, séances) ---------- */

  // Un bouton « Choisir dans mes fiches clients » qui déroule une recherche
  // parmi les clients déjà connus (fiches clients : galeries, réservations,
  // devis, factures, demandes) et remplit le formulaire d'un clic — utile
  // pour un client habitué. La liste est gardée une minute en mémoire.
  var clientDirectory = { at: 0, list: null, pending: null };
  var cpickSeq = 0;

  function loadClientDirectory() {
    if (clientDirectory.list && Date.now() - clientDirectory.at < 60000) return Promise.resolve(clientDirectory.list);
    if (clientDirectory.pending) return clientDirectory.pending;
    clientDirectory.pending = api("GET", "/clients").then(function (data) {
      clientDirectory.list = (data && data.clients) || [];
      clientDirectory.at = Date.now();
      return clientDirectory.list;
    }).finally(function () { clientDirectory.pending = null; });
    return clientDirectory.pending;
  }

  function cpickFold(value) {
    return String(value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  function cpickMatches(c, query) {
    if (!query) return true;
    var q = cpickFold(query).trim();
    if (!q) return true;
    var words = q.split(/\s+/);
    var hay = cpickFold(c.name) + " " + c.email;
    if (words.every(function (w) { return hay.indexOf(w) !== -1; })) return true;
    var digits = q.replace(/\D/g, "").replace(/^0+/, "");
    var phone = (c.phone || "").replace(/\D/g, "");
    return digits.length >= 3 && /^[\d\s+().\/-]+$/.test(q) && phone.indexOf(digits) !== -1;
  }

  // options : { fields: { name, email, phone } (noms des champs du
  // formulaire), form, onPick(client) }
  function mountClientPicker(root, options) {
    if (!root) return;
    var id = "ad-cpick-" + (++cpickSeq);
    root.classList.add("ad-cpick");
    root.innerHTML =
      '<button type="button" class="ad-btn ad-btn-small ad-cpick-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="' + id + '-panel">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.8 2.5 3 5.2"/></svg>' +
      "<span>" + L("Choisir dans mes fiches clients", "Pick from my client records") + '</span><svg class="ad-cpick-caret" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
      '<span class="ad-cpick-picked" aria-live="polite"></span>' +
      '<div class="ad-cpick-panel" id="' + id + '-panel" hidden>' +
      '<input type="search" class="ad-cpick-search" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="' + id + '-list" autocomplete="off" placeholder="' +
      L("Nom, e-mail ou téléphone", "Name, email or phone") + '" aria-label="' + L("Rechercher un client", "Search a client") + '" />' +
      '<ul class="ad-cpick-list" id="' + id + '-list" role="listbox" aria-label="' + L("Clients", "Clients") + '"></ul></div>';
    var btn = root.querySelector(".ad-cpick-btn");
    var panel = root.querySelector(".ad-cpick-panel");
    var search = root.querySelector(".ad-cpick-search");
    var list = root.querySelector(".ad-cpick-list");
    var picked = root.querySelector(".ad-cpick-picked");
    var shown = [];
    var active = -1;

    function setActive(i) {
      var items = list.querySelectorAll("[role=option]");
      if (!items.length) { active = -1; search.removeAttribute("aria-activedescendant"); return; }
      active = (i + items.length) % items.length;
      items.forEach(function (li, n) { li.setAttribute("aria-selected", n === active ? "true" : "false"); });
      search.setAttribute("aria-activedescendant", items[active].id);
      items[active].scrollIntoView({ block: "nearest" });
    }

    function paint() {
      var all = clientDirectory.list || [];
      var q = search.value;
      shown = all.filter(function (c) { return cpickMatches(c, q); }).slice(0, q ? 30 : 8);
      if (!all.length) {
        list.innerHTML = '<li class="ad-cpick-empty">' + L("Pas encore de fiche client : elles se remplissent avec vos galeries, réservations, devis et factures.",
          "No client records yet: they fill up with your galleries, bookings, quotes and invoices.") + "</li>";
      } else if (!shown.length) {
        list.innerHTML = '<li class="ad-cpick-empty">' + L("Aucun client ne correspond.", "No matching client.") + "</li>";
      } else {
        list.innerHTML = (q ? "" : '<li class="ad-cpick-head" aria-hidden="true">' + L("Derniers clients", "Recent clients") + "</li>") +
          shown.map(function (c, n) {
            return '<li role="option" id="' + id + "-o" + n + '" data-n="' + n + '" aria-selected="false">' +
              '<span class="ad-cpick-name">' + esc(c.name || c.email) + (c.prospect ? ' <span class="ad-cpick-tag">' + L("prospect", "prospect") + "</span>" : "") + "</span>" +
              '<span class="ad-cpick-meta">' + esc(c.email) + (c.phone ? " · " + esc(c.phone) : "") + "</span></li>";
          }).join("");
      }
      setActive(shown.length && q ? 0 : -1);
    }

    function onOutside(event) {
      if (!root.contains(event.target)) close(false);
    }

    function open() {
      panel.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      search.value = "";
      list.innerHTML = '<li class="ad-cpick-empty">' + L("Chargement…", "Loading…") + "</li>";
      search.focus();
      document.addEventListener("mousedown", onOutside);
      loadClientDirectory().then(function () { if (!panel.hidden) paint(); }).catch(function (err) {
        list.innerHTML = '<li class="ad-cpick-empty">' + esc(err.message) + "</li>";
      });
    }

    function close(refocus) {
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("mousedown", onOutside);
      if (refocus) btn.focus();
    }

    function choose(c) {
      var form = options.form;
      var f = options.fields || {};
      function put(name, value) {
        var input = name && form && form.elements[name];
        if (!input) return;
        input.value = value || "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      put(f.name, c.name && c.name !== c.email ? c.name : "");
      put(f.email, c.email);
      put(f.phone, c.phone || "");
      if (options.onPick) options.onPick(c, put);
      picked.textContent = "✓ " + (c.name || c.email);
      close(true);
    }

    btn.addEventListener("click", function () {
      if (panel.hidden) open(); else close(true);
    });
    search.addEventListener("input", paint);
    search.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") { event.preventDefault(); setActive(active + 1); }
      else if (event.key === "ArrowUp") { event.preventDefault(); setActive(active - 1); }
      else if (event.key === "Enter") {
        // Ne jamais soumettre le formulaire qui entoure le sélecteur.
        event.preventDefault();
        if (active >= 0 && shown[active]) choose(shown[active]);
      } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    });
    list.addEventListener("mousedown", function (event) { event.preventDefault(); });
    list.addEventListener("click", function (event) {
      var li = event.target.closest("[role=option]");
      if (li) choose(shown[Number(li.getAttribute("data-n"))]);
    });
  }

  /* ---------- Devis et contrats signés en ligne ---------- */

  // Messages du Worker (contracts.js, portfolio.js), en anglais et néerlandais.
  Object.assign(SERVER_EN, {
    "Ajoutez au moins une prestation": "Add at least one service",
    "Chaque prestation a besoin d'un libellé": "Each service needs a description",
    "Document introuvable": "Document not found",
    "Donnez un nom au modèle (ex. Séance naissance)": "Give the template a name (e.g. Newborn session)",
    "Les conditions du modèle sont trop courtes": "The template's terms are too short",
    "Acompte suggéré invalide (0 à 100 %)": "Invalid suggested deposit (0 to 100%)",
    "Indiquez le nom du client": "Enter the client's name",
    "Adresse e-mail du client invalide": "Invalid client email address",
    "Donnez un titre au devis (ex. Séance famille)": "Give the quote a title (e.g. Family session)",
    "L'acompte doit être compris entre 0 et le total": "The deposit must be between 0 and the total",
    "L'acompte en ligne est d'au moins 1 €": "An online deposit must be at least €1",
    "Les conditions du contrat sont trop courtes": "The contract terms are too short",
    "Date de validité invalide": "Invalid expiry date",
    "Date de séance invalide": "Invalid session date",
    "Heure de séance invalide": "Invalid session time",
    "Contrat introuvable": "Contract not found",
    "Les conditions sont trop courtes": "The terms are too short",
    "30 modèles au maximum": "30 templates maximum",
    "Modèle introuvable": "Template not found",
    "Modèle de contrat introuvable": "Contract template not found",
    "Un contrat signé ou refusé ne se modifie plus": "A signed or declined contract can no longer be edited",
    "Ce document ne s'envoie plus": "This document can no longer be sent",
    "Un contrat signé ne s'annule pas ici : contactez votre client.": "A signed contract can't be cancelled here: get in touch with your client.",
    "Seuls les brouillons, devis annulés ou refusés se suppriment": "Only drafts and cancelled or declined quotes can be deleted",
    "Réservation introuvable": "Booking not found",
    "Cette réservation n'est plus active": "This booking is no longer active",
    "Cette séance a déjà son contrat": "This session already has its contract",
    "Montant invalide": "Invalid amount",
    "Ce contrat n'attend plus de signature": "This contract is no longer waiting for a signature",
    "Le client a reçu le contrat il y a moins d'un jour : laissez-lui un peu de temps.": "The client received the contract less than a day ago: give them a little time.",
    "Numéro de téléphone invalide": "Invalid phone number",
    "Route inconnue": "Unknown route",
    "Méthode non autorisée": "Method not allowed",
  });
  Object.assign(NL, {
    "Add at least one service": "Voeg minstens één prestatie toe",
    "Each service needs a description": "Elke prestatie heeft een omschrijving nodig",
    "Document not found": "Document niet gevonden",
    "Give the template a name (e.g. Newborn session)": "Geef het sjabloon een naam (bv. Newbornshoot)",
    "The template's terms are too short": "De voorwaarden van het sjabloon zijn te kort",
    "Invalid suggested deposit (0 to 100%)": "Ongeldig voorgesteld voorschot (0 tot 100%)",
    "Enter the client's name": "Vul de naam van de klant in",
    "Invalid client email address": "Ongeldig e-mailadres van de klant",
    "Give the quote a title (e.g. Family session)": "Geef de offerte een titel (bv. Gezinsshoot)",
    "The deposit must be between 0 and the total": "Het voorschot moet tussen 0 en het totaal liggen",
    "An online deposit must be at least €1": "Een online voorschot is minstens € 1",
    "The contract terms are too short": "De contractvoorwaarden zijn te kort",
    "Invalid expiry date": "Ongeldige geldigheidsdatum",
    "Invalid session date": "Ongeldige datum van de shoot",
    "Invalid session time": "Ongeldig tijdstip van de shoot",
    "Contract not found": "Contract niet gevonden",
    "The terms are too short": "De voorwaarden zijn te kort",
    "30 templates maximum": "Maximaal 30 sjablonen",
    "Template not found": "Sjabloon niet gevonden",
    "Contract template not found": "Contractsjabloon niet gevonden",
    "A signed or declined contract can no longer be edited": "Een ondertekend of geweigerd contract kun je niet meer wijzigen",
    "This document can no longer be sent": "Dit document kun je niet meer versturen",
    "A signed contract can't be cancelled here: get in touch with your client.": "Een ondertekend contract annuleer je hier niet: neem contact op met je klant.",
    "Only drafts and cancelled or declined quotes can be deleted": "Alleen concepten en geannuleerde of geweigerde offertes kun je verwijderen",
    "Booking not found": "Boeking niet gevonden",
    "This booking is no longer active": "Deze boeking is niet meer actief",
    "This session already has its contract": "Deze shoot heeft al een contract",
    "Invalid amount": "Ongeldig bedrag",
    "This contract is no longer waiting for a signature": "Dit contract wacht niet meer op een handtekening",
    "The client received the contract less than a day ago: give them a little time.": "De klant heeft het contract minder dan een dag geleden ontvangen: geef wat tijd.",
    "Invalid phone number": "Ongeldig telefoonnummer",
    "Unknown route": "Onbekende route",
    "Method not allowed": "Methode niet toegestaan",
  });
  // « Montant invalide pour « Séance » » (une ligne du devis).
  SERVER_EN_PATTERNS.push([/^Montant invalide pour « (.+) »$/, function (m) { return "Invalid amount for “" + m[1] + "”"; }]);
  SERVER_NL_PATTERNS.push(function (m) { return "Ongeldig bedrag voor ‘" + m[1] + "’"; });

  var CONTRACT_STATUS = {
    draft: ["Brouillon", ""],
    sent: ["Envoyé", "ad-badge-selected"],
    viewed: ["Lu par le client", "ad-badge-selected"],
    signed: ["Signé, acompte attendu", "ad-badge-soon"],
    paid: ["Signé", "ad-badge-validated"],
    declined: ["Refusé", "ad-badge-expired"],
    cancelled: ["Annulé", ""],
  };
  // Même liste, en anglais et néerlandais (le français reste dans CONTRACT_STATUS).
  function contractStatusText(key) {
    var t = {
      draft: ["Draft", "Concept"],
      sent: ["Sent", "Verstuurd"],
      viewed: ["Read by the client", "Gelezen door de klant"],
      signed: ["Signed, deposit due", "Ondertekend, voorschot verwacht"],
      paid: ["Signed", "Ondertekend"],
      declined: ["Declined", "Geweigerd"],
      cancelled: ["Cancelled", "Geannuleerd"],
    }[key];
    var fr = (CONTRACT_STATUS[key] || [key])[0];
    return t ? L(fr, t[0], t[1]) : fr;
  }
  var contractsState = { data: null, editing: null, templateEditing: null, openId: "" };

  function contractStatusHtml(c) {
    var s = CONTRACT_STATUS[c.status] || [c.status, ""];
    var label = contractStatusText(c.status);
    var cls = s[1];
    // Signé sans acompte demandé : le contrat est conclu, rien n'est attendu.
    if (c.status === "signed" && !c.depositCents) { label = L("Signé", "Signed", "Ondertekend"); cls = "ad-badge-validated"; }
    if (c.status === "paid") label = c.depositCents ? L("Signé, acompte reçu", "Signed, deposit received", "Ondertekend, voorschot ontvangen") : L("Signé", "Signed", "Ondertekend");
    return '<span class="ad-badge ' + cls + '">' + esc(label) + "</span>";
  }

  function contractDateInput(ts) {
    return ts ? new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" }) : "";
  }

  function contractLineRowHtml(line) {
    return '<div class="ad-ct-line">' +
      '<input class="ad-ct-line-label" placeholder="' + esc(L("ex. Séance famille 1 h en extérieur", "e.g. 1-hour outdoor family session", "bv. Gezinsshoot van 1 uur buiten")) + '" maxlength="160" value="' + esc(line.label || "") + '" aria-label="' + esc(L("Prestation", "Service", "Prestatie")) + '" />' +
      '<input class="ad-ct-line-amount" inputmode="decimal" placeholder="0" value="' + esc(line.amountCents ? bookingEurosInput(line.amountCents) : "") + '" aria-label="' + esc(L("Montant en euros", "Amount in euros", "Bedrag in euro")) + '" />' +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-ct-remove-line aria-label="' + esc(L("Retirer cette ligne", "Remove this line", "Deze regel verwijderen")) + '">×</button></div>';
  }

  function contractEditorHtml(data, c) {
    var editing = Boolean(c && c.id);
    // Nouveau devis, éventuellement ouvert depuis la fiche d'un client.
    c = c || Object.assign({ clientName: "", clientEmail: "", title: "", sessionDate: "", sessionDay: "", sessionTime: "", lines: [{ label: "", amountCents: 0 }], depositCents: 0, terms: data.terms, validUntil: 0 }, contractsState.prefill || {});
    contractsState.prefill = null;
    var optional = " <em>" + L("(facultatif)", "(optional)", "(optioneel)") + "</em>";
    return '<section id="ad-ct-editor"><div class="ad-section-header"><h3>' + (editing ? L("Modifier le devis n° ", "Edit quote no. ", "Offerte nr. ") + esc(c.number) + L("", "", " bewerken") : L("Nouveau devis", "New quote", "Nieuwe offerte")) + "</h3></div>" +
      (editing && c.status !== "draft" ? '<p class="ad-banner ad-banner-muted">' + L("Ce devis a déjà été envoyé : après modification, renvoyez-le pour que votre client signe la nouvelle version.",
        "This quote has already been sent: after editing it, send it again so your client signs the new version.",
        "Deze offerte is al verstuurd: stuur ze na het bewerken opnieuw, zodat je klant de nieuwe versie ondertekent.") + "</p>" : "") +
      '<form id="ad-ct-form" novalidate>' +
      '<div data-cpick="ct"></div>' +
      ((data.templates || []).length && (!editing || c.status === "draft")
        ? '<label class="ad-field ad-ct-template"><span>' + L("Modèle de contrat", "Contract template", "Contractsjabloon") + '</span><select name="template">' +
          contractTemplateOptions(data.templates, "") + "</select></label>"
        : "") +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Client", "Client", "Klant") + '</span><input name="clientName" maxlength="120" required placeholder="' + esc(L("ex. Camille Dubois", "e.g. Emma Wilson", "bv. Lotte Peeters")) + '" value="' + esc(c.clientName) + '" /></label>' +
      '<label class="ad-field"><span>' + L("E-mail du client", "Client's email", "E-mailadres van de klant") + '</span><input type="email" name="clientEmail" maxlength="200" required placeholder="' + esc(L("camille@exemple.be", "emma@example.com", "lotte@voorbeeld.be")) + '" value="' + esc(c.clientEmail) + '" /></label>' +
      "</div>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Titre", "Title", "Titel") + '</span><input name="title" maxlength="160" required placeholder="' + esc(L("ex. Séance nouveau-né", "e.g. Newborn session", "bv. Newbornshoot")) + '" value="' + esc(c.title) + '" /></label>' +
      // Vraie date (et heure) : le contrat l'écrit en toutes lettres, et la
      // séance arrive dans le Planning.
      '<div class="ad-field-row ad-ct-when">' +
      '<label class="ad-field"><span>' + L("Date de la séance", "Session date", "Datum van de shoot") + optional + '</span><input type="date" name="sessionDay" value="' + esc(c.sessionDay || "") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Heure", "Time", "Uur") + optional + '</span><input type="time" name="sessionTime" value="' + esc(c.sessionTime || "") + '"' + (c.sessionDay ? "" : " disabled") + " /></label>" +
      "</div>" +
      "</div>" +
      (c.sessionDate && !c.sessionDay
        ? '<p class="ad-hint">' + L("Date notée auparavant : « " + esc(c.sessionDate) + " ». Choisissez-la dans le calendrier pour qu'elle apparaisse dans le Planning.",
          "Date noted earlier: “" + esc(c.sessionDate) + "”. Pick it in the calendar so it shows up in the Planning.",
          "Eerder genoteerde datum: ‘" + esc(c.sessionDate) + "’. Kies ze in de kalender, zodat ze in de Planning verschijnt.") + "</p>"
        : "") +
      '<div class="ad-field"><span>' + L("Prestations", "Services", "Prestaties") + " <em>" + L("(montants TTC, en euros)", "(amounts incl. VAT, in euros)", "(bedragen incl. btw, in euro)") + '</em></span><div id="ad-ct-lines" class="ad-ct-lines">' +
      (c.lines.length ? c.lines : [{ label: "", amountCents: 0 }]).map(contractLineRowHtml).join("") + "</div>" +
      '<button type="button" class="ad-link-btn ad-ct-add-line" id="ad-ct-add-line">' + L("+ Ajouter une prestation", "+ Add a service", "+ Prestatie toevoegen") + "</button></div>" +
      '<p class="ad-ct-total">' + L("Total TTC : ", "Total incl. VAT: ", "Totaal incl. btw: ") + '<strong id="ad-ct-total">—</strong></p>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Acompte à la signature", "Deposit on signing", "Voorschot bij ondertekening") + " <em>" + L("(€, 0 = aucun)", "(€, 0 = none)", "(€, 0 = geen)") + '</em></span><input name="deposit" inputmode="decimal" placeholder="0" value="' + esc(bookingEurosInput(c.depositCents)) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Valable jusqu'au", "Valid until", "Geldig tot") + optional + '</span><input type="date" name="validUntil" value="' + esc(contractDateInput(c.validUntil)) + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>' + L("Conditions du contrat", "Contract terms", "Contractvoorwaarden") + '</span><textarea name="terms" rows="12" maxlength="20000">' + esc(c.terms) + "</textarea></label>" +
      '<div class="ad-sc-actions">' +
      '<button type="submit" class="ad-btn ad-btn-primary" data-ct-submit="send">' + (editing && c.status !== "draft" ? L("Enregistrer et renvoyer", "Save and send again", "Opslaan en opnieuw versturen") : L("Envoyer au client", "Send to the client", "Naar de klant sturen")) + "</button>" +
      '<button type="submit" class="ad-btn" data-ct-submit="draft">' + L("Enregistrer le brouillon", "Save the draft", "Concept opslaan") + "</button>" +
      '<button type="button" class="ad-btn" id="ad-ct-cancel">' + L("Annuler", "Cancel", "Annuleren") + "</button>" +
      "</div></form></section>";
  }

  function contractRowHtml(c) {
    var actions = [];
    if (["draft", "sent", "viewed"].indexOf(c.status) !== -1) actions.push('<button type="button" class="ad-btn ad-btn-small" data-ct-edit="' + esc(c.id) + '">' + L("Modifier", "Edit", "Bewerken") + "</button>");
    if (c.status === "draft") actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-ct-send="' + esc(c.id) + '">' + L("Envoyer", "Send", "Versturen") + "</button>");
    if (c.status === "sent" || c.status === "viewed") actions.push('<button type="button" class="ad-btn ad-btn-small" data-ct-send="' + esc(c.id) + '">' + L("Renvoyer", "Send again", "Opnieuw versturen") + "</button>");
    if (c.url) actions.push('<button type="button" class="ad-btn ad-btn-small" data-ct-copy="' + esc(c.url) + '">' + L("Copier le lien", "Copy the link", "Link kopiëren") + "</button>");
    if (c.status === "signed" || c.status === "paid") actions.push('<a class="ad-btn ad-btn-small" href="/local/contracts/' + encodeURIComponent(c.id) + '/pdf" download>' + L("PDF signé", "Signed PDF", "Ondertekende pdf") + "</a>");
    if (c.status === "signed" || c.status === "paid") actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-invoice-from="contract" data-invoice-id="' + esc(c.id) + '">' + L("Facturer", "Invoice", "Factureren") + "</button>");
    if (["draft", "sent", "viewed"].indexOf(c.status) !== -1 && c.status !== "draft") actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-ct-cancel="' + esc(c.id) + '">' + L("Retirer", "Withdraw", "Intrekken") + "</button>");
    if (["draft", "cancelled", "declined"].indexOf(c.status) !== -1) actions.push('<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-ct-delete="' + esc(c.id) + '">' + L("Supprimer", "Delete", "Verwijderen") + "</button>");
    var detail = c.signedAt
      ? L("Signé par " + c.signerName + " le " + formatDateTime(c.signedAt), "Signed by " + c.signerName + " on " + formatDateTime(c.signedAt), "Ondertekend door " + c.signerName + " op " + formatDateTime(c.signedAt)) +
        (c.paidAt ? L(" · acompte reçu le ", " · deposit received on ", " · voorschot ontvangen op ") + formatDate(c.paidAt) : "")
      : c.declinedAt ? L("Refusé le ", "Declined on ", "Geweigerd op ") + formatDate(c.declinedAt) + (c.declineReason ? L(" : « " + c.declineReason + " »", ": “" + c.declineReason + "”", ": ‘" + c.declineReason + "’") : "")
      : c.viewedAt ? L("Lu le ", "Read on ", "Gelezen op ") + formatDateTime(c.viewedAt)
      : c.sentAt ? L("Envoyé le ", "Sent on ", "Verstuurd op ") + formatDateTime(c.sentAt)
      : L("Créé le ", "Created on ", "Aangemaakt op ") + formatDate(c.createdAt);
    return '<tr data-contract-id="' + esc(c.id) + '">' +
      '<td class="ad-acc-num">' + esc(c.number) + "</td>" +
      '<td><span class="ad-acc-name">' + esc(c.title) + '</span><span class="ad-acc-sub">' + clLink(c.clientName, c.clientEmail) + " · " + esc(c.clientEmail) + "</span>" +
      '<span class="ad-acc-sub">' + esc(detail) + "</span></td>" +
      '<td class="ad-num">' + formatEuros(c.totalCents) + (c.depositCents ? '<span class="ad-acc-sub">' + L("acompte ", "deposit ", "voorschot ") + formatEuros(c.depositCents) + "</span>" : "") + "</td>" +
      "<td>" + contractStatusHtml(c) + "</td>" +
      '<td class="ad-row-actions"><div class="ad-ct-actions">' + actions.join("") + "</div></td></tr>";
  }

  async function renderContracts(skipHash) {
    if (!skipHash && location.hash !== "#/contrats") history.pushState(null, "", "#/contrats");
    setActiveTab("contracts");
    if (!contractsState.data) el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…", "Laden…") + "</p>";
    var data;
    try {
      data = await api("GET", "/contracts");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Devis et contrats indisponibles", "Quotes and contracts unavailable", "Offertes en contracten niet beschikbaar") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/contrats") return;
    paintContracts(data);
  }

  function paintContracts(data) {
    contractsState.data = data;
    if (contractsState.openId) {
      contractsState.editing = data.contracts.filter(function (c) { return c.id === contractsState.openId; })[0] || null;
      contractsState.openId = "";
    }
    var list = data.contracts;
    var editing = contractsState.editing;
    var waiting = list.filter(function (c) { return c.status === "sent" || c.status === "viewed"; }).length;
    var signedCount = list.filter(function (c) { return c.status === "signed" || c.status === "paid"; }).length;
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Devis et contrats", "Quotes and contracts", "Offertes en contracten") + "</h2>" +
      '<p class="ad-hint">' + L("Envoyez un devis : votre client le lit, le signe en ligne et règle l'acompte. Chacun reçoit le contrat signé en PDF.",
        "Send a quote: your client reads it, signs it online and pays the deposit. Both of you receive the signed contract as a PDF.",
        "Stuur een offerte: je klant leest ze, ondertekent online en betaalt het voorschot. Jullie krijgen allebei het ondertekende contract als pdf.") + "</p></div>" +
      (data.enabled && !editing ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-ct-new">' + L("+ Nouveau devis", "+ New quote", "+ Nieuwe offerte") + "</button>" : "") +
      "</header>" +
      (!data.enabled ? '<p class="ad-banner ad-banner-muted">' + L("Les devis et contrats signés en ligne sont inclus dans la formule Pro.", "Quotes and contracts signed online are included in the Pro plan.", "Offertes en contracten die online ondertekend worden, zitten in de formule Pro.") +
        ' <button type="button" class="ad-link-btn" id="ad-ct-plans">' + L("Voir les formules", "See the plans", "Formules bekijken") + "</button></p>" : "") +
      (data.enabled && !data.stripeReady ? '<p class="ad-banner ad-banner-muted">' + L("Sans paiement en ligne actif, vos clients signent mais ne peuvent pas régler l'acompte en ligne.",
        "Without online payment switched on, your clients can sign but can't pay the deposit online.",
        "Zonder actieve online betaling kunnen je klanten ondertekenen, maar het voorschot niet online betalen.") +
        ' <button type="button" class="ad-link-btn" id="ad-ct-billing">' + L("Onglet Facturation", "Billing tab", "Tabblad Facturatie") + "</button></p>" : "") +
      (editing ? contractEditorHtml(data, editing === "new" ? null : editing) : "") +
      (data.enabled && list.length && !editing
        ? '<div class="ad-stats">' + salesStatHtml(L("En attente de signature", "Awaiting signature", "Wacht op handtekening"), String(waiting), "") +
          salesStatHtml(L("Contrats signés", "Signed contracts", "Ondertekende contracten"), String(signedCount), "") + "</div>"
        : "") +
      (!editing
        ? '<section id="ad-ct-list"><div class="ad-section-header"><h3>' + L("Vos devis", "Your quotes", "Je offertes") + "</h3></div>" +
          (list.length
            ? '<div class="ad-table-wrap"><table class="ad-table ad-ct-table"><thead><tr><th>' + L("N°", "No.", "Nr.") + "</th><th>" + L("Devis", "Quote", "Offerte") + '</th><th class="ad-num">' + L("Total", "Total", "Totaal") + "</th><th>" + L("État", "Status", "Status") +
              '</th><th><span class="ad-visually-hidden">' + L("Actions", "Actions", "Acties") + "</span></th></tr></thead><tbody>" +
              list.map(contractRowHtml).join("") + "</tbody></table></div>"
            : '<p class="ad-hint">' + L("Aucun devis pour l'instant. Un devis reprend vos prestations et vos conditions ; votre client le signe depuis le lien reçu par e-mail, sans compte à créer.",
              "No quotes yet. A quote lists your services and your terms; your client signs it from the link received by email, with no account to create.",
              "Nog geen offertes. Een offerte bevat je prestaties en je voorwaarden; je klant ondertekent ze via de link in de e-mail, zonder account aan te maken.") + "</p>") +
          "</section>" +
          (data.enabled ? contractTemplatesHtml(data) : "") +
          (data.enabled
            ? '<section><details class="ad-advanced" id="ad-ct-terms-box"><summary>' + L("Conditions par défaut de vos contrats", "Default terms of your contracts", "Standaardvoorwaarden van je contracten") + "</summary>" +
              '<p class="ad-hint">' + L("Reprises dans chaque nouveau devis, où vous pouvez encore les adapter. Le modèle proposé est un point de départ, pas un conseil juridique.",
                "Copied into every new quote, where you can still adjust them. The suggested template is a starting point, not legal advice.",
                "Ze worden overgenomen in elke nieuwe offerte, waar je ze nog kunt aanpassen. Het voorgestelde sjabloon is een vertrekpunt, geen juridisch advies.") +
              (LANG !== "fr" ? " " + L("", "Holypixx's template is written in French: replace it with your own terms in your clients' language.", "Het sjabloon van Holypixx is in het Frans geschreven: vervang het door je eigen voorwaarden in de taal van je klanten.") : "") + "</p>" +
              '<form id="ad-ct-terms-form"><label class="ad-field"><span class="ad-visually-hidden">' + L("Conditions", "Terms", "Voorwaarden") + '</span><textarea name="terms" rows="14" maxlength="20000">' + esc(data.terms) + "</textarea></label>" +
              '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary">' + L("Enregistrer les conditions", "Save the terms", "Voorwaarden opslaan") + "</button>" +
              '<button type="button" class="ad-btn" id="ad-ct-terms-reset">' + L("Revenir au modèle Holypixx", "Back to the Holypixx template", "Terug naar het sjabloon van Holypixx") + "</button></div></form></details></section>"
            : "")
        : "");
    bindContracts(data);
  }

  function readContractForm(form) {
    var lines = [];
    var bad = false;
    form.querySelectorAll(".ad-ct-line").forEach(function (row) {
      var label = row.querySelector(".ad-ct-line-label").value.trim();
      var amount = bookingCents(row.querySelector(".ad-ct-line-amount").value);
      if (isNaN(amount)) bad = true;
      if (label || amount) lines.push({ label: label, amountCents: amount });
    });
    var deposit = bookingCents(form.elements.deposit.value);
    if (bad || isNaN(deposit)) return { error: L("Montant illisible : écrivez par exemple 180 ou 180,50.", "Unreadable amount: write for example 180 or 180.50.", "Onleesbaar bedrag: schrijf bijvoorbeeld 180 of 180,50.") };
    return {
      body: {
        clientName: form.elements.clientName.value, clientEmail: form.elements.clientEmail.value, title: form.elements.title.value,
        sessionDay: form.elements.sessionDay.value, sessionTime: form.elements.sessionDay.value ? form.elements.sessionTime.value : "", lines: lines, depositCents: deposit, terms: form.elements.terms.value,
        validUntil: form.elements.validUntil.value || "",
      },
    };
  }

  function refreshContractTotal() {
    var total = 0;
    document.querySelectorAll("#ad-ct-lines .ad-ct-line-amount").forEach(function (input) {
      var cents = bookingCents(input.value);
      if (!isNaN(cents)) total += cents;
    });
    var out = document.getElementById("ad-ct-total");
    if (out) out.textContent = formatEuros(total);
  }

  async function contractsCall(method, path, body, message) {
    try {
      var data = await api(method, "/contracts" + path, body);
      if (message) toast(typeof message === "function" ? message(data) : message);
      return data;
    } catch (err) {
      toast(err.message, true);
      return null;
    }
  }

  function bindContracts(data) {
    var on = function (id, fn) { var node = document.getElementById(id); if (node) node.addEventListener("click", fn); };
    on("ad-ct-plans", function () { renderSubscription(); });
    on("ad-ct-billing", function () { renderBilling(); });
    on("ad-ct-new", function () { contractsState.editing = "new"; paintContracts(data); document.getElementById("ad-ct-form").elements.clientName.focus(); });
    on("ad-ct-cancel", function () { contractsState.editing = null; paintContracts(data); });
    on("ad-ct-add-line", function () {
      document.getElementById("ad-ct-lines").insertAdjacentHTML("beforeend", contractLineRowHtml({}));
      var rows = document.querySelectorAll("#ad-ct-lines .ad-ct-line-label");
      rows[rows.length - 1].focus();
    });

    var form = document.getElementById("ad-ct-form");
    if (form) mountClientPicker(form.querySelector("[data-cpick]"), { form: form, fields: { name: "clientName", email: "clientEmail" } });
    if (form && form.elements.template) {
      form.elements.template.addEventListener("change", function () {
        var t = (data.templates || []).filter(function (x) { return x.id === form.elements.template.value; })[0];
        form.elements.terms.value = t ? t.terms : data.terms;
        // Acompte suggéré, sur le total des prestations.
        if (t && t.depositPercent) {
          var total = 0;
          form.querySelectorAll(".ad-ct-line-amount").forEach(function (input) { var c = bookingCents(input.value); if (!isNaN(c)) total += c; });
          if (total) form.elements.deposit.value = bookingEurosInput(Math.round(total * t.depositPercent / 100 / 100) * 100);
        }
      });
    }
    if (form && form.elements.sessionDay) {
      // L'heure n'a de sens qu'avec une date.
      form.elements.sessionDay.addEventListener("input", function () {
        form.elements.sessionTime.disabled = !form.elements.sessionDay.value;
        if (!form.elements.sessionDay.value) form.elements.sessionTime.value = "";
      });
    }
    if (form) {
      refreshContractTotal();
      form.addEventListener("input", refreshContractTotal);
      form.addEventListener("click", function (e) {
        var remove = e.target.closest("[data-ct-remove-line]");
        if (!remove) return;
        var rows = form.querySelectorAll(".ad-ct-line");
        if (rows.length > 1) remove.closest(".ad-ct-line").remove();
        else rows[0].querySelectorAll("input").forEach(function (i) { i.value = ""; });
        refreshContractTotal();
      });
      var mode = "send";
      form.querySelectorAll("[data-ct-submit]").forEach(function (b) {
        b.addEventListener("click", function () { mode = b.getAttribute("data-ct-submit"); });
      });
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var read = readContractForm(form);
        if (read.error) { toast(read.error, true); return; }
        read.body.send = mode === "send";
        var editing = contractsState.editing;
        var result = await contractsCall("POST", editing && editing.id ? "/" + encodeURIComponent(editing.id) : "", read.body,
          read.body.send ? L("Devis envoyé à " + read.body.clientEmail + ".", "Quote sent to " + read.body.clientEmail + ".", "Offerte verstuurd naar " + read.body.clientEmail + ".") : L("Brouillon enregistré.", "Draft saved.", "Concept opgeslagen."));
        if (result) { contractsState.editing = null; paintContracts(result); }
      });
    }

    el.view.querySelectorAll("[data-ct-edit]").forEach(function (b) {
      b.addEventListener("click", function () {
        contractsState.editing = data.contracts.filter(function (c) { return c.id === b.getAttribute("data-ct-edit"); })[0];
        paintContracts(data);
        window.scrollTo(0, 0);
      });
    });
    el.view.querySelectorAll("[data-ct-send]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var result = await contractsCall("POST", "/" + encodeURIComponent(b.getAttribute("data-ct-send")) + "/send", {}, L("Devis envoyé au client.", "Quote sent to the client.", "Offerte naar de klant verstuurd."));
        if (result) paintContracts(result);
      });
    });
    el.view.querySelectorAll("[data-ct-copy]").forEach(function (b) {
      b.addEventListener("click", function () {
        navigator.clipboard.writeText(b.getAttribute("data-ct-copy")).then(function () {
          toast(L("Lien copié : votre client peut l'ouvrir pour lire et signer.", "Link copied: your client can open it to read and sign.", "Link gekopieerd: je klant kan hem openen om te lezen en te ondertekenen."));
        }).catch(function () { toast(L("Impossible de copier le lien.", "Couldn't copy the link.", "De link kopiëren lukt niet."), true); });
      });
    });
    el.view.querySelectorAll("[data-ct-cancel]").forEach(function (b) {
      b.addEventListener("click", function () {
        confirmAction(L("Retirer ce devis ? Le lien envoyé au client n'en permettra plus la signature.", "Withdraw this quote? The link sent to the client will no longer allow it to be signed.", "Deze offerte intrekken? Via de link die de klant kreeg, kan ze dan niet meer ondertekend worden."), async function () {
          var result = await contractsCall("POST", "/" + encodeURIComponent(b.getAttribute("data-ct-cancel")) + "/cancel", {}, L("Devis retiré.", "Quote withdrawn.", "Offerte ingetrokken."));
          if (result) paintContracts(result);
        });
      });
    });
    el.view.querySelectorAll("[data-ct-delete]").forEach(function (b) {
      b.addEventListener("click", function () {
        confirmAction(L("Supprimer définitivement ce devis ?", "Delete this quote permanently?", "Deze offerte definitief verwijderen?"), async function () {
          var result = await contractsCall("DELETE", "/" + encodeURIComponent(b.getAttribute("data-ct-delete")), null, L("Devis supprimé.", "Quote deleted.", "Offerte verwijderd."));
          if (result) paintContracts(result);
        });
      });
    });

    bindContractTemplates(data);
    var termsForm = document.getElementById("ad-ct-terms-form");
    if (termsForm) {
      termsForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var result = await contractsCall("POST", "/terms", { terms: termsForm.elements.terms.value }, L("Conditions enregistrées : elles seront reprises dans vos prochains devis.", "Terms saved: they will be used in your next quotes.", "Voorwaarden opgeslagen: ze worden overgenomen in je volgende offertes."));
        if (result) { paintContracts(result); document.getElementById("ad-ct-terms-box").open = true; }
      });
      on("ad-ct-terms-reset", function () { termsForm.elements.terms.value = data.defaultTerms; });
    }
  }

  /* ---------- Modèles de contrat (grossesse, mariage, naissance…) ---------- */

  // Exemples pour démarrer : les conditions par défaut du studio, plus un
  // article propre au type de séance. Points de départ à adapter, pas un
  // conseil juridique.
  var CONTRACT_STARTERS = [
    { name: "Séance grossesse", depositPercent: 30, clause: "Séance grossesse\nLa séance est idéalement prévue entre la 28e et la 34e semaine de grossesse. Si l'état de santé de la future maman ne permet pas de la maintenir, elle est reportée sans frais à une date convenue ensemble, sur simple message." },
    { name: "Séance naissance", depositPercent: 30, clause: "Séance naissance\nLa séance a lieu de préférence dans les 15 premiers jours de bébé : la date est fixée provisoirement, puis ajustée sans frais après la naissance. La séance suit le rythme de bébé (tétées, câlins, pauses) et sa durée peut varier. La sécurité de l'enfant passe avant toute pose." },
    { name: "Mariage", depositPercent: 30, clause: "Mariage\nLe photographe est présent aux horaires convenus avec les mariés ; tout dépassement est facturé selon le tarif horaire annoncé. Un repas est prévu pour le photographe lorsque sa présence couvre le dîner. Le déroulé de la journée (horaires, lieux, contacts) lui est transmis au plus tard 15 jours avant le mariage. Par dérogation à l'article 3, en cas d'annulation par les mariés moins de 3 mois avant la date, l'acompte reste acquis au photographe." },
    { name: "Mini-séance", depositPercent: 100, clause: "Mini-séance\nLes mini-séances se suivent à horaires fixes : un retard réduit la durée de la séance sans la prolonger. Le prix est réglé à la réservation. Un report n'est possible que vers une autre date de mini-séances, selon les places disponibles." },
  ];

  // Nom d'un exemple dans la langue de l'écran (son article reste en
  // français : c'est un texte juridique destiné aux clients).
  var CONTRACT_STARTER_NAMES = {
    "Séance grossesse": ["Maternity session", "Zwangerschapsshoot"],
    "Séance naissance": ["Newborn session", "Newbornshoot"],
    "Mariage": ["Wedding", "Huwelijk"],
    "Mini-séance": ["Mini session", "Minishoot"],
  };
  function starterName(st) {
    var t = CONTRACT_STARTER_NAMES[st.name];
    return t ? L(st.name, t[0], t[1]) : st.name;
  }

  function starterTerms(base, clause) {
    // Numéro suivant le dernier article des conditions de base.
    var nums = (String(base).match(/^\s*(\d+)\./gm) || []).map(function (m) { return parseInt(m, 10); });
    var next = nums.length ? Math.max.apply(null, nums) + 1 : 1;
    var lines = clause.split("\n");
    return String(base).replace(/\s+$/, "") + "\n\n" + next + ". " + lines[0] + "\n" + lines.slice(1).join("\n");
  }

  function contractTemplateFormHtml(data, t) {
    var editing = Boolean(t && t.id);
    t = t || { name: "", depositPercent: 0, terms: data.terms };
    return '<form id="ad-ctt-form" class="ad-flow-panel" novalidate>' +
      '<div class="ad-bk-book-head"><h4>' + (editing ? L("Modifier « " + esc(t.name) + " »", "Edit “" + esc(t.name) + "”", "‘" + esc(t.name) + "’ bewerken") : L("Nouveau modèle de contrat", "New contract template", "Nieuw contractsjabloon")) + "</h4>" +
      '<p class="ad-hint">' + L("Choisissez-le au moment d'envoyer un contrat, ou attachez-le à une formule de séance (onglet Réservations) : il sera proposé d'office.",
        "Pick it when you send a contract, or attach it to a session package (Bookings tab): it will be suggested automatically.",
        "Kies het wanneer je een contract verstuurt, of koppel het aan een shootformule (tabblad Boekingen): dan wordt het automatisch voorgesteld.") + "</p></div>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Nom du modèle", "Template name", "Naam van het sjabloon") + '</span><input name="name" maxlength="80" required placeholder="' + esc(L("ex. Séance naissance", "e.g. Newborn session", "bv. Newbornshoot")) + '" value="' + esc(t.name) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Acompte suggéré", "Suggested deposit", "Voorgesteld voorschot") + " <em>" + L("(% du prix, 0 = aucun)", "(% of the price, 0 = none)", "(% van de prijs, 0 = geen)") + '</em></span><input name="depositPercent" inputmode="numeric" maxlength="3" placeholder="30" value="' + esc(t.depositPercent ? String(t.depositPercent) : "") + '" /></label>' +
      "</div>" +
      '<label class="ad-field"><span>' + L("Conditions du contrat", "Contract terms", "Contractvoorwaarden") + '</span><textarea name="terms" rows="14" maxlength="20000">' + esc(t.terms) + "</textarea></label>" +
      '<div class="ad-bk-book-actions"><button type="submit" class="ad-btn ad-btn-primary">' + (editing ? L("Enregistrer le modèle", "Save the template", "Sjabloon opslaan") : L("Créer le modèle", "Create the template", "Sjabloon aanmaken")) + "</button>" +
      '<button type="button" class="ad-btn ad-btn-ghost" id="ad-ctt-cancel">' + L("Annuler", "Cancel", "Annuleren") + "</button></div></form>";
  }

  function contractTemplatesHtml(data) {
    var list = data.templates || [];
    var editing = contractsState.templateEditing;
    var used = {};
    list.forEach(function (t) { used[t.name.toLowerCase()] = true; });
    var starters = CONTRACT_STARTERS.filter(function (st) { return !used[st.name.toLowerCase()] && !used[starterName(st).toLowerCase()]; });
    return '<section id="ad-ctt"><div class="ad-section-header"><h3>' + L("Modèles de contrat", "Contract templates", "Contractsjablonen") + "</h3>" +
      (editing ? "" : '<button type="button" class="ad-btn ad-btn-small" id="ad-ctt-new">' + L("+ Nouveau modèle", "+ New template", "+ Nieuw sjabloon") + "</button>") + "</div>" +
      '<p class="ad-hint">' + L("Un contrat prêt pour chaque type de séance : ses conditions et son acompte. Au moment d'envoyer, il suffit de le choisir.",
        "A ready-made contract for each type of session: its terms and its deposit. When sending, just pick it.",
        "Een kant-en-klaar contract voor elk soort shoot, met de voorwaarden en het voorschot. Bij het versturen kies je het gewoon.") + "</p>" +
      (list.length
        ? '<ul class="ad-ctt-list">' + list.map(function (t) {
            return '<li class="ad-ctt-item"><span class="ad-ctt-name">' + esc(t.name) + "</span>" +
              '<span class="ad-acc-sub">' + (t.depositPercent ? L("Acompte suggéré : " + t.depositPercent + " %", "Suggested deposit: " + t.depositPercent + "%", "Voorgesteld voorschot: " + t.depositPercent + "%") : L("Sans acompte", "No deposit", "Zonder voorschot")) + "</span>" +
              '<span class="ad-ctt-actions"><button type="button" class="ad-btn ad-btn-small" data-ctt-edit="' + esc(t.id) + '">' + L("Modifier", "Edit", "Bewerken") + "</button>" +
              '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ctt-delete="' + esc(t.id) + '">' + L("Supprimer", "Delete", "Verwijderen") + "</button></span></li>";
          }).join("") + "</ul>"
        : "") +
      (!editing && starters.length
        ? '<div class="ad-ctt-starters"><span class="ad-hint">' + (list.length ? L("Ajouter un exemple :", "Add an example:", "Een voorbeeld toevoegen:") : L("Partir d'un exemple, à adapter :", "Start from an example and adapt it:", "Vertrek van een voorbeeld en pas het aan:")) + "</span>" +
          starters.map(function (st) {
            return '<button type="button" class="ad-chip-btn" data-ctt-starter="' + esc(st.name) + '">' + esc(starterName(st)) + "</button>";
          }).join("") +
          (LANG !== "fr" ? '<span class="ad-hint">' + L("", "The examples' contract text is in French.", "De contracttekst van de voorbeelden is in het Frans.") + "</span>" : "") + "</div>"
        : "") +
      (editing ? contractTemplateFormHtml(data, editing === "new" ? null : editing) : "") +
      "</section>";
  }

  function bindContractTemplates(data) {
    var on = function (id, fn) { var node = document.getElementById(id); if (node) node.addEventListener("click", fn); };
    var openForm = function (t) {
      contractsState.templateEditing = t;
      paintContracts(data);
      var form = document.getElementById("ad-ctt-form");
      if (form) { form.scrollIntoView({ block: "nearest", behavior: "smooth" }); form.elements.name.focus({ preventScroll: true }); }
    };
    on("ad-ctt-new", function () { openForm("new"); });
    on("ad-ctt-cancel", function () { contractsState.templateEditing = null; paintContracts(data); });
    el.view.querySelectorAll("[data-ctt-starter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var st = CONTRACT_STARTERS.filter(function (x) { return x.name === btn.getAttribute("data-ctt-starter"); })[0];
        openForm({ name: starterName(st), depositPercent: st.depositPercent, terms: starterTerms(data.terms, st.clause) });
      });
    });
    el.view.querySelectorAll("[data-ctt-edit]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openForm((data.templates || []).filter(function (t) { return t.id === btn.getAttribute("data-ctt-edit"); })[0]);
      });
    });
    el.view.querySelectorAll("[data-ctt-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var t = (data.templates || []).filter(function (x) { return x.id === btn.getAttribute("data-ctt-delete"); })[0];
        confirmAction(L("Supprimer le modèle « " + t.name + " » ? Les contrats déjà envoyés gardent leur texte ; les formules qui le proposaient reprennent vos conditions par défaut.",
          "Delete the template “" + t.name + "”? Contracts already sent keep their text; packages that suggested it go back to your default terms.",
          "Het sjabloon ‘" + t.name + "’ verwijderen? Contracten die al verstuurd zijn, houden hun tekst; formules die het voorstelden, krijgen weer je standaardvoorwaarden."), async function () {
          var result = await contractsCall("DELETE", "/templates/" + encodeURIComponent(t.id), null, L("Modèle supprimé.", "Template deleted.", "Sjabloon verwijderd."));
          if (result) paintContracts(result);
        });
      });
    });
    var form = document.getElementById("ad-ctt-form");
    if (form) {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var percent = String(form.elements.depositPercent.value || "").replace(/[%\s]/g, "");
        if (percent && !/^\d{1,3}$/.test(percent)) { toast(L("Acompte suggéré : un nombre entre 0 et 100.", "Suggested deposit: a number between 0 and 100.", "Voorgesteld voorschot: een getal tussen 0 en 100."), true); return; }
        var editing = contractsState.templateEditing;
        var id = editing && editing.id;
        var result = await contractsCall("POST", "/templates" + (id ? "/" + encodeURIComponent(id) : ""), {
          name: form.elements.name.value, terms: form.elements.terms.value, depositPercent: Number(percent || 0),
        }, id ? L("Modèle enregistré.", "Template saved.", "Sjabloon opgeslagen.") : L("Modèle créé : choisissez-le en envoyant un contrat, ou attachez-le à une formule.",
          "Template created: pick it when sending a contract, or attach it to a package.", "Sjabloon aangemaakt: kies het bij het versturen van een contract, of koppel het aan een formule."));
        if (result) { contractsState.templateEditing = null; paintContracts(result); }
      });
    }
  }

  // Liste de choix d'un modèle (éditeur de devis, formule, envoi depuis une séance).
  function contractTemplateOptions(templates, selected, defaultLabel) {
    // Libellé par défaut traduit, y compris quand un autre écran le passe en français.
    if (!defaultLabel || defaultLabel === "Conditions par défaut") defaultLabel = L("Conditions par défaut", "Default terms", "Standaardvoorwaarden");
    return '<option value="">' + esc(defaultLabel) + "</option>" +
      (templates || []).map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === selected ? " selected" : "") + ">" + esc(t.name) + "</option>";
      }).join("");
  }

  /* ---------- Clients : fiches, dates à retenir, relances ---------- */

  // filter : all | upcoming | dates | prospects ; tag : filtre par tag (vide : aucun).
  // Messages du Worker (clients.js), en anglais et néerlandais.
  Object.assign(SERVER_EN, {
    "Client introuvable": "Client not found",
    "Tags illisibles": "Unreadable tags",
    "Ce client a déjà une fiche": "This client already has a record",
    "5 000 fiches au maximum": "5,000 records maximum",
    "Fiche inconnue": "Unknown record",
    "Choisissez l'occasion": "Choose the occasion",
    "Indiquez la date de la séance": "Enter the session date",
    "Indiquez le prénom": "Enter the first name",
    "Donnez un nom à cette date": "Give this date a name",
    "Âge à la séance invalide": "Invalid age at the session",
    "Date invalide": "Invalid date",
    "Cette date est dans le futur : indiquez la date de naissance ou de mariage": "This date is in the future: enter the date of birth or the wedding date",
    "Choisissez au moins une étape à proposer": "Choose at least one milestone to offer",
    "Toutes ces étapes sont déjà passées : cochez « chaque anniversaire »": "All these milestones have already passed: tick “Every birthday”",
    "20 temps forts au maximum": "20 studio dates maximum",
    "20 dates au maximum par client": "20 dates maximum per client",
    "Date introuvable": "Date not found",
  });
  Object.assign(NL, {
    "Client not found": "Klant niet gevonden",
    "Unreadable tags": "Onleesbare tags",
    "This client already has a record": "Deze klant heeft al een fiche",
    "5,000 records maximum": "Maximaal 5.000 fiches",
    "Unknown record": "Onbekende fiche",
    "Choose the occasion": "Kies de gelegenheid",
    "Enter the session date": "Vul de datum van de shoot in",
    "Enter the first name": "Vul de voornaam in",
    "Give this date a name": "Geef deze datum een naam",
    "Invalid age at the session": "Ongeldige leeftijd bij de shoot",
    "Invalid date": "Ongeldige datum",
    "This date is in the future: enter the date of birth or the wedding date": "Deze datum ligt in de toekomst: vul de geboortedatum of de huwelijksdatum in",
    "Choose at least one milestone to offer": "Kies minstens één mijlpaal om voor te stellen",
    "All these milestones have already passed: tick “Every birthday”": "Al deze mijlpalen zijn al voorbij: vink ‘Elke verjaardag’ aan",
    "20 studio dates maximum": "Maximaal 20 studiodatums",
    "20 dates maximum per client": "Maximaal 20 datums per klant",
    "Date not found": "Datum niet gevonden",
  });

  var clientsState = { data: null, query: "", filter: "all", tag: "", creating: false, detailTab: "overview", detailKey: "" };
  // [clé, type, libellé du nom] en français, puis anglais, puis néerlandais.
  var CL_DATE_KINDS = [
    ["baby", "Suivi bébé (3 mois, 1 an…)", "Prénom", "Baby milestones (3 months, 1 year…)", "First name", "Babymijlpalen (3 maanden, 1 jaar…)", "Voornaam"],
    ["birthday", "Naissance d'un enfant", "Prénom", "A child's birthday", "First name", "Verjaardag van een kind", "Voornaam"],
    ["season", "Séance de saison (Noël…)", "Occasion", "Seasonal session (Christmas…)", "Occasion", "Seizoensshoot (Kerstmis…)", "Gelegenheid"],
    ["wedding", "Mariage", "Prénoms du couple", "Wedding", "The couple's first names", "Huwelijk", "Voornamen van het koppel"],
    ["other", "Autre date", "Nom de la date", "Other date", "Name of the date", "Andere datum", "Naam van de datum"],
  ];
  function clKindLabel(k) { return L(k[1], k[3], k[5]); }
  function clKindName(k) { return L(k[2], k[4], k[6]); }
  // Mêmes listes que le Worker (clients.js) ; libellés anglais et néerlandais ensuite.
  var CL_SEASONS = [
    ["noel", "Noël", "Christmas", "Kerstmis"], ["valentin", "Saint-Valentin", "Valentine's Day", "Valentijnsdag"], ["paques", "Pâques", "Easter", "Pasen"],
    ["meres", "Fête des mères", "Mother's Day", "Moederdag"], ["peres", "Fête des pères", "Father's Day", "Vaderdag"],
    ["rentree", "Rentrée", "Back-to-school", "Terug naar school"], ["halloween", "Halloween", "Halloween", "Halloween"],
  ];
  var CL_STEPS = [
    ["3", "3 mois", "3 months", "3 maanden"], ["6", "6 mois", "6 months", "6 maanden"], ["9", "9 mois", "9 months", "9 maanden"],
    ["12", "1 an", "1 year", "1 jaar"], ["18", "18 mois", "18 months", "18 maanden"], ["y", "Chaque anniversaire", "Every birthday", "Elke verjaardag"],
  ];
  var CL_LEADS = [
    [14, "2 semaines avant", "2 weeks before", "2 weken vooraf"], [21, "3 semaines avant", "3 weeks before", "3 weken vooraf"],
    [30, "1 mois avant", "1 month before", "1 maand vooraf"], [42, "6 semaines avant", "6 weeks before", "6 weken vooraf"],
    [60, "2 mois avant", "2 months before", "2 maanden vooraf"],
  ];
  // Libellé d'une ligne [clé, français, anglais, néerlandais] dans la langue en cours.
  function clText(row) { return L(row[1], row[2], row[3]); }
  var CL_LEAD_DEFAULT = { baby: 30, birthday: 30, season: 42, wedding: 30, other: 21 };

  // « 6 mois », « 2 ans » : âge d'une étape ou d'une option.
  function clMonths(n) {
    if (n % 12 === 0) {
      var y = n / 12;
      return L(y + (y > 1 ? " ans" : " an"), y + (y > 1 ? " years" : " year"), y + " jaar");
    }
    return L(n + " mois", n + (n > 1 ? " months" : " month"), n + (n > 1 ? " maanden" : " maand"));
  }

  // Titre d'une date à retenir (rédigé en français par le Worker) : recomposé
  // dans la langue de l'écran, comme dans le Planning.
  function clEventTitle(d, studio) {
    if (LANG === "fr" || !d.next) return d.next ? d.next.title : d.label;
    return plReminderTitle({ title: d.next.title, label: d.label, kind: d.kind, months: d.next.months, years: d.next.years, type: studio ? "season" : "reminder" });
  }

  // Titres composés par le Worker en français (« Facture F-12 · Album »,
  // « Tirages · Galerie ») : le début est traduit.
  function clServerTitle(title) {
    if (LANG === "fr") return title;
    return String(title || "")
      .replace(/^Facture(?= |$)/, L("Facture", "Invoice", "Factuur"))
      .replace(/^Tirages(?= · |$)/, L("Tirages", "Prints", "Afdrukken"))
      .replace(/^Suppléments(?= · |$)/, L("Suppléments", "Extras", "Extra foto's"));
  }

  function clToday() { return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" }); }
  function clIsoOf(ts) { return new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" }); }
  function clAddMonths(iso, n) {
    var p = iso.split("-").map(Number);
    var total = p[0] * 12 + (p[1] - 1) + n;
    var y = Math.floor(total / 12), m = total - y * 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(p[2], last))).toISOString().slice(0, 10);
  }
  function clAddDays(iso, n) {
    var p = iso.split("-").map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
  }
  function clDaysUntil(iso) {
    var a = clToday().split("-").map(Number), b = iso.split("-").map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }
  function clFullDay(iso, withWeekday) {
    var sameYear = iso.slice(0, 4) === clToday().slice(0, 4);
    return new Date(iso + "T12:00:00Z").toLocaleDateString(locale(), { weekday: withWeekday ? "long" : undefined, day: "numeric", month: "long", year: sameYear ? undefined : "numeric", timeZone: "Europe/Brussels" });
  }
  function clMonthYear(iso) {
    return new Date(iso + "T12:00:00Z").toLocaleDateString(locale(), { month: "long", year: "numeric", timeZone: "Europe/Brussels" });
  }
  // Étapes d'un bébé encore à venir (même calcul que le Worker).
  function clBabySteps(birth, plan, today) {
    var out = [];
    CL_STEPS.forEach(function (st) {
      if (st[0] === "y" || plan.indexOf(st[0]) === -1) return;
      var date = clAddMonths(birth, Number(st[0]));
      if (date >= today) out.push({ date: date, label: clText(st), key: st[0] });
    });
    if (plan.indexOf("y") !== -1) {
      for (var y = 2; y <= 18; y++) {
        var date = clAddMonths(birth, 12 * y);
        if (date >= today) out.push({ date: date, label: clMonths(12 * y), key: "y" });
      }
    }
    return out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }
  function clLeadOptions(selected) {
    return CL_LEADS.map(function (l) { return '<option value="' + l[0] + '"' + (l[0] === selected ? " selected" : "") + ">" + esc(clText(l)) + "</option>"; }).join("");
  }
  function clSeasonName(key) {
    var found = CL_SEASONS.filter(function (x) { return x[0] === key; })[0];
    return found ? clText(found) : key;
  }

  function clHref(email) { return "#/clients/" + encodeURIComponent(email); }
  // Lien discret vers la fiche d'un client, depuis les autres écrans.
  function clLink(name, email) {
    return email ? '<a class="ad-cl-link" href="' + clHref(email) + '">' + esc(name || email) + "</a>" : esc(name || "");
  }

  function clInitials(name) {
    var words = String(name || "?").replace(/[^\p{L}\s-]/gu, " ").trim().split(/[\s-]+/).filter(Boolean);
    return ((words[0] || "?").charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : "")).toUpperCase();
  }
  function clAvatar(name, big) {
    return '<span class="ad-cl-avatar' + (big ? " ad-cl-avatar-lg" : "") + '" aria-hidden="true">' + esc(clInitials(name)) + "</span>";
  }

  // « aujourd'hui », « hier », « il y a 3 jours », « il y a 2 mois »…
  function clAgo(ts) {
    if (!ts) return "—";
    var days = Math.floor((Date.now() / 1000 - ts) / 86400);
    if (days < 0) return clIn(-days);
    if (days === 0) return L("aujourd'hui", "today", "vandaag");
    if (days === 1) return L("hier", "yesterday", "gisteren");
    if (days < 30) return L("il y a " + days + " jours", days + " days ago", days + " dagen geleden");
    var months = Math.round(days / 30.4);
    if (months < 12) return L("il y a " + months + " mois", months + (months > 1 ? " months" : " month") + " ago", months + (months > 1 ? " maanden" : " maand") + " geleden");
    var years = Math.floor(days / 365);
    var rest = Math.round((days - years * 365) / 30.4);
    return L("il y a " + years + " an" + (years > 1 ? "s" : "") + (rest >= 2 ? " et " + rest + " mois" : ""),
      years + (years > 1 ? " years" : " year") + (rest >= 2 ? " and " + rest + " months" : "") + " ago",
      years + " jaar" + (rest >= 2 ? " en " + rest + " maanden" : "") + " geleden");
  }
  function clIn(days) {
    return days === 0 ? L("aujourd'hui", "today", "vandaag") : days === 1 ? L("demain", "tomorrow", "morgen") : L("dans " + days + " jours", "in " + days + " days", "over " + days + " dagen");
  }
  function clDay(isoDate, withWeekday) {
    return new Date(isoDate + "T12:00:00Z").toLocaleDateString(locale(), { weekday: withWeekday ? "long" : undefined, day: "numeric", month: "long", timeZone: "Europe/Brussels" });
  }
  function clWhenChip(next, lead) {
    var soon = next.daysUntil <= (lead || 21);
    return '<span class="ad-cl-when' + (soon ? " ad-cl-when-soon" : "") + '">' + esc(clIn(next.daysUntil)) + "</span>";
  }

  function clRemindRowHtml(item) {
    return '<li class="ad-cl-remind">' + clAvatar(item.name) +
      '<div class="ad-cl-remind-main"><strong>' + esc(clEventTitle(item, false)) + "</strong>" +
      '<span class="ad-hint">' + clLink(item.name, item.email) + " · " + esc(clDay(item.next.date, true)) + "</span></div>" +
      clWhenChip(item.next, item.lead) +
      '<div class="ad-cl-remind-actions"><button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-ml-direct="' + esc(item.email) + '" data-ml-name="' + esc(item.name) + '" data-ml-msg="' + esc(JSON.stringify(item.message || {})) + '">' + L("Proposer une séance", "Suggest a session", "Een shoot voorstellen") + "</button>" +
      '<a class="ad-btn ad-btn-small ad-btn-ghost" href="' + esc(item.mailto) + '" title="' + esc(L("Ouvrir le message dans votre messagerie", "Open the message in your email app", "Het bericht openen in je mailprogramma")) + '">' + L("Ma messagerie", "My email app", "Mijn mailprogramma") + "</a></div></li>";
  }
  // Temps fort du studio arrivé dans sa période de rappel : à proposer à tous.
  var CL_SPARK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5"/></svg>';
  function clSeasonRemindHtml(item) {
    var n = item.recipients;
    return '<li class="ad-cl-remind ad-cl-remind-season" data-cl-season="' + esc(item.id) + '"><span class="ad-cl-avatar ad-cl-avatar-season" aria-hidden="true">' + CL_SPARK + "</span>" +
      '<div class="ad-cl-remind-main"><strong>' + esc(clEventTitle(item, true)) + L(" le ", " on ", " op ") + esc(clFullDay(item.next.date, true)) + "</strong>" +
      '<span class="ad-hint">' + L("Temps fort du studio · à proposer à " + (n === 1 ? "votre client" : "vos " + n + " clients"),
        "Studio date · to offer to " + (n === 1 ? "your client" : "your " + n + " clients"),
        "Studiodatum · voor te stellen aan " + (n === 1 ? "je klant" : "je " + n + " klanten")) + "</span></div>" +
      clWhenChip(item.next, item.lead) +
      '<div class="ad-cl-remind-actions">' +
      (CL_SEASON_TEMPLATE[item.label] ? '<button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-cl-campaign="' + esc(CL_SEASON_TEMPLATE[item.label]) + '">' + L("En faire une campagne", "Turn it into a campaign", "Er een campagne van maken") + "</button>" : "") +
      (n && n <= 60 ? '<a class="ad-btn ad-btn-small" href="' + esc(item.mailto) + '">' + L("Écrire à tous", "Email everyone", "Iedereen mailen") + "</a>" : "") +
      '<button type="button" class="ad-btn ad-btn-small" data-cl-copy-emails>' + L("Copier les " + n + " adresse" + (n > 1 ? "s" : ""),
        n === 1 ? "Copy the address" : "Copy the " + n + " addresses", n === 1 ? "Het adres kopiëren" : "De " + n + " adressen kopiëren") + "</button></div></li>";
  }
  // Temps fort du studio → modèle de campagne correspondant (Relances).
  var CL_SEASON_TEMPLATE = { noel: "noel", valentin: "valentin", meres: "fete_meres", rentree: "rentree" };
  function clDormantRowHtml(item) {
    return '<li class="ad-cl-remind">' + clAvatar(item.name) +
      '<div class="ad-cl-remind-main"><strong>' + clLink(item.name, item.email) + "</strong>" +
      '<span class="ad-hint">' + L("Dernière séance ", "Last session ", "Laatste shoot ") + esc(clAgo(item.lastSessionAt)) + "</span></div>" +
      '<span class="ad-cl-when">' + L("À recontacter", "Time to reconnect", "Opnieuw contacteren") + "</span>" +
      '<div class="ad-cl-remind-actions"><button type="button" class="ad-btn ad-btn-small ad-btn-primary" data-ml-direct="' + esc(item.email) + '" data-ml-name="' + esc(item.name) + '" data-ml-msg="' + esc(JSON.stringify(item.message || {})) + '">' + L("Envoyer", "Send", "Versturen") + "</button>" +
      '<a class="ad-btn ad-btn-small ad-btn-ghost" href="' + esc(item.mailto) + '" title="' + esc(L("Ouvrir le message dans votre messagerie", "Open the message in your email app", "Het bericht openen in je mailprogramma")) + '">' + L("Écrire", "Write", "Schrijven") + "</a></div></li>";
  }

  // Boutons « Envoyer » des listes de relances : message direct, déjà rédigé.
  document.addEventListener("click", function (event) {
    var btn = event.target.closest("[data-ml-direct]");
    if (btn) {
      var msg = {};
      try { msg = JSON.parse(btn.getAttribute("data-ml-msg") || "{}"); } catch (err) { msg = {}; }
      openDirectMail(btn.getAttribute("data-ml-direct"), btn.getAttribute("data-ml-name"), msg);
      return;
    }
    var camp = event.target.closest("[data-cl-campaign]");
    if (camp) {
      camp.disabled = true;
      api("POST", "/mailing/campaigns", { template: camp.getAttribute("data-cl-campaign") }).then(async function (created) {
        mailingState.view = "campaigns";
        mailingState.campaigns = null;
        await renderMailing();
        mailingState.editing = created;
        mailingState.lang = "fr";
        paintMailingBody();
      }).catch(function (err) { camp.disabled = false; toast(err.message, true); });
    }
  });

  function clMatches(c, query) {
    if (!query) return true;
    var q = query.toLowerCase();
    if ((c.name || "").toLowerCase().indexOf(q) !== -1 || (c.email || "").indexOf(q) !== -1) return true;
    // Numéro tapé à la belge (0470…) ou à l'international (+32 470…) : on
    // compare les chiffres, sans le 0 initial ni l'indicatif.
    var digits = q.replace(/\D/g, "").replace(/^0+/, "");
    var phone = (c.phone || "").replace(/\D/g, "");
    return digits.length >= 3 && /^[\d\s+().\/-]+$/.test(q) && phone.indexOf(digits) !== -1;
  }

  function clVisible(c) {
    if (clientsState.filter === "upcoming" && !c.upcomingSessionAt) return false;
    if (clientsState.filter === "dates" && !c.nextDate) return false;
    if (clientsState.filter === "prospects" && !c.prospect) return false;
    if (clientsState.tag && (c.tags || []).indexOf(clientsState.tag) === -1) return false;
    return clMatches(c, clientsState.query);
  }

  function clTagsHtml(tags) {
    return (tags || []).map(function (t) { return '<span class="ad-cl-tag">' + esc(t) + "</span>"; }).join("");
  }

  function clRowsHtml(list) {
    if (!list.length) return '<tr><td colspan="5" class="ad-cl-none">' + L("Aucun client ne correspond à cette recherche.", "No client matches this search.", "Geen enkele klant past bij deze zoekopdracht.") + "</td></tr>";
    return list.map(function (c) {
      return '<tr class="ad-cl-row" tabindex="0" data-cl-email="' + esc(c.key || c.email) + '">' +
        '<td><div class="ad-cl-who">' + clAvatar(c.name) + '<div><span class="ad-acc-name">' + esc(c.name) +
        (c.prospect ? ' <span class="ad-badge ad-badge-soon">' + L("Prospect", "Prospect", "Prospect") + "</span>" : "") + "</span>" +
        '<span class="ad-acc-sub">' + (c.email ? esc(c.email) : L("Sans adresse e-mail", "No email address", "Zonder e-mailadres")) + "</span>" + (c.tags && c.tags.length ? '<span class="ad-cl-tags">' + clTagsHtml(c.tags) + "</span>" : "") + "</div></div></td>" +
        '<td class="ad-num">' + (c.sessions || "—") + "</td>" +
        '<td class="ad-num">' + (c.paidCents ? formatEuros(c.paidCents) : "—") +
        (c.dueCents ? '<span class="ad-cl-due-mini">' + esc(formatEuros(c.dueCents)) + L(" à régler", " to pay", " te betalen") + "</span>" : "") + "</td>" +
        "<td>" + esc(c.upcomingSessionAt ? L("Séance ", "Session ", "Shoot ") + clAgo(c.upcomingSessionAt) : clAgo(c.lastAt)) + "</td>" +
        "<td>" + (c.nextDate ? '<span class="ad-cl-date">' + esc(clEventTitle(c.nextDate, false)) + "</span> " + clWhenChip(c.nextDate.next) : '<span class="ad-hint">—</span>') + "</td></tr>";
    }).join("");
  }

  async function renderClients(skipHash) {
    if (!skipHash && location.hash !== "#/clients") history.pushState(null, "", "#/clients");
    setActiveTab("clients");
    if (!clientsState.data) el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…", "Laden…") + "</p>";
    var data;
    try {
      data = await api("GET", "/clients");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Clients indisponibles", "Clients unavailable", "Klanten niet beschikbaar") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/clients") return;
    clientsState.data = data;
    updateClientsBadge(data);
    paintClients();
  }

  // Pastille du menu : le nombre de relances arrivées dans leur période de rappel.
  function updateClientsBadge(data) {
    var tab = document.getElementById("ad-tab-clients");
    if (!tab) return;
    var due = (data.upcoming || []).filter(function (u) { return u.next.daysUntil <= (u.lead || 21); }).length +
      (data.seasons || []).filter(function (u) { return u.remind && u.next && u.next.daysUntil <= u.lead && data.emails.length; }).length;
    var badge = tab.querySelector(".ad-tab-count");
    if (!due) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "ad-tab-count";
      tab.appendChild(badge);
    }
    badge.textContent = String(due);
    badge.setAttribute("aria-label", L(due + " client" + (due > 1 ? "s" : "") + " à relancer", due + (due > 1 ? " clients" : " client") + " to follow up", due + (due > 1 ? " klanten" : " klant") + " op te volgen"));
  }

  function paintClients() {
    var data = clientsState.data;
    if (clientsState.tag && !(data.tags || []).some(function (t) { return t.tag === clientsState.tag; })) clientsState.tag = "";
    var list = data.clients.filter(clVisible);
    var seasonsDue = (data.seasons || []).filter(function (x) { return x.remind && x.next && x.next.daysUntil <= Math.max(45, x.lead) && data.emails.length; });
    var remindCount = seasonsDue.length + data.upcoming.length + data.dormant.length;
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Clients", "Clients", "Klanten") + "</h2>" +
      '<p class="ad-hint">' + L("Tous ceux qui vous ont confié une séance, réunis par adresse e-mail : galeries, réservations, contrats, factures, bons cadeaux et paiements — et vos prospects, les demandes reçues par votre portfolio. Ajoutez vos notes et les dates à retenir, Holypixx vous prévient au bon moment.",
        "Everyone who has trusted you with a session, grouped by email address: galleries, bookings, contracts, invoices, gift vouchers and payments — plus your prospects, the enquiries received through your portfolio. Add your notes and the dates to remember: Holypixx reminds you at the right time.",
        "Iedereen die je een shoot toevertrouwde, gegroepeerd per e-mailadres: galerijen, boekingen, contracten, facturen, cadeaubonnen en betalingen — en je prospects, de aanvragen via je portfolio. Voeg je notities en de datums om te onthouden toe: Holypixx laat het je op het juiste moment weten.") + "</p></div>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-cl-new">' + L("+ Nouveau client", "+ New client", "+ Nieuwe klant") + "</button></header>" +
      (clientsState.creating
        ? '<section id="ad-cl-create"><div class="ad-section-header"><h3>' + L("Nouveau client", "New client", "Nieuwe klant") + "</h3></div>" +
          '<form id="ad-cl-create-form" class="ad-cl-create" novalidate>' +
          '<label class="ad-field"><span>' + L("Nom", "Name", "Naam") + '</span><input name="name" maxlength="120" required placeholder="' + esc(L("ex. Camille Dubois", "e.g. Emma Wilson", "bv. Lotte Peeters")) + '" autocomplete="off" /></label>' +
          '<label class="ad-field"><span>' + L("E-mail", "Email", "E-mail") + '</span><input type="email" name="email" maxlength="200" required placeholder="' + esc(L("camille@exemple.be", "emma@example.com", "lotte@voorbeeld.be")) + '" autocomplete="off" /></label>' +
          '<label class="ad-field"><span>' + L("Téléphone", "Phone", "Telefoon") + " <em>" + L("(facultatif)", "(optional)", "(optioneel)") + '</em></span><input type="tel" name="phone" maxlength="30" autocomplete="off" /></label>' +
          '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary">' + L("Créer la fiche", "Create the record", "Fiche aanmaken") + '</button><button type="button" class="ad-btn" id="ad-cl-create-cancel">' + L("Annuler", "Cancel", "Annuleren") + "</button></div>" +
          "</form></section>"
        : "") +
      (remindCount
        ? '<section id="ad-cl-reminders"><div class="ad-section-header"><h3>' + L("À relancer", "To follow up", "Op te volgen") + '</h3><span class="ad-hint">' +
          L(remindCount + " suggestion" + (remindCount > 1 ? "s" : ""), remindCount + (remindCount > 1 ? " suggestions" : " suggestion"), remindCount + (remindCount > 1 ? " suggesties" : " suggestie")) + "</span></div>" +
          '<ul class="ad-cl-reminds">' + seasonsDue.map(clSeasonRemindHtml).join("") + data.upcoming.map(clRemindRowHtml).join("") + data.dormant.map(clDormantRowHtml).join("") + "</ul>" +
          '<p class="ad-hint ad-cl-reminds-note">' + L("Chaque bouton ouvre votre messagerie avec un message déjà rédigé" + (data.bookingUrl ? ", lien de réservation compris" : "") + ". Vous recevez aussi un e-mail au moment choisi pour chaque date.",
            "Each button opens a ready-written message" + (data.bookingUrl ? ", booking link included" : "") + ". You also receive an email at the time chosen for each date.",
            "Elke knop opent een bericht dat al geschreven is" + (data.bookingUrl ? ", met de boekingslink erbij" : "") + ". Je krijgt ook een e-mail op het gekozen moment voor elke datum.") +
          (LANG !== "fr" ? " " + L("", "The suggested messages are in French: adjust them before sending.", "De voorgestelde berichten zijn in het Frans: pas ze aan voor je ze verstuurt.") : "") + "</p></section>"
        : "") +
      clSeasonsHtml(data) +
      '<section id="ad-cl-list">' +
      (data.clients.length
        ? '<div class="ad-cl-toolbar">' +
          '<label class="ad-cl-search"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
          '<input type="search" id="ad-cl-search" placeholder="' + esc(L("Rechercher un nom, un e-mail, un numéro", "Search a name, an email, a number", "Zoek een naam, e-mail of nummer")) + '" value="' + esc(clientsState.query) + '" aria-label="' + esc(L("Rechercher un client", "Search a client", "Klant zoeken")) + '" /><kbd>/</kbd></label>' +
          '<div class="ad-seg" role="group" aria-label="' + esc(L("Filtrer", "Filter", "Filteren")) + '">' +
          [["all", L("Tous (", "All (", "Alle (") + data.clients.length + ")"], ["prospects", L("Prospects (", "Prospects (", "Prospects (") + (data.prospects || 0) + ")"],
            ["upcoming", L("Séance prévue", "Session planned", "Shoot gepland")], ["dates", L("Avec date à retenir", "With a date to remember", "Met een datum om te onthouden")]].map(function (f) {
            return '<button type="button" class="ad-seg-btn" data-cl-filter="' + f[0] + '" aria-pressed="' + (clientsState.filter === f[0]) + '">' + esc(f[1]) + "</button>";
          }).join("") + "</div></div>" +
          (data.tags && data.tags.length
            ? '<div class="ad-cl-tagbar" role="group" aria-label="' + esc(L("Filtrer par tag", "Filter by tag", "Filteren op tag")) + '"><span class="ad-hint">' + L("Tags :", "Tags:", "Tags:") + "</span>" + data.tags.map(function (t) {
                return '<button type="button" class="ad-cl-tag ad-cl-tag-btn" data-cl-tag="' + esc(t.tag) + '" aria-pressed="' + (clientsState.tag === t.tag) + '">' + esc(t.tag) + " <span>" + t.count + "</span></button>";
              }).join("") + "</div>"
            : "") +
          '<div class="ad-table-wrap"><table class="ad-table ad-cl-table"><thead><tr><th>' + L("Client", "Client", "Klant") + '</th><th class="ad-num">' + L("Séances", "Sessions", "Shoots") + '</th><th class="ad-num">' + L("Encaissé", "Received", "Ontvangen") +
          "</th><th>" + L("Activité", "Activity", "Activiteit") + "</th><th>" + L("Prochaine date", "Next date", "Volgende datum") + "</th></tr></thead>" +
          '<tbody id="ad-cl-rows">' + clRowsHtml(list) + "</tbody></table></div>"
        : '<div class="ad-cl-empty">' + clAvatar("?") + "<h3>" + L("Vos clients arrivent ici tout seuls", "Your clients show up here on their own", "Je klanten verschijnen hier vanzelf") + "</h3>" +
          "<p>" + L("Dès votre première galerie, réservation ou devis, chaque client a sa fiche : historique, montants encaissés, notes et dates à retenir. Vous pouvez aussi en créer une à la main.",
            "From your first gallery, booking or quote, every client gets a record: history, amounts received, notes and dates to remember. You can also create one by hand.",
            "Vanaf je eerste galerij, boeking of offerte krijgt elke klant een fiche: geschiedenis, ontvangen bedragen, notities en datums om te onthouden. Je kunt er ook zelf een aanmaken.") + "</p></div>") +
      "</section>";
    bindClients();
  }

  // Temps forts du studio : séances de saison proposées à tous les clients.
  function clSeasonsHtml(data) {
    var seasons = data.seasons || [];
    return '<section id="ad-cl-seasons"><div class="ad-section-header"><h3>' + L("Temps forts du studio", "Studio dates", "Studiodatums") + "</h3>" +
      '<span class="ad-hint">' + L("Proposés à tous vos clients", "Offered to all your clients", "Voorgesteld aan al je klanten") + "</span></div>" +
      (seasons.length
        ? '<ul class="ad-cl-dates ad-cl-seasons">' + seasons.map(function (x) {
            return '<li class="ad-cl-dateitem" data-cls="' + esc(x.id) + '">' +
              '<span class="ad-cl-avatar ad-cl-avatar-season" aria-hidden="true">' + CL_SPARK + "</span>" +
              '<div class="ad-cl-dateitem-main"><strong>' + esc(x.next ? clEventTitle(x, true) : L("Séances de " + clSeasonName(x.label), clSeasonName(x.label) + " sessions", "Shoots: " + clSeasonName(x.label))) + "</strong>" +
              '<span class="ad-hint">' + (x.next ? L("Le ", "On ", "Op ") + esc(clFullDay(x.next.date, true)) + (x.remind ? L(" · e-mail de rappel le ", " · reminder email on ", " · herinneringsmail op ") + esc(clFullDay(x.next.remindOn)) : "") : "") + "</span></div>" +
              (x.next ? clWhenChip(x.next, x.lead) : "") +
              clRemindControlsHtml(x) +
              '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-cld-remove aria-label="' + esc(L("Retirer ce temps fort", "Remove this studio date", "Deze studiodatum verwijderen")) + '">×</button></li>';
          }).join("") + "</ul>"
        : '<p class="ad-hint ad-cl-seasons-intro">' + L("Séances de Noël, fête des mères, rentrée… Indiquez quand elles ont lieu : Holypixx vous prévient à l'avance, avec un message prêt à envoyer à tous vos clients.",
          "Christmas, Mother's Day, back-to-school sessions… Say when they take place: Holypixx reminds you ahead of time, with a message ready to send to all your clients.",
          "Kerstshoots, Moederdag, terug naar school… Geef aan wanneer ze plaatsvinden: Holypixx laat het je op tijd weten, met een bericht dat klaarstaat voor al je klanten.") + "</p>") +
      '<form id="ad-cl-season-form" class="ad-cl-date-form ad-cl-season-form" novalidate>' +
      '<label class="ad-field"><span>' + L("Occasion", "Occasion", "Gelegenheid") + '</span><select name="label">' + CL_SEASONS.map(function (x) { return '<option value="' + x[0] + '">' + esc(clText(x)) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>' + L("Date des séances", "Date of the sessions", "Datum van de shoots") + '</span><input type="date" name="date" required /></label>' +
      '<label class="ad-field"><span>' + L("Me prévenir", "Remind me", "Herinner me") + '</span><select name="lead">' + clLeadOptions(42) + "</select></label>" +
      '<button type="submit" class="ad-btn">' + L("Ajouter", "Add", "Toevoegen") + "</button></form></section>";
  }

  // Case « Me prévenir » et délai du rappel, communs aux dates et temps forts.
  function clRemindControlsHtml(d) {
    return '<div class="ad-cl-remind-ctl"><label class="ad-sc-toggle" title="' + esc(L("Recevoir un e-mail avant la date", "Get an email before the date", "Een e-mail krijgen vóór de datum")) + '"><input type="checkbox" data-cld-remind ' + (d.remind ? "checked" : "") + " /> " + L("Me prévenir", "Remind me", "Herinner me") + "</label>" +
      '<select data-cld-lead aria-label="' + esc(L("Délai du rappel", "When to remind", "Wanneer herinneren")) + '"' + (d.remind ? "" : " disabled") + ">" + clLeadOptions(d.lead) + "</select></div>";
  }

  // Branche la case, le délai et la croix d'une ligne de date ; « refresh »
  // repeint l'écran avec la réponse du Worker.
  function clBindDateRow(row, id, refresh, removedText) {
    row.querySelector("[data-cld-remind]").addEventListener("change", async function (e) {
      try {
        refresh(await api("POST", "/clients/dates/" + encodeURIComponent(id), { remind: e.target.checked }));
        toast(e.target.checked ? L("Rappel activé.", "Reminder on.", "Herinnering aan.") : L("Rappel désactivé.", "Reminder off.", "Herinnering uit."));
      } catch (err) { toast(err.message, true); }
    });
    row.querySelector("[data-cld-lead]").addEventListener("change", async function (e) {
      try {
        var lead = e.target.options[e.target.selectedIndex].text;
        refresh(await api("POST", "/clients/dates/" + encodeURIComponent(id), { lead: Number(e.target.value) }));
        toast(L("Rappel ", "Reminder ", "Herinnering ") + lead + ".");
      } catch (err) { toast(err.message, true); }
    });
    row.querySelector("[data-cld-remove]").addEventListener("click", async function () {
      try {
        refresh(await api("DELETE", "/clients/dates/" + encodeURIComponent(id)));
        toast(removedText);
      } catch (err) { toast(err.message, true); }
    });
  }

  function bindClients() {
    var data = clientsState.data;
    var repaint = function (fresh) { clientsState.data = fresh; updateClientsBadge(fresh); paintClients(); };
    el.view.querySelectorAll("[data-cls]").forEach(function (row) {
      clBindDateRow(row, row.getAttribute("data-cls"), repaint, L("Temps fort retiré.", "Studio date removed.", "Studiodatum verwijderd."));
    });
    var seasonForm = document.getElementById("ad-cl-season-form");
    seasonForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = seasonForm.elements;
      if (!f.date.value) { toast(L("Indiquez la date de vos séances.", "Enter the date of your sessions.", "Vul de datum van je shoots in."), true); f.date.focus(); return; }
      try {
        repaint(await api("POST", "/clients/dates", { studio: true, kind: "season", label: f.label.value, date: f.date.value, lead: Number(f.lead.value) }));
        toast(L("Temps fort ajouté : rappel ", "Studio date added: reminder ", "Studiodatum toegevoegd: herinnering ") + f.lead.options[f.lead.selectedIndex].text + ".");
      } catch (err) { toast(err.message, true); }
    });
    el.view.querySelectorAll("[data-cl-copy-emails]").forEach(function (b) {
      b.addEventListener("click", function () {
        navigator.clipboard.writeText(data.emails.join(", ")).then(function () {
          var n = data.emails.length;
          toast(L(n + " adresse" + (n > 1 ? "s" : "") + " copiée" + (n > 1 ? "s" : "") + " : collez-les en copie cachée.",
            n + (n > 1 ? " addresses" : " address") + " copied: paste them as Bcc.",
            n + (n > 1 ? " adressen" : " adres") + " gekopieerd: plak ze in bcc."));
        }).catch(function () { toast(L("Impossible de copier les adresses.", "Couldn't copy the addresses.", "De adressen kopiëren lukt niet."), true); });
      });
    });
    document.getElementById("ad-cl-new").addEventListener("click", function () {
      clientsState.creating = true;
      paintClients();
      document.querySelector('#ad-cl-create-form [name="name"]').focus();
    });
    var createForm = document.getElementById("ad-cl-create-form");
    if (createForm) {
      document.getElementById("ad-cl-create-cancel").addEventListener("click", function () { clientsState.creating = false; paintClients(); });
      createForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = createForm.elements;
        try {
          var detail = await api("POST", "/clients", { create: true, name: f.name.value, email: f.email.value, phone: f.phone.value });
          clientsState.creating = false;
          toast(L("Fiche créée pour " + detail.client.name + ".", "Record created for " + detail.client.name + ".", "Fiche aangemaakt voor " + detail.client.name + "."));
          location.hash = clHref(detail.client.email);
        } catch (err) {
          // Le message d'erreur est déjà traduit (serverText) hors français.
          if (err.status === 409 && (/déjà une fiche/.test(err.message) || err.message === serverText("Ce client a déjà une fiche"))) {
            clientsState.creating = false;
            toast(L("Ce client a déjà une fiche : la voici.", "This client already has a record: here it is.", "Deze klant heeft al een fiche: hier is ze."));
            location.hash = clHref(f.email.value.trim().toLowerCase());
            return;
          }
          toast(err.message, true);
        }
      });
    }
    var search = document.getElementById("ad-cl-search");
    if (search) {
      search.addEventListener("input", function () {
        clientsState.query = search.value.trim();
        document.getElementById("ad-cl-rows").innerHTML = clRowsHtml(data.clients.filter(clVisible));
      });
      // Échap vide la recherche, puis rend la main au clavier.
      search.addEventListener("keydown", function (e) {
        if (e.key !== "Escape") return;
        e.preventDefault();
        if (search.value) { search.value = ""; search.dispatchEvent(new Event("input")); }
        else search.blur();
      });
    }
    el.view.querySelectorAll("[data-cl-filter]").forEach(function (b) {
      b.addEventListener("click", function () { clientsState.filter = b.getAttribute("data-cl-filter"); paintClients(); });
    });
    el.view.querySelectorAll("[data-cl-tag]").forEach(function (b) {
      b.addEventListener("click", function () {
        var tag = b.getAttribute("data-cl-tag");
        clientsState.tag = clientsState.tag === tag ? "" : tag;
        paintClients();
      });
    });
    var rows = document.getElementById("ad-cl-rows");
    if (rows) {
      var open = function (e) {
        var row = e.target.closest("tr[data-cl-email]");
        if (!row || e.target.closest("a")) return;
        location.hash = clHref(row.getAttribute("data-cl-email"));
      };
      rows.addEventListener("click", open);
      rows.addEventListener("keydown", function (e) { if (e.key === "Enter") open(e); });
    }
  }

  // « / » place le curseur dans la recherche, comme dans la plupart des outils.
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    var target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
    var search = document.getElementById("ad-cl-search");
    if (search) { e.preventDefault(); search.focus(); search.select(); }
  });

  /* Fiche d'un client */

  var CL_HISTORY = {
    gallery: ["Galerie", '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>', "Gallery", "Galerij"],
    booking: ["Séance réservée", '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/></svg>', "Booked session", "Geboekte shoot"],
    contract: ["Contrat", '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h3"/></svg>', "Contract", "Contract"],
    payment: ["Paiement", '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>', "Payment", "Betaling"],
    message: ["Demande reçue", '<svg viewBox="0 0 24 24"><path d="M4 4h16v12H8l-4 4z"/></svg>', "Enquiry received", "Aanvraag ontvangen"],
    gift: ["Bon cadeau", '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/></svg>', "Gift voucher", "Cadeaubon"],
    invoice: ["Facture", '<svg viewBox="0 0 24 24"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>', "Invoice", "Factuur"],
  };

  function clHistoryHtml(items) {
    if (!items.length) return '<p class="ad-hint">' + L("Rien encore : l'historique se remplit à chaque galerie, réservation, contrat ou paiement.",
      "Nothing yet: the history fills up with every gallery, booking, contract or payment.",
      "Nog niets: de geschiedenis vult zich met elke galerij, boeking, contract of betaling.") + "</p>";
    return '<ol class="ad-cl-history">' + items.map(function (h) {
      var kind = CL_HISTORY[h.type];
      var title = h.type === "gallery" ? '<a href="#/g/' + encodeURIComponent(h.slug) + '">' + esc(h.title) + "</a>"
        : h.type === "contract" ? '<a href="#/contrats">' + esc(h.title) + "</a> <span class=\"ad-hint\">" + L("n° ", "no. ", "nr. ") + esc(h.number) + "</span>"
        : h.type === "payment" ? esc(h.kind === "print" ? L("Tirages", "Prints", "Afdrukken") : L("Suppléments", "Extras", "Extra foto's")) + " · " + (h.slug ? '<a href="#/g/' + encodeURIComponent(h.slug) + '">' + esc(h.title) + "</a>" : esc(h.title || ""))
        : h.type === "message" ? L("« " + esc(h.title) + " »", "“" + esc(h.title) + "”", "‘" + esc(h.title) + "’") + (h.eventDate ? ' <span class="ad-hint">' + L("date souhaitée : ", "preferred date: ", "gewenste datum: ") + esc(h.eventDate) + "</span>" : "")
        : h.type === "gift" ? '<a href="#/bons-cadeaux">' + esc(h.role === "buyer" ? L("Offert à ", "Given to ", "Geschonken aan ") + h.toName : L("Reçu de ", "Received from ", "Ontvangen van ") + h.fromName) + "</a>" + (h.title ? ' <span class="ad-hint">' + esc(h.title) + "</span>" : "")
        : h.type === "invoice" ? '<a href="#/facturation">' + esc((h.kind === "credit" ? L("Note de crédit ", "Credit note ", "Creditnota ") : L("Facture ", "Invoice ", "Factuur ")) + h.number) + "</a>" + (h.title ? ' <span class="ad-hint">' + esc(h.title) + "</span>" : "")
        : esc(h.title);
      var status = h.type === "booking" && h.status === "cancelled" ? ' <span class="ad-badge ad-badge-expired">' + L("Annulée", "Cancelled", "Geannuleerd") + "</span>"
        : h.type === "contract" ? " " + contractStatusHtml({ status: h.status, depositCents: h.status === "paid" ? 1 : 0 })
        : h.type === "invoice" && h.kind === "invoice" ? " " + (h.status === "paid" ? '<span class="ad-badge ad-badge-validated">' + L("Réglée", "Paid", "Betaald") + "</span>"
          : h.status === "credited" ? '<span class="ad-badge ad-badge-expired">' + L("Annulée", "Cancelled", "Geannuleerd") + "</span>" : '<span class="ad-badge ad-badge-soon">' + L("À régler", "To pay", "Te betalen") + "</span>")
        : "";
      return '<li class="ad-cl-event ad-cl-event-' + h.type + '"><span class="ad-cl-event-ico" aria-hidden="true">' + kind[1] + "</span>" +
        '<div class="ad-cl-event-main"><span class="ad-cl-event-kind">' + esc(L(kind[0], kind[2], kind[3])) + " · " + esc(formatDate(h.at)) + "</span>" +
        '<span class="ad-cl-event-title">' + title + status + "</span></div>" +
        (h.amountCents && !(h.type === "gift" && h.role === "recipient") ? '<span class="ad-cl-event-amount">' + formatEuros(h.amountCents) + "</span>" : "") + "</li>";
    }).join("") + "</ol>";
  }

  // « Naissance vers avril 2026 (estimée) », « Mariage le 3 juin 2016 »…
  function clDateDesc(d) {
    var full = new Date(d.date + "T12:00:00Z").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
    if (d.kind === "baby") return d.approx ? L("Naissance vers " + clMonthYear(d.date) + " (estimée)", "Born around " + clMonthYear(d.date) + " (estimated)", "Geboren rond " + clMonthYear(d.date) + " (geschat)")
      : L("Naissance le ", "Born on ", "Geboren op ") + full;
    if (d.kind === "birthday") return L("Naissance le ", "Born on ", "Geboren op ") + full;
    if (d.kind === "wedding") return L("Mariage le ", "Married on ", "Getrouwd op ") + full;
    if (d.kind === "season") return L("Séance du " + full + ", chaque année", "Session on " + full + ", every year", "Shoot op " + full + ", elk jaar");
    return L("Le " + full + ", chaque année", "On " + full + ", every year", "Op " + full + ", elk jaar");
  }

  function clDatesHtml(dates, client) {
    return (dates.length
      ? '<ul class="ad-cl-dates">' + dates.map(function (d) {
          var steps = d.kind === "baby" ? CL_STEPS.filter(function (st) { return d.plan.indexOf(st[0]) !== -1; }).map(function (st) { return clText(st).toLowerCase(); }) : [];
          return '<li class="ad-cl-dateitem" data-cld="' + esc(d.id) + '">' +
            '<div class="ad-cl-dateitem-main"><strong>' + esc(clEventTitle(d, false)) + "</strong>" +
            '<span class="ad-hint">' + esc(clDateDesc(d)) + "</span>" +
            (steps.length ? '<span class="ad-hint">' + L("Étapes : ", "Milestones: ", "Mijlpalen: ") + esc(steps.join(" · ")) + "</span>" : "") +
            (d.next
              ? '<span class="ad-cl-dateitem-next">' + L("Le ", "On ", "Op ") + esc(clFullDay(d.next.date, true)) +
                (d.remind ? " · " + (d.next.remindOn > clToday() ? L("e-mail de rappel le ", "reminder email on ", "herinneringsmail op ") + esc(clFullDay(d.next.remindOn)) : L("à relancer dès maintenant", "time to get in touch now", "nu contact opnemen")) : "") + "</span>"
              : '<span class="ad-hint">' + L("Plus d'étape à venir.", "No more milestones ahead.", "Geen mijlpalen meer gepland.") + "</span>") +
            "</div>" +
            (d.next ? clWhenChip(d.next, d.lead) : "") +
            clRemindControlsHtml(d) +
            (d.mailto ? '<a class="ad-btn ad-btn-small" href="' + esc(d.mailto) + '">' + L("Proposer une séance", "Suggest a session", "Een shoot voorstellen") + "</a>" : "") +
            '<button type="button" class="ad-btn ad-btn-small ad-btn-icon" data-cld-remove aria-label="' + esc(L("Retirer cette date", "Remove this date", "Deze datum verwijderen")) + '">×</button></li>';
        }).join("") + "</ul>"
      : '<p class="ad-hint">' + L("Une séance bébé, une naissance, Noël, un anniversaire de mariage… Notez-le ici : Holypixx calcule les prochaines séances à proposer et vous prévient à l'avance, avec un message prêt à envoyer.",
        "A baby session, a birth, Christmas, a wedding anniversary… Note it here: Holypixx works out the next sessions to offer and reminds you ahead of time, with a message ready to send.",
        "Een babyshoot, een geboorte, Kerstmis, een huwelijksverjaardag… Noteer het hier: Holypixx berekent de volgende shoots om voor te stellen en laat het je op tijd weten, met een bericht dat klaarstaat.") + "</p>") +
      '<form id="ad-cl-date-form" class="ad-cl-date-form ad-cl-date-form-full" novalidate>' +
      '<label class="ad-field ad-cl-date-kind"><span>' + L("Type", "Type", "Soort") + '</span><select name="kind">' + CL_DATE_KINDS.map(function (k) { return '<option value="' + k[0] + '">' + esc(clKindLabel(k)) + "</option>"; }).join("") + "</select></label>" +
      '<div class="ad-cl-date-fields" id="ad-cl-date-fields"></div>' +
      '<fieldset class="ad-cl-steps" id="ad-cl-steps"><legend>' + L("Séances à proposer", "Sessions to offer", "Shoots om voor te stellen") + "</legend>" +
      CL_STEPS.map(function (st) { return '<label class="ad-cl-step"><input type="checkbox" name="plan" value="' + st[0] + '" checked /><span>' + esc(clText(st)) + "</span></label>"; }).join("") + "</fieldset>" +
      '<div class="ad-cl-date-foot"><label class="ad-field ad-cl-lead"><span>' + L("Me prévenir", "Remind me", "Herinner me") + '</span><select name="lead">' + clLeadOptions(30) + "</select></label>" +
      '<p class="ad-cl-preview" id="ad-cl-date-preview" aria-live="polite"></p>' +
      '<button type="submit" class="ad-btn ad-btn-primary">' + L("Ajouter", "Add", "Toevoegen") + "</button></div></form>";
  }

  // Champs du formulaire selon le type de date.
  function clDateFieldsHtml(kind, sessionIso) {
    var label = clKindName(CL_DATE_KINDS.filter(function (k) { return k[0] === kind; })[0]);
    var name = kind === "season"
      ? '<label class="ad-field"><span id="ad-cl-label-name">' + L("Occasion", "Occasion", "Gelegenheid") + '</span><select name="label">' + CL_SEASONS.map(function (x) { return '<option value="' + x[0] + '">' + esc(clText(x)) + "</option>"; }).join("") + "</select></label>"
      : '<label class="ad-field"><span id="ad-cl-label-name">' + esc(label) + '</span><input name="label" maxlength="80" required autocomplete="off" /></label>';
    if (kind === "baby") {
      var ages = '<option value="birth">' + L("Je connais sa date de naissance", "I know the date of birth", "Ik ken de geboortedatum") + '</option><option value="0">' + L("Nouveau-né", "Newborn", "Pasgeboren") + "</option>";
      for (var m = 1; m <= 12; m++) ages += '<option value="' + m + '"' + (m === 6 ? " selected" : "") + ">" + clMonths(m) + "</option>";
      ages += '<option value="15">' + clMonths(15) + '</option><option value="18">' + clMonths(18) + '</option><option value="24">' + clMonths(24) + "</option>";
      return name +
        '<label class="ad-field"><span>' + L("Âge à la séance", "Age at the session", "Leeftijd bij de shoot") + '</span><select name="ageMonths">' + ages + "</select></label>" +
        '<label class="ad-field"><span id="ad-cl-date-label">' + L("Date de la séance", "Session date", "Datum van de shoot") + '</span><input type="date" name="date" required value="' + esc(sessionIso) + '" /></label>';
    }
    var dateLabel = {
      birthday: L("Date de naissance", "Date of birth", "Geboortedatum"), season: L("Date de la séance", "Session date", "Datum van de shoot"),
      wedding: L("Date du mariage", "Wedding date", "Huwelijksdatum"), other: L("Date", "Date", "Datum"),
    }[kind];
    return name + '<label class="ad-field"><span id="ad-cl-date-label">' + dateLabel + '</span><input type="date" name="date" required value="' + (kind === "season" ? esc(sessionIso) : "") + '" /></label>';
  }

  // Lit le formulaire : la date de naissance (estimée ou non), la prochaine
  // occasion et le jour du rappel, pour l'aperçu et l'envoi.
  function clReadDateForm(form) {
    var f = form.elements;
    var kind = f.kind.value;
    var today = clToday();
    var date = f.date.value;
    var out = { kind: kind, label: f.label.value.trim(), date: date, lead: Number(f.lead.value), plan: [], ageMonths: "", sessionDate: "" };
    if (!date) return out;
    if (kind === "baby") {
      var age = f.ageMonths.value;
      if (age !== "birth") {
        out.ageMonths = Number(age);
        out.sessionDate = date;
        out.birth = Number(age) > 0 ? clAddMonths(date, -Number(age)) : clAddDays(date, -10);
        out.approx = true;
      } else {
        out.birth = date;
      }
      form.querySelectorAll('[name="plan"]').forEach(function (cb) { if (cb.checked && !cb.disabled) out.plan.push(cb.value); });
      var next = clBabySteps(out.birth, out.plan, today)[0];
      if (next) out.next = { date: next.date, title: next.label };
      return out;
    }
    // Date annuelle : prochaine occurrence, aujourd'hui compris.
    var md = date.slice(5);
    var year = Number(today.slice(0, 4));
    var candidate = year + "-" + md;
    if (md === "02-29" && !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) candidate = year + "-02-28";
    if (candidate < today) candidate = (year + 1) + "-" + (md === "02-29" ? "02-28" : md);
    out.next = { date: candidate };
    return out;
  }

  function clUpdateDateForm(form) {
    var f = form.elements;
    var kind = f.kind.value;
    var steps = document.getElementById("ad-cl-steps");
    steps.hidden = kind !== "baby";
    var info = clReadDateForm(form);
    var today = clToday();
    if (kind === "baby") {
      // Étapes déjà passées : grisées et décochées.
      form.querySelectorAll('[name="plan"]').forEach(function (cb) {
        if (cb.value === "y") return;
        var past = !info.birth || clAddMonths(info.birth, Number(cb.value)) < today;
        if (past && !cb.disabled) { cb.checked = false; cb.disabled = true; }
        else if (!past && cb.disabled) { cb.disabled = false; cb.checked = true; }
        cb.closest(".ad-cl-step").classList.toggle("ad-cl-step-past", past);
      });
      var dateLabel = document.getElementById("ad-cl-date-label");
      if (dateLabel) dateLabel.textContent = f.ageMonths.value === "birth" ? L("Date de naissance", "Date of birth", "Geboortedatum") : L("Date de la séance", "Session date", "Datum van de shoot");
      info = clReadDateForm(form);
    }
    var preview = document.getElementById("ad-cl-date-preview");
    if (!info.date) { preview.textContent = ""; return; }
    var parts = [];
    if (kind === "baby" && info.approx) parts.push(L("Naissance vers ", "Born around ", "Geboren rond ") + clMonthYear(info.birth));
    if (info.next) {
      var remindOn = clAddDays(info.next.date, -info.lead);
      parts.push((kind === "baby" ? L("Prochaine : " + info.next.title + " le ", "Next: " + info.next.title + " on ", "Volgende: " + info.next.title + " op ")
        : L("Prochaine fois le ", "Next time on ", "Volgende keer op ")) + clFullDay(info.next.date, true));
      parts.push(remindOn > today ? L("e-mail de rappel le ", "reminder email on ", "herinneringsmail op ") + clFullDay(remindOn) : L("à relancer dès maintenant", "time to get in touch now", "nu contact opnemen"));
    } else if (kind === "baby") {
      parts.push(L("Aucune étape à venir : cochez « Chaque anniversaire »", "No milestone ahead: tick “Every birthday”", "Geen volgende mijlpaal: vink ‘Elke verjaardag’ aan"));
    }
    preview.textContent = parts.join(" · ");
  }

  async function renderClientDetail(email, skipHash) {
    var hash = clHref(email);
    if (!skipHash && location.hash !== hash) history.pushState(null, "", hash);
    setActiveTab("clients");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…", "Laden…") + "</p>";
    var data;
    try {
      data = await api("GET", "/clients/detail?email=" + encodeURIComponent(email));
    } catch (err) {
      el.view.innerHTML = '<button type="button" class="ad-back" id="ad-cl-back">&larr; ' + L("Tous les clients", "All clients", "Alle klanten") + '</button><div class="ad-error-panel"><h2>' + L("Fiche introuvable", "Record not found", "Fiche niet gevonden") + "</h2><p>" + esc(err.message) + "</p></div>";
      document.getElementById("ad-cl-back").addEventListener("click", function () { renderClients(); });
      return;
    }
    paintClientDetail(data);
  }

  // Libellés en français, anglais, néerlandais.
  var CL_METHODS = { card: ["carte", "card", "kaart"], cash: ["espèces", "cash", "contant"], transfer: ["virement", "bank transfer", "overschrijving"] };
  function clMethod(key) { var m = CL_METHODS[key]; return m ? L(m[0], m[1], m[2]) : ""; }
  var CL_ORDER_STATUS = {
    pending_payment: ["En attente de paiement", "Awaiting payment", "Wacht op betaling"], paid: ["Payée", "Paid", "Betaald"],
    submitted: ["Envoyée au labo", "Sent to the lab", "Naar het labo gestuurd"], in_production: ["En production", "In production", "In productie"],
    shipped: ["Expédiée", "Shipped", "Verzonden"], cancelled: ["Annulée", "Cancelled", "Geannuleerd"], failed: ["À renvoyer au labo", "To send to the lab again", "Opnieuw naar het labo sturen"],
  };
  var CL_TABS = [
    ["overview", "Résumé", "Summary", "Overzicht"], ["sessions", "Séances", "Sessions", "Shoots"], ["billing", "Factures", "Invoices", "Facturen"],
    ["paid", "Règlements", "Payments", "Betalingen"], ["history", "Historique", "History", "Geschiedenis"],
  ];

  // « 18 nov. 2026 » : date courte des tableaux de la fiche.
  function clShort(ts) {
    return ts ? new Date(ts * 1000).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Brussels" }) : "—";
  }

  function clSessionTypeLabel(key) {
    var t = SESSION_TYPES.filter(function (x) { return x[0] === key; })[0];
    return t ? L(t[1], t[2]) : "";
  }

  // « 3 photos », « 1 photo » ; « 2 tirages ».
  function clPhotos(n) { return L(n + " photo" + (n > 1 ? "s" : ""), n + (n > 1 ? " photos" : " photo"), n + (n > 1 ? " foto's" : " foto")); }
  var CL_TO_PAY = function () { return L(" à régler", " to pay", " te betalen"); };

  // Ce qui reste à régler : suppléments non payés, règlements annoncés en
  // espèces ou par virement, factures ouvertes.
  function clDueHtml(due) {
    if (!due.length) return "";
    return '<section class="ad-cl-due"><div class="ad-section-header"><h3>' + L("À régler", "To pay", "Te betalen") + '</h3><span class="ad-cl-due-total">' + esc(formatEuros(due.reduce(function (n, d) { return n + d.amountCents; }, 0))) + "</span></div>" +
      '<ul class="ad-cl-lines">' + due.map(function (d) {
        var what = d.type === "supplement" ? L(d.count + " photo" + (d.count > 1 ? "s" : "") + " en supplément · ", d.count + (d.count > 1 ? " extra photos · " : " extra photo · "), d.count + (d.count > 1 ? " extra foto's · " : " extra foto · ")) + '<a href="#/g/' + encodeURIComponent(d.slug) + '">' + esc(d.title) + "</a>"
          : d.type === "awaiting" ? esc(clServerTitle(d.title)) + ' <span class="ad-hint">' + L("· annoncé en " + esc(clMethod(d.method) || d.method) + ", à confirmer à réception",
            "· to be paid by " + esc(clMethod(d.method) || d.method) + ", confirm when received", "· aangekondigd: " + esc(clMethod(d.method) || d.method) + ", te bevestigen bij ontvangst") + "</span>"
          : '<a href="#/facturation">' + esc(clServerTitle(d.title)) + "</a>" + (d.overdue ? ' <span class="ad-badge ad-badge-expired">' + L("En retard", "Overdue", "Te laat") + "</span>" : "");
        return '<li><span class="ad-cl-line-main">' + what + "</span>" + '<span class="ad-cl-line-amount">' + esc(formatEuros(d.amountCents)) + "</span></li>";
      }).join("") + "</ul></section>";
  }

  function clSessionsHtml(sessions, limit) {
    if (!sessions.length) return '<p class="ad-hint">' + L("Aucune séance pour l'instant : chaque galerie et chaque réservation confirmée de ce client apparaîtra ici.",
      "No sessions yet: every gallery and every confirmed booking for this client will appear here.",
      "Nog geen shoots: elke galerij en elke bevestigde boeking van deze klant verschijnt hier.") + "</p>";
    var list = limit ? sessions.slice(0, limit) : sessions;
    return '<ul class="ad-cl-sessions">' + list.map(function (x) {
      var type = x.sessionType ? clSessionTypeLabel(x.sessionType) : "";
      if (x.type === "booking") {
        return '<li class="ad-cl-session"><span class="ad-cl-session-date">' + esc(clShort(x.at)) + "</span>" +
          '<div class="ad-cl-session-main"><strong>' + esc(x.title || L("Séance", "Session", "Shoot")) + "</strong>" +
          '<span class="ad-hint">' + L("Réservation", "Booking", "Boeking") + (x.depositCents ? L(" · acompte " + esc(formatEuros(x.depositCents)) + " réglé", " · deposit " + esc(formatEuros(x.depositCents)) + " paid", " · voorschot " + esc(formatEuros(x.depositCents)) + " betaald") : "") + "</span></div>" +
          (x.upcoming ? '<span class="ad-badge ad-badge-soon">' + L("À venir", "Upcoming", "Gepland") + "</span>" : '<span class="ad-badge">' + L("Faite", "Done", "Gedaan") + "</span>") + "</li>";
      }
      var state = x.dueCents ? '<span class="ad-badge ad-badge-soon">' + esc(formatEuros(x.dueCents)) + CL_TO_PAY() + "</span>"
        : x.deliveryOpen ? '<span class="ad-badge ad-badge-validated">' + L("Livrée en HD", "Delivered in HD", "Geleverd in HD") + "</span>"
        : x.selectionDoneAt ? '<span class="ad-badge ad-badge-validated">' + L("Sélection validée", "Selection confirmed", "Selectie bevestigd") + "</span>"
        : x.expired ? '<span class="ad-badge ad-badge-expired">' + L("Expirée", "Expired", "Verlopen") + "</span>"
        : '<span class="ad-badge">' + L("En ligne", "Online", "Online") + "</span>";
      return '<li class="ad-cl-session"><span class="ad-cl-session-date">' + esc(clShort(x.at)) + "</span>" +
        '<div class="ad-cl-session-main"><a href="#/g/' + encodeURIComponent(x.slug) + '"><strong>' + esc(x.title) + "</strong></a>" +
        '<span class="ad-hint">' + esc([type, clPhotos(x.photos), x.selected ? L(x.selected + " coup" + (x.selected > 1 ? "s" : "") + " de cœur", x.selected + (x.selected > 1 ? " favourites" : " favourite"), x.selected + (x.selected > 1 ? " favorieten" : " favoriet")) : ""].filter(Boolean).join(" · ")) +
        (x.byName ? ' · <span title="' + esc(L("Galerie créée sans e-mail, rattachée à ce client par son nom", "Gallery created without an email, linked to this client by name", "Galerij aangemaakt zonder e-mail, via de naam aan deze klant gekoppeld")) + '">' + L("rattachée par le nom", "linked by name", "gekoppeld via de naam") + "</span>" : "") + "</span></div>" + state + "</li>";
    }).join("") + "</ul>" + (limit && sessions.length > limit ? '<button type="button" class="ad-link-btn" data-cl-tab="sessions">' + L("Voir les " + sessions.length + " séances", "See all " + sessions.length + " sessions", "Alle " + sessions.length + " shoots bekijken") + "</button>" : "");
  }

  function clBillingHtml(billing) {
    if (!billing.length) return '<p class="ad-hint">' + L("Aucune facture pour l'instant. Les factures des suppléments et des tirages réglés dans ses galeries arrivent ici toutes seules, comme les factures que vous lui faites depuis Facturation.",
      "No invoices yet. Invoices for extras and prints paid in this client's galleries arrive here on their own, as do the invoices you create for them in Billing.",
      "Nog geen facturen. Facturen voor extra foto's en afdrukken die in de galerijen van deze klant betaald zijn, komen hier vanzelf terecht, net als de facturen die je in Facturatie maakt.") + "</p>";
    return '<div class="ad-table-wrap"><table class="ad-table ad-cl-ledger"><thead><tr><th>' + L("Date", "Date", "Datum") + "</th><th>" + L("N°", "No.", "Nr.") + "</th><th>" + L("Objet", "Description", "Omschrijving") +
      '</th><th class="ad-num">' + L("Montant", "Amount", "Bedrag") + "</th><th>" + L("Statut", "Status", "Status") + "</th><th></th></tr></thead><tbody>" +
      billing.map(function (f) {
        var pdf = f.source === "gallery" ? "/local/invoices/" + encodeURIComponent(f.id) : "/local/client-invoices/" + encodeURIComponent(f.id) + "/pdf";
        var status = f.kind === "credit" ? '<span class="ad-badge ad-badge-expired">' + L("Note de crédit", "Credit note", "Creditnota") + "</span>"
          : f.status === "paid" ? '<span class="ad-badge ad-badge-validated">' + L("Réglée", "Paid", "Betaald") + "</span>"
          : f.status === "credited" ? '<span class="ad-badge ad-badge-expired">' + L("Annulée", "Cancelled", "Geannuleerd") + "</span>"
          : f.status === "overdue" ? '<span class="ad-badge ad-badge-expired">' + L("En retard", "Overdue", "Te laat") + "</span>"
          : f.paidCents ? '<span class="ad-badge ad-badge-soon">' + esc(formatEuros(f.totalCents - f.paidCents)) + CL_TO_PAY() + "</span>"
          : '<span class="ad-badge ad-badge-soon">' + L("À régler", "To pay", "Te betalen") + "</span>";
        return "<tr><td>" + esc(clShort(f.at)) + "</td><td>" + esc(f.number || "—") + "</td><td>" + esc(f.source === "gallery" ? clServerTitle(f.title || "") : f.title || "") +
          (f.source === "gallery" ? ' <span class="ad-hint">' + L("· automatique", "· automatic", "· automatisch") + "</span>" : "") + (f.byName ? ' <span class="ad-hint">' + L("· rattachée par le nom", "· linked by name", "· gekoppeld via de naam") + "</span>" : "") + "</td>" +
          '<td class="ad-num">' + esc(formatEuros(f.totalCents)) + "</td><td>" + status + "</td>" +
          '<td><a class="ad-btn ad-btn-small" href="' + pdf + '" target="_blank" rel="noopener">PDF</a></td></tr>';
      }).join("") + "</tbody></table></div>";
  }

  function clPaidHtml(paid, totals) {
    if (!paid.length) return '<p class="ad-hint">' + L("Aucun règlement reçu de ce client pour l'instant.", "No payment received from this client yet.", "Nog geen betaling ontvangen van deze klant.") + "</p>";
    var parts = [];
    if (totals.supplementsCents) parts.push(L("suppléments ", "extras ", "extra foto's ") + formatEuros(totals.supplementsCents));
    if (totals.printsCents) parts.push(L("tirages ", "prints ", "afdrukken ") + formatEuros(totals.printsCents));
    if (totals.depositsCents) parts.push(L("acomptes ", "deposits ", "voorschotten ") + formatEuros(totals.depositsCents));
    var label = {
      supplement: L("Suppléments", "Extras", "Extra foto's"), print: L("Tirages", "Prints", "Afdrukken"), deposit: L("Acompte de réservation", "Booking deposit", "Voorschot van de boeking"),
      contract: L("Acompte du contrat", "Contract deposit", "Voorschot van het contract"), gift: L("Bon cadeau", "Gift voucher", "Cadeaubon"), invoice: L("Facture", "Invoice", "Factuur"),
    };
    return (parts.length ? '<p class="ad-hint">' + L("Dont ", "Including ", "Waarvan ") + esc(parts.join(" · ")) + ".</p>" : "") +
      '<div class="ad-table-wrap"><table class="ad-table ad-cl-ledger"><thead><tr><th>' + L("Date", "Date", "Datum") + "</th><th>" + L("Quoi", "What", "Wat") + "</th><th>" + L("Détail", "Details", "Details") +
      "</th><th>" + L("Moyen", "Method", "Betaalwijze") + '</th><th class="ad-num">' + L("Montant", "Amount", "Bedrag") + "</th></tr></thead><tbody>" +
      paid.map(function (x) {
        var detail = x.type === "supplement" ? (x.count ? clPhotos(x.count) + " · " : "") + (x.slug ? '<a href="#/g/' + encodeURIComponent(x.slug) + '">' + esc(x.title) + "</a>" : esc(x.title || ""))
          : x.type === "print" ? (x.count ? L(x.count + " tirage" + (x.count > 1 ? "s" : ""), x.count + (x.count > 1 ? " prints" : " print"), x.count + (x.count > 1 ? " afdrukken" : " afdruk")) + " · " : "") + (x.slug ? '<a href="#/g/' + encodeURIComponent(x.slug) + '">' + esc(x.title) + "</a>" : esc(x.title || "")) +
            (x.orderStatus ? ' <span class="ad-hint">· ' + esc(CL_ORDER_STATUS[x.orderStatus] ? L(CL_ORDER_STATUS[x.orderStatus][0], CL_ORDER_STATUS[x.orderStatus][1], CL_ORDER_STATUS[x.orderStatus][2]) : x.orderStatus) + "</span>" : "") +
            (x.trackingUrl ? ' <a class="ad-hint" href="' + esc(x.trackingUrl) + '" target="_blank" rel="noopener">' + L("suivi", "tracking", "volgen") + "</a>" : "")
          : x.type === "gift" ? esc(x.title || "") + (x.toName ? ' <span class="ad-hint">' + L("· pour ", "· for ", "· voor ") + esc(x.toName) + "</span>" : "")
          : esc(x.title || "") + (x.number ? ' <span class="ad-hint">' + L("n° ", "no. ", "nr. ") + esc(x.number) + "</span>" : "");
        return "<tr><td>" + esc(clShort(x.at)) + "</td><td>" + esc(label[x.type] || "") + "</td><td>" + detail + "</td><td>" + esc(clMethod(x.method) || "—") + "</td>" +
          '<td class="ad-num">' + esc(formatEuros(x.amountCents)) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  function clLeftHtml(data) {
    var tab = clientsState.detailTab;
    var count = { sessions: data.sessions.length, billing: data.billing.length, paid: data.paid.length, history: data.history.length };
    var bar = '<div class="ad-seg ad-cl-tabs" role="tablist" aria-label="' + esc(L("Sections de la fiche", "Record sections", "Onderdelen van de fiche")) + '">' + CL_TABS.map(function (t) {
      return '<button type="button" class="ad-seg-btn" role="tab" data-cl-tab="' + t[0] + '" aria-selected="' + (tab === t[0]) + '" aria-pressed="' + (tab === t[0]) + '">' +
        esc(clText(t)) + (count[t[0]] ? ' <span class="ad-cl-tab-count">' + count[t[0]] + "</span>" : "") + "</button>";
    }).join("") + "</div>";
    var head = function (fr, en, nl) { return '<div class="ad-section-header"><h3>' + L(fr, en, nl) + "</h3>"; };
    var body;
    if (tab === "sessions") body = "<section>" + head("Séances", "Sessions", "Shoots") + "</div>" + clSessionsHtml(data.sessions) + "</section>";
    else if (tab === "billing") body = clDueHtml(data.due) + "<section>" + head("Factures", "Invoices", "Facturen") + "</div>" + clBillingHtml(data.billing) + "</section>";
    else if (tab === "paid") body = "<section>" + head("Règlements", "Payments", "Betalingen") + '<span class="ad-cl-due-total ad-cl-paid-total">' + esc(formatEuros(data.totals.paidCents)) + "</span></div>" + clPaidHtml(data.paid, data.totals) + "</section>";
    else if (tab === "history") body = "<section>" + head("Historique", "History", "Geschiedenis") + "</div>" + clHistoryHtml(data.history) + "</section>";
    else {
      body = clDueHtml(data.due) +
        "<section>" + head("Dernières séances", "Latest sessions", "Laatste shoots") + "</div>" + clSessionsHtml(data.sessions, 3) + "</section>" +
        (data.client.noEmail ? "" : "<section>" + head("Dates à retenir", "Dates to remember", "Datums om te onthouden") + "</div>" + clDatesHtml(data.dates, data.client) + "</section>");
    }
    return bar + '<div class="ad-cl-tabbody" role="tabpanel">' + body + "</div>";
  }

  // Accord pour recevoir les offres du studio (campagnes), désinscription.
  function clConsentHtml(c) {
    var state = c.unsubscribed ? '<span class="ad-badge ad-badge-expired">' + L("Désinscrit", "Unsubscribed", "Uitgeschreven") + "</span> " + L("Ne reçoit plus vos offres ni vos relances de fidélité.", "No longer receives your offers or loyalty follow-ups.", "Ontvangt je aanbiedingen en getrouwheidsberichten niet meer.")
      : c.consent ? '<span class="ad-badge ad-badge-validated">' + L("Accord", "Consent", "Toestemming") + "</span> " + L("Reçoit vos campagnes.", "Receives your campaigns.", "Ontvangt je campagnes.")
      : '<span class="ad-badge">' + L("Pas d'accord", "No consent", "Geen toestemming") + "</span> " + (c.sessions ? L("Peut recevoir vos relances de fidélité et, si vous le choisissez, les campagnes aux clients.",
        "Can receive your loyalty follow-ups and, if you choose, your campaigns to clients.", "Kan je getrouwheidsberichten ontvangen en, als je dat kiest, je campagnes voor klanten.")
        : L("Ne reçoit pas vos campagnes.", "Doesn't receive your campaigns.", "Ontvangt je campagnes niet."));
    var action = c.unsubscribed ? '<button type="button" class="ad-btn ad-btn-small" data-cl-consent="resub">' + L("Réinscrire", "Resubscribe", "Opnieuw inschrijven") + "</button>"
      : c.consent ? '<button type="button" class="ad-btn ad-btn-small" data-cl-consent="withdraw">' + L("Retirer l'accord", "Withdraw consent", "Toestemming intrekken") + "</button>"
      : '<button type="button" class="ad-btn ad-btn-small" data-cl-consent="consent">' + L("Noter son accord", "Record consent", "Toestemming noteren") + "</button>";
    return '<section class="ad-cl-consent"><div class="ad-section-header"><h3>' + L("Offres du studio", "Studio offers", "Aanbiedingen van de studio") + '</h3></div><p class="ad-cl-consent-state">' + state + "</p>" + action + "</section>";
  }

  // Fiche sans e-mail : galeries ou factures créées avec un nom seul.
  function clAttachHtml(c) {
    return '<section class="ad-cl-attach"><div class="ad-section-header"><h3>' + L("Son adresse e-mail", "Their email address", "Het e-mailadres") + "</h3></div>" +
      '<p class="ad-hint">' + L("Cette fiche réunit ce qui a été créé au nom de « " + esc(c.name) + " » sans adresse e-mail. Ajoutez-la : ses galeries et ses factures la reçoivent, et vous retrouvez notes, tags, dates à retenir et relances.",
        "This record gathers what was created under the name “" + esc(c.name) + "” without an email address. Add it: the galleries and invoices receive it, and you get notes, tags, dates to remember and follow-ups.",
        "Deze fiche bundelt wat op naam van ‘" + esc(c.name) + "’ is aangemaakt zonder e-mailadres. Voeg het toe: de galerijen en facturen krijgen het, en je krijgt er notities, tags, datums om te onthouden en opvolging bij.") + "</p>" +
      '<form id="ad-cl-attach" novalidate><label class="ad-field"><span>' + L("E-mail", "Email", "E-mail") + '</span><input type="email" name="email" maxlength="200" required autocomplete="off" placeholder="' + esc(L("client@exemple.be", "client@example.com", "klant@voorbeeld.be")) + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary">' + L("Rattacher", "Link", "Koppelen") + "</button></form></section>";
  }

  function paintClientDetail(data) {
    var c = data.client;
    var key = c.key || c.email;
    if (clientsState.detailKey !== key) { clientsState.detailKey = key; clientsState.detailTab = "overview"; }
    var t = data.totals;
    el.view.innerHTML =
      '<button type="button" class="ad-back" id="ad-cl-back">&larr; ' + L("Tous les clients", "All clients", "Alle klanten") + "</button>" +
      '<header class="ad-cl-head">' + clAvatar(c.name, true) +
      '<div class="ad-cl-head-main"><h2>' + esc(c.name) + "</h2>" + (c.prospect ? '<span class="ad-badge ad-badge-soon ad-cl-prospect">' + L("Prospect", "Prospect", "Prospect") + "</span>" : "") +
      (c.noEmail
        ? '<p class="ad-cl-contact"><span class="ad-hint">' + L("Sans adresse e-mail", "No email address", "Zonder e-mailadres") + "</span></p>"
        : '<p class="ad-cl-contact"><span>' + esc(c.email) + '</span><button type="button" class="ad-link-btn" id="ad-cl-copy">' + L("Copier", "Copy", "Kopiëren") + "</button>" +
          (c.phone ? '<span aria-hidden="true">·</span><a href="tel:' + esc(c.phone.replace(/\s/g, "")) + '">' + esc(c.phone) + "</a>" : "") + "</p>") + "</div>" +
      '<div class="ad-cl-head-actions">' +
      (c.noEmail ? "" : '<button type="button" class="ad-btn" id="ad-cl-write">' + L("Écrire", "Write", "Schrijven") + "</button>") +
      '<button type="button" class="ad-btn" id="ad-cl-gallery">' + L("Nouvelle galerie", "New gallery", "Nieuwe galerij") + "</button>" +
      '<button type="button" class="ad-btn" id="ad-cl-invoice">' + L("Nouvelle facture", "New invoice", "Nieuwe factuur") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-cl-quote">' + L("Nouveau devis", "New quote", "Nieuwe offerte") + "</button></div></header>" +
      '<div class="ad-stats">' +
      salesStatHtml(L("Client depuis", "Client since", "Klant sinds"), c.firstAt ? new Date(c.firstAt * 1000).toLocaleDateString(locale(), { month: "long", year: "numeric" }) : "—", c.firstAt ? clAgo(c.firstAt) : "") +
      salesStatHtml(L("Séances", "Sessions", "Shoots"), String(c.sessions), c.upcomingSessionAt ? L("Prochaine ", "Next one ", "Volgende ") + clAgo(c.upcomingSessionAt) : (c.lastSessionAt ? L("Dernière ", "Last one ", "Laatste ") + clAgo(c.lastSessionAt) : "")) +
      salesStatHtml(L("Encaissé", "Received", "Ontvangen"), c.paidCents ? formatEuros(c.paidCents) : "—", t.averageCents ? L(formatEuros(t.averageCents) + " en moyenne par séance", formatEuros(t.averageCents) + " on average per session", "gemiddeld " + formatEuros(t.averageCents) + " per shoot")
        : L("Suppléments, tirages, acomptes, factures et bons", "Extras, prints, deposits, invoices and vouchers", "Extra foto's, afdrukken, voorschotten, facturen en bonnen")) +
      salesStatHtml(L("Reste à régler", "Still to pay", "Nog te betalen"), t.dueCents ? formatEuros(t.dueCents) : "—", t.dueCents ? L(data.due.length + " élément" + (data.due.length > 1 ? "s" : "") + " · onglet Factures",
        data.due.length + (data.due.length > 1 ? " items" : " item") + " · Invoices tab", data.due.length + " item" + (data.due.length > 1 ? "s" : "") + " · tabblad Facturen") : L("Tout est réglé", "All paid", "Alles is betaald")) +
      "</div>" +
      (t.byName ? '<p class="ad-hint ad-cl-byname">' + L(t.byName + " élément" + (t.byName > 1 ? "s" : "") + " créé" + (t.byName > 1 ? "s" : "") + " sans e-mail, rattaché" + (t.byName > 1 ? "s" : "") + " à ce client par son nom. Ce n'est pas lui ? Ajoutez la bonne adresse sur la galerie ou la facture.",
        t.byName + (t.byName > 1 ? " items" : " item") + " created without an email, linked to this client by name. Not the right person? Add the correct address on the gallery or the invoice.",
        t.byName + " item" + (t.byName > 1 ? "s" : "") + " aangemaakt zonder e-mail, via de naam aan deze klant gekoppeld. Niet de juiste persoon? Vul het juiste adres in bij de galerij of de factuur.") + "</p>" : "") +
      '<div class="ad-cl-grid">' +
      '<div class="ad-cl-col" id="ad-cl-left">' + clLeftHtml(data) + "</div>" +
      '<div class="ad-cl-col">' +
      (c.noEmail ? clAttachHtml(c) :
      clConsentHtml(c) +
      '<section><div class="ad-section-header"><h3>' + L("Tags", "Tags", "Tags") + "</h3></div>" +
      '<div class="ad-cl-tags ad-cl-tags-edit" id="ad-cl-tags">' + (c.tags || []).map(function (t) {
        return '<span class="ad-cl-tag">' + esc(t) + '<button type="button" data-cl-untag="' + esc(t) + '" aria-label="' + esc(L("Retirer le tag ", "Remove the tag ", "Tag verwijderen: ") + t) + '">×</button></span>';
      }).join("") + "</div>" +
      '<form id="ad-cl-tag-form" class="ad-cl-tag-form" novalidate><input name="tag" maxlength="30" placeholder="' + esc(L("ex. mariage, fidèle, salon 2027", "e.g. wedding, loyal, fair 2027", "bv. huwelijk, trouw, beurs 2027")) + '" list="ad-cl-tag-list" aria-label="' + esc(L("Nouveau tag", "New tag", "Nieuwe tag")) + '" />' +
      '<datalist id="ad-cl-tag-list">' + ((clientsState.data && clientsState.data.tags) || []).map(function (t) { return '<option value="' + esc(t.tag) + '"></option>'; }).join("") + "</datalist>" +
      '<button type="submit" class="ad-btn ad-btn-small">' + L("Ajouter", "Add", "Toevoegen") + "</button></form>" +
      '<p class="ad-hint">' + L("Pour retrouver vos clients par type de séance, origine, salon… Filtrez la liste par tag.", "To find your clients by session type, origin, fair… Filter the list by tag.", "Om je klanten terug te vinden per soort shoot, herkomst, beurs… Filter de lijst op tag.") + "</p></section>" +
      '<section><div class="ad-section-header"><h3>' + L("Notes", "Notes", "Notities") + '</h3><span class="ad-cl-saved" id="ad-cl-saved" aria-live="polite"></span></div>' +
      '<textarea class="ad-cl-notes" id="ad-cl-notes" rows="9" maxlength="10000" placeholder="' + esc(L("Prénoms et âges des enfants, préférences, allergies, le chien qui s'appelle Pixel…", "Children's names and ages, preferences, allergies, the dog called Pixel…", "Namen en leeftijden van de kinderen, voorkeuren, allergieën, de hond die Pixel heet…")) + '">' + esc(c.notes || "") + "</textarea>" +
      '<p class="ad-hint">' + L("Enregistrées automatiquement, visibles par vous seul.", "Saved automatically, visible only to you.", "Automatisch opgeslagen, alleen zichtbaar voor jou.") + "</p></section>" +
      '<section><div class="ad-section-header"><h3>' + L("Coordonnées", "Contact details", "Contactgegevens") + '</h3></div><form id="ad-cl-info" novalidate>' +
      '<label class="ad-field"><span>' + L("Nom", "Name", "Naam") + '</span><input name="name" maxlength="120" value="' + esc(c.name) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Téléphone", "Phone", "Telefoon") + '</span><input type="tel" name="phone" maxlength="30" value="' + esc(c.phone || "") + '" /></label>' +
      '<button type="submit" class="ad-btn">' + L("Enregistrer", "Save", "Opslaan") + "</button></form>" +
      (c.recordId ? '<details class="ad-danger-zone"><summary>' + L("Effacer mes notes sur ce client", "Erase my notes on this client", "Mijn notities over deze klant wissen") + '</summary><p class="ad-hint">' +
        L("Retire le téléphone, les notes et les dates à retenir. Ses galeries, réservations et contrats restent.", "Removes the phone number, notes and dates to remember. Their galleries, bookings and contracts stay.", "Verwijdert het telefoonnummer, de notities en de datums om te onthouden. De galerijen, boekingen en contracten blijven.") + "</p>" +
        '<button type="button" class="ad-btn ad-btn-danger ad-btn-small" id="ad-cl-erase">' + L("Effacer", "Erase", "Wissen") + "</button></details>" : "") +
      "</section>") + "</div></div>";
    bindClientDetail(data);
  }

  function bindClientDetail(data) {
    var c = data.client;
    var refresh = function (fresh) { paintClientDetail(fresh); };
    var byId = function (id) { return document.getElementById(id); };
    byId("ad-cl-back").addEventListener("click", function () { renderClients(); });
    if (byId("ad-cl-copy")) byId("ad-cl-copy").addEventListener("click", function () {
      navigator.clipboard.writeText(c.email).then(function () { toast(L("Adresse copiée.", "Address copied.", "Adres gekopieerd.")); }).catch(function () { toast(L("Impossible de copier l'adresse.", "Couldn't copy the address.", "Het adres kopiëren lukt niet."), true); });
    });
    // Onglets de la fiche (et « Voir les N séances »).
    el.view.querySelectorAll("[data-cl-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        clientsState.detailTab = btn.getAttribute("data-cl-tab");
        paintClientDetail(data);
        var tabs = el.view.querySelector(".ad-cl-tabs");
        var active = tabs && tabs.querySelector('[aria-selected="true"]');
        if (active) active.focus();
      });
    });
    if (byId("ad-cl-write")) byId("ad-cl-write").addEventListener("click", function () {
      openDirectMail(c.email, c.name, { subject: "", body: L("Bonjour ", "Hello ", "Hallo ") + (c.name || "").split(" ")[0] + ",\n\n" });
    });
    el.view.querySelectorAll("[data-cl-consent]").forEach(function (b) {
      b.addEventListener("click", function () {
        var action = b.getAttribute("data-cl-consent");
        var go = async function () {
          try {
            var payload = action === "consent" ? { consent: true } : action === "withdraw" ? { consent: false } : { unsubscribed: false };
            payload.email = c.email;
            await api("POST", "/mailing/contacts", payload);
            mailingState.contacts = null;
            refresh(await api("GET", "/clients/detail?email=" + encodeURIComponent(c.email)));
            toast(action === "consent" ? L("Accord noté.", "Consent recorded.", "Toestemming genoteerd.") : action === "withdraw" ? L("Accord retiré.", "Consent withdrawn.", "Toestemming ingetrokken.") : L("Client réinscrit.", "Client resubscribed.", "Klant opnieuw ingeschreven."));
          } catch (err) { toast(err.message, true); }
        };
        if (action === "resub") confirmAction(L("Réinscrire " + c.name + " ? Faites-le seulement si cette personne vous l'a demandé.", "Resubscribe " + c.name + "? Only do this if they asked you to.", c.name + " opnieuw inschrijven? Doe dit alleen als deze persoon erom gevraagd heeft."), go);
        else go();
      });
    });
    // Fiche sans e-mail : rattacher une adresse.
    if (byId("ad-cl-attach")) byId("ad-cl-attach").addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = e.currentTarget.elements.email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast(L("Adresse e-mail invalide.", "Invalid email address.", "Ongeldig e-mailadres."), true); return; }
      try {
        var fresh = await api("POST", "/clients/attach", { key: c.key, email: email });
        clientsState.data = null;
        history.replaceState(null, "", clHref(email));
        refresh(fresh);
        toast(L("Adresse ajoutée : la fiche de " + fresh.client.name + " est complète.", "Address added: " + fresh.client.name + "'s record is complete.", "Adres toegevoegd: de fiche van " + fresh.client.name + " is volledig."));
      } catch (err) { toast(err.message, true); }
    });
    document.getElementById("ad-cl-quote").addEventListener("click", function () {
      contractsState.editing = "new";
      contractsState.prefill = { clientName: c.name, clientEmail: c.email };
      renderContracts();
    });
    document.getElementById("ad-cl-invoice").addEventListener("click", function () {
      ciState.prefill = { clientName: c.name, clientEmail: c.email, lines: [], schedule: [] };
      renderBilling();
    });
    var saveTags = async function (tags, message) {
      try {
        refresh(await api("POST", "/clients", { email: c.email, tags: tags }));
        if (clientsState.data) clientsState.data = null; // la liste relira les tags
        toast(message);
      } catch (err) { toast(err.message, true); }
    };
    if (byId("ad-cl-tag-form")) byId("ad-cl-tag-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var input = e.currentTarget.elements.tag;
      var tag = input.value.trim().replace(/^#/, "");
      if (!tag) return;
      saveTags((c.tags || []).concat([tag]), L("Tag « " + tag + " » ajouté.", "Tag “" + tag + "” added.", "Tag ‘" + tag + "’ toegevoegd."));
    });
    el.view.querySelectorAll("[data-cl-untag]").forEach(function (b) {
      b.addEventListener("click", function () {
        var tag = b.getAttribute("data-cl-untag");
        saveTags((c.tags || []).filter(function (t) { return t !== tag; }), L("Tag retiré.", "Tag removed.", "Tag verwijderd."));
      });
    });
    document.getElementById("ad-cl-gallery").addEventListener("click", function () {
      openCreateModal();
      var form = document.getElementById("ad-create-form");
      if (form.elements.clientName) form.elements.clientName.value = c.name;
      if (form.elements.clientEmail) form.elements.clientEmail.value = c.email;
      if (form.elements.title) form.elements.title.focus();
    });

    // Notes : enregistrement automatique, une seconde après la dernière frappe.
    var notes = byId("ad-cl-notes");
    var saved = byId("ad-cl-saved");
    var timer = null;
    var lastSaved = notes ? notes.value : "";
    var saveNotes = async function () {
      clearTimeout(timer);
      if (notes.value === lastSaved) return;
      var value = notes.value;
      saved.textContent = L("Enregistrement…", "Saving…", "Opslaan…");
      saved.className = "ad-cl-saved";
      try {
        await api("POST", "/clients", { email: c.email, notes: value });
        lastSaved = value;
        saved.textContent = L("Enregistré à ", "Saved at ", "Opgeslagen om ") + new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
        saved.className = "ad-cl-saved ad-cl-saved-ok";
      } catch (err) {
        saved.textContent = L("Non enregistré : ", "Not saved: ", "Niet opgeslagen: ") + err.message;
        saved.className = "ad-cl-saved ad-cl-saved-error";
      }
    };
    if (notes) {
      notes.addEventListener("input", function () { clearTimeout(timer); saved.textContent = ""; timer = setTimeout(saveNotes, 1000); });
      notes.addEventListener("blur", saveNotes);
    }

    if (byId("ad-cl-info")) byId("ad-cl-info").addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = e.currentTarget.elements;
      try {
        refresh(await api("POST", "/clients", { email: c.email, name: f.name.value, phone: f.phone.value }));
        toast(L("Coordonnées enregistrées.", "Contact details saved.", "Contactgegevens opgeslagen."));
      } catch (err) {
        toast(err.message, true);
      }
    });

    var dateForm = byId("ad-cl-date-form");
    if (dateForm) clBindDateForm(dateForm, c, refresh);
    el.view.querySelectorAll("[data-cld]").forEach(function (row) {
      clBindDateRow(row, row.getAttribute("data-cld"), refresh, L("Date retirée.", "Date removed.", "Datum verwijderd."));
    });
    var erase = byId("ad-cl-erase");
    if (erase) {
      erase.addEventListener("click", function () {
        confirmAction(L("Effacer le téléphone, les notes et les dates à retenir de " + c.name + " ?", "Erase " + c.name + "'s phone number, notes and dates to remember?", "Telefoonnummer, notities en datums om te onthouden van " + c.name + " wissen?"), async function () {
          try {
            await api("DELETE", "/clients?email=" + encodeURIComponent(c.email));
            toast(L("Notes effacées.", "Notes erased.", "Notities gewist."));
            renderClientDetail(c.email, true);
          } catch (err) { toast(err.message, true); }
        });
      });
    }
  }

  // Formulaire « Dates à retenir » de la fiche.
  function clBindDateForm(dateForm, c, refresh) {
    var sessionIso = c.lastSessionAt ? clIsoOf(c.lastSessionAt) : clToday();
    var setKind = function (kind) {
      document.getElementById("ad-cl-date-fields").innerHTML = clDateFieldsHtml(kind, sessionIso);
      dateForm.elements.lead.value = String(CL_LEAD_DEFAULT[kind]);
      clUpdateDateForm(dateForm);
    };
    setKind(dateForm.elements.kind.value);
    dateForm.elements.kind.addEventListener("change", function () { setKind(dateForm.elements.kind.value); });
    dateForm.addEventListener("input", function (e) { if (e.target.name !== "kind") clUpdateDateForm(dateForm); });
    dateForm.addEventListener("change", function (e) {
      if (e.target.name === "kind") return;
      // Date de naissance connue : le champ se vide ; âge à la séance : il
      // reprend la date de la dernière séance.
      if (e.target.name === "ageMonths") {
        var wasBirth = dateForm.dataset.birth === "1";
        var isBirth = e.target.value === "birth";
        if (isBirth !== wasBirth) dateForm.elements.date.value = isBirth ? "" : sessionIso;
        dateForm.dataset.birth = isBirth ? "1" : "";
      }
      clUpdateDateForm(dateForm);
    });
    dateForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var info = clReadDateForm(dateForm);
      if (!info.label) { toast(info.kind === "baby" || info.kind === "birthday" ? L("Indiquez le prénom.", "Enter the first name.", "Vul de voornaam in.") : L("Donnez un nom à cette date.", "Give this date a name.", "Geef deze datum een naam."), true); dateForm.elements.label.focus(); return; }
      if (!info.date) { toast(L("Indiquez la date.", "Enter the date.", "Vul de datum in."), true); dateForm.elements.date.focus(); return; }
      var body = { email: c.email, kind: info.kind, label: info.label, date: info.kind === "baby" && info.ageMonths !== "" ? "" : info.date, lead: info.lead };
      if (info.kind === "baby") {
        body.plan = info.plan;
        if (info.ageMonths !== "") { body.ageMonths = info.ageMonths; body.sessionDate = info.sessionDate; }
      }
      try {
        refresh(await api("POST", "/clients/dates", body));
        toast(L("C'est noté : rappel ", "Noted: reminder ", "Genoteerd: herinnering ") + dateForm.elements.lead.options[dateForm.elements.lead.selectedIndex].text + ".");
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  /* ---------- Planning : séances, rappels et tâches au même endroit ---------- */
  // Agenda (séances réservées, dates à retenir des clients, temps forts du
  // studio, rendez-vous perso) et « À faire » (sélections à retoucher,
  // galeries à créer, clients à recontacter, tâches perso). Tout est
  // recalculé par le Worker à chaque affichage (worker/src/planning.js).

  var planningState = { data: null, filter: "all", adding: false };

  var PL_SEASONS_EN = { noel: "Christmas", valentin: "Valentine's Day", paques: "Easter", meres: "Mother's Day", peres: "Father's Day", rentree: "Back-to-school", halloween: "Halloween" };

  // Titre d'une date à retenir. Le Worker le rédige en français ; en
  // anglais, on le recompose depuis ses éléments (type, prénom, âge).
  function plReminderTitle(ev) {
    if (LANG === "fr") return ev.title;
    var label = ev.label || "";
    if (LANG === "nl") {
      if (ev.kind === "season") return (ev.type === "season" ? "Shoots: " : "Shoot: ") + T(PL_SEASONS_EN[label] || label, label);
      if (ev.kind === "baby" && ev.months) return label + " wordt " + ev.months + " maanden";
      if (ev.kind === "birthday" || ev.kind === "baby") return ev.years ? label + " wordt " + ev.years : "Verjaardag van " + label;
      if (ev.kind === "wedding") return ev.years ? ev.years + " jaar getrouwd: " + label : "Huwelijksverjaardag: " + label;
      return label;
    }
    if (ev.kind === "season") return (PL_SEASONS_EN[label] || label) + (ev.type === "season" ? " sessions" : " session");
    if (ev.kind === "baby" && ev.months) return label + " turns " + ev.months + " months";
    if (ev.kind === "birthday" || ev.kind === "baby") return ev.years ? label + " turns " + ev.years : label + "'s birthday";
    if (ev.kind === "wedding") return ev.years ? ev.years + (ev.years === 1 ? " year" : " years") + " married: " + label : "Wedding anniversary: " + label;
    return label;
  }

  function plParseDay(day) {
    var p = String(day || "").split("-").map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function plDayDiff(day, today) {
    return Math.round((plParseDay(day) - plParseDay(today)) / 86400000);
  }
  function plDayLabel(day, today) {
    var diff = plDayDiff(day, today);
    if (diff === 0) return L("Aujourd'hui", "Today");
    if (diff === 1) return L("Demain", "Tomorrow");
    var d = plParseDay(day);
    var opts = { weekday: "long", day: "numeric", month: "long" };
    if (d.getFullYear() !== plParseDay(today).getFullYear()) opts.year = "numeric";
    var text = d.toLocaleDateString(locale(), opts);
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  function plShortDay(day) {
    return plParseDay(day).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  }
  function plTime(ts) {
    return new Date(ts * 1000).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  }
  function plIn(days) {
    if (days <= 0) return "";
    return L("dans " + days + " j", "in " + days + " d",
        "nog " + days + " d");
  }

  var PL_TYPES = {
    booking: { cls: "ad-pl-booking", fr: "Séance", en: "Session" },
    reminder: { cls: "ad-pl-reminder", fr: "Rappel client", en: "Client date" },
    season: { cls: "ad-pl-season", fr: "Temps fort", en: "Studio date" },
    item: { cls: "ad-pl-item", fr: "Rendez-vous", en: "Appointment" },
    contract: { cls: "ad-pl-booking", fr: "Séance sous contrat", en: "Contracted session" },
  };
  var PL_FILTERS = [
    ["all", "Tout", "All"],
    ["booking", "Séances", "Sessions"],
    ["reminder", "Rappels", "Reminders"],
    ["item", "Mes rendez-vous", "My appointments"],
  ];

  function plEventHtml(ev, today) {
    var type = PL_TYPES[ev.type] || PL_TYPES.item;
    var when = ev.startsAt ? plTime(ev.startsAt) : ev.time ? ev.time : L("Journée", "All day");
    var title = ev.type === "reminder" || ev.type === "season" ? plReminderTitle(ev) : ev.title;
    var meta = [];
    var actions = "";
    if (ev.type === "booking") {
      if (ev.clientName || ev.clientEmail) meta.push(clLink(ev.clientName, ev.clientEmail));
      if (ev.durationMin) meta.push(ev.durationMin + " min");
      if (ev.tier) meta.push(esc(ev.tier));
      if (ev.location) meta.push(esc(ev.location));
      if (ev.depositCents) meta.push(ev.depositPaid
        ? '<span class="ad-pl-ok">' + L("Acompte réglé", "Deposit paid") + " · " + formatEuros(ev.depositCents) + "</span>"
        : L("Acompte en attente", "Deposit pending"));
      if (ev.clientPhone) actions += '<a class="ad-btn ad-btn-sm" href="tel:' + esc(ev.clientPhone.replace(/\s+/g, "")) + '">' + L("Appeler", "Call") + "</a>";
      if (ev.clientEmail) actions += '<a class="ad-btn ad-btn-sm" href="' + clHref(ev.clientEmail) + '">' + L("Fiche client", "Client record") + "</a>";
    } else if (ev.type === "contract") {
      if (ev.clientName || ev.clientEmail) meta.push(clLink(ev.clientName, ev.clientEmail));
      meta.push('<span class="ad-nowrap">' + L("Contrat n° ", "Contract no. ") + esc(ev.number) + "</span>");
      meta.push(ev.signed
        ? '<span class="ad-pl-ok">' + L("Signé", "Signed") + (ev.depositCents ? (ev.depositPaid ? L(" · acompte réglé", " · deposit paid") : L(" · acompte en attente", " · deposit pending")) : "") + "</span>"
        : '<span class="ad-pl-due">' + L("Devis envoyé, pas encore signé", "Quote sent, not signed yet") + "</span>");
      actions += '<a class="ad-btn ad-btn-sm" href="#/contrats">' + L("Voir le contrat", "View the contract") + "</a>";
      if (ev.clientEmail) actions += '<a class="ad-btn ad-btn-sm" href="' + clHref(ev.clientEmail) + '">' + L("Fiche client", "Client record") + "</a>";
    } else if (ev.type === "reminder") {
      meta.push(clLink(ev.clientName, ev.clientEmail));
      meta.push(ev.remindOn <= today ? '<span class="ad-pl-due">' + L("Moment de lui écrire", "Time to get in touch") + "</span>"
        : L("Rappel le ", "Reminder on ") + plShortDay(ev.remindOn));
      if (ev.mailto) actions += '<a class="ad-btn ad-btn-sm" href="' + esc(ev.mailto) + '">' + L("Écrire", "Write") + "</a>";
    } else if (ev.type === "season") {
      meta.push(L("À proposer à tous vos clients", "To offer to all your clients"));
      actions += '<a class="ad-btn ad-btn-sm" href="#/clients">' + L("Préparer l'envoi", "Prepare the email") + "</a>";
    } else {
      if (ev.clientEmail) meta.push(clLink(ev.clientName, ev.clientEmail));
      if (ev.note) meta.push(esc(ev.note));
      actions += '<button type="button" class="ad-link-btn ad-pl-delete" data-pl-delete="' + esc(ev.id.slice(4)) + '">' + L("Supprimer", "Delete") + "</button>";
    }
    var href = ev.type === "reminder" && ev.clientEmail ? clHref(ev.clientEmail) : "";
    return (
      '<li class="ad-pl-event ' + type.cls + '"' + (href ? ' data-pl-href="' + esc(href) + '"' : "") + ">" +
      '<span class="ad-pl-when">' + esc(when) + "</span>" +
      '<div class="ad-pl-body">' +
      '<p class="ad-pl-title"><span class="ad-pl-type">' + L(type.fr, type.en) + "</span>" +
      (href ? '<a href="' + esc(href) + '">' + esc(title) + "</a>" : esc(title)) + "</p>" +
      (meta.length ? '<p class="ad-pl-meta">' + meta.join(" · ") + "</p>" : "") +
      "</div>" +
      (actions ? '<div class="ad-pl-actions">' + actions + "</div>" : "") +
      "</li>"
    );
  }

  function plAgendaHtml(data) {
    var events = data.events.filter(function (ev) {
      var f = planningState.filter;
      return f === "all" || ev.type === f || (f === "reminder" && ev.type === "season") || (f === "booking" && ev.type === "contract");
    });
    var counts = { all: data.events.length, booking: 0, reminder: 0, item: 0 };
    var group = { season: "reminder", contract: "booking" };
    data.events.forEach(function (ev) { var k = group[ev.type] || ev.type; counts[k] = (counts[k] || 0) + 1; });
    var chips = '<div class="ad-pl-filters" role="group" aria-label="' + L("Filtrer l'agenda", "Filter the agenda") + '">' +
      PL_FILTERS.map(function (f) {
        return '<button type="button" class="ad-pl-chip" data-pl-filter="' + f[0] + '" aria-pressed="' + (planningState.filter === f[0]) + '">' +
          L(f[1], f[2]) + ' <span class="ad-pl-chip-n">' + (counts[f[0]] || 0) + "</span></button>";
      }).join("") + "</div>";
    if (!events.length) {
      return chips + '<div class="ad-pl-empty"><p><strong>' + (data.events.length ? L("Rien dans cette catégorie.", "Nothing in this category.") : L("Rien de prévu pour l'instant.", "Nothing planned yet.")) + "</strong></p>" +
        "<p>" + L("Les séances réservées sur votre mini-site, les dates de vos clients (anniversaires, étapes de bébé) et vos rendez-vous s'afficheront ici, sur les quatre prochains mois.",
          "Sessions booked on your mini-site, your clients' dates (birthdays, baby milestones) and your appointments will show here, over the next four months.") + "</p>" +
        '<p class="ad-pl-empty-links"><a href="#/clients">' + L("Ajouter une date à une fiche client", "Add a date to a client record") + '</a> · <a href="#/reservations">' + L("Ouvrir des créneaux", "Open booking slots") + "</a></p></div>";
    }
    var html = chips;
    var current = "";
    events.forEach(function (ev) {
      if (ev.date !== current) {
        if (current) html += "</ol></div>";
        current = ev.date;
        var diff = plDayDiff(ev.date, data.today);
        html += '<div class="ad-pl-day' + (diff === 0 ? " ad-pl-today" : "") + '"><h4><span>' + esc(plDayLabel(ev.date, data.today)) + "</span>" +
          (diff > 1 ? '<span class="ad-pl-in">' + plIn(diff) + "</span>" : "") + '</h4><ol class="ad-pl-events">';
      }
      html += plEventHtml(ev, data.today);
    });
    return html + "</ol></div>";
  }

  function plTaskHtml(t, today) {
    var title, meta = [], actions = "";
    if (t.type === "selection") {
      title = L("Sélection reçue : à retoucher", "Selection received: to retouch");
      meta.push("<strong>" + esc(t.title) + "</strong>");
      meta.push((t.selectedCount
        ? L(t.selectedCount + " photo" + (t.selectedCount > 1 ? "s" : "") + " choisie" + (t.selectedCount > 1 ? "s" : ""), t.selectedCount + " photo" + (t.selectedCount > 1 ? "s" : "") + " chosen",
        t.selectedCount + (t.selectedCount > 1 ? " foto's" : " foto") + " gekozen") +
          (t.clientName ? L(" par ", " by ") + clLink(t.clientName, t.clientEmail) : "")
        : L("Validée", "Confirmed") + (t.clientName ? L(" par ", " by ") + clLink(t.clientName, t.clientEmail) : "")) + L(", le ", " on ") + plShortDay(t.since));
      actions = '<button type="button" class="ad-btn ad-btn-sm" data-pl-gallery="' + esc(t.slug) + '">' + L("Ouvrir la galerie", "Open the gallery") + "</button>";
    } else if (t.type === "gallery") {
      title = L("Séance passée : créer la galerie", "Past session: create the gallery");
      meta.push("<strong>" + esc(t.title) + "</strong>");
      meta.push((t.clientName ? clLink(t.clientName, t.clientEmail) + ", " : "") + L("le ", "on ") + plShortDay(t.since));
      actions = '<button type="button" class="ad-btn ad-btn-sm" data-pl-create="' + esc(t.key) + '">' + L("Nouvelle galerie", "New gallery") + "</button>";
    } else if (t.type === "contact") {
      title = L("Écrire à ", "Get in touch with ") + (t.clientName || t.clientEmail);
      meta.push(esc(plReminderTitle(t)) + L(" le ", " on ") + plShortDay(t.date));
      actions = (t.mailto ? '<a class="ad-btn ad-btn-sm" href="' + esc(t.mailto) + '">' + L("Écrire", "Write") + "</a>" : "") +
        '<a class="ad-btn ad-btn-sm" href="' + clHref(t.clientEmail) + '">' + L("Fiche client", "Client record") + "</a>";
    } else {
      title = t.title;
      if (t.date) {
        var late = !t.done && t.date < today;
        meta.push((late ? '<span class="ad-pl-late">' + L("En retard · ", "Overdue · ") : "<span>") + plShortDay(t.date) + (t.time ? " · " + esc(t.time) : "") + "</span>");
      }
      if (t.clientEmail) meta.push(clLink(t.clientName, t.clientEmail));
      if (t.note) meta.push(esc(t.note));
      actions = '<button type="button" class="ad-link-btn ad-pl-delete" data-pl-delete="' + esc(t.id) + '">' + L("Supprimer", "Delete") + "</button>";
    }
    var id = "pl-" + t.key.replace(/[^a-zA-Z0-9_-]/g, "-");
    return (
      '<li class="ad-pl-task' + (t.done ? " ad-pl-done" : "") + '">' +
      '<input type="checkbox" id="' + id + '" data-pl-check="' + esc(t.key) + '"' + (t.done ? " checked" : "") + ' aria-label="' + esc(L("Marquer comme fait : ", "Mark as done: ") + title) + '" />' +
      '<div class="ad-pl-body"><label for="' + id + '" class="ad-pl-title">' + esc(title) + "</label>" +
      (meta.length ? '<p class="ad-pl-meta">' + meta.join(" · ") + "</p>" : "") +
      (actions && !t.done ? '<div class="ad-pl-actions">' + actions + "</div>" : "") +
      "</div></li>"
    );
  }

  function plFormHtml(data) {
    return (
      '<form class="ad-pl-form" id="ad-pl-form"' + (planningState.adding ? "" : " hidden") + ">" +
      '<label class="ad-field"><span>' + L("Quoi", "What") + '</span><input name="title" required maxlength="160" placeholder="' +
      L("ex. Repérage au parc, commander les albums", "e.g. Scout the park, order the albums") + '" /></label>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>' + L("Date", "Date") + " <em>" + L("(facultatif)", "(optional)") + '</em></span><input type="date" name="date" /></label>' +
      '<label class="ad-field"><span>' + L("Heure", "Time") + " <em>" + L("(facultatif)", "(optional)") + '</em></span><input type="time" name="time" /></label>' +
      "</div>" +
      '<div data-cpick="pl"></div>' +
      '<label class="ad-field"><span>' + L("Client", "Client") + " <em>" + L("(facultatif)", "(optional)") + '</em></span><input name="clientEmail" type="email" list="ad-pl-clients" placeholder="' +
      L("adresse e-mail du client", "client's email address") + '" /></label>' +
      '<datalist id="ad-pl-clients">' + (data.clients || []).map(function (c) {
        return '<option value="' + esc(c.email) + '">' + esc(c.name || c.email) + "</option>";
      }).join("") + "</datalist>" +
      '<p class="ad-hint">' + L("Avec une date, elle s'affiche aussi dans l'agenda.", "With a date, it also shows in the agenda.") + "</p>" +
      '<div class="ad-pl-form-actions"><button type="submit" class="ad-btn ad-btn-primary">' + L("Ajouter", "Add") + '</button>' +
      '<button type="button" class="ad-link-btn" id="ad-pl-cancel">' + L("Annuler", "Cancel") + "</button></div>" +
      "</form>"
    );
  }

  function updatePlanningBadge(data) {
    var tab = document.getElementById("ad-tab-planning");
    if (!tab) return;
    var due = data && data.counts ? data.counts.todo : 0;
    var badge = tab.querySelector(".ad-tab-count");
    if (!due) { if (badge) badge.remove(); return; }
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "ad-tab-count";
      tab.appendChild(badge);
    }
    badge.textContent = String(due);
    badge.setAttribute("aria-label", L(due + " chose" + (due > 1 ? "s" : "") + " à faire", due + " thing" + (due > 1 ? "s" : "") + " to do",
        due + (due > 1 ? " taken" : " taak") + " te doen"));
  }

  function paintPlanning() {
    var data = planningState.data;
    var open = data.tasks.filter(function (t) { return !t.done; });
    var done = data.tasks.filter(function (t) { return t.done; });
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Planning", "Planning") + "</h2>" +
      '<p class="ad-hint">' + L("Vos séances, les dates de vos clients et ce qui reste à faire, au même endroit.", "Your sessions, your clients' dates and what's left to do, in one place.") + "</p></div>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="ad-pl-add">' + L("+ Ajouter une tâche ou un rendez-vous", "+ Add a task or appointment") + "</button>" +
      "</header>" +
      '<div class="ad-pl-layout">' +
      '<section class="ad-pl-todo" aria-labelledby="ad-pl-todo-h"><div class="ad-section-header"><h3 id="ad-pl-todo-h">' + L("À faire", "To do") +
      (open.length ? ' <span class="ad-pl-count">' + open.length + "</span>" : "") + "</h3></div>" +
      plFormHtml(data) +
      (open.length || done.length
        ? '<ul class="ad-pl-tasks">' + open.concat(done).map(function (t) { return plTaskHtml(t, data.today); }).join("") + "</ul>"
        : '<p class="ad-pl-clear">' + L("Rien à faire pour l'instant. Les sélections reçues, les galeries à créer après une séance et les clients à recontacter arriveront ici d'eux-mêmes.",
          "Nothing to do right now. Selections received, galleries to create after a session and clients to get back to will show up here on their own.") + "</p>") +
      "</section>" +
      '<section class="ad-pl-agenda" aria-labelledby="ad-pl-agenda-h"><div class="ad-section-header"><h3 id="ad-pl-agenda-h">' + L("Agenda", "Agenda") + "</h3></div>" +
      plAgendaHtml(data) +
      "</section>" +
      "</div>";
    wirePlanning();
  }

  async function reloadPlanning() {
    try {
      planningState.data = await api("GET", "/planning");
      updatePlanningBadge(planningState.data);
      var y = window.scrollY;
      paintPlanning();
      window.scrollTo(0, y);
    } catch (err) {
      toast(err.message, true);
    }
  }

  function wirePlanning() {
    var data = planningState.data;
    var form = document.getElementById("ad-pl-form");
    mountClientPicker(form.querySelector("[data-cpick]"), { form: form, fields: { email: "clientEmail" } });
    document.getElementById("ad-pl-add").addEventListener("click", function () {
      planningState.adding = true;
      form.hidden = false;
      form.elements.title.focus();
    });
    document.getElementById("ad-pl-cancel").addEventListener("click", function () {
      planningState.adding = false;
      form.reset();
      form.hidden = true;
    });
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await api("POST", "/planning/items", {
          title: form.elements.title.value, date: form.elements.date.value, time: form.elements.time.value,
          clientEmail: form.elements.clientEmail.value,
        });
        planningState.adding = false;
        toast(L("Ajouté au planning.", "Added to your planning."));
        reloadPlanning();
      } catch (err) {
        btn.disabled = false;
        toast(err.message, true);
      }
    });
    el.view.querySelectorAll("[data-pl-filter]").forEach(function (chip) {
      chip.addEventListener("click", function () {
        planningState.filter = chip.getAttribute("data-pl-filter");
        paintPlanning();
      });
    });
    el.view.querySelectorAll("[data-pl-check]").forEach(function (box) {
      box.addEventListener("change", async function () {
        var key = box.getAttribute("data-pl-check");
        box.disabled = true;
        try {
          if (key.indexOf("itm:") === 0) await api("POST", "/planning/items/" + encodeURIComponent(key.slice(4)), { done: box.checked });
          else await api("POST", "/planning/done", { key: key, done: box.checked });
          if (box.checked && key.indexOf("itm:") !== 0) toast(L("C'est fait.", "Done."));
          reloadPlanning();
        } catch (err) {
          box.disabled = false;
          box.checked = !box.checked;
          toast(err.message, true);
        }
      });
    });
    el.view.querySelectorAll("[data-pl-delete]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        confirmAction(L("Supprimer cette tâche du planning ?", "Delete this item from your planning?"), async function () {
          try {
            await api("DELETE", "/planning/items/" + encodeURIComponent(btn.getAttribute("data-pl-delete")));
            reloadPlanning();
          } catch (err) {
            toast(err.message, true);
          }
        });
      });
    });
    el.view.querySelectorAll("[data-pl-gallery]").forEach(function (btn) {
      btn.addEventListener("click", function () { renderDetail(btn.getAttribute("data-pl-gallery")); });
    });
    // Séance passée : la fenêtre de création s'ouvre déjà remplie.
    el.view.querySelectorAll("[data-pl-create]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var task = data.tasks.filter(function (t) { return t.key === btn.getAttribute("data-pl-create"); })[0];
        openCreateModal();
        if (!task) return;
        var f = document.getElementById("ad-create-form");
        f.title.value = task.title + (task.clientName ? " — " + task.clientName : "");
        f.clientName.value = task.clientName || "";
        f.clientEmail.value = task.clientEmail || "";
      });
    });
    // Un rappel client mène à sa fiche, sur toute la ligne.
    el.view.querySelectorAll("[data-pl-href]").forEach(function (row) {
      row.addEventListener("click", function (event) {
        if (event.target.closest("a, button")) return;
        location.hash = row.getAttribute("data-pl-href");
      });
    });
  }

  /* ---------- Bons cadeaux ---------- */

  var GIFT_STATUS = {
    valid: ["Valable", "ad-badge-validated"],
    redeemed: ["Utilisé", "ad-badge-comment"],
    expired: ["Périmé", "ad-badge-expired"],
    cancelled: ["Annulé", "ad-badge-expired"],
  };
  var giftState = { data: null, manualOpen: false };

  function giftWhatText(c) {
    var what = c.offerTitle || "Séance au choix";
    if (c.tierPhotos) what += " · " + c.tierPhotos + " photo" + (c.tierPhotos > 1 ? "s" : "");
    if (c.durationMin) what += " · " + durationText(c.durationMin);
    return what;
  }

  function giftRowHtml(c) {
    var status = GIFT_STATUS[c.status] || [c.status, ""];
    var actions = '<a class="ad-btn ad-btn-small ad-btn-ghost" href="/local/giftcards/' + encodeURIComponent(c.id) + '/pdf" download>PDF</a>' +
      '<a class="ad-btn ad-btn-small ad-btn-ghost" href="' + esc(c.pageUrl) + '" target="_blank" rel="noopener">Page</a>';
    if (c.status === "valid") actions += '<button type="button" class="ad-btn ad-btn-small" data-gift-redeem="' + esc(c.id) + '">Utilisé</button>';
    if (c.status === "redeemed") actions += '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-gift-undo="' + esc(c.id) + '">Pas encore utilisé</button>';
    if (c.status !== "cancelled") actions += '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-invoice-from="gift" data-invoice-id="' + esc(c.id) + '">Facturer</button>';
    if (c.status === "valid" || c.status === "expired") actions += '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-gift-cancel="' + esc(c.id) + '">Annuler</button>';
    return "<tr>" +
      '<td><strong class="ad-gift-code">' + esc(c.code) + "</strong><br>" + '<span class="ad-hint">' + esc(c.source === "manual" ? "Émis à la main" : "Vendu en ligne") + " · " + esc(formatDate(c.paidAt || c.createdAt)) + "</span></td>" +
      "<td><strong>" + esc(c.toName) + '</strong><br><span class="ad-hint">de ' + esc(c.fromName) + "</span>" +
      (c.buyerEmail ? '<br><a class="ad-acc-sub" href="mailto:' + esc(c.buyerEmail) + '">' + esc(c.buyerEmail) + "</a>" : "") + "</td>" +
      "<td>" + esc(giftWhatText(c)) + (c.redeemedNote ? '<br><span class="ad-hint">' + esc(c.redeemedNote) + "</span>" : "") + "</td>" +
      '<td class="ad-num">' + formatEuros(c.amountCents) + "</td>" +
      "<td>" + esc(formatDate(c.validUntil)) + "</td>" +
      '<td><span class="ad-badge ' + status[1] + '">' + esc(status[0]) + "</span></td>" +
      '<td class="ad-row-actions">' + actions + "</td></tr>";
  }

  function giftTableHtml(list) {
    return '<div class="ad-table-wrap"><table class="ad-table ad-gift-table"><thead><tr><th>Code</th><th>Pour</th><th>Séance offerte</th><th class="ad-num">Valeur</th><th>Valable jusqu\'au</th><th>État</th><th><span class="ad-visually-hidden">Actions</span></th></tr></thead><tbody>' +
      list.map(giftRowHtml).join("") + "</tbody></table></div>";
  }

  function giftOfferOptions(offers) {
    return '<option value="">Montant libre (séance au choix)</option>' +
      offers.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.title) + "</option>"; }).join("");
  }

  function giftMonthsOptions(selected) {
    return [3, 6, 12, 18, 24, 36].map(function (m) {
      return '<option value="' + m + '"' + (m === selected ? " selected" : "") + ">" + m + " mois</option>";
    }).join("");
  }

  async function renderGiftCards(skipHash) {
    if (!skipHash && location.hash !== "#/bons-cadeaux") history.pushState(null, "", "#/bons-cadeaux");
    setActiveTab("giftcards");
    if (!giftState.data) el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    var data;
    try {
      data = await api("GET", "/giftcards");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>Bons cadeaux indisponibles</h2><p>' + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/bons-cadeaux") return;
    paintGiftCards(data);
  }

  function paintGiftCards(data) {
    giftState.data = data;
    var s = data.settings;
    var open = data.cards.filter(function (c) { return c.status === "valid"; });
    var others = data.cards.filter(function (c) { return c.status !== "valid"; });
    var notices = "";
    if (!data.enabled) {
      notices += '<p class="ad-banner ad-banner-muted">Les bons cadeaux sont inclus dans la formule Pro, avec la réservation en ligne. ' +
        '<button type="button" class="ad-link-btn" data-gift-goto="subscription">Voir les formules</button></p>';
    } else if (s.enabled) {
      if (!data.portfolio.published) notices += '<p class="ad-banner ad-banner-muted">Vos clients achètent les bons sur votre mini-site : publiez-le pour ouvrir la vente. <button type="button" class="ad-link-btn" data-gift-goto="portfolio">Onglet Portfolio</button></p>';
      if (!data.stripeReady) notices += '<p class="ad-banner ad-banner-muted">La vente en ligne s\'ouvrira dès que le paiement en ligne sera activé. <button type="button" class="ad-link-btn" data-gift-goto="billing">Onglet Facturation</button></p>';
    }
    var live = data.enabled && s.enabled && data.portfolio.published && data.stripeReady;

    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Bons cadeaux</h2>' +
      '<p class="ad-hint">Vos clients offrent une séance depuis votre mini-site : ils choisissent la séance et le forfait, la valeur (au moins votre minimum), « de la part de », « pour » et un petit mot, puis paient en ligne. Le bon part aussitôt en PDF, avec un QR code vers sa page.</p></div>' +
      (live && data.portfolio.shopUrl ? '<a class="ad-btn" href="' + esc(data.portfolio.shopUrl) + '" target="_blank" rel="noopener">Voir sur mon mini-site</a>' : "") +
      "</header>" + notices +
      (data.enabled
        ? '<div class="ad-stats">' +
          salesStatHtml("Bons émis", String(data.totals.sold), data.totals.soldCents ? formatEuros(data.totals.soldCents) : "") +
          salesStatHtml("En circulation", data.totals.openCents ? formatEuros(data.totals.openCents) : "—", data.totals.openCount + " bon" + (data.totals.openCount > 1 ? "s" : "") + " à utiliser") +
          salesStatHtml("Utilisés", String(data.totals.redeemed), "") +
          "</div>" +
          '<section><div class="ad-section-header"><h3>Vente sur le mini-site</h3></div>' +
          '<form id="ad-gift-settings" class="ad-gift-settings">' +
          '<label class="ad-check"><input type="checkbox" name="enabled"' + (s.enabled ? " checked" : "") + " /> Proposer les bons cadeaux sur mon mini-site</label>" +
          '<div class="ad-field-row">' +
          '<label class="ad-field"><span>Valeur minimum (€)</span><input type="text" name="min" inputmode="decimal" value="' + esc(bookingEurosInput(s.minCents)) + '" /></label>' +
          '<label class="ad-field"><span>Validité</span><select name="validityMonths">' + giftMonthsOptions(s.validityMonths) + "</select></label>" +
          "</div>" +
          '<label class="ad-field"><span>Conditions imprimées sur le bon <em>(facultatif)</em></span><textarea name="terms" rows="2" maxlength="300" placeholder="Bon non remboursable, à utiliser en une fois, sur rendez-vous.">' + esc(s.terms) + "</textarea></label>" +
          '<button type="submit" class="ad-btn">Enregistrer</button>' +
          '<p class="ad-hint">Les séances proposées sont vos formules actives (onglet Réservations), avec leurs forfaits ; le client peut aussi offrir un montant libre. Le paiement arrive sur votre compte Stripe, aux mêmes frais que les acomptes.</p>' +
          "</form></section>" +
          '<section id="ad-gift-list"><div class="ad-section-header"><h3>Bons à utiliser (' + open.length + ")</h3>" +
          '<button type="button" class="ad-btn ad-btn-ghost" id="ad-gift-manual-toggle">' + (giftState.manualOpen ? "Fermer" : "+ Émettre un bon à la main") + "</button></div>" +
          (giftState.manualOpen ? giftManualFormHtml(data) : "") +
          (open.length ? giftTableHtml(open) : '<p class="ad-hint">Aucun bon en cours. À la séance, marquez le bon comme « Utilisé » : il sort de cette liste.</p>') +
          (others.length ? '<details class="ad-advanced"><summary>Bons utilisés, périmés ou annulés (' + others.length + ")</summary>" + giftTableHtml(others) + "</details>" : "") +
          "</section>"
        : "");
    bindGiftCards(data);
  }

  function giftManualFormHtml(data) {
    return '<form id="ad-gift-manual" class="ad-gift-manual">' +
      '<p class="ad-hint">Un bon vendu au studio, offert pour un concours… Il est valable tout de suite ; s\'il y a une adresse e-mail, le bon y part en PDF.</p>' +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Séance offerte</span><select name="offerId">' + giftOfferOptions(data.offers) + "</select></label>" +
      '<label class="ad-field" id="ad-gift-tier-field" hidden><span>Forfait</span><select name="tier"></select></label>' +
      "</div>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>Valeur (€)</span><input type="text" name="amount" inputmode="decimal" required /></label>' +
      '<label class="ad-field"><span>Validité</span><select name="validityMonths">' + giftMonthsOptions(data.settings.validityMonths) + "</select></label>" +
      "</div>" +
      '<div class="ad-field-row">' +
      '<label class="ad-field"><span>De la part de</span><input type="text" name="fromName" maxlength="80" required /></label>' +
      '<label class="ad-field"><span>Pour</span><input type="text" name="toName" maxlength="80" required /></label>' +
      "</div>" +
      '<label class="ad-field"><span>Petit mot <em>(facultatif)</em></span><textarea name="message" rows="2" maxlength="400"></textarea></label>' +
      '<label class="ad-field"><span>Envoyer le bon à <em>(facultatif)</em></span><input type="email" name="email" maxlength="200" placeholder="adresse@exemple.be" /></label>' +
      '<button type="submit" class="ad-btn">Émettre le bon</button></form>';
  }

  async function giftCall(method, path, body, okMessage) {
    try {
      var data = await api(method, "/giftcards" + path, body);
      if (okMessage) toast(okMessage);
      paintGiftCards(data);
      return data;
    } catch (err) {
      toast(err.message, true);
      return null;
    }
  }

  function bindGiftCards(data) {
    el.view.querySelectorAll("[data-gift-goto]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = btn.getAttribute("data-gift-goto");
        if (target === "subscription") renderSubscription();
        else if (target === "portfolio") renderPortfolio();
        else renderBilling();
      });
    });
    var settings = document.getElementById("ad-gift-settings");
    if (settings) settings.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = settings.elements;
      giftCall("POST", "/settings", {
        enabled: f.enabled.checked, min: f.min.value, validityMonths: Number(f.validityMonths.value), terms: f.terms.value,
      }, f.enabled.checked ? "Réglages enregistrés : les bons sont proposés sur votre mini-site." : "Réglages enregistrés.");
    });
    var toggle = document.getElementById("ad-gift-manual-toggle");
    if (toggle) toggle.addEventListener("click", function () {
      giftState.manualOpen = !giftState.manualOpen;
      paintGiftCards(giftState.data);
      var first = document.querySelector('#ad-gift-manual [name="offerId"]');
      if (first) first.focus();
    });
    var manual = document.getElementById("ad-gift-manual");
    if (manual) {
      var f = manual.elements;
      var syncTiers = function () {
        var offer = data.offers.find(function (o) { return o.id === f.offerId.value; });
        var tiers = offer ? offer.tiers : [];
        document.getElementById("ad-gift-tier-field").hidden = !tiers.length;
        f.tier.innerHTML = tiers.map(function (t, i) {
          return '<option value="' + i + '">' + esc(t.photos + " photo" + (t.photos > 1 ? "s" : "") + (t.label ? " (" + t.label + ")" : "") + " · " + formatEuros(t.priceCents)) + "</option>";
        }).join("");
        var price = tiers.length ? tiers[0].priceCents : offer ? offer.priceCents : 0;
        if (price) f.amount.value = bookingEurosInput(price);
      };
      f.offerId.addEventListener("change", syncTiers);
      f.tier.addEventListener("change", function () {
        var offer = data.offers.find(function (o) { return o.id === f.offerId.value; });
        if (offer && offer.tiers[Number(f.tier.value)]) f.amount.value = bookingEurosInput(offer.tiers[Number(f.tier.value)].priceCents);
      });
      manual.addEventListener("submit", async function (e) {
        e.preventDefault();
        var offer = data.offers.find(function (o) { return o.id === f.offerId.value; });
        var result = await giftCall("POST", "/manual", {
          offerId: f.offerId.value, tier: offer && offer.tiers.length ? Number(f.tier.value) : undefined,
          amount: f.amount.value, validityMonths: Number(f.validityMonths.value),
          fromName: f.fromName.value, toName: f.toName.value, message: f.message.value, email: f.email.value,
        }, f.email.value.trim() ? "Bon émis et envoyé par e-mail." : "Bon émis : téléchargez-le en PDF dans la liste.");
        if (result) {
          giftState.manualOpen = false;
          paintGiftCards(result);
        }
      });
    }
    el.view.querySelectorAll("[data-gift-redeem]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        giftCall("POST", "/" + encodeURIComponent(btn.getAttribute("data-gift-redeem")) + "/redeem", {}, "Bon marqué comme utilisé.");
      });
    });
    el.view.querySelectorAll("[data-gift-undo]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        giftCall("POST", "/" + encodeURIComponent(btn.getAttribute("data-gift-undo")) + "/redeem", { undo: true }, "Le bon est de nouveau à utiliser.");
      });
    });
    el.view.querySelectorAll("[data-gift-cancel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.getAttribute("data-confirm") !== "1") {
          btn.setAttribute("data-confirm", "1");
          btn.textContent = "Confirmer l'annulation";
          return;
        }
        giftCall("POST", "/" + encodeURIComponent(btn.getAttribute("data-gift-cancel")) + "/cancel", {},
          "Bon annulé. Un paiement en ligne se rembourse depuis votre tableau de bord Stripe.");
      });
    });
  }

  async function renderPlanning(skipHash) {
    if (!skipHash && location.hash !== "#/planning") history.pushState(null, "", "#/planning");
    setActiveTab("planning");
    el.view.innerHTML = '<p class="ad-loading">' + L("Chargement du planning…", "Loading your planning…") + "</p>";
    try {
      planningState.data = await api("GET", "/planning");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Planning indisponible", "Planning unavailable") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    updatePlanningBadge(planningState.data);
    paintPlanning();
  }

  /* ---------- Relances & e-mails : relances automatiques, campagnes, contacts, adresse d'envoi ---------- */
  // Tout ce que le studio envoie à ses clients, au même endroit
  // (worker/src/mailingAdmin.js). Les chiffres : envois, clics, et ce qui a
  // été réservé ou acheté dans les 14 jours qui suivent un e-mail.

  var mailingState = { view: "automations", overview: null, automations: null, campaigns: null, contacts: null, sender: null, open: "", editing: null, lang: "fr", contactQuery: "" };
  var ML_VIEWS = [["automations", "Relances automatiques"], ["campaigns", "Campagnes"], ["contacts", "Contacts"], ["sender", "Adresse d'envoi"], ["journal", "Journal"]];
  var ML_GROUPS = [["session", "Avant la séance"], ["gallery", "Galerie"], ["sales", "Ventes de tirages"], ["payment", "Paiements"], ["loyalty", "Fidélité"]];
  var ML_LANGS = [["fr", "Français"], ["en", "English"], ["nl", "Nederlands"]];
  var ML_VARS = [["{prenom}", "prénom du client"], ["{studio}", "votre studio"], ["{galerie}", "titre de la galerie"], ["{remise}", "remise"], ["{fin}", "fin de l'offre"], ["{occasion}", "l'occasion"]];
  var ML_SOURCES = { gallery: "dans sa galerie", booking: "en réservant", checkout: "en commandant", photographer: "noté par vous" };
  var ML_STATUS = { draft: ["Brouillon", ""], scheduled: ["Programmée", "ad-badge-soon"], sending: ["En cours d'envoi", "ad-badge-soon"], sent: ["Envoyée", "ad-badge-validated"] };

  function mlStatsLine(st) {
    if (!st || !(st.sent || st.queued || st.failed)) return '<span class="ad-ml-stats ad-hint">Rien envoyé ces 30 derniers jours</span>';
    var parts = [st.sent + " envoyé" + (st.sent > 1 ? "s" : "")];
    if (st.queued) parts.push(st.queued + " en file");
    if (st.failed) parts.push('<span class="ad-ml-failed">' + st.failed + " non parti" + (st.failed > 1 ? "s" : "") + "</span>");
    parts.push(st.clicked + " clic" + (st.clicked > 1 ? "s" : ""));
    if (st.bookings) parts.push(st.bookings + " réservation" + (st.bookings > 1 ? "s" : ""));
    if (st.cents) parts.push("<strong>" + esc(formatEuros(st.cents)) + "</strong> générés");
    return '<span class="ad-ml-stats">' + parts.join(" · ") + "</span>";
  }

  async function renderMailing(skipHash) {
    if (!skipHash && location.hash !== "#/relances") history.pushState(null, "", "#/relances");
    setActiveTab("mailing");
    el.view.innerHTML = '<p class="ad-loading">Chargement…</p>';
    try {
      var both = await Promise.all([api("GET", "/mailing/overview"), mlLoad(mailingState.view, true)]);
      mailingState.overview = both[0];
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>Relances indisponibles</h2><p>' + esc(err.message) + "</p></div>";
      return;
    }
    paintMailing();
  }

  async function mlLoad(view, force) {
    if (view === "automations" && (force || !mailingState.automations)) mailingState.automations = await api("GET", "/mailing/automations");
    if (view === "campaigns" && (force || !mailingState.campaigns)) mailingState.campaigns = await api("GET", "/mailing/campaigns");
    if (view === "contacts" && (force || !mailingState.contacts)) mailingState.contacts = await api("GET", "/mailing/contacts");
    if (view === "sender" && (force || !mailingState.sender)) mailingState.sender = await api("GET", "/mailing/sender");
    if (view === "journal") mailingState.overview = await api("GET", "/mailing/overview");
  }

  function paintMailing() {
    var o = mailingState.overview || { totals: {} };
    var t = o.totals || {};
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>Relances &amp; e-mails</h2>' +
      '<p class="ad-hint">Tout ce que votre studio envoie à ses clients, au même endroit : les relances qui partent toutes seules, vos campagnes, et ce qu\'elles rapportent.</p></div></header>' +
      '<div class="ad-stats">' +
      salesStatHtml("E-mails envoyés", String(t.sent || 0), "30 derniers jours") +
      salesStatHtml("Clics", String(t.clicked || 0), t.sent ? Math.round(100 * (t.clicked || 0) / t.sent) + " % des e-mails" : "") +
      salesStatHtml("Réservations", String(t.bookings || 0), "dans les 14 jours après un e-mail") +
      salesStatHtml("Ventes générées", t.cents ? formatEuros(t.cents) : "—", (t.sales || 0) + " achat" + ((t.sales || 0) > 1 ? "s" : "") + " (tirages, suppléments, bons…)") +
      "</div>" +
      '<div class="ad-seg ad-ml-views" role="tablist" aria-label="Sections">' + ML_VIEWS.map(function (v) {
        return '<button type="button" class="ad-seg-btn" role="tab" data-ml-view="' + v[0] + '" aria-selected="' + (mailingState.view === v[0]) + '" aria-pressed="' + (mailingState.view === v[0]) + '">' + esc(v[1]) + "</button>";
      }).join("") + "</div>" +
      '<div id="ad-ml-body"></div>';
    el.view.querySelectorAll("[data-ml-view]").forEach(function (b) {
      b.addEventListener("click", async function () {
        mailingState.view = b.getAttribute("data-ml-view");
        mailingState.open = "";
        mailingState.editing = null;
        el.view.querySelectorAll("[data-ml-view]").forEach(function (x) {
          var on = x === b;
          x.setAttribute("aria-selected", String(on));
          x.setAttribute("aria-pressed", String(on));
        });
        document.getElementById("ad-ml-body").innerHTML = '<p class="ad-loading">Chargement…</p>';
        try { await mlLoad(mailingState.view); } catch (err) { toast(err.message, true); }
        paintMailingBody();
      });
    });
    paintMailingBody();
  }

  function paintMailingBody() {
    var body = document.getElementById("ad-ml-body");
    if (!body) return;
    var v = mailingState.view;
    if (v === "automations") body.innerHTML = mlAutomationsHtml();
    else if (v === "campaigns") body.innerHTML = mailingState.editing ? mlCampaignEditorHtml() : mlCampaignsHtml();
    else if (v === "contacts") body.innerHTML = mlContactsHtml();
    else if (v === "sender") body.innerHTML = mlSenderHtml();
    else body.innerHTML = mlJournalHtml();
    if (v === "automations") bindAutomations();
    else if (v === "campaigns") { if (mailingState.editing) bindCampaignEditor(); else bindCampaigns(); }
    else if (v === "contacts") bindContacts();
    else if (v === "sender") bindSender();
  }

  /* ---- Relances automatiques ---- */

  function mlTextsEditorHtml(prefix, texts, lang, withCta, vars) {
    var t = texts[lang] || { subject: "", body: "", cta: "" };
    return '<div class="ad-seg ad-ml-langs" role="group" aria-label="Langue du texte">' + ML_LANGS.map(function (l) {
      return '<button type="button" class="ad-seg-btn" data-ml-lang="' + l[0] + '" aria-pressed="' + (lang === l[0]) + '">' + esc(l[1]) + "</button>";
    }).join("") + "</div>" +
      '<label class="ad-field"><span>Objet</span><input name="' + prefix + 'subject" maxlength="160" value="' + esc(t.subject || "") + '" /></label>' +
      '<label class="ad-field"><span>Message</span><textarea name="' + prefix + 'body" rows="9" maxlength="6000">' + esc(t.body || "") + "</textarea></label>" +
      (withCta ? '<label class="ad-field"><span>Texte du bouton</span><input name="' + prefix + 'cta" maxlength="60" value="' + esc(t.cta || "") + '" /></label>' : "") +
      '<p class="ad-hint ad-ml-vars">Variables : ' + (vars || ML_VARS).map(function (x) { return '<button type="button" class="ad-ml-var" data-ml-var="' + esc(x[0]) + '" title="' + esc(x[1]) + '">' + esc(x[0]) + "</button>"; }).join(" ") +
      " · un paragraphe par ligne vide · <code>**gras**</code></p>";
  }

  function mlAutomationsHtml() {
    var d = mailingState.automations;
    if (!d) return "";
    var groups = ML_GROUPS.map(function (g) {
      var items = d.automations.filter(function (a) { return a.group === g[0]; });
      if (!items.length) return "";
      return '<section class="ad-ml-group"><div class="ad-section-header"><h3>' + esc(g[1]) + "</h3></div>" +
        '<ul class="ad-ml-list">' + items.map(mlAutomationHtml).join("") + "</ul></section>";
    }).join("");
    return (!d.remindersEnabled ? '<p class="ad-banner ad-banner-muted">Les relances automatiques sont coupées dans Paramètres : la galerie qui expire, le panier oublié, les coups de cœur à imprimer et la sélection pas commencée ne partent pas.</p>' : "") +
      '<p class="ad-hint ad-ml-intro">Chaque relance ne part qu\'une fois, au bon moment, dans la langue du client et au nom de votre studio. Celles marquées <strong>« À votre nom »</strong> sont rédigées par vous : modifiez le texte, regardez l\'aperçu, envoyez-vous un test.</p>' + groups;
  }

  function mlAutomationHtml(a) {
    var open = mailingState.open === a.key;
    var off = !a.available;
    return '<li class="ad-ml-item' + (open ? " is-open" : "") + (off ? " is-locked" : "") + '" data-ml-key="' + a.key + '">' +
      '<div class="ad-ml-item-head">' +
      '<label class="ad-switch"><input type="checkbox" data-ml-toggle="' + a.key + '"' + (a.enabled && !off ? " checked" : "") + (off ? " disabled" : "") + ' />' +
      '<span class="ad-switch-track" aria-hidden="true"></span><span class="ad-visually-hidden">Activer « ' + esc(a.title) + " »</span></label>" +
      '<div class="ad-ml-item-main"><strong>' + esc(a.title) + "</strong>" +
      (a.kind === "custom" ? ' <span class="ad-badge ad-ml-own">À votre nom</span>' : "") +
      (off ? ' <span class="ad-badge">Formule Pro</span>' : "") +
      '<span class="ad-hint">' + esc(a.desc) + (a.delay ? " · " + esc(a.delayDays + " " + a.delay.unit) : "") + "</span>" +
      mlStatsLine(a.stats) + "</div>" +
      (a.kind === "custom" && !off ? '<button type="button" class="ad-btn ad-btn-small" data-ml-edit="' + a.key + '" aria-expanded="' + open + '">' + (open ? "Fermer" : "Personnaliser") + "</button>" : "") +
      "</div>" +
      (open ? mlAutomationEditorHtml(a) : "") + "</li>";
  }

  function mlAutomationEditorHtml(a) {
    var lang = mailingState.lang;
    var valueField = "";
    if (a.value && a.value.kind === "percent") {
      valueField = '<label class="ad-field"><span>' + esc(a.value.label) + '</span><select name="value">' + [10, 15, 20, 25, 30, 40, 50].map(function (p) {
        return '<option value="' + p + '"' + (String(p) === String(a.valueSet) ? " selected" : "") + ">−" + p + " %</option>";
      }).join("") + "</select></label>";
    } else if (a.value && a.value.kind === "url") {
      valueField = '<label class="ad-field ad-ml-wide"><span>' + esc(a.value.label) + '</span><input type="url" name="value" maxlength="500" placeholder="https://g.page/r/…" value="' + esc(a.valueSet || "") + '" /></label>';
    }
    var delayField = a.delay ? '<label class="ad-field"><span>Délai (' + esc(a.delay.unit) + ')</span><input type="number" name="delay" min="' + a.delay.min + '" max="' + a.delay.max + '" value="' + esc(a.delayDays) + '" /></label>' : "";
    return '<form class="ad-ml-editor" data-ml-form="' + a.key + '" novalidate>' +
      (delayField || valueField ? '<div class="ad-ml-row">' + delayField + valueField + "</div>" : "") +
      '<div class="ad-ml-editor-grid"><div class="ad-ml-editor-fields">' + mlTextsEditorHtml("", a.texts, lang, true) + "</div>" +
      '<div class="ad-ml-preview"><p class="ad-ml-preview-label">Aperçu</p><iframe title="Aperçu de l\'e-mail" class="ad-ml-frame" data-ml-frame sandbox="allow-same-origin"></iframe></div></div>' +
      '<div class="ad-ml-actions"><button type="submit" class="ad-btn ad-btn-primary">Enregistrer</button>' +
      '<button type="button" class="ad-btn" data-ml-test>M\'envoyer un test</button>' +
      '<button type="button" class="ad-link-btn" data-ml-reset>Revenir au texte proposé</button></div></form>';
  }

  // Textes du formulaire, toutes langues (la langue affichée est lue du
  // formulaire, les autres viennent de l'état).
  function mlReadTexts(form, texts, prefix) {
    prefix = prefix || "";
    var lang = mailingState.lang;
    var out = JSON.parse(JSON.stringify(texts || {}));
    out[lang] = {
      subject: form.elements[prefix + "subject"].value,
      body: form.elements[prefix + "body"].value,
      cta: form.elements[prefix + "cta"] ? form.elements[prefix + "cta"].value : "",
    };
    return out;
  }

  function mlInsertVar(form, token) {
    var field = form.querySelector("textarea:focus, input:focus") || form.querySelector("textarea");
    if (!field) return;
    var start = field.selectionStart || field.value.length;
    field.value = field.value.slice(0, start) + token + field.value.slice(field.selectionEnd || start);
    field.focus();
    field.selectionStart = field.selectionEnd = start + token.length;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function bindAutomations() {
    var body = document.getElementById("ad-ml-body");
    body.querySelectorAll("[data-ml-toggle]").forEach(function (box) {
      box.addEventListener("change", async function () {
        var key = box.getAttribute("data-ml-toggle");
        try {
          mailingState.automations = await api("POST", "/mailing/automations/" + key, { enabled: box.checked });
          toast(box.checked ? "Relance activée." : "Relance coupée.");
          paintMailingBody();
        } catch (err) {
          box.checked = !box.checked;
          toast(err.message, true);
          if (key === "review") { mailingState.open = "review"; paintMailingBody(); }
        }
      });
    });
    body.querySelectorAll("[data-ml-edit]").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = b.getAttribute("data-ml-edit");
        mailingState.open = mailingState.open === key ? "" : key;
        paintMailingBody();
      });
    });
    var form = body.querySelector("[data-ml-form]");
    if (!form) return;
    var key = form.getAttribute("data-ml-form");
    var a = mailingState.automations.automations.filter(function (x) { return x.key === key; })[0];
    var texts = JSON.parse(JSON.stringify(a.texts));
    var frame = form.querySelector("[data-ml-frame]");
    var timer = null;
    var preview = function () {
      clearTimeout(timer);
      timer = setTimeout(async function () {
        texts = mlReadTexts(form, texts);
        try {
          var p = await api("POST", "/mailing/automations/" + key + "/preview", { lang: mailingState.lang, texts: texts });
          frame.srcdoc = p.html;
        } catch (err) { /* l'aperçu attendra */ }
      }, 350);
    };
    preview();
    form.addEventListener("input", preview);
    form.querySelectorAll("[data-ml-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        texts = mlReadTexts(form, texts);
        a.texts = texts;
        mailingState.lang = b.getAttribute("data-ml-lang");
        var li = form.closest(".ad-ml-item");
        li.outerHTML = mlAutomationHtml(a);
        bindAutomations();
      });
    });
    form.querySelectorAll("[data-ml-var]").forEach(function (b) {
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function () { mlInsertVar(form, b.getAttribute("data-ml-var")); });
    });
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      texts = mlReadTexts(form, texts);
      var payload = { texts: texts };
      if (form.elements.delay) payload.delayDays = Number(form.elements.delay.value);
      if (form.elements.value) payload.value = form.elements.value.value;
      try {
        mailingState.automations = await api("POST", "/mailing/automations/" + key, payload);
        toast("Relance enregistrée.");
        paintMailingBody();
      } catch (err) { toast(err.message, true); }
    });
    form.querySelector("[data-ml-test]").addEventListener("click", async function () {
      texts = mlReadTexts(form, texts);
      try {
        var r = await api("POST", "/mailing/automations/" + key + "/test", { lang: mailingState.lang, texts: texts });
        toast("Test envoyé à " + r.to + ".");
      } catch (err) { toast(err.message, true); }
    });
    form.querySelector("[data-ml-reset]").addEventListener("click", function () {
      confirmAction("Revenir au texte proposé par Holypixx, dans les trois langues ?", async function () {
        try {
          mailingState.automations = await api("POST", "/mailing/automations/" + key, { texts: {} });
          toast("Texte proposé rétabli.");
          paintMailingBody();
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  /* ---- Campagnes ---- */

  function mlCampaignsHtml() {
    var d = mailingState.campaigns;
    if (!d) return "";
    var lockNote = d.enabled ? "" : '<p class="ad-banner ad-banner-muted">Les campagnes sont incluses dans la formule Pro : préparez-les dès maintenant, l\'envoi s\'ouvre avec la formule. <a href="#/abonnement">Voir les formules</a></p>';
    var c = d.contacts;
    var list = d.campaigns.length ? '<ul class="ad-ml-campaigns">' + d.campaigns.map(function (k) {
      var st = ML_STATUS[k.status] || [k.status, ""];
      var when = k.status === "sent" ? "Envoyée le " + formatDate(k.sentAt || k.startedAt) + " à " + k.recipients + " client" + (k.recipients > 1 ? "s" : "")
        : k.status === "scheduled" ? "Départ le " + new Date(k.scheduledAt * 1000).toLocaleString("fr-BE", { dateStyle: "long", timeStyle: "short" })
        : k.status === "sending" ? "En cours : " + k.recipients + " destinataire" + (k.recipients > 1 ? "s" : "")
        : "Modifiée le " + formatDate(k.updatedAt);
      return '<li class="ad-ml-campaign"><div class="ad-ml-campaign-main"><strong>' + esc(k.name || "Sans titre") + '</strong> <span class="ad-badge ' + st[1] + '">' + esc(st[0]) + "</span>" +
        '<span class="ad-hint">' + esc(when) + "</span>" + (k.status === "sent" || k.status === "sending" ? mlStatsLine(k.stats) : "") + "</div>" +
        '<button type="button" class="ad-btn ad-btn-small" data-ml-open="' + esc(k.id) + '">' + (k.status === "draft" || k.status === "scheduled" ? "Modifier" : "Voir") + "</button></li>";
    }).join("") + "</ul>" : '<p class="ad-hint">Aucune campagne pour l\'instant. Choisissez un modèle ci-dessous : le texte est déjà écrit, en trois langues.</p>';
    return lockNote +
      '<p class="ad-hint ad-ml-intro"><strong>' + c.consent + "</strong> client" + (c.consent > 1 ? "s ont" : " a") + " accepté vos offres · " + c.customers + " client" + (c.customers > 1 ? "s" : "") +
      " avec une séance ou un achat · " + c.unsubscribed + " désinscrit" + (c.unsubscribed > 1 ? "s" : "") + ". Les campagnes ne partent jamais à un client désinscrit.</p>" +
      '<section><div class="ad-section-header"><h3>Vos campagnes</h3></div>' + list + "</section>" +
      '<section><div class="ad-section-header"><h3>Nouvelle campagne</h3></div><div class="ad-ml-templates">' +
      d.templates.map(function (t) {
        return '<button type="button" class="ad-ml-template" data-ml-template="' + t.key + '"><strong>' + esc(t.name.fr) + "</strong>" +
          '<span class="ad-hint">' + esc(t.texts.fr.subject.replace(/\{remise\}/, "−20 %").replace(/\{fin\}/, "…")) + "</span>" +
          (t.printPromo ? '<span class="ad-badge ad-badge-soon">Remise tirages</span>' : "") + "</button>";
      }).join("") +
      '<button type="button" class="ad-ml-template ad-ml-template-blank" data-ml-template=""><strong>Message libre</strong><span class="ad-hint">Une page blanche, à votre façon.</span></button>' +
      "</div></section>";
  }

  function bindCampaigns() {
    var body = document.getElementById("ad-ml-body");
    body.querySelectorAll("[data-ml-template]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var key = b.getAttribute("data-ml-template");
        try {
          var created = await api("POST", "/mailing/campaigns", key ? { template: key } : { name: "Nouvelle campagne", texts: { fr: { subject: "", body: "Bonjour {prenom},\n\n\n\n{studio}", cta: "" } }, cta: "none" });
          mailingState.campaigns = null;
          await mlLoad("campaigns");
          mailingState.editing = created;
          mailingState.lang = "fr";
          paintMailingBody();
        } catch (err) { toast(err.message, true); }
      });
    });
    body.querySelectorAll("[data-ml-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-ml-open");
        mailingState.editing = mailingState.campaigns.campaigns.filter(function (k) { return k.id === id; })[0];
        mailingState.lang = "fr";
        paintMailingBody();
      });
    });
  }

  function mlChips(name, options, selected, label) {
    if (!options.length) return "";
    return '<fieldset class="ad-ml-chips"><legend>' + esc(label) + "</legend>" + options.map(function (o) {
      return '<label class="ad-ml-chip"><input type="checkbox" name="' + name + '" value="' + esc(o.key) + '"' + (selected.indexOf(o.key) !== -1 ? " checked" : "") + " /><span>" + esc(o.label || o.key) + ' <em>' + o.count + "</em></span></label>";
    }).join("") + "</fieldset>";
  }

  function mlCampaignEditorHtml() {
    var k = mailingState.editing;
    var d = mailingState.campaigns;
    var locked = !(k.status === "draft" || k.status === "scheduled");
    var seg = k.segment || {};
    var lang = mailingState.lang;
    var typeOptions = d.options.sessionTypes.map(function (o) { return { key: o.key, label: clSessionTypeLabel(o.key) || o.key, count: o.count }; });
    var langOptions = d.options.langs.map(function (o) { return { key: o.key, label: { fr: "Français", en: "English", nl: "Nederlands" }[o.key] || o.key, count: o.count }; });
    var months = function (name, value, label, empty) {
      return '<label class="ad-field"><span>' + esc(label) + '</span><select name="' + name + '"><option value="">' + esc(empty) + "</option>" +
        [3, 6, 9, 12, 18, 24].map(function (m) { return '<option value="' + m + '"' + (Number(value) === m ? " selected" : "") + ">" + m + " mois</option>"; }).join("") + "</select></label>";
    };
    var st = ML_STATUS[k.status] || [k.status, ""];
    return '<button type="button" class="ad-back" id="ad-ml-back">&larr; Toutes les campagnes</button>' +
      '<form id="ad-ml-campaign" class="ad-ml-campaign-form" novalidate>' +
      '<div class="ad-ml-campaign-title"><label class="ad-field ad-ml-wide"><span>Nom de la campagne <em>(pour vous)</em></span><input name="name" maxlength="80" value="' + esc(k.name) + '"' + (locked ? " disabled" : "") + " /></label>" +
      ' <span class="ad-badge ' + st[1] + '">' + esc(st[0]) + "</span></div>" +
      (locked ? '<p class="ad-banner ad-banner-muted">Envoyée' + (k.recipients ? " à " + k.recipients + " client" + (k.recipients > 1 ? "s" : "") : "") + ". " + mlStatsLine(k.stats) + "</p>" : "") +
      '<div class="ad-ml-campaign-grid"><div>' +
      '<section><div class="ad-section-header"><h3>Destinataires</h3><span class="ad-ml-count" id="ad-ml-count" aria-live="polite"></span></div>' +
      '<fieldset class="ad-ml-audience"' + (locked ? " disabled" : "") + '><legend class="ad-visually-hidden">Qui reçoit</legend>' +
      '<label class="ad-ml-radio"><input type="radio" name="audience" value="consent"' + (seg.audience !== "customers" ? " checked" : "") + " /><span><strong>Les clients qui ont accepté vos offres</strong><span class=\"ad-hint\">Case cochée dans leur galerie, en réservant ou en commandant, ou accord noté par vous.</span></span></label>" +
      '<label class="ad-ml-radio"><input type="radio" name="audience" value="customers"' + (seg.audience === "customers" ? " checked" : "") + " /><span><strong>Aussi vos clients avec une séance ou un achat</strong><span class=\"ad-hint\">Permis pour proposer des services analogues, tant qu'ils ne se sont pas désinscrits (lien dans chaque e-mail).</span></span></label>" +
      mlChips("sessionTypes", typeOptions, seg.sessionTypes || [], "Type de séance") +
      mlChips("tags", d.options.tags.map(function (o) { return { key: o.key, label: o.key, count: o.count }; }), seg.tags || [], "Tags") +
      mlChips("langs", langOptions, seg.langs || [], "Langue") +
      '<div class="ad-ml-row">' + months("inactiveMonths", seg.inactiveMonths, "Sans séance depuis", "Peu importe") + months("activeMonths", seg.activeMonths, "Séance dans les derniers", "Peu importe") +
      '<label class="ad-field"><span>Ayant dépensé au moins (€)</span><input type="number" name="minSpent" min="0" step="10" value="' + (seg.minSpentCents ? Math.round(seg.minSpentCents / 100) : "") + '" placeholder="0" /></label></div>' +
      '<p class="ad-hint" id="ad-ml-sample"></p></fieldset></section>' +
      '<section><div class="ad-section-header"><h3>Message</h3></div><fieldset class="ad-ml-message"' + (locked ? " disabled" : "") + '><legend class="ad-visually-hidden">Message</legend>' +
      mlTextsEditorHtml("t_", k.texts || {}, lang, true, ML_VARS.filter(function (x) { return x[0] !== "{occasion}"; })) +
      '<p class="ad-hint">Une langue laissée vide reçoit le texte en français. Chaque client reçoit la version de sa langue.</p>' +
      '<div class="ad-ml-row"><label class="ad-field"><span>Bouton</span><select name="cta">' +
      [["booking", "Réserver une séance (votre page de réservation)"], ["gallery", "Ouvrir sa dernière galerie"], ["url", "Un lien de votre choix"], ["none", "Pas de bouton"]].map(function (o) {
        return '<option value="' + o[0] + '"' + (k.cta === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>";
      }).join("") + "</select></label>" +
      '<label class="ad-field ad-ml-wide" id="ad-ml-ctaurl"' + (k.cta === "url" ? "" : " hidden") + '><span>Lien du bouton</span><input type="url" name="ctaUrl" maxlength="500" placeholder="https://" value="' + esc(k.ctaUrl || "") + '" /></label></div>' +
      '<div class="ad-ml-row"><label class="ad-field"><span>Remise sur les tirages</span><select name="printPromo"><option value="0">Aucune</option>' +
      d.promoPercents.map(function (p) { return '<option value="' + p + '"' + (k.printPromo === p ? " selected" : "") + ">−" + p + " % sur ses galeries ouvertes</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>Pendant</span><select name="promoDays">' + [3, 5, 7, 10, 14, 21, 30].map(function (n) {
        return '<option value="' + n + '"' + (k.promoDays === n ? " selected" : "") + ">" + n + " jours</option>";
      }).join("") + "</select></label></div>" +
      "</fieldset></section></div>" +
      '<div class="ad-ml-preview ad-ml-preview-sticky"><p class="ad-ml-preview-label">Aperçu</p><iframe title="Aperçu de l\'e-mail" class="ad-ml-frame" data-ml-frame sandbox="allow-same-origin"></iframe></div></div>' +
      (locked ? "" :
        '<div class="ad-ml-sendbar"><button type="submit" class="ad-btn">Enregistrer le brouillon</button>' +
        '<button type="button" class="ad-btn" data-ml-test>M\'envoyer un test</button>' +
        '<span class="ad-ml-sendbar-sep"></span>' +
        '<label class="ad-field ad-ml-when"><span>Programmer</span><input type="datetime-local" name="at" value="' + (k.scheduledAt ? mlLocalInput(k.scheduledAt) : "") + '" /></label>' +
        '<button type="button" class="ad-btn" data-ml-schedule>' + (k.status === "scheduled" ? "Reprogrammer" : "Programmer") + "</button>" +
        (k.status === "scheduled" ? '<button type="button" class="ad-link-btn" data-ml-unschedule>Annuler la programmation</button>' : "") +
        '<button type="button" class="ad-btn ad-btn-primary" data-ml-send' + (d.enabled ? "" : " disabled") + ">Envoyer maintenant</button></div>" +
        '<p class="ad-ml-delete"><button type="button" class="ad-link-btn" data-ml-delete>Supprimer ce brouillon</button></p>') +
      "</form>";
  }

  function mlLocalInput(ts) {
    var d = new Date(ts * 1000);
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function mlReadCampaign(form, k) {
    var checked = function (name) { return Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (x) { return x.value; }); };
    var audience = form.querySelector('input[name="audience"]:checked');
    return {
      name: form.elements.name.value,
      texts: mlReadTexts(form, k.texts, "t_"),
      cta: form.elements.cta.value,
      ctaUrl: form.elements.ctaUrl.value,
      printPromo: Number(form.elements.printPromo.value),
      promoDays: Number(form.elements.promoDays.value),
      segment: {
        audience: audience ? audience.value : "consent",
        sessionTypes: checked("sessionTypes"), tags: checked("tags"), langs: checked("langs"),
        inactiveMonths: Number(form.elements.inactiveMonths.value || 0), activeMonths: Number(form.elements.activeMonths.value || 0),
        minSpentCents: Math.round(Number(form.elements.minSpent.value || 0) * 100),
      },
    };
  }

  function bindCampaignEditor() {
    var form = document.getElementById("ad-ml-campaign");
    var k = mailingState.editing;
    var locked = !(k.status === "draft" || k.status === "scheduled");
    document.getElementById("ad-ml-back").addEventListener("click", async function () {
      mailingState.editing = null;
      mailingState.campaigns = null;
      try { await mlLoad("campaigns"); } catch (err) { toast(err.message, true); }
      paintMailingBody();
    });
    var frame = form.querySelector("[data-ml-frame]");
    var countEl = document.getElementById("ad-ml-count");
    var sampleEl = document.getElementById("ad-ml-sample");
    var saveTimer = null;
    var countTimer = null;
    // Enregistré en continu (le brouillon suit la saisie), puis aperçu.
    var sync = function (withCount) {
      if (locked) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async function () {
        var payload = mlReadCampaign(form, k);
        k.texts = payload.texts;
        try {
          var saved = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id), payload);
          mailingState.editing = Object.assign(k, saved);
          var p = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/preview", { lang: mailingState.lang });
          frame.srcdoc = p.html;
        } catch (err) { /* le message d'erreur apparaît à l'envoi */ }
      }, 450);
      if (withCount) {
        clearTimeout(countTimer);
        countTimer = setTimeout(audience, 250);
      }
    };
    var audience = async function () {
      try {
        var r = await api("POST", "/mailing/campaigns/audience", { segment: mlReadCampaign(form, k).segment });
        countEl.textContent = r.count + " destinataire" + (r.count > 1 ? "s" : "");
        countEl.dataset.count = String(r.count);
        var why = [];
        if (r.excluded.noConsent) why.push(r.excluded.noConsent + " sans accord");
        if (r.excluded.unsubscribed) why.push(r.excluded.unsubscribed + " désinscrit" + (r.excluded.unsubscribed > 1 ? "s" : ""));
        if (r.excluded.filtered) why.push(r.excluded.filtered + " hors filtres");
        sampleEl.textContent = (r.sample.length ? r.sample.join(", ") + (r.count > r.sample.length ? "…" : "") : "Personne ne correspond pour l'instant.") + (why.length ? " · Non inclus : " + why.join(", ") + "." : "");
      } catch (err) { countEl.textContent = ""; }
    };
    (async function () {
      try {
        var p = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/preview", { lang: mailingState.lang });
        frame.srcdoc = p.html;
      } catch (err) { /* rien */ }
    })();
    if (!locked) audience();
    else countEl.textContent = k.recipients + " destinataire" + (k.recipients > 1 ? "s" : "");
    form.addEventListener("input", function (e) { sync(Boolean(e.target.closest(".ad-ml-audience"))); });
    form.addEventListener("change", function (e) {
      if (e.target.name === "cta") document.getElementById("ad-ml-ctaurl").hidden = e.target.value !== "url";
      sync(Boolean(e.target.closest(".ad-ml-audience")));
    });
    form.querySelectorAll("[data-ml-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (!locked) k.texts = mlReadTexts(form, k.texts, "t_");
        mailingState.lang = b.getAttribute("data-ml-lang");
        paintMailingBody();
      });
    });
    form.querySelectorAll("[data-ml-var]").forEach(function (b) {
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function () { mlInsertVar(form, b.getAttribute("data-ml-var")); });
    });
    if (locked) return;
    var save = async function () {
      clearTimeout(saveTimer);
      var saved = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id), mlReadCampaign(form, k));
      mailingState.editing = saved;
      return saved;
    };
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      try { await save(); toast("Brouillon enregistré."); } catch (err) { toast(err.message, true); }
    });
    form.querySelector("[data-ml-test]").addEventListener("click", async function () {
      try {
        await save();
        var r = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/test", { lang: mailingState.lang });
        toast("Test envoyé à " + r.to + ".");
      } catch (err) { toast(err.message, true); }
    });
    form.querySelector("[data-ml-schedule]").addEventListener("click", async function () {
      var value = form.elements.at.value;
      if (!value) { toast("Choisissez la date et l'heure d'envoi.", true); form.elements.at.focus(); return; }
      var at = Math.floor(new Date(value).getTime() / 1000);
      if (!(at > Date.now() / 1000 + 120)) { toast("Choisissez un moment dans le futur.", true); return; }
      try {
        await save();
        mailingState.editing = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/send", { at: at });
        toast("Campagne programmée.");
        paintMailingBody();
      } catch (err) { toast(err.message, true); }
    });
    var unschedule = form.querySelector("[data-ml-unschedule]");
    if (unschedule) unschedule.addEventListener("click", async function () {
      try {
        mailingState.editing = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/cancel", {});
        toast("Programmation annulée : la campagne est revenue en brouillon.");
        paintMailingBody();
      } catch (err) { toast(err.message, true); }
    });
    var sendBtn = form.querySelector("[data-ml-send]");
    sendBtn.addEventListener("click", function () {
      var n = Number(countEl.dataset.count || 0);
      if (!n) { toast("Personne ne correspond à ce ciblage.", true); return; }
      confirmAction("Envoyer « " + (form.elements.name.value || "cette campagne") + " » maintenant à " + n + " client" + (n > 1 ? "s" : "") + " ?", async function () {
        try {
          await save();
          mailingState.editing = await api("POST", "/mailing/campaigns/" + encodeURIComponent(k.id) + "/send", {});
          mailingState.overview = await api("GET", "/mailing/overview");
          toast("C'est parti : la campagne s'envoie.");
          paintMailingBody();
        } catch (err) { toast(err.message, true); }
      });
    });
    form.querySelector("[data-ml-delete]").addEventListener("click", function () {
      confirmAction("Supprimer ce brouillon ?", async function () {
        try {
          mailingState.campaigns = await api("DELETE", "/mailing/campaigns/" + encodeURIComponent(k.id));
          mailingState.editing = null;
          toast("Brouillon supprimé.");
          paintMailingBody();
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  /* ---- Contacts ---- */

  function mlContactsHtml() {
    var d = mailingState.contacts;
    if (!d) return "";
    var q = mailingState.contactQuery.toLowerCase();
    var list = d.contacts.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) !== -1 || c.email.indexOf(q) !== -1; });
    return '<div class="ad-stats">' +
      salesStatHtml("Ont accepté vos offres", String(d.counts.consent), "reçoivent vos campagnes") +
      salesStatHtml("Clients", String(d.counts.customers), "séance ou achat") +
      salesStatHtml("Désinscrits", String(d.counts.unsubscribed), "ne reçoivent plus vos offres") + "</div>" +
      '<p class="ad-hint ad-ml-intro">Vos clients donnent leur accord en cochant « recevoir les offres du studio » (jamais pré-cochée) dans leur galerie, en réservant ou en commandant des tirages. Un accord donné de vive voix ou sur papier ? Notez-le ici. Chaque e-mail contient un lien de désinscription, qui s\'applique tout de suite.</p>' +
      '<input type="search" class="ad-ml-search" id="ad-ml-csearch" placeholder="Rechercher un client" value="' + esc(mailingState.contactQuery) + '" aria-label="Rechercher un client" />' +
      '<div class="ad-table-wrap"><table class="ad-table ad-cl-ledger"><thead><tr><th>Client</th><th>Offres du studio</th><th>Langue</th><th></th></tr></thead><tbody>' +
      (list.length ? list.slice(0, 300).map(function (c) {
        var state = c.unsubscribed ? '<span class="ad-badge ad-badge-expired">Désinscrit</span> <span class="ad-hint">' + esc(formatDate(c.unsubscribedAt)) + "</span>"
          : c.consent ? '<span class="ad-badge ad-badge-validated">Accord</span> <span class="ad-hint">' + esc(formatDate(c.consentAt)) + (ML_SOURCES[c.consentSource] ? ", " + esc(ML_SOURCES[c.consentSource]) : "") + "</span>"
          : '<span class="ad-hint">' + (c.customer ? "Client, pas d'accord explicite" : "Pas d'accord") + "</span>";
        var action = c.unsubscribed ? '<button type="button" class="ad-btn ad-btn-small" data-ml-c="resub" data-email="' + esc(c.email) + '">Réinscrire</button>'
          : c.consent ? '<button type="button" class="ad-btn ad-btn-small" data-ml-c="withdraw" data-email="' + esc(c.email) + '">Retirer l\'accord</button>'
          : '<button type="button" class="ad-btn ad-btn-small" data-ml-c="consent" data-email="' + esc(c.email) + '">Noter son accord</button>';
        return '<tr><td><a href="' + clHref(c.email) + '">' + esc(c.name) + '</a><span class="ad-hint ad-ml-mail">' + esc(c.email) + "</span></td><td>" + state + "</td>" +
          '<td><select class="ad-ml-lang" data-email="' + esc(c.email) + '" aria-label="Langue de ' + esc(c.name) + '"><option value="">Auto</option>' +
          ML_LANGS.map(function (l) { return '<option value="' + l[0] + '"' + (c.lang === l[0] ? " selected" : "") + ">" + l[0].toUpperCase() + "</option>"; }).join("") + "</select></td>" +
          "<td>" + action + "</td></tr>";
      }).join("") : '<tr><td colspan="4" class="ad-hint">Aucun client ne correspond.</td></tr>') + "</tbody></table></div>";
  }

  function bindContacts() {
    var body = document.getElementById("ad-ml-body");
    var search = document.getElementById("ad-ml-csearch");
    search.addEventListener("input", function () {
      mailingState.contactQuery = search.value;
      var pos = search.selectionStart;
      paintMailingBody();
      var again = document.getElementById("ad-ml-csearch");
      again.focus();
      again.selectionStart = again.selectionEnd = pos;
    });
    body.querySelectorAll("[data-ml-c]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var action = b.getAttribute("data-ml-c");
        var email = b.getAttribute("data-email");
        var payload = action === "consent" ? { consent: true } : action === "withdraw" ? { consent: false } : { unsubscribed: false };
        var go = async function () {
          try {
            payload.email = email;
            mailingState.contacts = await api("POST", "/mailing/contacts", payload);
            toast(action === "consent" ? "Accord noté." : action === "withdraw" ? "Accord retiré." : "Client réinscrit.");
            paintMailingBody();
          } catch (err) { toast(err.message, true); }
        };
        if (action === "resub") confirmAction("Réinscrire " + email + " ? Faites-le seulement si cette personne vous l'a demandé.", go);
        else go();
      });
    });
    body.querySelectorAll(".ad-ml-lang").forEach(function (s) {
      s.addEventListener("change", async function () {
        try {
          mailingState.contacts = await api("POST", "/mailing/contacts", { email: s.getAttribute("data-email"), lang: s.value });
          toast("Langue enregistrée.");
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  /* ---- Adresse d'envoi ---- */

  function mlSenderHtml() {
    var d = mailingState.sender;
    if (!d) return "";
    var dom = d.domain;
    var intro = '<p class="ad-hint ad-ml-intro">Vos relances et campagnes partent aujourd\'hui de <strong>' + esc(d.from) + "</strong>, et les réponses de vos clients arrivent dans votre boîte. " +
      "Avec votre propre nom de domaine, elles partent de votre adresse : plus personnel, et mieux reçu par Gmail ou Outlook.</p>";
    if (!d.available) return intro + '<p class="ad-banner ad-banner-muted">L\'adresse à votre nom est incluse dans la formule Pro. <a href="#/abonnement">Voir les formules</a></p>';
    var form = '<form id="ad-ml-sender" class="ad-ml-row ad-ml-sender-form" novalidate>' +
      '<label class="ad-field"><span>Début de l\'adresse</span><input name="localPart" maxlength="40" value="' + esc(dom ? dom.localPart : "bonjour") + '" /></label>' +
      '<span class="ad-ml-at" aria-hidden="true">@</span>' +
      '<label class="ad-field ad-ml-wide"><span>Votre nom de domaine</span><input name="domain" maxlength="120" placeholder="studio-lumiere.be" value="' + esc(dom ? dom.domain : "") + '" /></label>' +
      '<button type="submit" class="ad-btn ad-btn-primary">' + (dom ? "Mettre à jour" : "Ajouter") + "</button></form>";
    if (!dom) return intro + "<section><div class=\"ad-section-header\"><h3>Votre adresse d'envoi</h3></div>" + form + "</section>";
    var badge = dom.status === "verified" ? '<span class="ad-badge ad-badge-validated">Vérifiée</span>' : dom.status === "failed" ? '<span class="ad-badge ad-badge-expired">Échec de la vérification</span>' : '<span class="ad-badge ad-badge-soon">En attente des DNS</span>';
    return intro +
      '<section><div class="ad-section-header"><h3>' + esc(dom.address) + "</h3>" + badge + "</div>" + form +
      (dom.status === "verified" ? '<p class="ad-hint">Tout est en place : vos e-mails partent de <strong>' + esc(dom.address) + "</strong>.</p>" :
        '<ol class="ad-ml-steps"><li>Ouvrez la gestion DNS de votre nom de domaine (chez OVH, Combell, one.com, GoDaddy, Wix…).</li>' +
        "<li>Ajoutez les enregistrements ci-dessous, tels quels.</li><li>Revenez cliquer sur « Vérifier » : la propagation prend de quelques minutes à quelques heures.</li></ol>") +
      '<div class="ad-table-wrap"><table class="ad-table ad-ml-dns"><thead><tr><th>Type</th><th>Nom</th><th>Valeur</th><th>Priorité</th><th></th></tr></thead><tbody>' +
      dom.records.map(function (r) {
        return "<tr><td>" + esc(r.type) + '</td><td><code>' + esc(r.name) + '</code></td><td class="ad-ml-dns-value"><code>' + esc(r.value) + "</code></td><td>" + esc(r.priority === null ? "" : r.priority) + "</td>" +
          '<td><button type="button" class="ad-btn ad-btn-small" data-copy="' + esc(r.value) + '">Copier</button></td></tr>';
      }).join("") + "</tbody></table></div>" +
      '<div class="ad-ml-actions">' + (dom.status === "verified" ? "" : '<button type="button" class="ad-btn ad-btn-primary" id="ad-ml-verify">Vérifier</button>') +
      '<button type="button" class="ad-link-btn" id="ad-ml-sender-remove">Revenir à l\'adresse Holypixx</button></div></section>';
  }

  function bindSender() {
    var form = document.getElementById("ad-ml-sender");
    if (form) form.addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        mailingState.sender = await api("POST", "/mailing/sender", { domain: form.elements.domain.value, localPart: form.elements.localPart.value });
        toast("Adresse enregistrée : ajoutez maintenant les enregistrements DNS.");
        paintMailingBody();
      } catch (err) { toast(err.message, true); }
    });
    var verify = document.getElementById("ad-ml-verify");
    if (verify) verify.addEventListener("click", async function () {
      verify.disabled = true;
      try {
        mailingState.sender = await api("POST", "/mailing/sender/verify", {});
        toast(mailingState.sender.domain && mailingState.sender.domain.status === "verified" ? "Domaine vérifié : vos e-mails partent à votre nom." : "Pas encore : les DNS peuvent prendre quelques heures.");
        paintMailingBody();
      } catch (err) { verify.disabled = false; toast(err.message, true); }
    });
    var remove = document.getElementById("ad-ml-sender-remove");
    if (remove) remove.addEventListener("click", function () {
      confirmAction("Revenir à l'adresse d'envoi Holypixx ?", async function () {
        try {
          mailingState.sender = await api("DELETE", "/mailing/sender");
          toast("Vos e-mails partent de nouveau de l'adresse Holypixx.");
          paintMailingBody();
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  /* ---- Journal ---- */

  var ML_KIND_LABELS = {
    "auto:selection_nudge": "Sélection pas commencée", "auto:early_bird": "Offre de bienvenue", "auto:review": "Demande d'avis", "auto:anniversary": "Un an déjà",
    "auto:dormant": "Client à revoir", "auto:dates": "Date à retenir", direct: "Message direct", campaign: "Campagne",
  };

  function mlJournalHtml() {
    var r = (mailingState.overview && mailingState.overview.recent) || [];
    if (!r.length) return '<p class="ad-hint">Rien envoyé pour l\'instant : les relances et campagnes apparaîtront ici, avec les clics.</p>';
    return '<div class="ad-table-wrap"><table class="ad-table ad-cl-ledger"><thead><tr><th>Date</th><th>Client</th><th>Objet</th><th>Type</th><th>Suivi</th></tr></thead><tbody>' +
      r.map(function (x) {
        return "<tr><td>" + esc(clShort(x.sentAt)) + '</td><td><a href="' + clHref(x.email) + '">' + esc(x.email) + "</a></td><td>" + esc(x.subject) + "</td>" +
          "<td>" + esc(x.kind === "campaign" ? "Campagne · " + x.campaign : ML_KIND_LABELS[x.kind] || x.kind) + "</td>" +
          "<td>" + (x.status === "failed" ? '<span class="ad-badge ad-badge-expired">Non parti</span>' : x.status === "skipped" ? '<span class="ad-badge">Désinscrit</span>' : x.clicked ? '<span class="ad-badge ad-badge-validated">Cliqué</span>' : '<span class="ad-hint">Envoyé</span>') + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  // Message direct à un client (fiche client, dates à retenir, client à
  // revoir) : envoyé par Holypixx au nom du studio, au lieu de la messagerie.
  function openDirectMail(email, name, message) {
    var modal = document.getElementById("ad-ml-direct");
    if (!modal) {
      modal = document.createElement("div");
      modal.className = "ad-modal-backdrop";
      modal.id = "ad-ml-direct";
      modal.hidden = true;
      modal.innerHTML = '<div class="ad-modal ad-ml-direct" role="dialog" aria-modal="true" aria-labelledby="ad-ml-direct-title"><h2 id="ad-ml-direct-title">Écrire</h2>' +
        '<form id="ad-ml-direct-form" novalidate><p class="ad-hint" id="ad-ml-direct-to"></p>' +
        '<label class="ad-field"><span>Objet</span><input name="subject" maxlength="160" required /></label>' +
        '<label class="ad-field"><span>Message</span><textarea name="body" rows="10" maxlength="6000" required></textarea></label>' +
        '<p class="ad-hint">Envoyé au nom de votre studio, avec un lien de désinscription ; sa réponse arrive dans votre boîte e-mail.</p>' +
        '<div class="ad-modal-actions"><button type="button" class="ad-btn" data-close-modal>Annuler</button><button type="submit" class="ad-btn ad-btn-primary">Envoyer</button></div></form></div>';
      document.body.appendChild(modal);
      document.getElementById("ad-ml-direct-form").addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = e.currentTarget;
        var btn = f.querySelector("button[type=submit]");
        btn.disabled = true;
        try {
          await api("POST", "/mailing/send", { email: f.dataset.email, subject: f.elements.subject.value, body: f.elements.body.value });
          modal.hidden = true;
          toast("Message envoyé à " + f.dataset.name + ".");
        } catch (err) { toast(err.message, true); }
        btn.disabled = false;
      });
    }
    var form = document.getElementById("ad-ml-direct-form");
    form.dataset.email = email;
    form.dataset.name = name || email;
    document.getElementById("ad-ml-direct-to").textContent = "À " + (name ? name + " · " : "") + email;
    form.elements.subject.value = (message && message.subject) || "";
    form.elements.body.value = (message && message.body) || "Bonjour " + (name ? name.split(" ")[0] : "") + ",\n\n";
    modal.hidden = false;
    setTimeout(function () { (form.elements.subject.value ? form.elements.body : form.elements.subject).focus(); }, 30);
  }

  /* ---------- Démarrage et navigation ---------- */

  /* ---------- Salle de presse ----------
   * Les photos d'un événement (concert, festival, conférence, reportage)
   * partagées avec le commanditaire, l'artiste, les médias et les sponsors :
   * chacun son lien, sa licence, et le crédit du studio inscrit dans chaque
   * fichier (voir worker/src/press.js). */

  var pressState = { data: null, detail: null, slug: "", tab: "photos", filter: "all", selected: {}, openPhoto: "", creating: false, editingTpl: "" };

  function PRESS_ROLES() { return [
    ["client", L("Commanditaire", "Client", "Opdrachtgever"), L("valide les photos, licence communication", "approves photos, communications licence", "keurt foto's goed, communicatielicentie")],
    ["validator", L("Artiste ou management", "Artist or management", "Artiest of management"), L("valide les photos avant diffusion", "approves photos before release", "keurt foto's goed vóór verspreiding")],
    ["press", L("Média", "Media", "Media"), L("photos validées, usage éditorial", "approved photos, editorial use", "goedgekeurde foto's, redactioneel gebruik")],
    ["sponsor", L("Sponsor", "Sponsor", "Sponsor"), L("seulement ses photos (étiquette)", "only its photos (tag)", "alleen eigen foto's (label)")],
    ["partner", L("Partenaire", "Partner", "Partner"), L("photos validées, licence au choix", "approved photos, licence of your choice", "goedgekeurde foto's, licentie naar keuze")],
  ]; }
  function pressRoleLabel(role) {
    var r = PRESS_ROLES().filter(function (x) { return x[0] === role; })[0];
    return r ? r[1] : role;
  }
  function PRESS_PEOPLE() { return [
    ["unknown", L("À préciser", "To be checked", "Na te gaan")],
    ["none", L("Personne de reconnaissable", "No recognisable person", "Geen herkenbare persoon")],
    ["release", L("Autorisation signée", "Signed release", "Ondertekende toestemming")],
    ["editorial", L("Usage éditorial seulement", "Editorial use only", "Alleen redactioneel gebruik")],
    ["minor", L("Mineur (autorisation parentale)", "Minor (parental consent)", "Minderjarige (ouderlijke toestemming)")],
  ]; }
  function PRESS_USAGES() { return [
    ["print", L("Presse écrite", "Print press", "Geschreven pers")], ["web", L("Web et médias en ligne", "Web and online media", "Web en online media")],
    ["social", L("Réseaux sociaux", "Social media", "Sociale media")], ["tv", L("Télévision et vidéo", "TV and video", "Televisie en video")],
    ["newsletter", L("Newsletters", "Newsletters", "Nieuwsbrieven")], ["internal", L("Communication interne", "Internal communications", "Interne communicatie")],
    ["advertising", L("Publicité", "Advertising", "Reclame")], ["social_ads", L("Publicités sur les réseaux", "Social media ads", "Advertenties op sociale media")],
    ["ooh", L("Affichage", "Billboards", "Affichage")],
  ]; }
  function PRESS_TERRITORIES() { return [
    ["world", L("Monde entier", "Worldwide", "Wereldwijd")], ["europe", L("Union européenne", "European Union", "Europese Unie")],
    ["benelux", L("Benelux", "Benelux", "Benelux")], ["belgium", L("Belgique", "Belgium", "België")],
    ["france", L("France", "France", "Frankrijk")], ["netherlands", L("Pays-Bas", "Netherlands", "Nederland")],
  ]; }
  function PRESS_KINDS() { return { editorial: L("Usage éditorial", "Editorial use", "Redactioneel gebruik"), communication: L("Communication", "Communications", "Communicatie"), advertising: L("Publicité", "Advertising", "Reclame") }; }
  function PRESS_STATES() { return {
    draft: L("Préparation", "Preparing", "Voorbereiding"), review: L("En validation", "In review", "In goedkeuring"),
    live: L("Publiée", "Published", "Gepubliceerd"), closed: L("Fermée", "Closed", "Gesloten"),
  }; }
  function PRESS_STATUS() { return { pending: L("À valider", "To approve", "Goed te keuren"), approved: L("Validée", "Approved", "Goedgekeurd"), rejected: L("Refusée", "Rejected", "Afgekeurd") }; }

  function pressDate(ts, withTime) {
    if (!ts) return "";
    var o = { day: "numeric", month: "short", year: "numeric" };
    if (withTime) { o.hour = "2-digit"; o.minute = "2-digit"; }
    return new Date(ts * 1000).toLocaleString(locale(), o);
  }
  function pressLocalInput(ts) {
    if (!ts) return "";
    var d = new Date(ts * 1000);
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function pressThumb(id, extraClass) {
    return '<span class="ad-pr-thumb ' + (extraClass || "") + '">' + [0, 1].map(function (row) {
      return [0, 1].map(function (col) { return '<img loading="lazy" alt="" src="/local/tiles/' + esc(id) + "/0/" + col + "/" + row + '" />'; }).join("");
    }).join("") + "</span>";
  }
  function pressChip(state) {
    return '<span class="ad-pr-state ad-pr-state-' + esc(state) + '">' + esc(PRESS_STATES()[state] || state) + "</span>";
  }
  function copyText(text, done) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
      toast(done || L("Lien copié.", "Link copied.", "Link gekopieerd."));
    }).catch(function () { window.prompt(L("Copiez ce lien :", "Copy this link:", "Kopieer deze link:"), text); });
  }

  async function renderPress(skipHash) {
    if (!skipHash && location.hash !== "#/presse") history.pushState(null, "", "#/presse");
    setActiveTab("press");
    pressState.slug = "";
    if (!pressState.data) el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…", "Laden…") + "</p>";
    var data;
    try {
      data = await api("GET", "/press");
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Salle de presse indisponible", "Press room unavailable", "Perskamer niet beschikbaar") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== "#/presse") return;
    pressState.data = data;
    paintPressList(data);
  }

  function pressStepsHtml() {
    var steps = [
      [L("Déposez", "Upload", "Upload"), L("Vos JPEG gardent leur HD et leurs légendes IPTC.", "Your JPEGs keep their full resolution and IPTC captions.", "Je JPEG's behouden hun volle resolutie en IPTC-bijschriften.")],
      [L("Faites valider", "Get approval", "Laat goedkeuren"), L("Le commanditaire ou l'artiste valide photo par photo.", "The client or artist approves photo by photo.", "De opdrachtgever of artiest keurt foto per foto goed.")],
      [L("Publiez", "Publish", "Publiceer"), L("Médias et sponsors reçoivent leur lien, à l'heure de l'embargo.", "Media and sponsors get their link, at embargo time.", "Media en sponsors krijgen hun link, op het uur van het embargo.")],
      [L("Gardez la preuve", "Keep the proof", "Bewaar het bewijs"), L("Licence signée, crédit dans chaque fichier, journal des téléchargements.", "Signed licence, credit in every file, download log.", "Ondertekende licentie, vermelding in elk bestand, downloadlogboek.")],
    ];
    return '<ol class="ad-pr-steps">' + steps.map(function (s, i) {
      return "<li><span class=\"ad-pr-step-n\">" + (i + 1) + "</span><b>" + esc(s[0]) + "</b><span>" + esc(s[1]) + "</span></li>";
    }).join("") + "</ol>";
  }

  function pressEventFormHtml(ev, isNew) {
    ev = ev || {};
    var langs = [["fr", "Français"], ["en", "English"], ["nl", "Nederlands"]];
    return '<form class="ad-pr-form" id="' + (isNew ? "ad-pr-create" : "ad-pr-settings") + '">' +
      '<div class="ad-pr-grid">' +
      '<label class="ad-field ad-pr-wide"><span>' + L("Nom de l'événement", "Event name", "Naam van het evenement") + '</span><input name="title" required maxlength="120" value="' + esc(ev.title || "") + '" placeholder="' + esc(L("ex. Festival des Lumières 2026, concert de clôture", "e.g. Festival of Lights 2026, closing concert", "bv. Lichtfestival 2026, slotconcert")) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Date", "Date", "Datum") + '</span><input type="date" name="eventDate" value="' + esc(ev.eventDate || "") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Lieu", "Venue", "Locatie") + '</span><input name="venue" maxlength="160" value="' + esc(ev.venue || "") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Ville", "City", "Stad") + '</span><input name="city" maxlength="120" value="' + esc(ev.city || "") + '" /></label>' +
      '<label class="ad-field"><span>' + L("Organisateur ou commanditaire", "Organiser or client", "Organisator of opdrachtgever") + '</span><input name="organiser" maxlength="160" value="' + esc(ev.organiser || "") + '" /></label>' +
      '<label class="ad-field ad-pr-wide"><span>' + L("Crédit imposé", "Mandatory credit", "Verplichte vermelding") + ' <small>' + L("écrit dans chaque fichier livré", "written into every delivered file", "in elk geleverd bestand geschreven") + '</small></span><input name="creditLine" maxlength="160" value="' + esc(ev.creditLine || "") + '" placeholder="' + esc(L("Votre studio / Organisateur", "Your studio / Organiser", "Jouw studio / Organisator")) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Embargo (médias et sponsors)", "Embargo (media and sponsors)", "Embargo (media en sponsors)") + '</span><input type="datetime-local" name="embargo" value="' + esc(pressLocalInput(ev.embargoAt)) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Langue de la salle de presse", "Press room language", "Taal van de perskamer") + '</span><select name="language">' + langs.map(function (l) { return '<option value="' + l[0] + '"' + ((ev.language || LANG) === l[0] ? " selected" : "") + ">" + l[1] + "</option>"; }).join("") + "</select></label>" +
      (isNew ? "" : '<label class="ad-field ad-pr-wide"><span>' + L("Présentation (page d'accréditation)", "Description (accreditation page)", "Beschrijving (accreditatiepagina)") + '</span><textarea name="description" rows="3" maxlength="2000">' + esc(ev.description || "") + "</textarea></label>") +
      "</div>" +
      '<div class="ad-pr-checks">' +
      '<label class="ad-check"><input type="checkbox" name="approvalRequired"' + (ev.approvalRequired === false ? "" : " checked") + " /> " + L("Validation photo par photo avant diffusion", "Photo-by-photo approval before release", "Foto per foto goedkeuren vóór verspreiding") + "</label>" +
      '<label class="ad-check"><input type="checkbox" name="accreditationOpen"' + (ev.accreditationOpen ? " checked" : "") + " /> " + L("Les médias peuvent demander une accréditation en ligne", "Media can request accreditation online", "Media kunnen online een accreditatie aanvragen") + "</label>" +
      '<label class="ad-check"><input type="checkbox" name="aiReservation"' + (ev.aiReservation === false ? "" : " checked") + " /> " + L("Refuser l'entraînement d'IA (écrit dans les fichiers)", "Opt out of AI training (written into the files)", "Weiger AI-training (in de bestanden geschreven)") + "</label>" +
      "</div>" +
      '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary">' + (isNew ? L("Créer la salle de presse", "Create the press room", "Perskamer aanmaken") : L("Enregistrer", "Save", "Opslaan")) + "</button>" +
      (isNew ? '<button type="button" class="ad-btn" id="ad-pr-cancel">' + L("Annuler", "Cancel", "Annuleren") + "</button>" : "") + "</div></form>";
  }

  function pressFormBody(form) {
    var f = form.elements;
    var embargo = f.embargo && f.embargo.value ? Math.floor(new Date(f.embargo.value).getTime() / 1000) : null;
    var body = {
      title: f.title.value.trim(), eventDate: f.eventDate.value, venue: f.venue.value, city: f.city.value, organiser: f.organiser.value,
      creditLine: f.creditLine.value, embargoAt: embargo, language: f.language.value,
      approvalRequired: f.approvalRequired.checked, accreditationOpen: f.accreditationOpen.checked, aiReservation: f.aiReservation.checked,
    };
    if (f.description) body.description = f.description.value;
    return body;
  }

  function paintPressList(data) {
    var events = data.events || [];
    el.view.innerHTML =
      '<header class="ad-detail-header"><div><h2>' + L("Salle de presse", "Press room", "Perskamer") + "</h2>" +
      '<p class="ad-hint">' + L("Concert, festival, conférence, reportage : partagez les photos avec le commanditaire, l'artiste, les médias et les sponsors. Chacun son accès, sa licence, et votre crédit inscrit dans chaque fichier.",
        "Concert, festival, conference, assignment: share the photos with the client, the artist, the media and sponsors. Each gets their own access and licence, with your credit written into every file.",
        "Concert, festival, conferentie, reportage: deel de foto's met de opdrachtgever, de artiest, de media en sponsors. Elk met een eigen toegang en licentie, en jouw vermelding in elk bestand.") + "</p></div>" +
      (data.enabled && !pressState.creating ? '<button type="button" class="ad-btn ad-btn-primary" id="ad-pr-new">' + L("+ Nouvel événement", "+ New event", "+ Nieuw evenement") + "</button>" : "") +
      "</header>" +
      (!data.enabled ? '<p class="ad-banner ad-banner-muted">' + L("La salle de presse est incluse dans la formule Pro.", "The press room is included in the Pro plan.", "De perskamer is inbegrepen in het Pro-abonnement.") + ' <button type="button" class="ad-link-btn" id="ad-pr-plans">' + L("Voir les formules", "See plans", "Bekijk de abonnementen") + "</button></p>" : "") +
      (pressState.creating ? '<section class="ad-pr-card"><h3>' + L("Nouvel événement", "New event", "Nieuw evenement") + "</h3>" + pressEventFormHtml({}, true) + "</section>" : "") +
      (events.length
        ? '<section><div class="ad-section-header"><h3>' + L("Vos événements", "Your events", "Jouw evenementen") + "</h3></div><div class=\"ad-pr-events\">" + events.map(function (e) {
            return '<a class="ad-pr-event" href="#/presse/' + encodeURIComponent(e.slug) + '" data-pr-open="' + esc(e.slug) + '">' +
              (e.coverId ? pressThumb(e.coverId, "ad-pr-cover") : '<span class="ad-pr-thumb ad-pr-cover ad-pr-empty"></span>') +
              '<span class="ad-pr-event-body"><span class="ad-pr-event-top">' + pressChip(e.state) + (e.requestCount ? '<span class="ad-pr-badge">' + L(e.requestCount + " demande(s)", e.requestCount + " request(s)", e.requestCount + " aanvra(a)g(en)") + "</span>" : "") + "</span>" +
              "<b>" + esc(e.title) + "</b><em>" + esc([e.eventDate ? new Date(e.eventDate + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "", e.venue, e.city].filter(Boolean).join(" · ")) + "</em>" +
              '<span class="ad-pr-event-stats"><span>' + L(e.photoCount + " photos", e.photoCount + " photos", e.photoCount + " foto's") + "</span><span>" +
              L(e.approvedCount + " validées", e.approvedCount + " approved", e.approvedCount + " goedgekeurd") + "</span><span>" +
              L(e.recipientCount + " destinataires", e.recipientCount + " recipients", e.recipientCount + " ontvangers") + "</span><span>" +
              L(e.downloadCount + " téléchargements", e.downloadCount + " downloads", e.downloadCount + " downloads") + "</span></span></span></a>";
          }).join("") + "</div></section>"
        : (!pressState.creating ? '<section class="ad-pr-intro">' + pressStepsHtml() + "</section>" : ""));
    var plans = document.getElementById("ad-pr-plans");
    if (plans) plans.addEventListener("click", function () { renderSubscription(); });
    var nb = document.getElementById("ad-pr-new");
    if (nb) nb.addEventListener("click", function () { pressState.creating = true; paintPressList(data); document.querySelector("#ad-pr-create [name=title]").focus(); });
    var cancel = document.getElementById("ad-pr-cancel");
    if (cancel) cancel.addEventListener("click", function () { pressState.creating = false; paintPressList(data); });
    var form = document.getElementById("ad-pr-create");
    if (form) form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var btn = form.querySelector("[type=submit]");
      btn.disabled = true;
      try {
        var created = await api("POST", "/press", pressFormBody(form));
        pressState.creating = false;
        toast(L("Salle de presse créée : ajoutez vos photos.", "Press room created: add your photos.", "Perskamer aangemaakt: voeg je foto's toe."));
        renderPressEvent(created.slug);
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
      }
    });
    el.view.querySelectorAll("[data-pr-open]").forEach(function (a) {
      a.addEventListener("click", function (e) { e.preventDefault(); renderPressEvent(a.getAttribute("data-pr-open")); });
    });
  }

  async function renderPressEvent(slug, skipHash) {
    var hash = "#/presse/" + encodeURIComponent(slug);
    if (!skipHash && location.hash !== hash) history.pushState(null, "", hash);
    setActiveTab("press");
    if (pressState.slug !== slug) {
      pressState.slug = slug;
      pressState.tab = "photos";
      pressState.filter = "all";
      pressState.selected = {};
      pressState.openPhoto = "";
      pressState.detail = null;
      el.view.innerHTML = '<p class="ad-loading">' + L("Chargement…", "Loading…", "Laden…") + "</p>";
    }
    var detail;
    try {
      detail = await api("GET", "/press/" + encodeURIComponent(slug));
    } catch (err) {
      el.view.innerHTML = '<div class="ad-error-panel"><h2>' + L("Salle de presse introuvable", "Press room not found", "Perskamer niet gevonden") + "</h2><p>" + esc(err.message) + "</p></div>";
      return;
    }
    if (location.hash !== hash) return;
    uploads.titles[slug] = detail.event.title;
    pressState.detail = detail;
    paintPressEvent(detail);
  }

  function pressRefresh() {
    if (pressState.slug) renderPressEvent(pressState.slug, true);
  }

  function pressStageActions(ev) {
    var b = function (action, text, primary) {
      return '<button type="button" class="ad-btn' + (primary ? " ad-btn-primary" : "") + '" data-pr-stage="' + action + '">' + text + "</button>";
    };
    if (ev.state === "draft") return b("review", L("Envoyer pour validation", "Send for approval", "Verzenden ter goedkeuring"), ev.approvalRequired) + b("publish", L("Publier pour les médias", "Publish to the media", "Publiceren voor de media"), !ev.approvalRequired);
    if (ev.state === "review") return b("publish", L("Publier pour les médias", "Publish to the media", "Publiceren voor de media"), true);
    if (ev.state === "live") return b("close", L("Fermer la salle", "Close the room", "Perskamer sluiten"));
    return b("reopen", L("Rouvrir", "Reopen", "Heropenen"), true);
  }

  function pressProgressHtml(d) {
    var ev = d.event;
    var total = d.photos.length;
    var approved = d.photos.filter(function (p) { return p.status === "approved"; }).length;
    var now = Date.now() / 1000;
    var embargo = ev.embargoAt && ev.embargoAt > now;
    var steps = [
      { done: total > 0, title: L("Photos", "Photos", "Foto's"), sub: L(total + " déposée(s)", total + " uploaded", total + " geüpload") },
      { done: ev.approvalRequired ? total > 0 && approved === total - d.photos.filter(function (p) { return p.status === "rejected"; }).length && approved > 0 : true, title: L("Validation", "Approval", "Goedkeuring"),
        sub: ev.approvalRequired ? L(approved + " / " + total + " validée(s)", approved + " / " + total + " approved", approved + " / " + total + " goedgekeurd") : L("non demandée", "not required", "niet vereist") },
      { done: Boolean(ev.publishedAt), title: L("Diffusion", "Release", "Verspreiding"),
        sub: ev.publishedAt ? (embargo ? L("embargo : " + pressDate(ev.embargoAt, true), "embargo: " + pressDate(ev.embargoAt, true), "embargo: " + pressDate(ev.embargoAt, true)) : L("en ligne", "live", "online")) : (ev.embargoAt ? L("embargo : " + pressDate(ev.embargoAt, true), "embargo: " + pressDate(ev.embargoAt, true), "embargo: " + pressDate(ev.embargoAt, true)) : L("pas encore", "not yet", "nog niet")) },
      { done: d.downloads.length > 0, title: L("Suivi", "Tracking", "Opvolging"), sub: L(d.downloads.length + " téléchargement(s)", d.downloads.length + " download(s)", d.downloads.length + " download(s)") },
    ];
    var nextFound = false;
    return '<ol class="ad-pr-progress">' + steps.map(function (s) {
      var cls = s.done ? "is-done" : (!nextFound ? (nextFound = true, "is-next") : "");
      return '<li class="' + cls + '"><b><span class="ad-pr-progress-mark">' + (s.done ? "✓" : "") + "</span>" + esc(s.title) + "</b><span>" + esc(s.sub) + "</span></li>";
    }).join("") + "</ol>";
  }

  function paintPressEvent(d) {
    var ev = d.event;
    var tabs = [
      ["photos", L("Photos", "Photos", "Foto's") + " (" + d.photos.length + ")"],
      ["people", L("Destinataires", "Recipients", "Ontvangers") + " (" + d.recipients.filter(function (r) { return r.status === "active"; }).length + ")" + (d.recipients.some(function (r) { return r.status === "pending"; }) ? " •" : "")],
      ["licences", L("Licences", "Licences", "Licenties")],
      ["journal", L("Journal", "Log", "Logboek")],
      ["settings", L("Réglages", "Settings", "Instellingen")],
    ];
    el.view.innerHTML =
      '<p class="ad-back"><a href="#/presse" id="ad-pr-back">← ' + L("Salle de presse", "Press room", "Perskamer") + "</a></p>" +
      '<header class="ad-detail-header ad-pr-head"><div><h2>' + esc(ev.title) + "</h2>" +
      '<p class="ad-hint">' + pressChip(ev.state) + " " + esc([ev.eventDate ? new Date(ev.eventDate + "T12:00:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" }) : "", ev.venue, ev.city].filter(Boolean).join(" · ")) +
      (ev.creditLine ? ' · <span class="ad-pr-credit">© ' + esc(ev.creditLine) + "</span>" : "") + "</p></div>" +
      (d.enabled ? '<div class="ad-pr-actions">' + pressStageActions(ev) + "</div>" : "") + "</header>" +
      (!d.enabled ? '<p class="ad-banner ad-banner-muted">' + L("La salle de presse est incluse dans la formule Pro.", "The press room is included in the Pro plan.", "De perskamer is inbegrepen in het Pro-abonnement.") + "</p>" : "") +
      pressProgressHtml(d) +
      '<nav class="ad-pr-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" class="ad-pr-tab' + (pressState.tab === t[0] ? " is-on" : "") + '" aria-selected="' + (pressState.tab === t[0]) + '" data-pr-tab="' + t[0] + '">' + esc(t[1]) + "</button>";
      }).join("") + "</nav>" +
      '<div id="ad-pr-panel">' + pressPanelHtml(d) + "</div>";
    document.getElementById("ad-pr-back").addEventListener("click", function (e) { e.preventDefault(); renderPress(); });
    el.view.querySelectorAll("[data-pr-tab]").forEach(function (b) {
      b.addEventListener("click", function () { pressState.tab = b.getAttribute("data-pr-tab"); paintPressEvent(d); pressRefresh(); });
    });
    el.view.querySelectorAll("[data-pr-stage]").forEach(function (b) {
      b.addEventListener("click", function () { pressStage(d, b.getAttribute("data-pr-stage"), b); });
    });
    bindPressPanel(d);
  }

  function pressStage(d, action, btn) {
    var ev = d.event;
    var validators = d.recipients.filter(function (r) { return r.status === "active" && (r.role === "client" || r.role === "validator"); }).length;
    var media = d.recipients.filter(function (r) { return r.status === "active" && ["press", "sponsor", "partner"].indexOf(r.role) !== -1; }).length;
    var texts = {
      review: L("Ouvrir la validation ? " + validators + " personne(s) (commanditaire, artiste) reçoivent leur lien par e-mail.", "Open approval? " + validators + " person(s) (client, artist) get their link by email.", "Goedkeuring openen? " + validators + " persoon/personen (opdrachtgever, artiest) krijgen hun link per e-mail."),
      publish: L("Publier pour les médias ? " + media + " destinataire(s) reçoivent leur lien" + (ev.embargoAt && ev.embargoAt > Date.now() / 1000 ? " ; les photos s'afficheront à la fin de l'embargo (" + pressDate(ev.embargoAt, true) + ")." : "."),
        "Publish to the media? " + media + " recipient(s) get their link" + (ev.embargoAt && ev.embargoAt > Date.now() / 1000 ? "; the photos will appear when the embargo ends (" + pressDate(ev.embargoAt, true) + ")." : "."),
        "Publiceren voor de media? " + media + " ontvanger(s) krijgen hun link" + (ev.embargoAt && ev.embargoAt > Date.now() / 1000 ? "; de foto's verschijnen na het embargo (" + pressDate(ev.embargoAt, true) + ")." : ".")),
      close: L("Fermer la salle de presse ? Plus personne ne pourra télécharger ; les licences et le journal restent.", "Close the press room? Nobody can download any more; licences and the log are kept.", "Perskamer sluiten? Niemand kan nog downloaden; licenties en logboek blijven bewaard."),
      reopen: "",
    };
    var go = async function () {
      btn.disabled = true;
      try {
        var res = await api("POST", "/press/" + encodeURIComponent(pressState.slug) + "/" + action, {});
        toast(action === "close" ? L("Salle de presse fermée.", "Press room closed.", "Perskamer gesloten.") : action === "reopen" ? L("Salle de presse rouverte.", "Press room reopened.", "Perskamer heropend.")
          : L((res.sent || 0) + " invitation(s) envoyée(s).", (res.sent || 0) + " invitation(s) sent.", (res.sent || 0) + " uitnodiging(en) verzonden."));
        pressRefresh();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
      }
    };
    if (texts[action]) confirmAction(texts[action], go);
    else go();
  }

  function pressPanelHtml(d) {
    if (pressState.tab === "people") return pressPeopleHtml(d);
    if (pressState.tab === "licences") return pressLicencesHtml(d);
    if (pressState.tab === "journal") return pressJournalHtml(d);
    if (pressState.tab === "settings") return pressSettingsHtml(d);
    return pressPhotosHtml(d);
  }

  function bindPressPanel(d) {
    if (pressState.tab === "people") return bindPressPeople(d);
    if (pressState.tab === "licences") return bindPressLicences(d);
    if (pressState.tab === "journal") return;
    if (pressState.tab === "settings") return bindPressSettings(d);
    return bindPressPhotos(d);
  }

  /* --- Photos --- */

  function pressPhotosHtml(d) {
    var f = pressState.filter;
    var list = d.photos.filter(function (p) { return f === "all" || p.status === f; });
    var count = function (s) { return d.photos.filter(function (p) { return p.status === s; }).length; };
    var sel = Object.keys(pressState.selected).filter(function (id) { return pressState.selected[id]; });
    return '<section class="ad-pr-upload">' +
      '<label id="ad-dropzone" class="ad-dropzone ad-pr-dropzone"><input type="file" id="ad-file-input" accept="image/jpeg,image/png,image/tiff" multiple hidden />' +
      "<b>" + L("Déposez les photos de l'événement", "Drop the event photos here", "Sleep de foto's van het evenement hierheen") + "</b><span>" +
      L("JPEG en pleine définition : légendes et crédits IPTC (Photo Mechanic, Lightroom) repris automatiquement. Les aperçus sont filigranés « aperçu presse ».",
        "Full-resolution JPEGs: IPTC captions and credits (Photo Mechanic, Lightroom) are picked up automatically. Previews are watermarked “press preview”.",
        "JPEG's in volle resolutie: IPTC-bijschriften en -vermeldingen (Photo Mechanic, Lightroom) worden automatisch overgenomen. Voorbeelden krijgen een watermerk “perspreview”.") +
      "</span></label>" +
      '<div id="ad-upload-queue" class="ad-upload-queue" data-slug="' + esc(pressState.slug) + '"></div></section>' +
      (d.photos.length
        ? '<div class="ad-pr-toolbar"><div class="ad-pr-filters">' +
          [["all", L("Toutes", "All", "Alle"), d.photos.length], ["pending", L("À valider", "To approve", "Goed te keuren"), count("pending")], ["approved", L("Validées", "Approved", "Goedgekeurd"), count("approved")], ["rejected", L("Refusées", "Rejected", "Afgekeurd"), count("rejected")]].map(function (x) {
            return '<button type="button" class="ad-pr-filter' + (f === x[0] ? " is-on" : "") + '" data-pr-filter="' + x[0] + '">' + esc(x[1]) + " <span>" + x[2] + "</span></button>";
          }).join("") + "</div>" +
          '<div class="ad-pr-bulk">' +
          '<label class="ad-check"><input type="checkbox" id="ad-pr-all"' + (list.length && sel.length === list.length ? " checked" : "") + " /> " + (sel.length ? L(sel.length + " sélectionnée(s)", sel.length + " selected", sel.length + " geselecteerd") : L("Tout sélectionner", "Select all", "Alles selecteren")) + "</label>" +
          (sel.length
            ? '<button type="button" class="ad-btn ad-btn-small" data-pr-bulk="approved">' + L("Valider", "Approve", "Goedkeuren") + "</button>" +
              '<button type="button" class="ad-btn ad-btn-small" data-pr-bulk="rejected">' + L("Refuser", "Reject", "Afkeuren") + "</button>" +
              '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-bulk="pending">' + L("Remettre à valider", "Back to review", "Terug naar goedkeuring") + "</button>" +
              '<select class="ad-pr-people-bulk" id="ad-pr-people-bulk" aria-label="' + esc(L("Droit à l'image", "Image rights", "Portretrecht")) + '"><option value="">' + L("Droit à l'image…", "Image rights…", "Portretrecht…") + "</option>" + PRESS_PEOPLE().map(function (p) { return '<option value="' + p[0] + '">' + esc(p[1]) + "</option>"; }).join("") + "</select>" +
              '<input class="ad-pr-tags-bulk" id="ad-pr-tags-bulk" placeholder="' + esc(L("Étiquettes (ex. acme)", "Tags (e.g. acme)", "Labels (bv. acme)")) + '" /><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" id="ad-pr-tags-apply">' + L("Étiqueter", "Tag", "Labelen") + "</button>"
            : "") +
          "</div></div>" +
          '<div class="ad-pr-photos">' + list.map(function (p) { return pressPhotoCard(p); }).join("") + "</div>" +
          (pressState.openPhoto ? "" : "")
        : '<p class="ad-hint">' + L("Aucune photo pour l'instant.", "No photos yet.", "Nog geen foto's.") + "</p>");
  }

  function pressPhotoCard(p) {
    var on = Boolean(pressState.selected[p.id]);
    var people = PRESS_PEOPLE().filter(function (x) { return x[0] === p.people; })[0];
    var open = pressState.openPhoto === p.id;
    return '<article class="ad-pr-photo is-' + esc(p.status) + (on ? " is-selected" : "") + (open ? " is-open" : "") + '" data-pr-photo="' + esc(p.id) + '">' +
      '<label class="ad-pr-pick"><input type="checkbox" data-pr-pick="' + esc(p.id) + '"' + (on ? " checked" : "") + ' aria-label="' + esc(L("Sélectionner", "Select", "Selecteren")) + '" /></label>' +
      '<button type="button" class="ad-pr-photo-open" data-pr-edit="' + esc(p.id) + '" style="aspect-ratio:' + p.width + "/" + p.height + '">' + pressThumb(p.id) + "</button>" +
      '<div class="ad-pr-photo-meta"><span class="ad-pr-status ad-pr-status-' + esc(p.status) + '">' + esc(PRESS_STATUS()[p.status]) + "</span>" +
      (p.people !== "unknown" ? '<span class="ad-pr-people ad-pr-people-' + esc(p.people) + '" title="' + esc(people ? people[1] : "") + '">' + esc(people ? people[1] : "") + "</span>" : "") +
      (p.tags ? '<span class="ad-pr-tags">' + esc(p.tags) + "</span>" : "") +
      '<p class="ad-pr-caption">' + esc(p.headline || p.caption || p.hdName || p.sourceName || "") + "</p>" +
      '<p class="ad-pr-file">' + (p.hdSize ? (p.stamped ? "✓ " + L("HD · crédit inscrit au téléchargement", "HD · credit written on download", "HD · vermelding bij download") : "✓ HD") + " · " + (p.hdSize / 1e6).toFixed(1) + " Mo" : "⚠ " + L("Pas de fichier HD", "No HD file", "Geen HD-bestand")) + "</p></div>" +
      (open ? pressPhotoEditor(p) : "") + "</article>";
  }

  function pressPhotoEditor(p) {
    return '<form class="ad-pr-editor" data-pr-form="' + esc(p.id) + '">' +
      '<label class="ad-field"><span>' + L("Titre", "Headline", "Titel") + '</span><input name="headline" maxlength="300" value="' + esc(p.headline) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Légende", "Caption", "Bijschrift") + '</span><textarea name="caption" rows="3" maxlength="2000">' + esc(p.caption) + "</textarea></label>" +
      '<label class="ad-field"><span>' + L("Auteur", "Byline", "Auteur") + '</span><input name="byline" maxlength="200" value="' + esc(p.byline) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Mots-clés", "Keywords", "Trefwoorden") + '</span><input name="keywords" maxlength="1000" value="' + esc(p.keywords) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Étiquettes (sponsors)", "Tags (sponsors)", "Labels (sponsors)") + '</span><input name="tags" maxlength="300" value="' + esc(p.tags) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Droit à l'image", "Image rights", "Portretrecht") + '</span><select name="people">' + PRESS_PEOPLE().map(function (x) { return '<option value="' + x[0] + '"' + (p.people === x[0] ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select></label>" +
      (p.status === "rejected" && p.note ? '<p class="ad-hint">' + L("Motif du refus : ", "Reason: ", "Reden: ") + esc(p.note) + "</p>" : "") +
      '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary ad-btn-small">' + L("Enregistrer", "Save", "Opslaan") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-small" data-pr-one="approved">' + L("Valider", "Approve", "Goedkeuren") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-small" data-pr-one="rejected">' + L("Refuser", "Reject", "Afkeuren") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-close>' + L("Fermer", "Close", "Sluiten") + "</button></div></form>";
  }

  async function pressPatchPhotos(ids, patch) {
    if (!ids.length) return;
    try {
      await api("POST", "/press/" + encodeURIComponent(pressState.slug) + "/photos", Object.assign({ ids: ids }, patch));
      toast(L(ids.length + " photo(s) mise(s) à jour.", ids.length + " photo(s) updated.", ids.length + " foto('s) bijgewerkt."));
      pressRefresh();
    } catch (err) {
      toast(err.message, true);
    }
  }

  function bindPressPhotos(d) {
    var fileInput = document.getElementById("ad-file-input");
    if (fileInput) {
      wireUploads(pressState.slug, d.photos.length);
      attachUploadRows(pressState.slug);
    }
    el.view.querySelectorAll("[data-pr-filter]").forEach(function (b) {
      b.addEventListener("click", function () { pressState.filter = b.getAttribute("data-pr-filter"); pressState.selected = {}; paintPressEvent(d); });
    });
    var all = document.getElementById("ad-pr-all");
    if (all) all.addEventListener("change", function () {
      pressState.selected = {};
      if (all.checked) d.photos.filter(function (p) { return pressState.filter === "all" || p.status === pressState.filter; }).forEach(function (p) { pressState.selected[p.id] = true; });
      paintPressEvent(d);
    });
    el.view.querySelectorAll("[data-pr-pick]").forEach(function (c) {
      c.addEventListener("change", function () { pressState.selected[c.getAttribute("data-pr-pick")] = c.checked; paintPressEvent(d); });
    });
    var selectedIds = function () { return Object.keys(pressState.selected).filter(function (id) { return pressState.selected[id]; }); };
    el.view.querySelectorAll("[data-pr-bulk]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ids = selectedIds();
        pressState.selected = {};
        pressPatchPhotos(ids, { status: b.getAttribute("data-pr-bulk") });
      });
    });
    var peopleBulk = document.getElementById("ad-pr-people-bulk");
    if (peopleBulk) peopleBulk.addEventListener("change", function () { if (peopleBulk.value) pressPatchPhotos(selectedIds(), { people: peopleBulk.value }); });
    var tagsApply = document.getElementById("ad-pr-tags-apply");
    if (tagsApply) tagsApply.addEventListener("click", function () { pressPatchPhotos(selectedIds(), { tags: document.getElementById("ad-pr-tags-bulk").value }); });
    el.view.querySelectorAll("[data-pr-edit]").forEach(function (b) {
      b.addEventListener("click", function () { var id = b.getAttribute("data-pr-edit"); pressState.openPhoto = pressState.openPhoto === id ? "" : id; paintPressEvent(d); });
    });
    el.view.querySelectorAll("[data-pr-form]").forEach(function (form) {
      var id = form.getAttribute("data-pr-form");
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = form.elements;
        try {
          await api("POST", "/press/" + encodeURIComponent(pressState.slug) + "/photos/" + encodeURIComponent(id), {
            headline: f.headline.value, caption: f.caption.value, byline: f.byline.value, keywords: f.keywords.value, tags: f.tags.value, people: f.people.value,
          });
          toast(L("Photo enregistrée.", "Photo saved.", "Foto opgeslagen."));
          pressState.openPhoto = "";
          pressRefresh();
        } catch (err) { toast(err.message, true); }
      });
      form.querySelectorAll("[data-pr-one]").forEach(function (b) {
        b.addEventListener("click", function () { pressPatchPhotos([id], { status: b.getAttribute("data-pr-one") }); });
      });
      form.querySelector("[data-pr-close]").addEventListener("click", function () { pressState.openPhoto = ""; paintPressEvent(d); });
    });
  }

  /* --- Destinataires --- */

  function pressTemplateName(d, family) {
    var t = d.templates.filter(function (x) { return x.family === family; })[0];
    return t ? t.name : "";
  }

  function pressPeopleHtml(d) {
    var pending = d.recipients.filter(function (r) { return r.status === "pending"; });
    var active = d.recipients.filter(function (r) { return r.status !== "pending" && r.status !== "refused"; });
    var ev = d.event;
    return (pending.length
      ? '<section class="ad-pr-card ad-pr-requests"><h3>' + L("Demandes d'accréditation", "Accreditation requests", "Accreditatieaanvragen") + " (" + pending.length + ")</h3>" + pending.map(function (r) {
          return '<div class="ad-pr-request"><div><b>' + esc(r.name) + "</b> · " + esc(r.organisation) + '<span class="ad-hint"> ' + esc(r.email) + (r.pressCard ? " · " + L("carte de presse ", "press card ", "perskaart ") + esc(r.pressCard) : "") + "</span>" +
            (r.message ? '<p class="ad-pr-msg">« ' + esc(r.message) + " »</p>" : "") + "</div>" +
            '<div class="ad-pr-request-actions"><button type="button" class="ad-btn ad-btn-primary ad-btn-small" data-pr-r="accept" data-id="' + esc(r.id) + '">' + L("Accepter", "Accept", "Aanvaarden") + "</button>" +
            '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-r="refuse" data-id="' + esc(r.id) + '">' + L("Refuser", "Decline", "Weigeren") + "</button></div></div>";
        }).join("") + "</section>"
      : "") +
      '<section class="ad-pr-card"><h3>' + L("Ajouter un destinataire", "Add a recipient", "Ontvanger toevoegen") + "</h3>" +
      '<form id="ad-pr-add" class="ad-pr-grid">' +
      '<label class="ad-field"><span>' + L("Rôle", "Role", "Rol") + '</span><select name="role">' + PRESS_ROLES().map(function (r) { return '<option value="' + r[0] + '">' + esc(r[1]) + " — " + esc(r[2]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>' + L("Nom", "Name", "Naam") + '</span><input name="name" maxlength="120" /></label>' +
      '<label class="ad-field"><span>' + L("Organisation ou média", "Organisation or outlet", "Organisatie of medium") + '</span><input name="organisation" maxlength="160" /></label>' +
      '<label class="ad-field"><span>' + L("E-mail", "Email", "E-mail") + '</span><input type="email" name="email" maxlength="200" /></label>' +
      '<label class="ad-field"><span>' + L("Langue", "Language", "Taal") + '</span><select name="lang"><option value="fr">Français</option><option value="en">English</option><option value="nl">Nederlands</option></select></label>' +
      '<label class="ad-field"><span>' + L("Licence", "Licence", "Licentie") + '</span><select name="templateFamily"><option value="">' + L("Selon le rôle", "Based on role", "Volgens de rol") + "</option>" + d.templates.map(function (t) { return '<option value="' + esc(t.family) + '">' + esc(t.name) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field ad-pr-wide"><span>' + L("Voit seulement les photos étiquetées", "Only sees photos tagged", "Ziet alleen foto's met label") + ' <small>' + L("facultatif, ex. le nom du sponsor", "optional, e.g. the sponsor's name", "optioneel, bv. de naam van de sponsor") + '</small></span><input name="tagFilter" maxlength="200" /></label>' +
      '<div class="ad-sc-actions ad-pr-wide"><button type="submit" class="ad-btn ad-btn-primary">' + L("Ajouter", "Add", "Toevoegen") + "</button>" +
      '<span class="ad-hint">' + (ev.state === "draft" ? L("Les invitations partent quand vous ouvrez la validation ou publiez.", "Invitations go out when you open approval or publish.", "Uitnodigingen vertrekken wanneer je de goedkeuring opent of publiceert.")
        : L("La salle est ouverte : l'invitation part tout de suite.", "The room is open: the invitation goes out right away.", "De perskamer is open: de uitnodiging vertrekt meteen.")) + "</span></div></form></section>" +
      (ev.accreditationOpen
        ? '<p class="ad-banner ad-banner-muted">' + L("Page d'accréditation publique : ", "Public accreditation page: ", "Openbare accreditatiepagina: ") + '<a href="' + esc(d.publicUrl) + '" target="_blank" rel="noopener">' + esc(d.publicUrl) + '</a> <button type="button" class="ad-link-btn" id="ad-pr-copy-public">' + L("Copier", "Copy", "Kopiëren") + "</button></p>"
        : "") +
      (active.length
        ? '<section><div class="ad-table-wrap"><table class="ad-table ad-pr-people-table"><thead><tr><th>' + L("Destinataire", "Recipient", "Ontvanger") + "</th><th>" + L("Rôle et licence", "Role and licence", "Rol en licentie") + "</th><th>" + L("Suivi", "Activity", "Activiteit") + '</th><th><span class="ad-visually-hidden">Actions</span></th></tr></thead><tbody>' +
          active.map(function (r) {
            var revoked = r.status === "revoked";
            return '<tr class="' + (revoked ? "is-revoked" : "") + '"><td><b>' + esc(r.name || r.email) + "</b>" + (r.organisation ? "<br><span class=\"ad-hint\">" + esc(r.organisation) + "</span>" : "") + (r.email && r.name ? "<br><span class=\"ad-hint\">" + esc(r.email) + "</span>" : "") + "</td>" +
              "<td>" + esc(pressRoleLabel(r.role)) + "<br><span class=\"ad-hint\">" + esc(pressTemplateName(d, r.templateFamily)) + (r.tagFilter ? " · " + L("étiquette : ", "tag: ", "label: ") + esc(r.tagFilter) : "") + "</span></td>" +
              "<td class=\"ad-pr-track\">" + (revoked ? L("Accès retiré", "Access removed", "Toegang ingetrokken")
                : [r.invitedAt ? L("Invité le ", "Invited ", "Uitgenodigd op ") + pressDate(r.invitedAt) : L("Pas encore invité", "Not invited yet", "Nog niet uitgenodigd"),
                   r.lastSeenAt ? L("Vu le ", "Seen ", "Gezien op ") + pressDate(r.lastSeenAt, true) : "",
                   r.acceptedAt ? "✓ " + L("Licence signée le ", "Licence signed ", "Licentie ondertekend op ") + pressDate(r.acceptedAt) : "",
                   r.downloads ? L(r.downloads + " téléchargement(s)", r.downloads + " download(s)", r.downloads + " download(s)") : ""].filter(Boolean).join("<br>")) + "</td>" +
              '<td class="ad-pr-row-actions">' + (revoked
                ? '<button type="button" class="ad-btn ad-btn-small" data-pr-r="restore" data-id="' + esc(r.id) + '">' + L("Rétablir", "Restore", "Herstellen") + "</button>"
                : '<button type="button" class="ad-btn ad-btn-small" data-pr-copy="' + esc(r.link) + '">' + L("Copier le lien", "Copy link", "Link kopiëren") + "</button>" +
                  (r.email ? '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-r="invite" data-id="' + esc(r.id) + '">' + (r.invitedAt ? L("Renvoyer", "Resend", "Opnieuw sturen") : L("Inviter", "Invite", "Uitnodigen")) + "</button>" : "") +
                  '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-r="revoke" data-id="' + esc(r.id) + '">' + L("Retirer l'accès", "Remove access", "Toegang intrekken") + "</button>") + "</td></tr>";
          }).join("") + "</tbody></table></div></section>"
        : '<p class="ad-hint">' + L("Ajoutez le commanditaire, l'artiste ou son management, puis les médias et sponsors. Chacun reçoit un lien personnel, sans mot de passe ni compte à créer.",
            "Add the client, the artist or their management, then media and sponsors. Each gets a personal link, with no password or account to create.",
            "Voeg de opdrachtgever, de artiest of het management toe, en dan media en sponsors. Elk krijgt een persoonlijke link, zonder wachtwoord of account.") + "</p>");
  }

  function bindPressPeople(d) {
    var form = document.getElementById("ad-pr-add");
    if (form) form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var f = form.elements;
      try {
        var res = await api("POST", "/press/" + encodeURIComponent(pressState.slug) + "/recipients", {
          role: f.role.value, name: f.name.value, organisation: f.organisation.value, email: f.email.value, lang: f.lang.value,
          templateFamily: f.templateFamily.value, tagFilter: f.tagFilter.value,
        });
        toast(res.invited ? L("Destinataire ajouté et invité.", "Recipient added and invited.", "Ontvanger toegevoegd en uitgenodigd.") : L("Destinataire ajouté.", "Recipient added.", "Ontvanger toegevoegd."));
        pressRefresh();
      } catch (err) { toast(err.message, true); }
    });
    var cp = document.getElementById("ad-pr-copy-public");
    if (cp) cp.addEventListener("click", function () { copyText(d.publicUrl); });
    el.view.querySelectorAll("[data-pr-copy]").forEach(function (b) {
      b.addEventListener("click", function () { copyText(b.getAttribute("data-pr-copy")); });
    });
    el.view.querySelectorAll("[data-pr-r]").forEach(function (b) {
      b.addEventListener("click", function () {
        var action = b.getAttribute("data-pr-r");
        var go = async function () {
          try {
            var res = await api("POST", "/press/" + encodeURIComponent(pressState.slug) + "/recipients/" + encodeURIComponent(b.getAttribute("data-id")), { action: action });
            toast(action === "invite" ? (res.sent ? L("Invitation envoyée.", "Invitation sent.", "Uitnodiging verzonden.") : L("L'e-mail n'a pas pu partir : copiez le lien.", "The email could not be sent: copy the link.", "De e-mail kon niet vertrekken: kopieer de link."))
              : action === "accept" ? L("Accréditation acceptée.", "Accreditation accepted.", "Accreditatie aanvaard.")
              : action === "refuse" ? L("Demande refusée.", "Request declined.", "Aanvraag geweigerd.")
              : action === "revoke" ? L("Accès retiré.", "Access removed.", "Toegang ingetrokken.") : L("Accès rétabli.", "Access restored.", "Toegang hersteld."), action === "invite" && !res.sent);
            pressRefresh();
          } catch (err) { toast(err.message, true); }
        };
        if (action === "revoke") confirmAction(L("Retirer l'accès ? Le lien ne fonctionnera plus ; sa licence et ses téléchargements restent au journal.", "Remove access? The link will stop working; their licence and downloads stay in the log.", "Toegang intrekken? De link werkt niet meer; licentie en downloads blijven in het logboek."), go);
        else go();
      });
    });
  }

  /* --- Licences --- */

  function pressTemplateFormHtml(t) {
    return '<form class="ad-pr-tpl-form" data-pr-tpl="' + esc(t.family) + '">' +
      '<div class="ad-pr-grid">' +
      '<label class="ad-field ad-pr-wide"><span>' + L("Nom", "Name", "Naam") + '</span><input name="name" maxlength="120" value="' + esc(t.name) + '" /></label>' +
      '<label class="ad-field"><span>' + L("Type", "Type", "Type") + '</span><select name="kind">' + Object.keys(PRESS_KINDS()).map(function (k) { return '<option value="' + k + '"' + (t.kind === k ? " selected" : "") + ">" + esc(PRESS_KINDS()[k]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>' + L("Territoire", "Territory", "Grondgebied") + '</span><select name="territory">' + PRESS_TERRITORIES().map(function (x) { return '<option value="' + x[0] + '"' + (t.territory === x[0] ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="ad-field"><span>' + L("Durée (mois, 0 = sans limite)", "Term (months, 0 = no limit)", "Duur (maanden, 0 = onbeperkt)") + '</span><input type="number" min="0" max="240" name="durationMonths" value="' + t.durationMonths + '" /></label>' +
      '<label class="ad-field"><span>' + L("Prix indicatif HTVA (0 = inclus)", "Indicative price excl. VAT (0 = included)", "Richtprijs excl. btw (0 = inbegrepen)") + '</span><input type="number" min="0" step="1" name="price" value="' + (t.priceCents / 100) + '" /></label>' +
      "</div>" +
      '<fieldset class="ad-pr-usages"><legend>' + L("Usages permis", "Permitted uses", "Toegestaan gebruik") + "</legend>" + PRESS_USAGES().map(function (u) {
        return '<label class="ad-check"><input type="checkbox" name="usage" value="' + u[0] + '"' + (t.usages.indexOf(u[0]) !== -1 ? " checked" : "") + " /> " + esc(u[1]) + "</label>";
      }).join("") + "</fieldset>" +
      '<label class="ad-check"><input type="checkbox" name="exclusive"' + (t.exclusive ? " checked" : "") + " /> " + L("Licence exclusive", "Exclusive licence", "Exclusieve licentie") + "</label>" +
      '<details class="ad-advanced"><summary>' + L("Clause libre (FR, EN, NL)", "Custom clause (FR, EN, NL)", "Vrije clausule (FR, EN, NL)") + "</summary>" +
      ["fr", "en", "nl"].map(function (l) { return '<label class="ad-field"><span>' + l.toUpperCase() + '</span><textarea name="extra_' + l + '" rows="2" maxlength="2000">' + esc(t.extra[l] || "") + "</textarea></label>"; }).join("") + "</details>" +
      '<div class="ad-sc-actions"><button type="submit" class="ad-btn ad-btn-primary ad-btn-small">' + L("Enregistrer une nouvelle version", "Save as a new version", "Opslaan als nieuwe versie") + "</button>" +
      '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-tpl-cancel>' + L("Annuler", "Cancel", "Annuleren") + "</button></div></form>";
  }

  function pressLicencesHtml(d) {
    var byId = {};
    d.recipients.forEach(function (r) { byId[r.id] = r; });
    return '<p class="ad-hint">' + L("Chaque destinataire accepte sa licence en ligne avant le premier téléchargement. Le texte exact accepté est gardé, avec la date, le nom du signataire et une empreinte : votre preuve. Modifier un modèle crée une nouvelle version ; les licences déjà signées ne changent pas. Ces modèles sont un point de départ, pas un conseil juridique.",
        "Each recipient accepts their licence online before the first download. The exact text accepted is kept, with the date, the signer's name and a fingerprint: your proof. Editing a template creates a new version; licences already signed do not change. These templates are a starting point, not legal advice.",
        "Elke ontvanger aanvaardt online de licentie vóór de eerste download. De exacte aanvaarde tekst wordt bewaard, met datum, naam van de ondertekenaar en een vingerafdruk: jouw bewijs. Een sjabloon aanpassen maakt een nieuwe versie; reeds ondertekende licenties veranderen niet. Deze sjablonen zijn een vertrekpunt, geen juridisch advies.") + "</p>" +
      '<div class="ad-pr-templates">' + d.templates.map(function (t) {
        var editing = pressState.editingTpl === t.family;
        return '<article class="ad-pr-card ad-pr-tpl"><div class="ad-pr-tpl-head"><div><span class="ad-pr-kind ad-pr-kind-' + esc(t.kind) + '">' + esc(PRESS_KINDS()[t.kind] || t.kind) + "</span><h3>" + esc(t.name) + "</h3>" +
          '<p class="ad-hint">' + esc(t.usages.map(function (u) { var x = PRESS_USAGES().filter(function (y) { return y[0] === u; })[0]; return x ? x[1] : u; }).join(", ")) + "<br>" +
          esc((PRESS_TERRITORIES().filter(function (x) { return x[0] === t.territory; })[0] || ["", t.territory])[1]) + " · " +
          (t.durationMonths ? L(t.durationMonths + " mois", t.durationMonths + " months", t.durationMonths + " maanden") : L("sans limite de durée", "no time limit", "onbeperkt")) +
          (t.priceCents ? " · " + (t.priceCents / 100).toLocaleString(locale(), { style: "currency", currency: "EUR" }) : "") + " · v" + t.version + "</p></div>" +
          (editing ? "" : '<div class="ad-pr-tpl-actions"><button type="button" class="ad-btn ad-btn-small" data-pr-tpl-edit="' + esc(t.family) + '">' + L("Modifier", "Edit", "Bewerken") + "</button>" +
            '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-tpl-preview="' + esc(t.family) + '">' + L("Lire le texte", "Read the text", "Lees de tekst") + "</button></div>") + "</div>" +
          (editing ? pressTemplateFormHtml(t) : "") + '<pre class="ad-pr-licence-text" data-pr-preview-box="' + esc(t.family) + '" hidden></pre></article>';
      }).join("") + "</div>" +
      '<section><div class="ad-section-header"><h3>' + L("Licences signées", "Signed licences", "Ondertekende licenties") + " (" + d.licences.length + ")</h3></div>" +
      (d.licences.length
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + L("Signataire", "Signed by", "Ondertekend door") + "</th><th>" + L("Licence", "Licence", "Licentie") + "</th><th>" + L("Date", "Date", "Datum") + "</th><th>" + L("Empreinte", "Fingerprint", "Vingerafdruk") + '</th><th><span class="ad-visually-hidden">Actions</span></th></tr></thead><tbody>' +
          d.licences.map(function (l) {
            return "<tr><td><b>" + esc(l.signerName) + "</b><br><span class=\"ad-hint\">" + esc(l.organisation || (byId[l.recipientId] || {}).organisation || "") + "</span></td><td>" + esc(PRESS_KINDS()[l.kind] || l.kind) +
              (l.expiresAt ? "<br><span class=\"ad-hint\">" + L("jusqu'au ", "until ", "tot ") + pressDate(l.expiresAt) + "</span>" : "") + "</td><td>" + pressDate(l.acceptedAt, true) + '</td><td><code class="ad-pr-sha">' + esc(l.sha256.slice(0, 12)) + "…</code></td>" +
              '<td><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-pr-licence="' + esc(l.id) + '">' + L("Voir", "View", "Bekijken") + "</button></td></tr>";
          }).join("") + "</tbody></table></div>"
        : '<p class="ad-hint">' + L("Aucune licence signée pour l'instant.", "No signed licence yet.", "Nog geen ondertekende licentie.") + "</p>") +
      '<pre class="ad-pr-licence-text" id="ad-pr-licence-view" hidden></pre></section>';
  }

  function bindPressLicences(d) {
    el.view.querySelectorAll("[data-pr-tpl-edit]").forEach(function (b) {
      b.addEventListener("click", function () { pressState.editingTpl = b.getAttribute("data-pr-tpl-edit"); paintPressEvent(d); });
    });
    el.view.querySelectorAll("[data-pr-tpl-cancel]").forEach(function (b) {
      b.addEventListener("click", function () { pressState.editingTpl = ""; paintPressEvent(d); });
    });
    el.view.querySelectorAll("[data-pr-tpl-preview]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var fam = b.getAttribute("data-pr-tpl-preview");
        var box = el.view.querySelector('[data-pr-preview-box="' + fam + '"]');
        if (!box.hidden) { box.hidden = true; return; }
        try {
          var res = await api("GET", "/press/" + encodeURIComponent(pressState.slug) + "/licence-preview?family=" + encodeURIComponent(fam) + "&lang=" + LANG);
          box.textContent = res.text;
          box.hidden = false;
        } catch (err) { toast(err.message, true); }
      });
    });
    el.view.querySelectorAll("[data-pr-tpl]").forEach(function (form) {
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        var f = form.elements;
        var usages = Array.prototype.slice.call(form.querySelectorAll("[name=usage]:checked")).map(function (c) { return c.value; });
        try {
          await api("POST", "/press/templates/" + encodeURIComponent(form.getAttribute("data-pr-tpl")), {
            name: f.name.value, kind: f.kind.value, territory: f.territory.value, durationMonths: Number(f.durationMonths.value) || 0,
            priceCents: Math.round((Number(f.price.value) || 0) * 100), exclusive: f.exclusive.checked, usages: usages,
            extra: { fr: f.extra_fr.value, en: f.extra_en.value, nl: f.extra_nl.value },
          });
          pressState.editingTpl = "";
          toast(L("Nouvelle version enregistrée.", "New version saved.", "Nieuwe versie opgeslagen."));
          pressRefresh();
        } catch (err) { toast(err.message, true); }
      });
    });
    el.view.querySelectorAll("[data-pr-licence]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var box = document.getElementById("ad-pr-licence-view");
        try {
          var res = await api("GET", "/press/" + encodeURIComponent(pressState.slug) + "/licences/" + encodeURIComponent(b.getAttribute("data-pr-licence")));
          var l = res.licence;
          box.textContent = l.text + "\n\n— " + L("Accepté le ", "Accepted on ", "Aanvaard op ") + pressDate(l.acceptedAt, true) + " " + L("par ", "by ", "door ") + l.signerName + (l.signerEmail ? " <" + l.signerEmail + ">" : "") +
            "\nSHA-256 : " + l.sha256 + "\n" + L("Empreinte de connexion : ", "Connection fingerprint: ", "Verbindingsvingerafdruk: ") + l.ipHash + "\n" + l.userAgent;
          box.hidden = false;
          box.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  /* --- Journal --- */

  function pressJournalHtml(d) {
    var byId = {};
    d.recipients.forEach(function (r) { byId[r.id] = r; });
    var photoById = {};
    d.photos.forEach(function (p) { photoById[p.id] = p; });
    var outlets = {};
    d.downloads.forEach(function (x) { outlets[x.recipient_id] = true; });
    var top = {};
    d.downloads.forEach(function (x) { top[x.photo_id] = (top[x.photo_id] || 0) + 1; });
    var best = Object.keys(top).sort(function (a, b) { return top[b] - top[a]; }).slice(0, 4);
    return '<div class="ad-stats">' +
      salesStatHtml(L("Téléchargements", "Downloads", "Downloads"), String(d.downloads.length), "") +
      salesStatHtml(L("Destinataires actifs", "Active recipients", "Actieve ontvangers"), String(Object.keys(outlets).length), "") +
      salesStatHtml(L("Licences signées", "Signed licences", "Ondertekende licenties"), String(d.licences.length), "") + "</div>" +
      (best.length ? '<section><div class="ad-section-header"><h3>' + L("Les plus téléchargées", "Most downloaded", "Meest gedownload") + '</h3></div><div class="ad-pr-best">' + best.map(function (id) {
        return '<figure>' + pressThumb(id) + "<figcaption>" + L(top[id] + " fois", top[id] + " times", top[id] + " keer") + "</figcaption></figure>";
      }).join("") + "</div></section>" : "") +
      '<section><div class="ad-section-header"><h3>' + L("Journal des téléchargements", "Download log", "Downloadlogboek") + '</h3><a class="ad-btn ad-btn-small" href="/local/press/' + encodeURIComponent(pressState.slug) + '/journal.csv" download>' + L("Exporter (CSV)", "Export (CSV)", "Exporteren (CSV)") + "</a></div>" +
      (d.downloads.length
        ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr><th>' + L("Date", "Date", "Datum") + "</th><th>" + L("Destinataire", "Recipient", "Ontvanger") + "</th><th>" + L("Fichier", "File", "Bestand") + "</th></tr></thead><tbody>" +
          d.downloads.map(function (x) {
            var r = byId[x.recipient_id] || {};
            var p = photoById[x.photo_id] || {};
            return "<tr><td>" + pressDate(x.ts, true) + "</td><td>" + esc(r.name || r.email || "?") + (r.organisation ? ' <span class="ad-hint">· ' + esc(r.organisation) + "</span>" : "") + "</td><td>" + esc(p.hdName || p.sourceName || x.photo_id) + (x.batch ? ' <span class="ad-hint">(ZIP)</span>' : "") + "</td></tr>";
          }).join("") + "</tbody></table></div>"
        : '<p class="ad-hint">' + L("Aucun téléchargement pour l'instant. Chaque fichier téléchargé est noté ici, avec la licence acceptée.", "No downloads yet. Every downloaded file is recorded here, with the accepted licence.", "Nog geen downloads. Elk gedownload bestand wordt hier genoteerd, met de aanvaarde licentie.") + "</p>") + "</section>";
  }

  /* --- Réglages --- */

  function pressSettingsHtml(d) {
    return '<section class="ad-pr-card">' + pressEventFormHtml(d.event, false) + "</section>" +
      '<section class="ad-danger-zone"><h3>' + L("Supprimer la salle de presse", "Delete the press room", "Perskamer verwijderen") + "</h3><p class=\"ad-hint\">" +
      L("Photos et fichiers HD sont effacés. Les licences signées restent gardées comme preuve.", "Photos and HD files are erased. Signed licences are kept as proof.", "Foto's en HD-bestanden worden gewist. Ondertekende licenties blijven bewaard als bewijs.") +
      '</p><button type="button" class="ad-btn ad-btn-danger" id="ad-pr-delete">' + L("Supprimer", "Delete", "Verwijderen") + "</button></section>";
  }

  function bindPressSettings(d) {
    var form = document.getElementById("ad-pr-settings");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      try {
        await api("POST", "/press/" + encodeURIComponent(pressState.slug), pressFormBody(form));
        toast(L("Réglages enregistrés.", "Settings saved.", "Instellingen opgeslagen."));
        pressRefresh();
      } catch (err) { toast(err.message, true); }
    });
    document.getElementById("ad-pr-delete").addEventListener("click", function () {
      confirmAction(L("Supprimer « " + d.event.title + " » ? Photos et fichiers HD seront effacés.", "Delete “" + d.event.title + "”? Photos and HD files will be erased.", "“" + d.event.title + "” verwijderen? Foto's en HD-bestanden worden gewist."), async function () {
        try {
          await api("DELETE", "/press/" + encodeURIComponent(pressState.slug));
          toast(L("Salle de presse supprimée.", "Press room deleted.", "Perskamer verwijderd."));
          pressState.data = null;
          renderPress();
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  function routeFromHash() {
    var match = /^#\/g\/(.+)$/.exec(location.hash);
    if (match) renderDetail(decodeURIComponent(match[1]), true);
    else if (location.hash === "#/detect") renderDetect(true);
    else if (location.hash === "#/planning") renderPlanning(true);
    else if (location.hash === "#/ventes") renderSales(true);
    else if (location.hash === "#/statistiques") renderInsights(true);
    else if (location.hash === "#/reservations") renderBooking(true);
    else if (location.hash === "#/bons-cadeaux") renderGiftCards(true);
    else if (location.hash === "#/clients") renderClients(true);
    else if (location.hash === "#/relances") renderMailing(true);
    else if (/^#\/clients\/.+/.test(location.hash)) renderClientDetail(decodeURIComponent(location.hash.slice(10)), true);
    else if (location.hash === "#/contrats") renderContracts(true);
    else if (location.hash === "#/presse") renderPress(true);
    else if (location.hash.indexOf("#/presse/") === 0) renderPressEvent(decodeURIComponent(location.hash.slice(9)), true);
    else if (location.hash === "#/portfolio") renderPortfolio(true);
    else if (location.hash.indexOf("#/facturation") === 0) renderBilling(true);
    else if (location.hash.indexOf("#/abonnement") === 0) renderSubscription(true);
    else if (location.hash === "#/parametres") renderSettings(true);
    else if (location.hash === "#/boutique") renderShop(true);
    else if (location.hash === "#/proprietaire") renderOwner(true);
    else if (location.hash === "#/suggestions") renderFeedback(true);
    else if (location.hash.indexOf("#/scolaire") === 0) renderSchool(true);
    else renderList(true);
  }

  window.addEventListener("popstate", routeFromHash);

  // « Facturer » depuis un contrat, une réservation ou un bon cadeau : la
  // facture s'ouvre préremplie dans l'onglet Facturation.
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-invoice-from]");
    if (btn) openInvoiceFrom(btn.getAttribute("data-invoice-from"), btn.getAttribute("data-invoice-id"));
  });

  /* ---------- Lumi, l'assistante : questions sur Holypixx ---------- */

  // Un petit appareil photo qui répond aux questions des photographes
  // (fonctions, configuration, marche à suivre). La conversation reste dans
  // l'onglet du navigateur (sessionStorage) ; chaque question renvoie les
  // derniers échanges au serveur, qui interroge Claude (voir assistant.js).
  var lumi = (function () {
    var launcher = document.getElementById("lumi-launcher");
    var panel = document.getElementById("lumi-panel");
    if (!launcher || !panel) return { start: function () {}, stop: function () {}, available: function () { return false; }, ask: function () {} };
    var log = document.getElementById("lumi-log");
    var form = document.getElementById("lumi-form");
    var input = document.getElementById("lumi-input");
    var send = document.getElementById("lumi-send");
    var foot = document.getElementById("lumi-foot");
    var STORE = "holypixx-lumi";
    var TIP_SEEN = "holypixx-lumi-tip";
    var GOTO = {
      galeries: ["galleries", "Galeries"], planning: ["planning", "Planning"], clients: ["clients", "Clients"],
      reservations: ["booking", "Réservations"], contrats: ["contracts", "Devis et contrats"], ventes: ["sales", "Ventes"],
      statistiques: ["insights", "Statistiques"], facturation: ["billing", "Facturation"], boutique: ["shop", "Boutique"],
      portfolio: ["portfolio", "Portfolio"], "bons-cadeaux": ["giftcards", "Bons cadeaux"], abonnement: ["subscription", "Abonnement"],
      parametres: ["settings", "Paramètres"], suggestions: ["feedback", "Nouveautés & suggestions"], presse: ["press", "Salle de presse"],
    };
    function suggestions() {
      return [
        L("Par où commencer ?", "Where do I start?", "Waar begin ik?"),
        L("Comment envoyer une galerie à mon client ?", "How do I send a gallery to my client?", "Hoe stuur ik een galerij naar mijn klant?"),
        L("Comment ouvrir des créneaux de réservation ?", "How do I open booking slots?", "Hoe open ik tijdsloten om te boeken?"),
        L("Mes photos sont-elles vraiment protégées ?", "Are my photos really protected?", "Zijn mijn foto's echt beschermd?"),
        L("Comment préparer mes modèles de contrat ?", "How do I set up my contract templates?", "Hoe maak ik mijn contractmodellen klaar?"),
      ];
    }
    var state = { enabled: false, messages: [], busy: false, remaining: null };

    // Une photographe en 3D douce : tête ronde en dégradé, grands yeux, béret
    // rouge, veste marine, appareil photo sur la poitrine. Chaque exemplaire a
    // ses propres identifiants de dégradés.
    var figureCount = 0;
    function lumiFigure(u) {
      return '<svg class="lumi" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
        "<defs>" +
        '<radialGradient id="lh' + u + '" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#a5f4ff"/><stop offset=".3" stop-color="#3fd0f4"/><stop offset=".66" stop-color="#3a7cf5"/><stop offset="1" stop-color="#2f37d6"/></radialGradient>' +
        '<radialGradient id="lb' + u + '" cx="38%" cy="28%" r="80%"><stop offset="0" stop-color="#ff9b86"/><stop offset=".45" stop-color="#ec4a3c"/><stop offset="1" stop-color="#a8231f"/></radialGradient>' +
        '<linearGradient id="lj' + u + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4bb8"/><stop offset=".55" stop-color="#2a3594"/><stop offset="1" stop-color="#1d2470"/></linearGradient>' +
        '<linearGradient id="lc' + u + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf8"/><stop offset="1" stop-color="#d9d3c6"/></linearGradient>' +
        '<radialGradient id="ll' + u + '" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#5b6690"/><stop offset=".55" stop-color="#1b2036"/><stop offset="1" stop-color="#07080f"/></radialGradient>' +
        '<radialGradient id="le' + u + '" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#26306e"/><stop offset="1" stop-color="#080b24"/></radialGradient>' +
        '<filter id="ls' + u + '" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#0b0b30" flood-opacity=".28"/></filter>' +
        '<filter id="lsoft' + u + '"><feGaussianBlur stdDeviation="1.6"/></filter>' +
        '<clipPath id="lk' + u + '"><circle cx="60" cy="50" r="27"/></clipPath>' +
        "</defs>" +
        '<g class="lumi-all" filter="url(#ls' + u + ')">' +
        // Tête (derrière la veste : elle peut s'y cacher).
        '<g class="lumi-head"><g class="lumi-tilt">' +
        '<circle cx="60" cy="50" r="27" fill="url(#lh' + u + ')"/>' +
        '<ellipse cx="50" cy="40" rx="11" ry="7" fill="#fff" opacity=".32" filter="url(#lsoft' + u + ')"/>' +
        '<ellipse cx="60" cy="33" rx="27" ry="5" fill="#0b1a6e" opacity=".28" filter="url(#lsoft' + u + ')" clip-path="url(#lk' + u + ')"/>' +
        // Béret.
        '<g class="lumi-beret" transform="rotate(-7 60 26)"><path d="M33 33 C 34 18, 60 12, 80 19 C 92 23, 93 31, 86 33 C 72 29, 48 29, 33 33 Z" fill="url(#lb' + u + ')"/>' +
        '<path d="M35 32.5 C 50 28.5, 72 28.5, 86 32.5" fill="none" stroke="#8d1c19" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>' +
        '<circle cx="62" cy="15.5" r="2.6" fill="#c9332c"/>' +
        '<ellipse cx="52" cy="22" rx="8" ry="3" fill="#fff" opacity=".3" filter="url(#lsoft' + u + ')"/>' +
      // À Noël, le béret prend un liseré blanc et un pompon.
      '<g class="lumi-xmas"><path d="M33.5 33 C 48 28.6, 72 28.6, 86.5 33 L 86 37 C 72 33, 48 33, 34 37 Z" fill="#fff"/><circle cx="62" cy="14.5" r="4.6" fill="#fff"/></g></g>' +
        // Visage : regard (pointeur), balayage, clignement ; yeux rieurs.
        '<g class="lumi-look"><g class="lumi-scan"><g class="lumi-eyes">' +
        '<ellipse cx="50.5" cy="52" rx="4.4" ry="6.2" fill="url(#le' + u + ')"/><ellipse cx="69.5" cy="52" rx="4.4" ry="6.2" fill="url(#le' + u + ')"/>' +
        '<ellipse cx="49.3" cy="49.2" rx="1.4" ry="1.9" fill="#fff" opacity=".85"/><ellipse cx="68.3" cy="49.2" rx="1.4" ry="1.9" fill="#fff" opacity=".85"/>' +
        "</g></g></g>" +
        '<path class="lumi-happy" d="M45.5 53 q5 -6 10 0 M64.5 53 q5 -6 10 0" fill="none" stroke="#0b0f2e" stroke-width="3" stroke-linecap="round"/>' +
        '<ellipse class="lumi-cheek" cx="43" cy="61" rx="4" ry="2.4" fill="#ff7fa8" opacity=".35"/><ellipse class="lumi-cheek" cx="77" cy="61" rx="4" ry="2.4" fill="#ff7fa8" opacity=".35"/>' +
        // Bouche, visible quand Lumi parle à voix haute.
        '<ellipse class="lumi-mouth" cx="60" cy="63.5" rx="3.4" ry="2.4" fill="#0b0f2e"/>' +
        "</g></g>" +
        // Veste, sangle de l'appareil, appareil photo.
        '<g class="lumi-torso">' +
        '<path d="M24 109 C 23 90, 35 76, 60 76 C 85 76, 97 90, 96 109 Q 96 118 87 118 L 33 118 Q 24 118 24 109 Z" fill="url(#lj' + u + ')"/>' +
        '<path d="M30 92 C 36 82, 46 79, 52 79" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".18"/>' +
        '<path d="M38 80 C 46 76, 74 76, 82 80 C 76 84, 44 84, 38 80 Z" fill="#1a2166" opacity=".6"/>' +
        '<path d="M40 79 L 50 100 M80 79 L 70 100" stroke="#e9e7f2" stroke-width="4.2" stroke-linecap="round"/>' +
        '<path d="M30 104 C 40 103, 80 103, 90 104" stroke="#e9e7f2" stroke-width="3.6" stroke-linecap="round" fill="none" opacity=".9"/>' +
        '<g class="lumi-camera">' +
        '<rect x="44" y="92" width="32" height="21" rx="6" fill="url(#lc' + u + ')"/>' +
        '<rect x="48" y="88.5" width="10" height="5" rx="2" fill="#cfc8b9"/>' +
        '<circle cx="60" cy="102.5" r="7.4" fill="#e8e2d6"/><circle cx="60" cy="102.5" r="5.8" fill="url(#ll' + u + ')"/>' +
        '<circle cx="58" cy="100.5" r="1.5" fill="#fff" opacity=".8"/>' +
        '<circle class="lumi-flash" cx="71" cy="96" r="2" fill="#ffd36b"/>' +
        "</g></g>" +
        // Étincelles de joie, quand Lumi vient de répondre.
        '<g class="lumi-sparkles"><path d="M100 14 l2.2 5 5 2.2 -5 2.2 -2.2 5 -2.2 -5 -5 -2.2 5 -2.2z"/><path d="M18 22 l1.5 3.4 3.4 1.5 -3.4 1.5 -1.5 3.4 -1.5 -3.4 -3.4 -1.5 3.4 -1.5z"/></g>' +
        "</g></svg>";
    }
    // Décor de saison (même style 3D doux que Lumi), dessiné à côté d'elle.
    function lumiDecor(key, u) {
      var g = function (id, a, b, c) {
        return '<radialGradient id="' + id + u + '" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b + '"/><stop offset="1" stop-color="' + c + '"/></radialGradient>';
      };
      var open = '<svg class="lumi-decor-svg" viewBox="0 0 100 120" aria-hidden="true" focusable="false"><defs>';
      var shadow = '<ellipse cx="50" cy="115" rx="30" ry="3.5" fill="rgba(11,11,40,.14)"/>';
      if (key === "noel") {
        return open + g("sa", "#7fe08f", "#2fa45a", "#17683a") + g("ba", "#ff9b8e", "#e5372f", "#9d1f1b") + g("bo", "#ffe7a3", "#f5b729", "#b8770c") + g("bb", "#9fd8ff", "#3b7cf5", "#2433a8") + "</defs>" + shadow +
          '<rect x="45" y="96" width="10" height="16" rx="3" fill="#8a5a3c"/>' +
          '<g class="dc-sway"><path d="M50 52 L80 96 Q82 101 76 101 L24 101 Q18 101 20 96 Z" fill="url(#sa' + u + ')"/>' +
          '<path d="M50 34 L74 70 Q76 75 70 75 L30 75 Q24 75 26 70 Z" fill="url(#sa' + u + ')"/>' +
          '<path d="M50 18 L66 46 Q68 51 62 51 L38 51 Q32 51 34 46 Z" fill="url(#sa' + u + ')"/>' +
          '<path d="M30 70 Q50 78 72 66 M28 95 Q50 104 76 90" fill="none" stroke="#ffe7a3" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>' +
          '<circle class="dc-light" cx="40" cy="60" r="3.6" fill="url(#ba' + u + ')"/><circle class="dc-light dc-l2" cx="58" cy="66" r="3.6" fill="url(#bo' + u + ')"/>' +
          '<circle class="dc-light dc-l3" cx="50" cy="44" r="3.2" fill="url(#bb' + u + ')"/><circle class="dc-light dc-l2" cx="34" cy="88" r="3.8" fill="url(#bb' + u + ')"/>' +
          '<circle class="dc-light" cx="64" cy="90" r="3.8" fill="url(#ba' + u + ')"/><circle class="dc-light dc-l3" cx="50" cy="82" r="3.4" fill="url(#bo' + u + ')"/></g>' +
          '<path class="dc-star" d="M50 6 l3.4 7 7.6 1.1 -5.5 5.3 1.3 7.6 -6.8 -3.6 -6.8 3.6 1.3 -7.6 -5.5 -5.3 7.6 -1.1z" fill="url(#bo' + u + ')"/>' +
          '<g class="dc-gift"><rect x="62" y="100" width="18" height="13" rx="3" fill="url(#ba' + u + ')"/><rect x="69" y="100" width="4" height="13" fill="#ffe7a3"/>' +
          '<path d="M71 100 q-6 -7 -8 -2 q2 3 8 2 q6 -7 8 -2 q-2 3 -8 2" fill="#ffe7a3"/></g></svg>';
      }
      if (key === "paques") {
        return open + g("bu", "#ffffff", "#f3eee8", "#cfc6bb") + g("e1", "#ffd1e3", "#ff7fb0", "#c94a7d") + g("e2", "#c9f2ff", "#59c6f2", "#2b7fb8") + g("e3", "#fff3b0", "#ffd24d", "#c9921a") + "</defs>" + shadow +
          '<g class="dc-hop">' +
          '<g class="dc-ear"><ellipse cx="41" cy="44" rx="6" ry="17" fill="url(#bu' + u + ')" transform="rotate(-12 41 44)"/><ellipse cx="41" cy="45" rx="3" ry="12" fill="#ffc2d3" transform="rotate(-12 41 45)"/></g>' +
          '<g class="dc-ear dc-ear2"><ellipse cx="57" cy="43" rx="6" ry="17" fill="url(#bu' + u + ')" transform="rotate(10 57 43)"/><ellipse cx="57" cy="44" rx="3" ry="12" fill="#ffc2d3" transform="rotate(10 57 44)"/></g>' +
          '<ellipse cx="50" cy="94" rx="21" ry="17" fill="url(#bu' + u + ')"/>' +
          '<circle cx="49" cy="68" r="15" fill="url(#bu' + u + ')"/>' +
          '<ellipse cx="44" cy="66" rx="2" ry="2.6" fill="#141833"/><ellipse cx="55" cy="66" rx="2" ry="2.6" fill="#141833"/>' +
          '<ellipse cx="49.5" cy="72" rx="2.2" ry="1.6" fill="#ff8fb0"/><ellipse cx="40" cy="72" rx="3" ry="1.8" fill="#ff9fb8" opacity=".5"/><ellipse cx="59" cy="72" rx="3" ry="1.8" fill="#ff9fb8" opacity=".5"/>' +
          '<circle cx="70" cy="98" r="5" fill="#fff"/><ellipse cx="40" cy="110" rx="7" ry="3.5" fill="#f3eee8"/><ellipse cx="59" cy="110" rx="7" ry="3.5" fill="#f3eee8"/></g>' +
          '<g class="dc-egg"><ellipse cx="16" cy="104" rx="8" ry="10" fill="url(#e1' + u + ')"/><path d="M9 101 q3.5 -3 7 0 t7 0" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M9 107 q3.5 3 7 0 t7 0" fill="none" stroke="#fff" stroke-width="1.6"/></g>' +
          '<g class="dc-egg dc-egg2"><ellipse cx="84" cy="106" rx="7.5" ry="9.5" fill="url(#e2' + u + ')"/><circle cx="81" cy="103" r="1.5" fill="#fff"/><circle cx="87" cy="106" r="1.5" fill="#fff"/><circle cx="82" cy="110" r="1.5" fill="#fff"/></g>' +
          '<g class="dc-egg dc-egg3"><ellipse cx="94" cy="110" rx="5" ry="6.5" fill="url(#e3' + u + ')"/></g></svg>';
      }
      if (key === "ete") {
        return open + g("su", "#fff6c2", "#ffd34d", "#f59e0b") + g("pa", "#8ef0a0", "#30b45e", "#18703c") + "</defs>" +
          '<ellipse cx="50" cy="112" rx="40" ry="7" fill="#f3d9a4"/>' +
          '<g class="dc-sun"><g class="dc-rays" fill="#ffd34d">' +
          [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) { return '<rect x="80" y="2" width="3.4" height="7" rx="1.7" transform="rotate(' + a + ' 81.7 17)"/>'; }).join("") +
          '</g><circle cx="81.7" cy="17" r="9.5" fill="url(#su' + u + ')"/><circle cx="78.6" cy="16" r="1.1" fill="#7a4a00"/><circle cx="84.8" cy="16" r="1.1" fill="#7a4a00"/><path d="M78.6 19.6 q3.1 2.6 6.2 0" fill="none" stroke="#7a4a00" stroke-width="1.2" stroke-linecap="round"/></g>' +
          '<path d="M44 112 C 44 92, 46 70, 52 48" fill="none" stroke="#a06a3f" stroke-width="7" stroke-linecap="round"/>' +
          '<path d="M45 104 l5 -1 M45 94 l5.4 -1 M46 84 l5.6 -1 M47.5 74 l5.6 -1 M49 64 l5.4 -1" stroke="#7d4f2c" stroke-width="1.6" stroke-linecap="round"/>' +
          '<g class="dc-fronds">' +
          '<path d="M52 48 C 40 38, 24 40, 14 52 C 28 46, 40 48, 52 50 Z" fill="url(#pa' + u + ')"/>' +
          '<path d="M52 48 C 64 36, 80 38, 90 50 C 76 45, 64 47, 52 50 Z" fill="url(#pa' + u + ')"/>' +
          '<path d="M52 47 C 46 32, 34 26, 22 28 C 34 32, 44 38, 51 49 Z" fill="url(#pa' + u + ')"/>' +
          '<path d="M52 47 C 60 31, 72 26, 84 29 C 72 33, 62 38, 53 49 Z" fill="url(#pa' + u + ')"/>' +
          '<circle cx="50" cy="52" r="3.4" fill="#8a5a3c"/><circle cx="55" cy="53" r="3.2" fill="#7a4d31"/></g></svg>';
      }
      if (key === "printemps") {
        return open + g("bl", "#ffe3ee", "#ffb3cf", "#f07aa6") + "</defs>" + shadow +
          '<path d="M50 113 C 50 96, 48 82, 50 66 M50 86 C 56 80, 62 78, 68 70 M49 80 C 42 74, 38 70, 32 64" fill="none" stroke="#8a5a3c" stroke-width="6" stroke-linecap="round"/>' +
          '<g class="dc-sway">' +
          '<circle cx="30" cy="56" r="17" fill="url(#bl' + u + ')"/><circle cx="70" cy="56" r="18" fill="url(#bl' + u + ')"/><circle cx="50" cy="40" r="22" fill="url(#bl' + u + ')"/>' +
          '<circle cx="50" cy="64" r="15" fill="url(#bl' + u + ')"/>' +
          [[36, 40], [58, 30], [68, 52], [28, 58], [48, 58], [80, 60]].map(function (p, i) {
            return '<g class="dc-flower' + (i % 2 ? " dc-f2" : "") + '" transform="translate(' + p[0] + " " + p[1] + ')"><circle r="2.4" cx="0" cy="-2.4" fill="#fff"/><circle r="2.4" cx="2.3" cy="-.7" fill="#fff"/><circle r="2.4" cx="1.4" cy="2" fill="#fff"/><circle r="2.4" cx="-1.4" cy="2" fill="#fff"/><circle r="2.4" cx="-2.3" cy="-.7" fill="#fff"/><circle r="1.4" fill="#ffd34d"/></g>';
          }).join("") + "</g></svg>";
      }
      if (key === "automne") {
        return open + g("au", "#ffd08a", "#f28b30", "#b9481a") + g("au2", "#ffb48a", "#e2572f", "#9a2d17") + "</defs>" + shadow +
          '<path d="M50 113 C 50 96, 49 84, 50 68 M50 88 C 56 82, 62 80, 66 74" fill="none" stroke="#7d4f2c" stroke-width="6" stroke-linecap="round"/>' +
          '<g class="dc-sway"><circle cx="32" cy="58" r="17" fill="url(#au2' + u + ')"/><circle cx="68" cy="58" r="18" fill="url(#au' + u + ')"/><circle cx="50" cy="42" r="22" fill="url(#au' + u + ')"/><circle cx="50" cy="66" r="14" fill="url(#au2' + u + ')"/></g>' +
          '<g transform="translate(78 104)"><g class="dc-mush"><rect x="-3" y="0" width="6" height="9" rx="2.5" fill="#f5ecdc"/><path d="M-10 1 Q0 -12 10 1 Z" fill="#e2453c"/><circle cx="-4" cy="-3" r="1.4" fill="#fff"/><circle cx="3" cy="-5" r="1.2" fill="#fff"/></g></g></svg>';
      }
      if (key === "halloween") {
        return open + g("pu", "#ffc77d", "#f48a1e", "#b44a0c") + "</defs>" + shadow +
          '<g class="dc-bat"><path d="M66 22 q-6 -6 -12 -2 q4 2 3 6 q4 -2 6 1 q2 -3 3 -5 q1 2 3 5 q2 -3 6 -1 q-1 -4 3 -6 q-6 -4 -12 2 z" fill="#2a2440"/><circle cx="64.6" cy="24" r=".8" fill="#ffd34d"/><circle cx="67.4" cy="24" r=".8" fill="#ffd34d"/></g>' +
          '<g class="dc-pumpkin"><path d="M50 64 q-3 -9 4 -12" fill="none" stroke="#3f7a2d" stroke-width="4" stroke-linecap="round"/>' +
          '<ellipse cx="34" cy="90" rx="16" ry="22" fill="url(#pu' + u + ')"/><ellipse cx="66" cy="90" rx="16" ry="22" fill="url(#pu' + u + ')"/><ellipse cx="50" cy="90" rx="18" ry="24" fill="url(#pu' + u + ')"/>' +
          '<g class="dc-glow" fill="#ffe27a"><path d="M38 84 l5 -7 5 7 z"/><path d="M52 84 l5 -7 5 7 z"/><path d="M36 96 q14 12 28 0 q-4 3 -7 2 l-2 3 -2 -3 q-3 1 -5 1 l-2 3 -2 -3 q-4 0 -8 -3 z"/></g></g></svg>';
      }
      if (key === "valentin") {
        return open + g("he", "#ffb8c9", "#f2466e", "#a8163f") + "</defs>" + shadow +
          '<g class="dc-balloon"><path d="M52 66 C 50 80, 56 92, 50 112" fill="none" stroke="#c9c3d6" stroke-width="1.4"/>' +
          '<path d="M52 66 C 30 50, 26 28, 40 22 C 48 18, 52 26, 52 30 C 52 26, 56 18, 64 22 C 78 28, 74 50, 52 66 Z" fill="url(#he' + u + ')"/>' +
          '<ellipse cx="42" cy="32" rx="5" ry="3" fill="#fff" opacity=".45" transform="rotate(-30 42 32)"/></g></svg>';
      }
      // Hiver : bonhomme de neige.
      return open + g("sn", "#ffffff", "#eef3fb", "#c6d2e6") + "</defs>" + shadow +
        '<circle cx="50" cy="92" r="21" fill="url(#sn' + u + ')"/>' +
        '<g class="dc-arm"><path d="M30 78 L14 68 M18 70 l-3 -5" stroke="#7d4f2c" stroke-width="2.6" stroke-linecap="round" fill="none"/></g>' +
        '<path d="M70 78 L86 70 M82 72 l4 -5" stroke="#7d4f2c" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
        '<circle cx="50" cy="58" r="15" fill="url(#sn' + u + ')"/>' +
        '<path d="M37 68 Q50 75 63 68 L63 73 Q50 80 37 73 Z" fill="#e5372f"/><path d="M58 72 l3 14 6 -2 -4 -12 z" fill="#c9302a"/>' +
        '<ellipse cx="45" cy="55" rx="1.8" ry="2.3" fill="#141833"/><ellipse cx="55" cy="55" rx="1.8" ry="2.3" fill="#141833"/>' +
        '<path d="M50 59 l9 2.4 -9 1.6 z" fill="#f28b30"/>' +
        '<circle cx="50" cy="86" r="1.8" fill="#141833"/><circle cx="50" cy="95" r="1.8" fill="#141833"/>' +
        '<path d="M38 46 L62 46 L60 42 L58 30 Q50 27 42 30 L40 42 Z" fill="#2a2f4a"/><rect x="38" y="42" width="24" height="4" fill="#e5372f"/></svg>';
    }

    // Période de l'année → décor. Pâques : du deuxième dimanche avant au
    // lundi de Pâques (date calculée chaque année, calendrier grégorien).
    function easterOf(y) {
      var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
      var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
      var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
      var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
      var month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
      return new Date(y, month - 1, day);
    }
    function lumiSeason(date) {
      var y = date.getFullYear();
      var day = new Date(y, date.getMonth(), date.getDate());
      var easter = easterOf(y);
      var from = new Date(easter); from.setDate(easter.getDate() - 14);
      var to = new Date(easter); to.setDate(easter.getDate() + 1);
      if (day >= from && day <= to) return "paques";
      var md = (date.getMonth() + 1) * 100 + date.getDate();
      if (md >= 1201 || md <= 106) return "noel";
      if (md >= 207 && md <= 214) return "valentin";
      if (md <= 319) return "hiver";
      if (md <= 620) return "printemps";
      if (md <= 831) return "ete";
      if (md >= 1020 && md <= 1031) return "halloween";
      return "automne";
    }

    // Particules du décor : neige, pétales, feuilles, cœurs.
    var SKY = { noel: "snow", hiver: "snow", printemps: "petal", automne: "leaf", valentin: "heart" };
    function wish(key) {
      return {
        noel: L("Belles fêtes de fin d'année !", "Happy holidays!", "Fijne feestdagen!"),
        hiver: L("Bien au chaud cet hiver ?", "Staying warm this winter?", "Lekker warm deze winter?"),
        valentin: L("Belle Saint-Valentin !", "Happy Valentine's Day!", "Fijne Valentijn!"),
        paques: L("Joyeuses Pâques !", "Happy Easter!", "Vrolijk Pasen!"),
        printemps: L("Le printemps est là !", "Spring is here!", "De lente is er!"),
        ete: L("Bel été !", "Have a lovely summer!", "Fijne zomer!"),
        automne: L("Bel automne !", "Happy autumn!", "Fijne herfst!"),
        halloween: L("Joyeux Halloween !", "Happy Halloween!", "Fijne Halloween!"),
      }[key] || "";
    }
    function skyHtml(key) {
      var kind = SKY[key];
      if (!kind) return "";
      var out = "";
      for (var i = 0; i < 12; i++) {
        out += '<i style="--x:' + Math.round(Math.random() * 100) + "%;--d:" + (5 + Math.random() * 5).toFixed(1) + "s;--w:" + (-Math.random() * 9).toFixed(1) +
          "s;--s:" + (0.6 + Math.random() * 0.7).toFixed(2) + ";--r:" + Math.round(Math.random() * 360) + 'deg"></i>';
      }
      return '<span class="lumi-sky lumi-sky-' + kind + '" aria-hidden="true">' + out + "</span>";
    }
    // Saison du décor ; « ?lumi-saison=paques » (ou ete, noel…) pour la voir avant l'heure.
    function seasonNow() {
      var forced = (/[?&]lumi-saison=([a-z]+)/.exec(location.search) || [])[1];
      return forced && wish(forced) ? forced : lumiSeason(new Date());
    }
    var season = seasonNow();
    var decorCount = 0;

    function newFigure() { figureCount += 1; return lumiFigure("lu" + figureCount); }

    document.querySelectorAll("[data-lumi]").forEach(function (node) { node.innerHTML = newFigure(); });
    document.body.classList.add("lumi-season-" + season);
    // Un petit décor de saison à côté du bouton.
    var launcherDecor = document.createElement("span");
    launcherDecor.className = "lumi-launcher-decor";
    launcherDecor.setAttribute("aria-hidden", "true");
    launcherDecor.innerHTML = lumiDecor(season, "ldc");
    launcher.appendChild(launcherDecor);
    // Tous les Lumi visibles : bouton, en-tête, grand avatar d'accueil.
    function figures() { return Array.prototype.slice.call(document.querySelectorAll("[data-lumi], .lumi-hero")); }
    var calm = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

    // Les yeux suivent le pointeur (3 px au plus), une image par rafraîchissement.
    var pending = null;
    window.addEventListener("pointermove", function (e) {
      if (pending) return;
      pending = requestAnimationFrame(function () {
        pending = null;
        figures().forEach(function (fig) {
          if (!fig.offsetParent) return;
          var r = fig.getBoundingClientRect();
          var dx = e.clientX - (r.left + r.width / 2);
          var dy = e.clientY - (r.top + r.height * 0.55);
          var d = Math.max(1, Math.hypot(dx, dy));
          var k = Math.min(1, d / 220) * 2.8;
          fig.style.setProperty("--lumi-x", (dx / d * k).toFixed(2) + "px");
          fig.style.setProperty("--lumi-y", (dy / d * k).toFixed(2) + "px");
        });
      });
    }, { passive: true });

    function mood(name, ms) {
      figures().forEach(function (fig) {
        fig.classList.remove("is-thinking", "is-happy", "is-hello");
        if (name) fig.classList.add(name);
      });
      if (ms) setTimeout(function () { figures().forEach(function (fig) { fig.classList.remove(name); }); }, ms);
    }

    // Petits gestes au repos, comme un personnage vivant : regarder à gauche
    // puis à droite, ou rentrer la tête dans son col et ressurgir, ravi.
    var GESTURES = [["is-scan", 2600], ["is-peek", 1900], ["is-scan", 2600]];
    setInterval(function () {
      if (calm.matches || state.busy || document.hidden) return;
      var pick = GESTURES[Math.floor(Math.random() * GESTURES.length)];
      figures().forEach(function (fig) {
        if (!fig.offsetParent || fig.classList.contains("is-thinking") || fig.classList.contains("is-happy")) return;
        // Les exemplaires ne bougent pas tous en même temps.
        setTimeout(function () {
          fig.classList.add(pick[0]);
          setTimeout(function () { fig.classList.remove(pick[0]); }, pick[1]);
        }, Math.random() * 1200);
      });
    }, 9000);

    function save() {
      try { sessionStorage.setItem(STORE, JSON.stringify(state.messages.slice(-30))); } catch (err) { /* rien */ }
    }
    function restore() {
      try {
        var saved = JSON.parse(sessionStorage.getItem(STORE) || "[]");
        if (Array.isArray(saved)) state.messages = saved.filter(function (m) { return m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"; });
      } catch (err) { state.messages = []; }
    }

    // Texte de Lumi → HTML sûr : paragraphes, listes, gras, boutons d'onglet.
    function inline(text) {
      return esc(text)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\[\[([a-z-]+)\]\]/g, function (all, key) {
          var target = GOTO[key];
          // Libellé de l'onglet tel qu'affiché (donc dans la langue de l'espace).
          var label = target && document.querySelector("#ad-tab-" + target[0] + " .ad-tab-label");
          return target ? '<button type="button" class="lumi-goto" data-lumi-goto="' + key + '">' + esc(label ? label.textContent : target[1]) + "</button>" : "";
        });
    }
    function render(text) {
      var out = [];
      var list = null;
      String(text).split(/\r?\n/).forEach(function (line) {
        var bullet = /^\s*[-•*]\s+(.*)$/.exec(line);
        var number = /^\s*\d+[.)]\s+(.*)$/.exec(line);
        if (bullet || number) {
          var kind = bullet ? "ul" : "ol";
          if (!list || list.kind !== kind) { if (list) out.push(list.html + "</" + list.kind + ">"); list = { kind: kind, html: "<" + kind + ">" }; }
          list.html += "<li>" + inline((bullet || number)[1]) + "</li>";
          return;
        }
        if (list) { out.push(list.html + "</" + list.kind + ">"); list = null; }
        if (line.trim()) out.push("<p>" + inline(line.trim()) + "</p>");
      });
      if (list) out.push(list.html + "</" + list.kind + ">");
      return out.join("");
    }

    function playBtn(i) {
      return state.speech ? '<button type="button" class="lumi-play" data-lumi-play="' + i + '" aria-label="' + L("Écouter la réponse", "Play the answer", "Antwoord beluisteren") + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="lumi-play-ic" d="M8 6v12l10-6z"/><path class="lumi-pause-ic" d="M8 6h3v12H8zM13 6h3v12h-3z"/></svg>Écouter</button>' : "";
    }

    function bubble(role, html, extraClass) {
      var row = document.createElement("div");
      row.className = "lumi-msg " + (role === "user" ? "lumi-msg-me" : "lumi-msg-bot") + (extraClass ? " " + extraClass : "");
      row.innerHTML = (role === "user" ? "" : '<span class="lumi-mini" aria-hidden="true">' + newFigure() + "</span>") +
        '<div class="lumi-bubble">' + html + "</div>";
      log.appendChild(row);
      log.scrollTop = log.scrollHeight;
      return row;
    }

    // Accueil : grand Lumi, salutation selon l'heure, suggestions en grille.
    function greeting() {
      var h = new Date().getHours();
      var name = state.me && (state.me.firstName || state.me.studioName) || "";
      return {
        hello: (h >= 18 || h < 5 ? L("Bonsoir", "Good evening", "Goedenavond") : L("Bonjour", "Hello", "Hallo")) + (name ? " " + name : "") + ".",
        sub: L("Je suis Lumi, votre guide Holypixx. Que puis-je faire pour vous " + (h >= 22 || h < 5 ? "cette nuit" : h >= 18 ? "ce soir" : "aujourd'hui") + " ?",
          "I'm Lumi, your Holypixx guide. What can I do for you " + (h >= 22 || h < 5 ? "tonight" : h >= 18 ? "this evening" : "today") + "?",
          "Ik ben Lumi, je gids bij Holypixx. Wat kan ik " + (h >= 22 || h < 5 ? "vannacht" : h >= 18 ? "vanavond" : "vandaag") + " voor je doen?"),
      };
    }

    function paint() {
      log.innerHTML = "";
      panel.classList.toggle("is-empty", !state.messages.length);
      if (!state.messages.length) {
        var g = greeting();
        var welcome = document.createElement("div");
        welcome.className = "lumi-welcome";
        decorCount += 1;
        welcome.innerHTML = '<div class="lumi-stage lumi-stage-' + season + '">' + skyHtml(season) +
          '<span class="lumi-hero" aria-hidden="true">' + newFigure() + "</span>" +
          '<span class="lumi-decor" aria-hidden="true">' + lumiDecor(season, "wd" + decorCount) + "</span></div>" +
          '<span class="lumi-wish">' + esc(wish(season)) + "</span>" +
          "<h3>" + esc(g.hello) + "</h3><p>" + esc(g.sub) + "</p>" +
          '<div class="lumi-suggest">' + suggestions().map(function (q) { return '<button type="button" data-lumi-ask="' + esc(q) + '">' + esc(q) + "</button>"; }).join("") + "</div>";
        log.appendChild(welcome);
      }
      state.messages.forEach(function (m, i) {
        bubble(m.role, m.role === "user" ? esc(m.content) : render(m.content) + playBtn(i));
      });
      footText();
    }

    function footText() {
      var n = state.remaining;
      foot.textContent = L("Lumi peut se tromper : vérifiez les points importants.", "Lumi can make mistakes: double-check what matters.", "Lumi kan zich vergissen: controleer wat belangrijk is.") +
        (n !== null && n <= 10 ? " · " + L(n + " question" + (n > 1 ? "s" : "") + " restante" + (n > 1 ? "s" : "") + " aujourd'hui",
          n + " question" + (n > 1 ? "s" : "") + " left today", n + (n === 1 ? " vraag" : " vragen") + " over vandaag") : "");
    }

    function open() {
      panel.hidden = false;
      launcher.setAttribute("aria-expanded", "true");
      hideTip(true);
      paint();
      mood("is-hello", 1000);
      setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
    }
    function close() {
      stopSpeaking();
      if (rec.recorder && rec.recorder.state === "recording") stopRecording();
      panel.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
      launcher.focus({ preventScroll: true });
    }

    function hideTip(remember) {
      var tip = document.getElementById("lumi-tip");
      if (tip) tip.hidden = true;
      if (remember) { try { localStorage.setItem(TIP_SEEN, "1"); } catch (err) { /* rien */ } }
    }

    function autosize() {
      input.style.height = "auto";
      input.style.height = Math.min(140, input.scrollHeight + 2) + "px";
    }

    async function ask(question, opts) {
      opts = opts || {};
      question = String(question || "").trim();
      if (!question || state.busy) return;
      if (typeof stopSpeaking === "function") stopSpeaking();
      if (speakOn() || opts.voice) unlockAudio();
      state.busy = true;
      send.disabled = true;
      var welcome = log.querySelector(".lumi-welcome");
      if (welcome) welcome.remove();
      panel.classList.remove("is-empty");
      state.messages.push({ role: "user", content: question.slice(0, 2000) });
      save();
      bubble("user", esc(question));
      input.value = "";
      autosize();
      var typing = bubble("assistant", '<span class="lumi-typing" aria-label="' + L("Lumi réfléchit", "Lumi is thinking", "Lumi denkt na") + '"><i></i><i></i><i></i></span>');
      mood("is-thinking");
      try {
        var res = await api("POST", "/assistant", { messages: state.messages.slice(-16) });
        typing.remove();
        state.messages.push({ role: "assistant", content: res.reply });
        state.remaining = typeof res.remaining === "number" ? res.remaining : state.remaining;
        save();
        var row = bubble("assistant", render(res.reply) + playBtn(state.messages.length - 1));
        mood("is-happy", 1300);
        if (state.speech && (speakOn() || opts.voice)) speakText(res.reply, row.querySelector(".lumi-play"));
      } catch (err) {
        typing.remove();
        // La question reste dans le champ : on peut la renvoyer telle quelle.
        state.messages.pop();
        save();
        log.lastElementChild && log.lastElementChild.classList.contains("lumi-msg-me") && log.lastElementChild.remove();
        input.value = question;
        autosize();
        bubble("assistant", esc(err.message || L("Lumi n'a pas pu répondre.", "Lumi couldn't answer.", "Lumi kon niet antwoorden.")), "lumi-error");
        mood(null);
      } finally {
        state.busy = false;
        send.disabled = false;
        footText();
      }
    }


    /* ----- La voix : poser sa question à voix haute, entendre la réponse ----- */

    var micBtn = document.getElementById("lumi-mic");
    var voiceBtn = document.getElementById("lumi-voice");
    var VOICE_PREF = "holypixx-lumi-voix";
    var rec = { recorder: null, chunks: [], timer: null, stream: null };
    var player = { audio: null, url: "" };
    var canRecord = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

    function speakOn() {
      try { return localStorage.getItem(VOICE_PREF) === "1"; } catch (err) { return false; }
    }
    function setSpeakOn(on) {
      try { localStorage.setItem(VOICE_PREF, on ? "1" : "0"); } catch (err) { /* rien */ }
      voiceBtn.setAttribute("aria-pressed", on ? "true" : "false");
      voiceBtn.title = on ? L("Lumi lit ses réponses (cliquer pour couper)", "Lumi reads her answers (click to mute)", "Lumi leest haar antwoorden voor (klik om uit te zetten)")
        : L("Lumi lit ses réponses à voix haute", "Lumi reads her answers aloud", "Lumi leest haar antwoorden voor");
      if (!on) stopSpeaking();
    }

    // Un court silence (WAV valide, fabriqué ici) pour débloquer le son.
    var silentSrc = "";
    function silentWav() {
      if (silentSrc) return silentSrc;
      var samples = 800, bytes = new Uint8Array(44 + samples * 2), v = new DataView(bytes.buffer);
      var put = function (o, str) { for (var i = 0; i < str.length; i++) bytes[o + i] = str.charCodeAt(i); };
      put(0, "RIFF"); v.setUint32(4, 36 + samples * 2, true); put(8, "WAVE"); put(12, "fmt ");
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
      v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); put(36, "data"); v.setUint32(40, samples * 2, true);
      var bin = "";
      for (var j = 0; j < bytes.length; j++) bin += String.fromCharCode(bytes[j]);
      silentSrc = "data:audio/wav;base64," + btoa(bin);
      return silentSrc;
    }
    // iPhone : le son doit être « débloqué » pendant un geste de l'utilisateur.
    function unlockAudio() {
      if (!player.audio) player.audio = new Audio();
      try {
        player.audio.src = silentWav();
        var p = player.audio.play();
        if (p && p.catch) p.catch(function () {});
      } catch (err) { /* rien */ }
    }

    function stopSpeaking() {
      if (player.audio) { try { player.audio.pause(); } catch (err) { /* rien */ } }
      if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (err) { /* rien */ } }
      figures().forEach(function (fig) { fig.classList.remove("is-talking"); });
      log.querySelectorAll(".lumi-play.is-playing").forEach(function (b) { b.classList.remove("is-playing"); b.setAttribute("aria-label", L("Écouter la réponse", "Play the answer", "Antwoord beluisteren")); });
    }
    function talking(on, btn) {
      figures().forEach(function (fig) { fig.classList.toggle("is-talking", on); });
      if (btn) { btn.classList.toggle("is-playing", on); btn.setAttribute("aria-label", on ? L("Arrêter la lecture", "Stop playback", "Afspelen stoppen") : L("Écouter la réponse", "Play the answer", "Antwoord beluisteren")); }
    }

    function plain(text) {
      return String(text).replace(/\[\[[a-z-]+\]\]/g, "").replace(/\*\*/g, "").replace(/^\s*[-•*]\s+/gm, "").trim();
    }
    // Voix de secours : celle du navigateur, dans la langue de l'espace
    // (seule voix possible en néerlandais).
    function browserSpeak(text, btn) {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { talking(false, btn); return; }
      var u = new SpeechSynthesisUtterance(plain(text));
      u.lang = LANG === "en" ? "en-GB" : LANG === "nl" ? "nl-BE" : "fr-FR";
      var voices = window.speechSynthesis.getVoices() || [];
      var match = voices.filter(function (v) { return v.lang.replace("_", "-") === u.lang; })[0] ||
        voices.filter(function (v) { return v.lang.slice(0, 2).toLowerCase() === LANG; })[0];
      if (match) u.voice = match;
      u.onend = u.onerror = function () { talking(false, btn); };
      talking(true, btn);
      window.speechSynthesis.speak(u);
    }

    async function speakText(text, btn) {
      stopSpeaking();
      if (!state.voice) { browserSpeak(text, btn); return; }
      talking(true, btn);
      try {
        var res = await fetch("/local/assistant/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: text }) });
        var type = res.headers.get("content-type") || "";
        if (!res.ok || type.indexOf("audio") !== 0) throw new Error("voix indisponible");
        var blob = await res.blob();
        if (player.url) URL.revokeObjectURL(player.url);
        player.url = URL.createObjectURL(blob);
        if (!player.audio) player.audio = new Audio();
        player.audio.src = player.url;
        player.audio.onended = player.audio.onerror = function () { talking(false, btn); };
        await player.audio.play();
      } catch (err) {
        talking(false, btn);
        browserSpeak(text, btn);
      }
    }

    function micState(on) {
      micBtn.classList.toggle("is-recording", on);
      micBtn.setAttribute("aria-pressed", on ? "true" : "false");
      micBtn.setAttribute("aria-label", on ? L("Arrêter et envoyer", "Stop and send", "Stoppen en versturen") : L("Poser la question à voix haute", "Ask your question out loud", "Stel je vraag hardop"));
      input.placeholder = on ? L("Je vous écoute…", "I'm listening…", "Ik luister…") : L("Posez votre question…", "Ask your question…", "Stel je vraag…");
      figures().forEach(function (fig) { fig.classList.toggle("is-listening", on); });
    }

    async function startRecording() {
      if (state.busy) return;
      stopSpeaking();
      unlockAudio();
      try {
        rec.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (err) {
        bubble("assistant", esc(L("Je n'ai pas accès au micro. Autorisez-le dans votre navigateur (icône à gauche de l'adresse), ou écrivez votre question.",
          "I can't access the microphone. Allow it in your browser (icon left of the address bar), or type your question.",
          "Ik heb geen toegang tot de microfoon. Sta die toe in je browser (icoon links van het adres), of typ je vraag.")), "lumi-error");
        return;
      }
      var types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
      var mime = types.filter(function (t) { return window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(t); })[0] || "";
      rec.chunks = [];
      rec.recorder = mime ? new MediaRecorder(rec.stream, { mimeType: mime }) : new MediaRecorder(rec.stream);
      rec.recorder.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
      rec.recorder.onstop = sendRecording;
      rec.recorder.start();
      micState(true);
      // Une minute au plus.
      rec.timer = setTimeout(stopRecording, 60000);
    }
    function stopRecording() {
      clearTimeout(rec.timer);
      if (rec.recorder && rec.recorder.state !== "inactive") rec.recorder.stop();
      if (rec.stream) rec.stream.getTracks().forEach(function (t) { t.stop(); });
      micState(false);
    }
    async function sendRecording() {
      var type = (rec.recorder && rec.recorder.mimeType) || "audio/webm";
      var blob = new Blob(rec.chunks, { type: type });
      rec.recorder = null;
      if (blob.size < 800) return;
      micBtn.disabled = true;
      var listening = bubble("user", '<span class="lumi-typing" aria-label="' + L("Transcription en cours", "Transcribing", "Bezig met uitschrijven") + '"><i></i><i></i><i></i></span>');
      try {
        var res = await fetch("/local/assistant/listen", { method: "POST", headers: { "content-type": type.split(";")[0] }, body: blob });
        var data = await res.json().catch(function () { return {}; });
        listening.remove();
        if (!res.ok) throw new Error(serverText(data.error) || L("Je n'ai pas pu écouter votre message.", "I couldn't listen to your message.", "Ik kon je bericht niet beluisteren."));
        // La réponse à une question posée à voix haute est lue à voix haute.
        ask(data.text, { voice: true });
      } catch (err) {
        listening.remove();
        bubble("assistant", esc(err.message), "lumi-error");
      } finally {
        micBtn.disabled = false;
      }
    }

    micBtn.addEventListener("click", function () {
      if (rec.recorder && rec.recorder.state === "recording") stopRecording();
      else startRecording();
    });
    voiceBtn.addEventListener("click", function () {
      var on = !speakOn();
      if (on) unlockAudio();
      setSpeakOn(on);
    });
    log.addEventListener("click", function (e) {
      var play = e.target.closest(".lumi-play");
      if (!play) return;
      if (play.classList.contains("is-playing")) { stopSpeaking(); return; }
      unlockAudio();
      var i = Number(play.getAttribute("data-lumi-play"));
      var m = state.messages[i];
      if (m) speakText(m.content, play);
    });

    launcher.addEventListener("click", open);
    document.getElementById("lumi-close").addEventListener("click", close);
    document.getElementById("lumi-reset").addEventListener("click", function () {
      state.messages = [];
      save();
      paint();
      input.focus();
    });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); close(); } });
    form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
    input.addEventListener("input", autosize);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); }
    });
    log.addEventListener("click", function (e) {
      var q = e.target.closest("[data-lumi-ask]");
      if (q) { ask(q.getAttribute("data-lumi-ask")); return; }
      var go = e.target.closest("[data-lumi-goto]");
      if (go) {
        var target = GOTO[go.getAttribute("data-lumi-goto")];
        var tab = target && document.getElementById("ad-tab-" + target[0]);
        if (tab) tab.click();
        // Sur téléphone, la conversation cède la place à l'onglet ouvert.
        if (window.matchMedia("(max-width: 560px)").matches) close();
      }
    });

    return {
      // Pour l'aide de page : Lumi est-elle là, et lui poser une question.
      available: function () { return state.enabled && !launcher.hidden; },
      ask: function (question) {
        if (!state.enabled) return;
        if (panel.hidden) open();
        ask(question);
      },
      start: async function (me) {
        state.me = me;
        try {
          var status = await api("GET", "/assistant");
          state.enabled = Boolean(status && status.enabled);
          state.voice = Boolean(status && status.voice);
          state.remaining = status && typeof status.remaining === "number" ? status.remaining : null;
        } catch (err) {
          state.enabled = false;
        }
        launcher.hidden = !state.enabled;
        if (!state.enabled) return;
        // Écouter : il faut l'écoute de Workers AI et un micro. Parler : la
        // voix de Workers AI, sinon celle du navigateur.
        state.speech = state.voice || Boolean(window.speechSynthesis);
        micBtn.hidden = !(state.voice && canRecord);
        voiceBtn.hidden = !state.speech;
        setSpeakOn(speakOn());
        restore();
        var seen = false;
        try { seen = localStorage.getItem(TIP_SEEN) === "1"; } catch (err) { seen = true; }
        if (!seen) {
          var tip = document.getElementById("lumi-tip");
          tip.hidden = false;
          mood("is-hello", 1000);
          setTimeout(function () { hideTip(false); }, 9000);
        }
      },
      stop: function () {
        launcher.hidden = true;
        panel.hidden = true;
        state.messages = [];
        try { sessionStorage.removeItem(STORE); } catch (err) { /* rien */ }
      },
    };
  })();
  // Session déjà ouverte avant que Lumi soit prête : on la lance maintenant.
  if (state.me && !el.app.hidden) lumi.start(state.me);

  /* ---------- Aide de page : le petit « i » à côté du titre ---------- */

  // Chaque écran a son explication : un résumé au survol, puis au clic un
  // volet « Comment ça marche » (étapes, bon à savoir) et un raccourci pour
  // poser la question à Lumi. [français, anglais].
  var PAGE_HELP = {
    press: {
      title: ["Salle de presse", "Press room"],
      summary: ["Les photos d'un événement partagées avec le commanditaire, l'artiste, les médias et les sponsors : chacun son lien, sa licence, et votre crédit inscrit dans chaque fichier.", "An event's photos shared with the client, the artist, the media and sponsors: each with their own link and licence, and your credit written into every file."],
      steps: [
        ["Créez l'événement : date, lieu, crédit imposé, embargo éventuel.", "Create the event: date, venue, mandatory credit, optional embargo."],
        ["Déposez vos JPEG en pleine définition : légendes et crédits IPTC sont repris ; les aperçus sont filigranés.", "Upload your full-resolution JPEGs: IPTC captions and credits are picked up; previews are watermarked."],
        ["Ajoutez les destinataires (commanditaire, artiste, médias, sponsors) puis « Envoyer pour validation » : ils valident photo par photo.", "Add the recipients (client, artist, media, sponsors), then “Send for approval”: they approve photo by photo."],
        ["« Publier pour les médias » : chacun reçoit son lien ; avec un embargo, les photos s'affichent à l'heure dite.", "“Publish to the media”: everyone gets their link; with an embargo, the photos appear at the set time."],
        ["Suivez les licences signées et le journal des téléchargements ; exportez-le en CSV.", "Follow signed licences and the download log; export it as CSV."],
      ],
      tips: [
        ["Une photo marquée « usage éditorial seulement » ou « mineur » ne se télécharge pas avec une licence de communication ou de publicité.", "A photo marked “editorial use only” or “minor” cannot be downloaded with a communications or advertising licence."],
        ["Donnez une étiquette aux photos d'un sponsor (ex. « acme ») : un destinataire limité à cette étiquette ne voit qu'elles.", "Tag a sponsor's photos (e.g. “acme”): a recipient limited to that tag only sees those."],
        ["Les modèles de licence sont un point de départ, pas un conseil juridique : relisez-les avant votre premier événement.", "The licence templates are a starting point, not legal advice: read them before your first event."],
      ],
    },
    mailing: {
      title: ["Relances & e-mails", "Emails"],
      summary: ["Les e-mails que votre studio envoie à ses clients : relances automatiques, campagnes, et ce qu'ils rapportent.", "The emails your studio sends its clients: automatic reminders, campaigns, and what they bring in."],
      steps: [
        ["Relances automatiques : activez celles qui vous ressemblent ; « Personnaliser » pour réécrire le texte (français, anglais, néerlandais), voir l'aperçu et vous envoyer un test.", "Automatic reminders: switch on the ones that suit you; “Customise” to rewrite the text (French, English, Dutch), preview it and send yourself a test."],
        ["Campagnes : partez d'un modèle (Noël, mini-séances, vente flash tirages…), choisissez qui la reçoit, puis envoyez tout de suite ou programmez.", "Campaigns: start from a template (Christmas, mini sessions, print flash sale…), choose who gets it, then send now or schedule it."],
        ["Contacts : qui a accepté vos offres, qui s'est désinscrit ; notez un accord donné de vive voix.", "Contacts: who accepted your offers, who unsubscribed; record consent given in person."],
        ["Adresse d'envoi (Pro) : vos e-mails partent de votre propre adresse, une fois votre nom de domaine vérifié.", "Sending address (Pro): your emails go out from your own address once your domain is verified."],
      ],
      tips: [
        ["Les chiffres comptent les réservations et achats faits dans les 14 jours qui suivent un e-mail.", "The figures count bookings and purchases made within 14 days of an email."],
        ["Les campagnes ne partent jamais à un client désinscrit ; chaque e-mail contient un lien de désinscription.", "Campaigns never go to an unsubscribed client; every email has an unsubscribe link."],
      ],
    },
    galleries: {
      title: ["Galeries", "Galleries"],
      summary: ["Vos galeries clients protégées : créez-en une, ajoutez les photos, envoyez le lien.", "Your protected client galleries: create one, add photos, send the link."],
      steps: [
        ["« + Nouvelle galerie » : titre, client (choisi dans vos fiches), forfait de photos incluses, style et langue.", "“+ New gallery”: title, client (picked from your records), included photos, style and language."],
        ["Notez le mot de passe affiché à la création : il n'est montré qu'une fois.", "Note the password shown at creation: it is only shown once."],
        ["Ouvrez la galerie et glissez-y vos photos : elles sont protégées automatiquement (tuiles, filigrane, empreinte invisible).", "Open the gallery and drop your photos in: they are protected automatically (tiles, watermark, invisible fingerprint)."],
        ["Envoyez-la au client d'un clic (« Envoyer au client par e-mail ») : il choisit ses coups de cœur et valide sa sélection.", "Send it to your client in one click (“Email it to the client”): they pick favourites and confirm their selection."],
      ],
      tips: [
        ["Une galerie de démonstration montre le rendu côté client, sans compter dans votre quota.", "A demo gallery shows the client side without counting towards your quota."],
        ["Les compteurs du haut résument l'activité : galeries créées, ventes, montant encaissé, suppléments réglés.", "The counters at the top sum up activity: galleries created, sales, amount received, extras paid."],
      ],
    },
    gallery: {
      title: ["Une galerie", "A gallery"],
      summary: ["Tout pour cette galerie : photos, présentation, forfait, envoi au client et livraison HD.", "Everything for this gallery: photos, presentation, package, sending to the client and HD delivery."],
      steps: [
        ["Ajoutez les photos en les glissant ici ; « Aperçu client ↗ » montre ce que voit votre client.", "Add photos by dropping them here; “Client preview ↗” shows what your client sees."],
        ["Réglez la présentation (style, polices, mot d'accueil, couverture ou film) et le forfait (photos incluses, prix d'une photo en plus).", "Set the presentation (style, fonts, welcome note, cover or film) and the package (included photos, price per extra photo)."],
        ["« Envoyer au client par e-mail » : le lien et un mot de passe partent dans un e-mail à votre nom.", "“Email it to the client”: the link and a password go out in an email in your name."],
        ["Après la sélection, déposez les fichiers définitifs puis « Ouvrir la livraison au client » : il télécharge en HD.", "After the selection, drop the final files then “Open delivery to the client”: they download in HD."],
      ],
      tips: [
        ["Mot de passe perdu : « Générer un nouveau mot de passe » (l'ancien cesse de fonctionner).", "Lost password: “Generate a new password” (the old one stops working)."],
        ["Le journal en bas montre les visites, les sélections et les alertes de capture.", "The log at the bottom shows visits, selections and capture alerts."],
      ],
    },
    planning: {
      title: ["Planning", "Planning"],
      summary: ["Votre agenda et vos tâches : séances réservées, contrats datés, choses à faire.", "Your calendar and tasks: booked sessions, dated contracts, things to do."],
      steps: [
        ["Les séances réservées et les contrats datés s'y ajoutent tout seuls.", "Booked sessions and dated contracts appear on their own."],
        ["Holypixx y place aussi les tâches utiles : sélection à retoucher, galerie à créer, client à relancer.", "Holypixx also adds useful tasks: selection to edit, gallery to create, client to follow up."],
        ["Ajoutez vos propres tâches ou rendez-vous, avec ou sans date ; cochez-les quand c'est fait.", "Add your own tasks or appointments, dated or not; tick them off when done."],
      ],
      tips: [["Une tâche liée à un client mène à sa fiche d'un clic.", "A task linked to a client opens their record in one click."]],
    },
    clients: {
      title: ["Clients", "Clients"],
      summary: ["Vos fiches clients, les dates à retenir et les clients à relancer, avec un message prêt.", "Your client records, dates to remember and clients to follow up, with a ready message."],
      steps: [
        ["Les fiches se créent toutes seules (galerie, réservation, devis, facture, demande du mini-site) ; « + » pour en ajouter une.", "Records create themselves (gallery, booking, quote, invoice, website enquiry); “+” to add one."],
        ["Ajoutez des dates à retenir (naissance, anniversaire, mariage) : Holypixx vous prévient quelques semaines avant.", "Add dates to remember (birth, birthday, wedding): Holypixx reminds you a few weeks ahead."],
        ["« À relancer » propose un message prêt à envoyer, pour une séance de saison ou un client sans nouvelle depuis un an.", "“To follow up” suggests a ready message, for a seasonal session or a client not seen for a year."],
      ],
      tips: [["Les tags (mariage, fidèle…) filtrent la liste en un clic.", "Tags (wedding, loyal…) filter the list in one click."]],
    },
    client: {
      title: ["Fiche client", "Client record"],
      summary: ["Tout ce que vous savez de ce client : historique, montants, notes, dates à retenir.", "Everything about this client: history, amounts, notes, dates to remember."],
      steps: [
        ["L'historique réunit galeries, réservations, devis, factures et paiements.", "The history gathers galleries, bookings, quotes, invoices and payments."],
        ["Complétez téléphone, notes et tags ; ajoutez ses dates à retenir pour être prévenu à temps.", "Fill in phone, notes and tags; add their dates to remember to be reminded in time."],
        ["« Nouvelle galerie », « Nouvelle facture » ou « Nouveau devis » ouvrent le formulaire déjà rempli pour ce client.", "“New gallery”, “New invoice” or “New quote” open the form already filled in for this client."],
      ],
      tips: [["« Effacer » retire vos notes et dates ; ses galeries et factures restent.", "“Clear” removes your notes and dates; their galleries and invoices stay."]],
    },
    booking: {
      title: ["Réservations", "Bookings"],
      summary: ["Vos formules de séance, vos créneaux, et le suivi de chaque séance réservée jusqu'à la livraison.", "Your session types, your slots, and each booked session followed through to delivery."],
      steps: [
        ["Créez une formule de séance : durée, prix, acompte, ce qui est compris, liste récapitulative, contrat proposé.", "Create a session type: length, price, deposit, what's included, prep list, contract to send."],
        ["Ouvrez des créneaux : une date ou toute une période, plusieurs formules d'un coup ; un créneau peut être privé (lien secret).", "Open slots: one date or a whole period, several session types at once; a slot can be private (secret link)."],
        ["Partagez votre page de réservation (lien, QR code, bouton ou agenda à intégrer à votre site).", "Share your booking page (link, QR code, button or calendar to embed in your site)."],
        ["Chaque séance réservée a sa piste : contrat, liste récapitulative, galerie, livraison ; le prochain geste est en bleu.", "Each booked session has its track: contract, prep list, gallery, delivery; the next step is in blue."],
      ],
      tips: [
        ["Le « + » d'un créneau libre réserve pour un client (habitué, demande par téléphone).", "A free slot's “+” books it for a client (regular, phone request)."],
        ["Inclus dans les formules Pro et Studio ; l'acompte en ligne demande Stripe (onglet Facturation).", "Included in Pro and Studio; online deposits need Stripe (Billing tab)."],
      ],
    },
    contracts: {
      title: ["Devis et contrats", "Quotes and contracts"],
      summary: ["Des devis que vos clients signent en ligne, avec acompte, et vos modèles par type de séance.", "Quotes your clients sign online, with a deposit, and your templates per session type."],
      steps: [
        ["Préparez vos modèles de contrat (grossesse, mariage, naissance…) : conditions et acompte suggéré.", "Prepare your contract templates (maternity, wedding, newborn…): terms and suggested deposit."],
        ["« + Nouveau devis » : client, date, prestations, acompte, modèle ; ou envoyez-le depuis une réservation.", "“+ New quote”: client, date, services, deposit, template; or send it from a booking."],
        ["Votre client le lit, le signe en tapant son nom et règle l'acompte ; chacun reçoit le PDF signé.", "Your client reads it, signs by typing their name and pays the deposit; both get the signed PDF."],
      ],
      tips: [
        ["« Renvoyer » relance un devis pas encore signé ; « Facturer » prépare la facture d'un contrat signé.", "“Resend” chases an unsigned quote; “Invoice” prepares the invoice of a signed contract."],
        ["Les modèles proposés sont un point de départ à adapter, pas un conseil juridique.", "The suggested templates are a starting point to adapt, not legal advice."],
      ],
    },
    sales: {
      title: ["Ventes", "Sales"],
      summary: ["Vos chiffres : ce que vous encaissez chaque mois, par type de vente, et vos marges.", "Your numbers: what you take each month, by type of sale, and your margins."],
      steps: [
        ["Le chiffre d'affaires par mois réunit suppléments, options, tirages, acomptes et factures.", "Monthly revenue gathers extras, options, prints, deposits and invoices."],
        ["Les marges des tirages montrent ce qu'il vous reste après le laboratoire.", "Print margins show what you keep after the lab."],
      ],
      tips: [["Sur les paiements en ligne, seuls les frais de paiement sont retenus : 2 % + 0,30 €.", "On online payments only the payment fees are kept: 2% + €0.30."]],
    },
    insights: {
      title: ["Statistiques", "Statistics"],
      summary: ["Ce qui marche : vos séances par type, les paniers moyens, les prestations les plus réservées.", "What works: your sessions by type, average baskets, most booked services."],
      steps: [
        ["Chaque galerie a un type de séance (deviné d'après le titre, modifiable sur la galerie).", "Each gallery has a session type (guessed from its title, editable on the gallery)."],
        ["Comparez les paniers moyens par type pour savoir quelles séances rapportent le plus.", "Compare average baskets by type to see which sessions earn the most."],
      ],
      tips: [["« Séances à classer » : donnez un type aux galeries non reconnues pour des chiffres justes.", "“Sessions to classify”: give a type to unrecognised galleries for accurate figures."]],
    },
    billing: {
      title: ["Facturation", "Billing"],
      summary: ["Paiement en ligne (Stripe), factures clients, suppléments en attente et virements.", "Online payment (Stripe), client invoices, pending extras and bank transfers."],
      steps: [
        ["« Connecter Stripe » : vos clients paient en ligne directement sur votre compte (suppléments, tirages, acomptes).", "“Connect Stripe”: your clients pay online straight into your account (extras, prints, deposits)."],
        ["Créez une facture (client choisi dans vos fiches), avec un échéancier si besoin, et envoyez-la.", "Create an invoice (client picked from your records), with a schedule if needed, and send it."],
        ["« Suppléments en attente » : cochez « réglé par virement » ou « en espèces », la facture part au client.", "“Pending extras”: tick “paid by transfer” or “in cash”, the invoice goes to the client."],
      ],
      tips: [["Vos coordonnées fiscales (TVA, adresse) se règlent dans Paramètres et figurent sur chaque facture.", "Your tax details (VAT, address) are set in Settings and appear on every invoice."]],
    },
    shop: {
      title: ["Boutique de tirages", "Print shop"],
      summary: ["Vos clients commandent des tirages depuis leur galerie ; le laboratoire imprime et livre chez eux.", "Your clients order prints from their gallery; the lab prints and ships to them."],
      steps: [
        ["Choisissez vos produits et formats, et fixez votre marge sur chacun.", "Choose your products and sizes, and set your margin on each."],
        ["Réglez les frais de port (Europe, et hors Europe si vous le souhaitez).", "Set shipping costs (Europe, and outside Europe if you wish)."],
        ["Activez la boutique sur une galerie : le client paie en ligne, Prodigi imprime et livre avec suivi.", "Turn the shop on for a gallery: the client pays online, Prodigi prints and ships with tracking."],
      ],
      tips: [["Demande Stripe connecté (Facturation) et la formule Essentiel ou plus.", "Needs Stripe connected (Billing) and the Essentials plan or above."]],
    },
    portfolio: {
      title: ["Portfolio", "Portfolio"],
      summary: ["Votre mini-site vitrine : présentation, photos, prestations, contact, réservation et bons cadeaux.", "Your showcase mini-site: about, photos, services, contact, booking and gift cards."],
      steps: [
        ["Choisissez l'adresse, rédigez votre présentation et ajoutez vos plus belles photos.", "Choose the address, write your introduction and add your best photos."],
        ["Activez ce que vous proposez : formulaire de contact, réservation en ligne, vente de bons cadeaux.", "Turn on what you offer: contact form, online booking, gift card sales."],
        ["« Publier le portfolio » : il est en ligne ; les demandes de contact arrivent dans Clients.", "“Publish the portfolio”: it goes live; contact requests land in Clients."],
      ],
      tips: [["Avec Pro, l'adresse votre-studio.holypixx.com (Paramètres) sert aussi à vos galeries.", "With Pro, the your-studio.holypixx.com address (Settings) is also used by your galleries."]],
    },
    giftcards: {
      title: ["Bons cadeaux", "Gift cards"],
      summary: ["Vendez des séances en cadeau, en ligne ou à la main, et suivez les bons à utiliser.", "Sell sessions as gifts, online or by hand, and track the cards to use."],
      steps: [
        ["Réglez ce que vous vendez : une séance précise ou un montant, et la durée de validité.", "Set what you sell: a specific session or an amount, and how long it is valid."],
        ["Les bons s'achètent sur votre mini-site ; le bénéficiaire reçoit son bon en PDF avec un code.", "Cards are bought on your mini-site; the recipient gets their card as a PDF with a code."],
        ["À la séance, marquez le bon comme utilisé.", "At the session, mark the card as used."],
      ],
      tips: [["Un bon vendu en main propre se crée ici aussi, sans paiement en ligne.", "A card sold in person can be created here too, without online payment."]],
    },
    subscription: {
      title: ["Abonnement", "Subscription"],
      summary: ["Votre formule Holypixx, ce qu'elle inclut, et votre lien de parrainage.", "Your Holypixx plan, what it includes, and your referral link."],
      steps: [
        ["Comparez les formules (Découverte, Essentiel, Pro, Studio) et choisissez la vôtre, au mois ou à l'année.", "Compare plans (Free, Essentials, Pro, Studio) and choose yours, monthly or yearly."],
        ["Gérez votre carte, vos factures ou la résiliation depuis le portail de paiement.", "Manage your card, invoices or cancellation from the billing portal."],
        ["Partagez votre lien de parrainage : −50 % pour le confrère, des mois offerts pour vous.", "Share your referral link: 50% off for your colleague, free months for you."],
      ],
      tips: [["Le tarif fondateur reste le vôtre tant que vous restez abonné.", "The founder price stays yours as long as you stay subscribed."]],
    },
    settings: {
      title: ["Paramètres", "Settings"],
      summary: ["Votre studio, vos coordonnées fiscales, vos réglages par défaut et vos relances automatiques.", "Your studio, tax details, default settings and automatic reminders."],
      steps: [
        ["Votre identité : nom du studio, prénom, langue de l'espace, adresse à votre nom (Pro).", "Your identity: studio name, first name, dashboard language, your own address (Pro)."],
        ["Vos coordonnées fiscales, reprises sur vos factures et contrats.", "Your tax details, used on your invoices and contracts."],
        ["Vos réglages par défaut (style de galerie, présentation) et vos relances automatiques.", "Your defaults (gallery style, presentation) and your automatic reminders."],
      ],
      tips: [["« Mes données » : exportez tout, ou supprimez votre compte.", "“My data”: export everything, or delete your account."]],
    },
    feedback: {
      title: ["Nouveautés & suggestions", "News & suggestions"],
      summary: ["En haut, ce qui vient d'être ajouté sur Holypixx ; en dessous, une idée, une fonction qui manque, un souci : dites-le directement à l'équipe.", "At the top, what's just been added to Holypixx; below, an idea, a missing feature, an issue: tell the team directly."],
      steps: [
        ["Choisissez le type (idée, amélioration, souci), donnez un titre et quelques détails.", "Choose the type (idea, improvement, issue), add a title and a few details."],
        ["Suivez le statut de chaque demande (à l'étude, prévue, faite) et lisez la réponse ici.", "Follow each request's status (considering, planned, done) and read the reply here."],
      ],
      tips: [["Une pastille sur l'onglet signale une nouvelle réponse ou une nouveauté pas encore vue.", "A badge on the tab flags a new reply or an update you haven't seen yet."], ["« Essayer » sur une nouveauté ouvre directement l'écran concerné.", "“Try it” on an update opens the screen it’s about."]],
    },
    detect: {
      title: ["Vérifier une photo", "Check a photo"],
      summary: ["Retrouvez d'où vient une photo trouvée en ligne grâce à son empreinte invisible.", "Find where a photo found online comes from, thanks to its invisible fingerprint."],
      steps: [
        ["Déposez la photo (une capture d'écran convient).", "Drop the photo (a screenshot works)."],
        ["Holypixx la compare aux empreintes de toutes vos galeries et vous dit de quelle galerie, et de quel client, elle provient.", "Holypixx compares it with the fingerprints of all your galleries and tells you which gallery, and which client, it comes from."],
      ],
      tips: [["Plus l'image est grande et peu retouchée, plus la recherche est sûre.", "The larger and less edited the image, the surer the match."]],
    },
    school: {
      title: ["Écoles, crèches et clubs", "Schools and clubs"],
      summary: ["La photo de groupe : établissements, classes, fiches parents et commandes groupées.", "Group photography: schools, classes, parent cards and grouped orders."],
      steps: [
        ["Créez l'établissement et ses groupes (classes, sections).", "Create the school and its groups (classes, sections)."],
        ["Déposez les photos, triez-les par enfant, imprimez les fiches parents avec QR code.", "Upload photos, sort them by child, print parent cards with a QR code."],
        ["Les familles commandent en ligne ; vous envoyez la commande groupée au laboratoire.", "Families order online; you send the grouped order to the lab."],
      ],
      tips: [["Commission de 5 % sur les ventes scolaires, sauf avec Studio.", "5% commission on school sales, except with Studio."]],
    },
  };

  function helpKey() {
    var h = location.hash;
    if (/^#\/g\//.test(h)) return "gallery";
    if (/^#\/clients\/.+/.test(h)) return "client";
    var map = {
      "#/planning": "planning", "#/clients": "clients", "#/relances": "mailing", "#/reservations": "booking", "#/contrats": "contracts", "#/ventes": "sales",
      "#/statistiques": "insights", "#/boutique": "shop", "#/portfolio": "portfolio", "#/bons-cadeaux": "giftcards",
      "#/parametres": "settings", "#/suggestions": "feedback", "#/detect": "detect",
    };
    if (map[h]) return map[h];
    if (h.indexOf("#/facturation") === 0) return "billing";
    if (h.indexOf("#/abonnement") === 0) return "subscription";
    if (h.indexOf("#/scolaire") === 0) return "school";
    if (h.indexOf("#/presse") === 0) return "press";
    if (h === "#/proprietaire") return "";
    return "galleries";
  }
  function helpText(pair) { return LANG === "fr" ? pair[0] : T(pair[1], pair[0]); }

  var HELP_SEEN = "holypixx-aide-vue";
  function helpSeen() {
    try { return JSON.parse(localStorage.getItem(HELP_SEEN) || "{}") || {}; } catch (err) { return {}; }
  }
  function markHelpSeen(key) {
    try { var seen = helpSeen(); seen[key] = 1; localStorage.setItem(HELP_SEEN, JSON.stringify(seen)); } catch (err) { /* rien */ }
  }

  // Le « i » se pose à côté du premier titre de l'écran, à chaque affichage.
  var helpOpenKey = "";
  function placeHelpButton() {
    if (!el.view || el.app.hidden) return;
    var key = helpKey();
    // Changement d'écran : le volet d'aide de l'écran précédent se ferme.
    if (helpOpenKey && helpOpenKey !== key) closeHelp(true);
    var help = PAGE_HELP[key];
    var heading = el.view.querySelector(".ad-detail-header h2, .ad-cl-head h2, .ad-section-header h2, .ad-empty h2");
    if (!help || !heading) return;
    var existing = heading.querySelector(".ad-help-btn");
    if (existing && existing.getAttribute("data-help") === key) return;
    if (existing) existing.remove();
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ad-help-btn" + (helpSeen()[key] ? "" : " is-new");
    btn.setAttribute("data-help", key);
    btn.setAttribute("aria-label", L("Comment fonctionne cette page ?", "How does this page work?"));
    btn.setAttribute("aria-haspopup", "dialog");
    // La bulle de survol est dessinée en CSS (attribut data-tip) : son texte
    // ne se mêle pas à celui du titre.
    btn.setAttribute("data-tip", helpText(help.summary) + " " + L("Cliquez pour le mode d'emploi.", "Click for the how-to."));
    btn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M10 9v5"/><circle class="ad-help-dot" cx="10" cy="6.2" r=".6"/></svg>';
    heading.appendChild(btn);
  }

  function openHelp(key) {
    var help = PAGE_HELP[key];
    if (!help) return;
    markHelpSeen(key);
    helpOpenKey = key;
    var b = el.view.querySelector(".ad-help-btn");
    if (b) b.classList.remove("is-new");
    var sheet = document.getElementById("ad-help");
    document.getElementById("ad-help-title").textContent = L("Comment fonctionne : ", "How it works: ") + helpText(help.title);
    document.getElementById("ad-help-body").innerHTML =
      '<p class="ad-help-summary">' + esc(helpText(help.summary)) + "</p>" +
      "<h3>" + L("Pas à pas", "Step by step") + "</h3><ol>" + help.steps.map(function (s) { return "<li>" + esc(helpText(s)) + "</li>"; }).join("") + "</ol>" +
      (help.tips && help.tips.length ? "<h3>" + L("Bon à savoir", "Good to know") + "</h3><ul>" + help.tips.map(function (s) { return "<li>" + esc(helpText(s)) + "</li>"; }).join("") + "</ul>" : "");
    var ask = document.getElementById("ad-help-ask");
    ask.hidden = !lumi.available();
    ask.onclick = function () {
      closeHelp();
      lumi.ask(L("Comment fonctionne la page « ", "How does the “") + helpText(help.title) + L(" » ? Explique-moi l'essentiel et par où commencer.", "” page work? Explain the essentials and where to start."));
    };
    sheet.hidden = false;
    requestAnimationFrame(function () { sheet.classList.add("is-open"); });
    document.getElementById("ad-help-close").focus({ preventScroll: true });
  }
  function closeHelp(silent) {
    var sheet = document.getElementById("ad-help");
    helpOpenKey = "";
    if (!sheet || sheet.hidden) return;
    sheet.classList.remove("is-open");
    sheet.hidden = true;
    var b = !silent && el.view && el.view.querySelector(".ad-help-btn");
    if (b) b.focus({ preventScroll: true });
  }

  (function () {
    var sheet = document.getElementById("ad-help");
    if (!sheet || !el.view) return;
    new MutationObserver(placeHelpButton).observe(el.view, { childList: true, subtree: false });
    window.addEventListener("hashchange", function () { closeHelp(); placeHelpButton(); });
    el.view.addEventListener("click", function (e) {
      var btn = e.target.closest(".ad-help-btn");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      var sheetOpen = !sheet.hidden;
      if (sheetOpen) closeHelp(); else openHelp(btn.getAttribute("data-help"));
    });
    document.getElementById("ad-help-close").addEventListener("click", closeHelp);
    sheet.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeHelp(); } });
    placeHelpButton();
  })();

  /* ---------- Installer l'espace photographe sur l'écran d'accueil ---------- */

  // Android, Chrome et Edge proposent l'installation eux-mêmes (on garde leur
  // invitation pour le bouton « Installer l'appli ») ; sur iPhone et iPad,
  // Safari ne le fait pas : le bouton explique les trois gestes.
  (function () {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
    }
    var btn = document.getElementById("ad-install");
    if (!btn) return;
    var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
    if (standalone) return;
    var ua = navigator.userAgent;
    var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var android = /Android/.test(ua);
    var deferred = null;
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferred = e;
      btn.hidden = false;
    });
    window.addEventListener("appinstalled", function () {
      deferred = null;
      btn.hidden = true;
      toast(L("Holypixx est sur votre écran d'accueil.", "Holypixx is on your home screen."));
    });
    if (ios || android) btn.hidden = false;
    var SHARE = '<svg class="ad-install-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
    btn.addEventListener("click", function () {
      if (deferred) {
        deferred.prompt();
        deferred.userChoice.then(function () { deferred = null; }, function () { deferred = null; });
        return;
      }
      var steps = ios
        ? [
            L("Dans Safari, touchez le bouton Partager ", "In Safari, tap the Share button ") + SHARE + L(" (en bas de l'écran, ou en haut sur iPad).", " (at the bottom of the screen, or at the top on iPad)."),
            L("Faites défiler et choisissez <strong>« Sur l'écran d'accueil »</strong>.", "Scroll and choose <strong>“Add to Home Screen”</strong>."),
            L("Touchez <strong>« Ajouter »</strong> : l'icône Holypixx apparaît avec vos applis.", "Tap <strong>“Add”</strong>: the Holypixx icon appears with your apps."),
          ]
        : android
          ? [
              L("Touchez le menu <strong>⋮</strong> de Chrome, en haut à droite.", "Tap Chrome's <strong>⋮</strong> menu, top right."),
              L("Choisissez <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.", "Choose <strong>“Install app”</strong> or <strong>“Add to Home screen”</strong>."),
              L("Confirmez : l'icône Holypixx apparaît avec vos applis.", "Confirm: the Holypixx icon appears with your apps."),
            ]
          : [
              L("Dans Chrome ou Edge : l'icône d'installation à droite de la barre d'adresse, ou le menu → <strong>« Installer Holypixx »</strong>.", "In Chrome or Edge: the install icon on the right of the address bar, or the menu → <strong>“Install Holypixx”</strong>."),
              L("Sur Mac avec Safari : menu Fichier → <strong>« Ajouter au Dock »</strong>.", "On a Mac with Safari: File menu → <strong>“Add to Dock”</strong>."),
              L("Holypixx s'ouvre ensuite dans sa propre fenêtre, comme une appli.", "Holypixx then opens in its own window, like an app."),
            ];
      document.getElementById("ad-install-steps").innerHTML = steps.map(function (st) { return "<li>" + st + "</li>"; }).join("");
      openModal("ad-install-modal");
    });
  })();

  function bootstrap() {
    return api("GET", "/config").then(function (cfg) {
      state.config = cfg;
    }).catch(function () {
      /* la vue liste ne dépend pas de la configuration ; on continue avec les valeurs par défaut */
    }).then(function () {
      routeFromHash();
      // La pastille « à relancer » s'affiche dès l'ouverture, sans attendre l'onglet.
      if (location.hash.indexOf("#/clients") !== 0) api("GET", "/clients").then(updateClientsBadge).catch(function () {});
      if (location.hash !== "#/planning") api("GET", "/planning").then(updatePlanningBadge).catch(function () {});
      // Réponses aux suggestions pas encore lues ; nouvelles suggestions (propriétaire).
      if (location.hash !== "#/suggestions") api("GET", "/feedback").then(updateFeedbackBadge).catch(function () {});
      if (state.isOwner && location.hash !== "#/proprietaire") api("GET", "/owner/feedback").then(updateOwnerFeedbackBadge).catch(function () {});
    });
  }

  // Confirmation d'un changement d'adresse e-mail (voir renderSettings) :
  // n'exige aucune session — le lien envoyé par e-mail en tient lieu, et peut
  // donc être ouvert depuis un autre appareil que celui où le changement a
  // été demandé. On l'efface de l'URL une fois traité, comme pour `reset`.
  var confirmEmailToken = new URLSearchParams(location.search).get("confirm-email");

  function handleEmailConfirmation() {
    return fetch("/local/auth/confirm-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: confirmEmailToken }),
    })
      .then(function (response) {
        return response.json().then(function (data) {
          history.replaceState(null, "", location.pathname + location.hash);
          if (!response.ok) {
            toast(serverText(data.error || "Lien de confirmation invalide ou expiré."), true);
          } else {
            toast(L("Nouvelle adresse confirmée : ", "New email address confirmed: ") + data.email);
          }
        });
      })
      .catch(function () {
        history.replaceState(null, "", location.pathname + location.hash);
        toast(L("Connexion au serveur d'administration perdue.", "Lost connection to the admin server."), true);
      });
  }

  if (resetToken) {
    // Un lien de réinitialisation prime sur une éventuelle session déjà
    // ouverte dans ce navigateur : cliquer ce lien est une intention claire.
    showLoginCard("ad-reset-card");
  } else {
    var afterConfirm = confirmEmailToken ? handleEmailConfirmation() : Promise.resolve();
    afterConfirm.then(function () {
      return fetch("/local/auth/me").then(function (response) {
        if (!response.ok) {
          showLogin();
          return;
        }
        return response.json().then(function (data) {
          showApp(data.photographer);
          bootstrap();
        });
      });
    }).catch(showLogin);
  }
})();
