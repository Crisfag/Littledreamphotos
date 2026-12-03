/* =====================================================================
   Espace famille du module scolaire (Holypixx).
   Le parent entre son e-mail et le code de la fiche ; il retrouve ensuite
   tous ses enfants au même endroit. Les photos sont servies tuile par
   tuile avec le jeton de la famille et dessinées dans des canvas — jamais
   d'image téléchargeable telle quelle, comme dans la galerie classique.
   ===================================================================== */
(function () {
  "use strict";

  var CONFIG = window.ECOLE_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var STORE_KEY = "holypixx-famille";

  /* ---------- Langue : français, anglais, néerlandais ----------
     Choisie automatiquement (lien d'un e-mail « ?lang= », choix mémorisé,
     puis langue du navigateur ; français par défaut), puis par le sélecteur
     FR / EN / NL. Envoyée au serveur avec la connexion, la commande et
     chaque changement : les e-mails de la famille suivent. Les noms et
     descriptions des articles saisis par le photographe restent tels quels. */

  var LANG_KEY = "holypixx-famille-langue";
  var LANGS = ["fr", "en", "nl"];
  var lang = (function () {
    var fromUrl = new URLSearchParams(location.search).get("lang");
    if (LANGS.indexOf(fromUrl) !== -1) {
      storeLang(fromUrl);
      return fromUrl;
    }
    var stored = "";
    try { stored = localStorage.getItem(LANG_KEY) || ""; } catch (err) { /* stockage indisponible */ }
    if (LANGS.indexOf(stored) !== -1) return stored;
    var browser = String(navigator.language || "fr").slice(0, 2).toLowerCase();
    return LANGS.indexOf(browser) !== -1 ? browser : "fr";
  })();

  function storeLang(value) {
    try { localStorage.setItem(LANG_KEY, value); } catch (err) { /* choix valable pour cette visite */ }
  }

  // L("Bonjour", "Hello", "Hallo") : le texte de la langue en cours.
  function L(fr, en, nl) {
    return lang === "en" ? en : lang === "nl" ? nl : fr;
  }

  function locale() {
    return L("fr-BE", "en-GB", "nl-BE");
  }

  function plural(count, fr, frMany, en, enMany, nl, nlMany) {
    return count + " " + L(count > 1 ? frMany : fr, count === 1 ? en : enMany, count === 1 ? nl : nlMany);
  }

  // Textes fixes de la page (attributs data-t, data-t-html, data-t-label).
  var STATIC = {
    area: ["Espace famille", "Family area", "Gezinsruimte"],
    loginTitle: ["Les photos de vos enfants", "Your children's photos", "De foto's van je kinderen"],
    email: ["Adresse e-mail", "Email address", "E-mailadres"],
    codeLabel: ["Code d'accès <em>(sur la fiche)</em>", "Access code <em>(on the card)</em>", "Toegangscode <em>(op de ouderfiche)</em>"],
    seePhotos: ["Voir les photos", "See the photos", "Foto's bekijken"],
    linkEmail: ["Adresse e-mail de votre espace", "Email address of your family area", "E-mailadres van je gezinsruimte"],
    getLink: ["Recevoir un lien de connexion", "Get a sign-in link", "Een inloglink ontvangen"],
    logout: ["Se déconnecter", "Sign out", "Afmelden"],
    viewCart: ["Voir le panier", "View basket", "Winkelmandje bekijken"],
    close: ["Fermer", "Close", "Sluiten"],
    bigPhoto: ["Photo en grand", "Full-size photo", "Foto in het groot"],
    prev: ["Photo précédente", "Previous photo", "Vorige foto"],
    next: ["Photo suivante", "Next photo", "Volgende foto"],
    orderPhoto: ["Commander cette photo", "Order this photo", "Deze foto bestellen"],
    language: ["Langue", "Language", "Taal"],
  };

  function staticText(key) {
    var v = STATIC[key];
    return v ? L(v[0], v[1], v[2]) : key;
  }

  // Messages d'erreur du serveur (en français) dans la langue de la page.
  var SERVER = {
    "Adresse e-mail invalide": ["Invalid email address", "Ongeldig e-mailadres"],
    "Trop d'essais de code. Réessayez dans un quart d'heure.": ["Too many code attempts. Please try again in a quarter of an hour.", "Te veel pogingen. Probeer het over een kwartier opnieuw."],
    "Ce code d'accès est inconnu. Vérifiez-le sur la fiche remise par l'établissement.": ["This access code is unknown. Please check it on the card you received from the school.", "Deze toegangscode is onbekend. Controleer hem op de ouderfiche van de school."],
    "Ces photos ne sont plus en ligne. Contactez votre photographe.": ["These photos are no longer online. Please contact your photographer.", "Deze foto's staan niet meer online. Neem contact op met je fotograaf."],
    "Lien invalide": ["Invalid link", "Ongeldige link"],
    "Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.": ["This link has expired or has already been used. Please ask for a new one.", "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan."],
    "Session expirée : entrez à nouveau votre e-mail et votre code.": ["Session expired: please enter your email and code again.", "Sessie verlopen: vul opnieuw je e-mailadres en code in."],
    "Lien de désinscription invalide": ["Invalid unsubscribe link", "Ongeldige link om je af te melden"],
    "Langue inconnue": ["Unknown language", "Onbekende taal"],
    "Votre panier est vide": ["Your basket is empty", "Je winkelmandje is leeg"],
    "Un article du panier n'est plus disponible : videz le panier et recommencez.": ["An item in your basket is no longer available: please empty the basket and start again.", "Een artikel in je winkelmandje is niet meer beschikbaar: maak je winkelmandje leeg en begin opnieuw."],
    "Une commande ne peut porter que sur un même établissement et une même année : passez une commande par établissement.": ["An order can only cover one school and one year: please place one order per school.", "Een bestelling kan maar over één school en één jaar gaan: plaats één bestelling per school."],
    "Aucune photo pour ce pack.": ["No photos for this pack.", "Geen foto's voor dit pakket."],
    "Panier trop grand : passez deux commandes.": ["Basket too large: please place two orders.", "Winkelmandje te groot: plaats twee bestellingen."],
    "La photo choisie ne correspond pas à cet article.": ["The chosen photo doesn't match this item.", "De gekozen foto past niet bij dit artikel."],
    "Les commandes sont closes pour cet établissement.": ["Orders are closed for this school.", "De bestellingen voor deze school zijn afgesloten."],
    "Le paiement en ligne n'est pas encore ouvert par votre photographe.": ["Your photographer hasn't opened online payment yet.", "Je fotograaf heeft online betalen nog niet geopend."],
    "Le paiement en ligne n'est pas encore configuré.": ["Online payment isn't set up yet.", "Online betalen is nog niet ingesteld."],
    "Le paiement n'a pas pu démarrer. Réessayez dans un instant.": ["The payment couldn't start. Please try again in a moment.", "De betaling kon niet starten. Probeer het zo meteen opnieuw."],
    "Commande introuvable": ["Order not found", "Bestelling niet gevonden"],
    "Fichier introuvable": ["File not found", "Bestand niet gevonden"],
    "Photo introuvable": ["Photo not found", "Foto niet gevonden"],
    "Route inconnue": ["Page not found", "Pagina niet gevonden"],
    "Erreur interne": ["Something went wrong on our side. Please try again in a moment.", "Er ging bij ons iets mis. Probeer het zo meteen opnieuw."],
    "Service mal configuré": ["The service is temporarily unavailable.", "De dienst is tijdelijk niet beschikbaar."],
  };
  var GROUP_WORDS = { classe: ["class", "klas"], section: ["group", "groep"], "équipe": ["team", "team"] };

  function serverText(message) {
    var text = String(message || "");
    if (lang === "fr" || !text) return text;
    var i = lang === "en" ? 0 : 1;
    if (SERVER[text]) return SERVER[text][i];
    var m = /^Les photos de (classe|section|équipe) (.+) ne sont pas encore en ligne\. Réessayez dans quelques jours\.$/.exec(text);
    if (m) {
      var word = GROUP_WORDS[m[1]][i];
      return L("", "The photos of " + word + " " + m[2] + " aren't online yet. Please try again in a few days.",
        "De foto's van " + word + " " + m[2] + " staan nog niet online. Probeer het over een paar dagen opnieuw.");
    }
    m = /^(\d+) enfants au maximum par espace famille\.$/.exec(text);
    if (m) return L("", "At most " + m[1] + " children per family area.", "Maximaal " + m[1] + " kinderen per gezinsruimte.");
    m = /^Erreur (\d+)$/.exec(text);
    if (m) return L("", "Error " + m[1], "Fout " + m[1]);
    return text;
  }

  // Vocabulaire de l'établissement (école, crèche, club) dans la langue de
  // la page ; en français, celui que renvoie le serveur.
  var KIND_WORDS = {
    ecole: { group: ["Class", "Klas"], groupPhoto: ["Class photo", "Klasfoto"], place: ["the school", "de school"], whole: ["the whole class", "de hele klas"] },
    creche: { group: ["Group", "Groep"], groupPhoto: ["Group photo", "Groepsfoto"], place: ["the nursery", "de kinderopvang"], whole: ["the whole group", "de hele groep"] },
    club: { group: ["Team", "Team"], groupPhoto: ["Team photo", "Teamfoto"], place: ["the club", "de club"], whole: ["the whole team", "het hele team"] },
  };

  function vocab(child, key) {
    if (lang === "fr") {
      if (key === "place") return "l'établissement";
      if (key === "whole") return child.vocabulary.group === "Équipe" ? "l'équipe" : "la " + child.vocabulary.group.toLowerCase();
      return child.vocabulary[key];
    }
    var words = KIND_WORDS[child.school && child.school.kind] || KIND_WORDS.ecole;
    return words[key][lang === "en" ? 0 : 1];
  }

  var el = {
    login: document.getElementById("ec-login"),
    app: document.getElementById("ec-app"),
    view: document.getElementById("ec-view"),
    account: document.getElementById("ec-account"),
    studio: document.getElementById("ec-studio"),
    accessForm: document.getElementById("ec-access-form"),
    email: document.getElementById("ec-email"),
    code: document.getElementById("ec-code"),
    accessError: document.getElementById("ec-access-error"),
    accessSubmit: document.getElementById("ec-access-submit"),
    linkForm: document.getElementById("ec-link-form"),
    linkEmail: document.getElementById("ec-link-email"),
    linkError: document.getElementById("ec-link-error"),
    linkOk: document.getElementById("ec-link-ok"),
    linkSubmit: document.getElementById("ec-link-submit"),
    switchBtn: document.getElementById("ec-switch"),
    lede: document.getElementById("ec-login-lede"),
    lightbox: document.getElementById("ec-lightbox"),
    lightboxCanvas: document.getElementById("ec-lightbox-canvas"),
    lightboxOrder: document.getElementById("ec-lightbox-order"),
    cartbar: document.getElementById("ec-cartbar"),
    cartbarText: document.getElementById("ec-cartbar-text"),
    sheet: document.getElementById("ec-sheet"),
    sheetBody: document.getElementById("ec-sheet-body"),
  };

  var CART_KEY = "holypixx-famille-panier";
  var MAX_QTY = 20;
  var state = { token: "", data: null, childId: "", lightbox: null, cart: loadCart(), notice: null };

  /* ---------- Outils ---------- */

  function esc(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML.replace(/"/g, "&quot;");
  }

  // Affiche un message ; `text` peut être une fonction, relue à chaque
  // changement de langue (le message reste affiché, traduit).
  function show(node, text) {
    node._message = typeof text === "function" ? text : null;
    var value = typeof text === "function" ? text() : text;
    node.textContent = value || "";
    node.hidden = !value;
  }

  // Message d'une erreur, dans la langue en cours (même après un changement).
  function errorText(err) {
    return function () {
      if (err && err.serverMessage) return serverText(err.serverMessage);
      if (err instanceof TypeError) return L("Connexion impossible : vérifiez votre accès à internet et réessayez.", "Can't connect: please check your internet connection and try again.", "Geen verbinding: controleer je internetverbinding en probeer opnieuw.");
      return err && err.message ? err.message : "";
    };
  }

  function formatDate(ts) {
    if (!ts) return "";
    return new Date(ts * 1000).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" });
  }

  function euros(cents) {
    return ((cents || 0) / 100).toLocaleString(locale(), { style: "currency", currency: "EUR" });
  }

  function formatCode(value) {
    var raw = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    return raw.length > 4 ? raw.slice(0, 4) + " " + raw.slice(4) : raw;
  }

  function saveSession(token, expiresIn) {
    state.token = token;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ token: token, exp: Date.now() + (expiresIn || 0) * 1000 }));
    } catch (err) { /* stockage indisponible : la session vaut pour cet onglet */ }
  }

  function loadSession() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (saved && saved.token && saved.exp > Date.now()) return saved.token;
    } catch (err) { /* rien */ }
    return "";
  }

  function clearSession() {
    state.token = "";
    try { localStorage.removeItem(STORE_KEY); } catch (err) { /* rien */ }
  }

  async function api(method, path, body) {
    if (!API) throw new Error("Configuration manquante : ECOLE_CONFIG.api.");
    var response = await fetch(API + "/api/family" + path, {
      method: method,
      headers: Object.assign(
        body ? { "content-type": "application/json" } : {},
        state.token ? { authorization: "Bearer " + state.token } : {}
      ),
      body: body ? JSON.stringify(body) : undefined,
    });
    var data = await response.json().catch(function () { return {}; });
    if (response.status === 401 && state.token) {
      clearSession();
      showLogin(function () {
        return L("Votre session a expiré : entrez à nouveau votre e-mail et votre code.", "Your session has expired: please enter your email and code again.", "Je sessie is verlopen: vul opnieuw je e-mailadres en code in.");
      });
      throw serverError(data.error || "Session expirée : entrez à nouveau votre e-mail et votre code.");
    }
    if (!response.ok) throw serverError(data.error || "Erreur " + response.status);
    return data;
  }

  // Erreur renvoyée par le serveur (en français), traduite à l'affichage.
  function serverError(message) {
    var err = new Error(serverText(message));
    err.serverMessage = message;
    return err;
  }

  /* ---------- Tuiles protégées ---------- */

  function fetchTile(photoId, level, col, row) {
    return fetch(API + "/api/family/tile/" + encodeURIComponent(photoId) + "/" + level + "/" + col + "/" + row, {
      headers: { authorization: "Bearer " + state.token },
      cache: "no-store",
    }).then(function (response) {
      if (!response.ok) throw new Error("tuile " + response.status);
      return response.blob();
    }).then(function (blob) {
      if (window.createImageBitmap) return createImageBitmap(blob);
      return new Promise(function (resolve, reject) {
        var img = new Image();
        var url = URL.createObjectURL(blob);
        img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = reject;
        img.src = url;
      });
    });
  }

  // Dessine une photo dans un canvas à partir de sa grille de tuiles (niveau
  // 0 : vignette 2 × 2 ; niveau 1 : pleine définition cols × rows).
  async function drawPhoto(canvas, photo, level) {
    var cols = level === 0 ? 2 : photo.cols;
    var rows = level === 0 ? 2 : photo.rows;
    var jobs = [];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) jobs.push(fetchTile(photo.id, level, c, r));
    var tiles = await Promise.all(jobs);
    var widths = [], heights = [];
    for (var i = 0; i < cols; i++) widths.push(tiles[i].width);
    for (var j = 0; j < rows; j++) heights.push(tiles[j * cols].height);
    canvas.width = widths.reduce(function (a, b) { return a + b; }, 0);
    canvas.height = heights.reduce(function (a, b) { return a + b; }, 0);
    var ctx = canvas.getContext("2d");
    var y = 0;
    for (var rr = 0; rr < rows; rr++) {
      var x = 0;
      for (var cc = 0; cc < cols; cc++) {
        ctx.drawImage(tiles[rr * cols + cc], x, y);
        x += widths[cc];
      }
      y += heights[rr];
    }
  }

  // Les vignettes se chargent quand elles approchent de l'écran.
  var observer = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      loadThumb(entry.target);
    });
  }, { rootMargin: "300px" }) : null;

  function loadThumb(canvas) {
    var photo = JSON.parse(canvas.getAttribute("data-photo"));
    drawPhoto(canvas, photo, 0).then(function () { canvas.classList.add("ec-loaded"); }).catch(function () { canvas.classList.add("ec-failed"); });
  }

  function thumbHtml(photo, index, list) {
    return '<button type="button" class="ec-thumb" data-list="' + list + '" data-index="' + index + '" aria-label="' + esc(L("Voir la photo en grand", "View the photo full size", "Foto in het groot bekijken")) + '">' +
      '<canvas style="aspect-ratio:' + photo.width + "/" + photo.height + '" data-photo="' + esc(JSON.stringify(photo)) + '"></canvas></button>';
  }

  /* ---------- Connexion ---------- */

  function showLogin(message) {
    el.app.hidden = true;
    el.login.hidden = false;
    show(el.accessError, message || "");
  }

  function setMode(link) {
    el.accessForm.hidden = link;
    el.linkForm.hidden = !link;
    paintMode();
    (link ? el.linkEmail : el.email).focus();
  }

  function paintMode() {
    var link = el.accessForm.hidden;
    el.switchBtn.textContent = link
      ? L("J'ai ma fiche : entrer le code d'accès", "I have my card: enter the access code", "Ik heb mijn ouderfiche: toegangscode invullen")
      : L("Déjà venu sans votre fiche ? Recevoir un lien par e-mail", "Been here before without your card? Get a link by email", "Al eens geweest, maar je ouderfiche niet bij de hand? Ontvang een link per e-mail");
    el.lede.textContent = link
      ? L("Entrez l'adresse e-mail de votre espace : vous recevrez un lien de connexion, valable une demi-heure.",
        "Enter the email address of your family area: you'll receive a sign-in link, valid for half an hour.",
        "Vul het e-mailadres van je gezinsruimte in: je krijgt een inloglink die een halfuur geldig is.")
      : L("Entrez votre adresse e-mail et le code d'accès imprimé sur la fiche remise par l'établissement.",
        "Enter your email address and the access code printed on the card you received from the school.",
        "Vul je e-mailadres in en de toegangscode die op de ouderfiche van de school staat.");
  }

  /* ---------- Sélecteur de langue ---------- */

  // Textes fixes de la page, boutons de langue, puis l'écran en cours.
  function paintLanguage() {
    document.documentElement.lang = lang;
    document.title = L("Espace famille — photos scolaires", "Family area — school photos", "Gezinsruimte — schoolfoto's");
    document.querySelectorAll("[data-t]").forEach(function (node) { node.textContent = staticText(node.getAttribute("data-t")); });
    document.querySelectorAll("[data-t-html]").forEach(function (node) { node.innerHTML = staticText(node.getAttribute("data-t-html")); });
    document.querySelectorAll("[data-t-label]").forEach(function (node) { node.setAttribute("aria-label", staticText(node.getAttribute("data-t-label"))); });
    el.code.placeholder = "K7P4 29QX";
    document.querySelectorAll(".ec-langs [data-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-lang") === lang));
    });
    paintMode();
    // Messages déjà affichés : retraduits.
    document.querySelectorAll(".ec-error, .ec-ok").forEach(function (node) {
      if (node._message && !node.hidden) show(node, node._message);
    });
  }

  document.addEventListener("click", function (event) {
    var btn = event.target.closest(".ec-langs [data-lang]");
    if (!btn || btn.getAttribute("data-lang") === lang) return;
    lang = btn.getAttribute("data-lang");
    storeLang(lang);
    paintLanguage();
    if (state.data && !el.app.hidden) {
      // Panneau ouvert (article, panier) : refermé, l'écran se redessine.
      if (!el.sheet.hidden) closeSheet();
      paintStudio();
      render();
      updateCartBar();
      if (state.token) api("POST", "/language", { lang: lang }).catch(function () { /* au mieux */ });
    }
  });

  el.switchBtn.addEventListener("click", function () { setMode(el.linkForm.hidden); });
  el.code.addEventListener("input", function () {
    var at = el.code.selectionStart === el.code.value.length;
    el.code.value = formatCode(el.code.value);
    if (at) el.code.setSelectionRange(el.code.value.length, el.code.value.length);
  });

  function invalidEmail() {
    return L("Entrez une adresse e-mail valide.", "Please enter a valid email address.", "Vul een geldig e-mailadres in.");
  }

  function shortCode() {
    return L("Le code d'accès compte 8 caractères.", "The access code has 8 characters.", "De toegangscode telt 8 tekens.");
  }

  el.accessForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    show(el.accessError, "");
    if (!el.email.value.trim() || !el.email.checkValidity()) return show(el.accessError, invalidEmail);
    if (el.code.value.replace(/\s/g, "").length < 8) return show(el.accessError, shortCode);
    el.accessSubmit.disabled = true;
    try {
      var data = await api("POST", "/access", { email: el.email.value.trim(), code: el.code.value, lang: lang });
      saveSession(data.token, data.expiresIn);
      history.replaceState(null, "", location.pathname);
      enter(data, data.childId);
    } catch (err) {
      show(el.accessError, errorText(err));
    } finally {
      el.accessSubmit.disabled = false;
    }
  });

  el.linkForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    show(el.linkError, "");
    show(el.linkOk, "");
    if (!el.linkEmail.value.trim() || !el.linkEmail.checkValidity()) return show(el.linkError, invalidEmail);
    el.linkSubmit.disabled = true;
    try {
      await api("POST", "/login-link", { email: el.linkEmail.value.trim(), lang: lang });
      show(el.linkOk, function () {
        return L("Si cette adresse a un espace famille, un lien de connexion vient de lui être envoyé. Pensez à regarder dans les indésirables.",
          "If this address has a family area, a sign-in link has just been sent to it. Remember to check your spam folder.",
          "Als dit adres een gezinsruimte heeft, is er net een inloglink naartoe gestuurd. Kijk ook even in je spammap.");
      });
    } catch (err) {
      show(el.linkError, errorText(err));
    } finally {
      el.linkSubmit.disabled = false;
    }
  });

  document.getElementById("ec-logout").addEventListener("click", function () {
    clearSession();
    state.data = null;
    el.cartbar.hidden = true;
    photoSources = {};
    el.email.value = "";
    el.code.value = "";
    showLogin("");
  });

  /* ---------- Espace famille ---------- */

  function childName(child) {
    return child.firstName || L("Votre enfant", "Your child", "Je kind");
  }

  function enter(data, childId) {
    state.data = data;
    if (childId) state.childId = childId;
    el.login.hidden = true;
    el.app.hidden = false;
    el.account.textContent = data.email;
    paintStudio();
    pruneCart();
    render();
  }

  function paintStudio() {
    var data = state.data;
    var studios = data ? data.children.map(function (c) { return c.studioName; }).filter(Boolean) : [];
    el.studio.textContent = studios.length && studios.every(function (s) { return s === studios[0]; }) ? studios[0] : staticText("area");
  }

  function deadlineBanner(child) {
    var y = child.year;
    var nowSec = Date.now() / 1000;
    if (y.status === "closed") {
      return '<p class="ec-banner ec-banner-muted">' + L("Les commandes sont closes pour " + esc(child.school.name) + ".",
        "Orders are closed for " + esc(child.school.name) + ".", "De bestellingen voor " + esc(child.school.name) + " zijn afgesloten.") + "</p>";
    }
    if (y.orderDeadline && y.orderDeadline > nowSec) {
      var day = "<strong>" + esc(formatDate(y.orderDeadline)) + "</strong>";
      return '<p class="ec-banner">' + L("Commande groupée, livrée gratuitement à l'établissement, jusqu'au " + day + ".",
        "Group order, delivered free of charge to " + esc(vocab(child, "place")) + ", until " + day + ".",
        "Groepsbestelling, gratis geleverd bij " + esc(vocab(child, "place")) + ", tot " + day + ".") + "</p>";
    }
    if (y.lateDeadline && y.lateDeadline > nowSec) {
      var late = "<strong>" + esc(formatDate(y.lateDeadline)) + "</strong>";
      return '<p class="ec-banner">' + L("Commande avec livraison à domicile jusqu'au " + late + ".",
        "Orders with home delivery until " + late + ".", "Bestellen met levering aan huis tot " + late + ".") + "</p>";
    }
    return "";
  }

  function render() {
    var data = state.data;
    if (!data.children.length) {
      el.view.innerHTML = '<section class="ec-empty"><h2>' + L("Aucun enfant pour l'instant", "No children yet", "Nog geen kinderen") + "</h2>" +
        "<p>" + L("Ajoutez un enfant avec le code imprimé sur sa fiche.", "Add a child with the code printed on their card.", "Voeg een kind toe met de code op de ouderfiche.") + "</p>" +
        addChildFormHtml() + "</section>";
      wireAddChild();
      return;
    }
    var child = data.children.find(function (c) { return c.id === state.childId; }) || data.children[0];
    state.childId = child.id;

    var tabs = data.children.length > 1
      ? '<nav class="ec-kids" aria-label="' + esc(L("Vos enfants", "Your children", "Je kinderen")) + '">' + data.children.map(function (c) {
          return '<button type="button" class="ec-kid' + (c.id === child.id ? " ec-kid-on" : "") + '" data-child="' + esc(c.id) + '" aria-pressed="' + (c.id === child.id) + '">' +
            '<span class="ec-kid-name">' + esc(childName(c)) + "</span>" +
            '<span class="ec-kid-sub">' + esc(c.group.name + " · " + c.year.label) + "</span></button>";
        }).join("") + "</nav>"
      : "";

    var body;
    if (!child.viewable) {
      body = '<p class="ec-banner ec-banner-muted">' + L("Les photos de cette année ne sont plus en ligne.", "This year's photos are no longer online.", "De foto's van dit jaar staan niet meer online.") + "</p>";
    } else {
      body =
        deadlineBanner(child) +
        '<section class="ec-section"><div class="ec-section-head"><h3>' + L("Photos de ", "Photos of ", "Foto's van ") + esc(childName(child)) + "</h3>" +
        '<span class="ec-count">' + photoCount(child.photos.length) + "</span></div>" +
        (child.photos.length
          ? '<div class="ec-grid">' + child.photos.map(function (p, i) { return thumbHtml(p, i, "photos"); }).join("") + "</div>"
          : '<p class="ec-hint">' + L("Les photos arrivent bientôt.", "The photos are coming soon.", "De foto's komen binnenkort.") + "</p>") +
        "</section>" +
        (child.groupPhotos.length
          ? '<section class="ec-section"><div class="ec-section-head"><h3>' + esc(vocab(child, "groupPhoto")) + "</h3></div>" +
            '<div class="ec-grid ec-grid-wide">' + child.groupPhotos.map(function (p, i) { return thumbHtml(p, i, "groupPhotos"); }).join("") + "</div></section>"
          : "") +
        orderSectionHtml(child);
    }

    var noticeText = state.notice && (typeof state.notice.text === "function" ? state.notice.text() : state.notice.text);
    var notice = state.notice
      ? '<p class="ec-notice' + (state.notice.ok ? " ec-notice-ok" : "") + '" role="status">' + esc(noticeText) + "</p>"
      : "";

    el.view.innerHTML =
      notice +
      tabs +
      '<header class="ec-child-head"><p class="ec-eyebrow">' + esc(child.school.name) + "</p>" +
      "<h1>" + esc(childName(child)) + "</h1>" +
      '<p class="ec-sub">' + esc(vocab(child, "group") + " " + child.group.name + (child.group.leader ? " · " + child.group.leader : "") + " · " + child.year.label) + "</p></header>" +
      body +
      ordersSectionHtml() +
      '<section class="ec-section ec-family"><h3>' + L("Un autre enfant ?", "Another child?", "Nog een kind?") + "</h3>" +
      '<p class="ec-hint">' + L("Frère, sœur, autre école : ajoutez-le avec le code de sa fiche pour tout retrouver ici, et commander en une fois.",
        "Brother, sister, another school: add them with the code on their card to find everything here and order in one go.",
        "Broer, zus, andere school: voeg ze toe met de code op hun ouderfiche om alles hier terug te vinden en in één keer te bestellen.") + "</p>" +
      addChildFormHtml() +
      '<p class="ec-hint ec-remove"><button type="button" class="ec-link-btn" id="ec-remove">' +
      esc(L("Retirer " + childName(child) + " de cet espace", "Remove " + childName(child) + " from this family area", childName(child) + " uit deze gezinsruimte verwijderen")) + "</button></p>" +
      '<label class="ec-reminders"><input type="checkbox" id="ec-reminders"' + (data.remindersOn ? " checked" : "") + " /> " +
      L("Recevoir un rappel par e-mail avant la date limite de commande", "Get an email reminder before the order deadline", "Een herinnering per e-mail krijgen vóór de uiterste besteldatum") + "</label>" +
      "</section>";

    el.view.querySelectorAll("[data-child]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.childId = btn.getAttribute("data-child");
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });
    el.view.querySelectorAll(".ec-thumb canvas").forEach(function (canvas) {
      if (observer) observer.observe(canvas);
      else loadThumb(canvas);
    });
    el.view.querySelectorAll(".ec-thumb").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openLightbox(child, btn.getAttribute("data-list"), Number(btn.getAttribute("data-index")));
      });
    });
    el.view.querySelectorAll("[data-mockup]").forEach(function (canvas) {
      var product = (shopOf(child) || { products: [] }).products.find(function (p) { return p.id === canvas.getAttribute("data-mockup"); });
      if (product) renderMockup(canvas, product.layout, mockupPhotoFor(child, product), 480);
    });
    el.view.querySelectorAll("[data-pick]").forEach(function (btn) {
      btn.addEventListener("click", function () { openPicker(child, { productId: btn.getAttribute("data-pick") }); });
    });
    el.view.querySelectorAll("[data-pack]").forEach(function (btn) {
      btn.addEventListener("click", function () { addPack(child, btn.getAttribute("data-pack")); });
    });
    el.view.querySelectorAll("[data-download]").forEach(function (btn) {
      btn.addEventListener("click", function () { downloadFile(btn); });
    });
    wireAddChild();
    var reminders = document.getElementById("ec-reminders");
    if (reminders) reminders.addEventListener("change", async function () {
      try {
        state.data.remindersOn = (await api("POST", "/reminders", { on: reminders.checked })).remindersOn;
      } catch (err) {
        reminders.checked = !reminders.checked;
        window.alert(err.message);
      }
    });
    var remove = document.getElementById("ec-remove");
    if (remove) remove.addEventListener("click", async function () {
      if (remove.getAttribute("data-confirm") !== "1") {
        remove.setAttribute("data-confirm", "1");
        remove.textContent = L("Confirmer : retirer " + childName(child) + " (son code reste valable)",
          "Confirm: remove " + childName(child) + " (the code stays valid)",
          "Bevestigen: " + childName(child) + " verwijderen (de code blijft geldig)");
        return;
      }
      try {
        var data2 = await api("DELETE", "/children/" + encodeURIComponent(child.id));
        state.childId = "";
        enter(data2);
      } catch (err) {
        window.alert(err.message);
      }
    });
  }

  function addChildFormHtml() {
    return '<form class="ec-add" id="ec-add-form" novalidate>' +
      '<input type="text" id="ec-add-code" class="ec-code-input" maxlength="12" placeholder="' + esc(L("Code d'accès", "Access code", "Toegangscode")) +
      '" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="' +
      esc(L("Code d'accès de l'enfant à ajouter", "Access code of the child to add", "Toegangscode van het kind dat je wilt toevoegen")) + '" />' +
      '<button type="submit" class="ec-btn ec-btn-small">' + L("Ajouter", "Add", "Toevoegen") + "</button>" +
      '<p class="ec-error" id="ec-add-error" role="alert" hidden></p></form>';
  }

  function wireAddChild() {
    var form = document.getElementById("ec-add-form");
    if (!form) return;
    var input = document.getElementById("ec-add-code");
    input.addEventListener("input", function () { input.value = formatCode(input.value); });
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var error = document.getElementById("ec-add-error");
      show(error, "");
      if (input.value.replace(/\s/g, "").length < 8) return show(error, shortCode);
      try {
        var data = await api("POST", "/children", { code: input.value });
        enter(data, data.childId);
      } catch (err) {
        show(error, errorText(err));
      }
    });
  }

  /* ---------- Commande : gamme, panier, paiement ---------- */

  function loadCart() {
    try {
      var cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(cart) ? cart : [];
    } catch (err) {
      return [];
    }
  }

  function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(state.cart)); } catch (err) { /* panier de cet onglet */ }
    updateCartBar();
  }

  function shopOf(child) {
    return (child && state.data && state.data.shops && state.data.shops[child.yearId]) || null;
  }

  function childById(id) {
    return state.data.children.find(function (c) { return c.id === id; }) || null;
  }

  // Lignes du panier relues contre la vue actuelle : un article retiré de la
  // vente, un enfant retiré de l'espace ou une boutique fermée en sortent.
  function cartLines() {
    if (!state.data) return [];
    return state.cart.map(function (item) {
      var child = childById(item.childId);
      var shop = shopOf(child);
      if (!child || !shop || !shop.delivery) return null;
      var product = shop.products.find(function (p) { return p.id === item.productId; });
      if (!product) return null;
      // Pack « toutes les photos » : pas de photo choisie, tous les portraits.
      var photo = product.scope === "all"
        ? child.photos[0]
        : (product.scope === "group" ? child.groupPhotos : child.photos).find(function (p) { return p.id === item.photoId; });
      if (!photo) return null;
      return { item: item, child: child, product: product, photo: photo, shop: shop };
    }).filter(Boolean);
  }

  function pruneCart() {
    state.cart = cartLines().map(function (l) { return l.item; });
    saveCart();
  }

  function cartTotals(lines) {
    var items = lines.reduce(function (n, l) { return n + l.product.priceCents * l.item.quantity; }, 0);
    var shop = lines.length ? lines[0].shop : null;
    var shipping = shop && shop.delivery === "home" ? shop.homeShippingCents : 0;
    var count = lines.reduce(function (n, l) { return n + l.item.quantity; }, 0);
    return { items: items, shipping: shipping, total: items + shipping, count: count, shop: shop };
  }

  function updateCartBar() {
    var lines = cartLines();
    if (!lines.length || el.app.hidden) {
      el.cartbar.hidden = true;
      return;
    }
    var t = cartTotals(lines);
    el.cartbarText.innerHTML = "<strong>" + plural(t.count, "article", "articles", "item", "items", "artikel", "artikelen") + "</strong> · " + esc(euros(t.items));
    el.cartbar.hidden = false;
  }

  function photoCount(count) {
    return plural(count, "photo", "photos", "photo", "photos", "foto", "foto's");
  }

  function deliveryText(shop, child) {
    if (shop.delivery === "home") {
      var cost = shop.homeShippingCents;
      var until = child.year.lateDeadline ? formatDate(child.year.lateDeadline) : "";
      return L(
        "Livraison à domicile" + (cost ? " : " + euros(cost) + " par commande" : ", offerte") + (until ? ", jusqu'au " + until : "") + ".",
        "Home delivery" + (cost ? ": " + euros(cost) + " per order" : ", free of charge") + (until ? ", until " + until : "") + ".",
        "Levering aan huis" + (cost ? ": " + euros(cost) + " per bestelling" : ", gratis") + (until ? ", tot " + until : "") + ".");
    }
    var before = child.year.orderDeadline ? formatDate(child.year.orderDeadline) : "";
    return L(
      "Livraison gratuite à l'établissement, avec les photos de toute " + vocab(child, "whole") + (before ? " : commandez avant le " + before : "") + ".",
      "Free delivery to " + vocab(child, "place") + ", together with the photos of " + vocab(child, "whole") + (before ? ": order by " + before : "") + ".",
      "Gratis levering bij " + vocab(child, "place") + ", samen met de foto's van " + vocab(child, "whole") + (before ? ": bestel uiterlijk op " + before : "") + ".");
  }

  function orderSectionHtml(child) {
    var shop = shopOf(child);
    if (!shop || !shop.delivery) return "";
    var products = shop.products.filter(function (p) {
      return p.scope === "group" ? child.groupPhotos.length : child.photos.length;
    });
    if (!products.length) {
      return '<section class="ec-section ec-order"><h3>' + L("Commander", "Order", "Bestellen") + '</h3><p class="ec-hint">' +
        L("La boutique ouvre très bientôt dans cet espace.", "The shop opens here very soon.", "De winkel gaat hier heel binnenkort open.") + "</p></section>";
    }
    return (
      '<section class="ec-section ec-order" id="ec-order"><div class="ec-section-head"><h3>' + L("Commander pour ", "Order for ", "Bestellen voor ") + esc(childName(child)) + "</h3></div>" +
      '<p class="ec-hint">' + esc(deliveryText(shop, child)) + L(" Un seul panier pour tous vos enfants.", " One basket for all your children.", " Eén winkelmandje voor al je kinderen.") + "</p>" +
      '<div class="ec-products">' + products.map(function (p) {
        return (
          '<article class="ec-product' + (p.preview ? " ec-product-visual" : "") + '">' +
          (p.layout && mockupPhotoFor(child, p)
            ? '<canvas class="ec-product-img ec-mockup" data-mockup="' + esc(p.id) + '" style="aspect-ratio:' + p.layout.ratio + '" role="img" aria-label="' +
              esc(L("Aperçu : " + p.name + " avec la photo de " + childName(child), "Preview: " + p.name + " with the photo of " + childName(child), "Voorbeeld: " + p.name + " met de foto van " + childName(child))) + '"></canvas>'
            : p.preview ? '<img class="ec-product-img" src="' + esc(previewUrl(p.preview)) + '" alt="' + esc(L("Composition : ", "Layout: ", "Opmaak: ") + p.name) + '" loading="lazy" />' : "") +
          '<p class="ec-product-kind">' + esc(p.scope === "group" ? vocab(child, "groupPhoto") : p.scope === "all" ? "Pack · " + packCount(child) : L("Portrait", "Portrait", "Portret")) + "</p>" +
          "<h4>" + esc(p.name) + "</h4>" +
          (p.description ? '<p class="ec-product-desc">' + esc(p.description) + "</p>" : "") +
          '<div class="ec-product-foot"><span class="ec-price">' + esc(euros(p.priceCents)) + "</span>" +
          (p.scope === "all"
            ? '<button type="button" class="ec-btn ec-btn-small ec-btn-ghost" data-pack="' + esc(p.id) + '" aria-label="' + esc(L("Ajouter au panier : ", "Add to basket: ", "In winkelmandje: ") + p.name) + '">' + L("Ajouter", "Add", "Toevoegen") + "</button></div>"
            : '<button type="button" class="ec-btn ec-btn-small ec-btn-ghost" data-pick="' + esc(p.id) + '" aria-label="' + esc(L("Choisir ", "Choose ", "Kies ") + p.name) + '">' + L("Choisir", "Choose", "Kiezen") + "</button></div>") +
          "</article>"
        );
      }).join("") + "</div></section>"
    );
  }

  function packCount(child) {
    return photoCount(child.photos.length);
  }

  function ordersSectionHtml() {
    var orders = (state.data && state.data.orders) || [];
    if (!orders.length) return "";
    return (
      '<section class="ec-section ec-orders"><h3>' + L("Vos commandes", "Your orders", "Je bestellingen") + '</h3><ul class="ec-order-list">' +
      orders.map(function (o) {
        return (
          "<li><div class=\"ec-order-head\"><strong>" + esc(formatDate(o.paidAt)) + "</strong><span>" + esc(euros(o.amountCents)) + " · " +
          (o.delivery === "home" ? L("livraison à domicile", "home delivery", "levering aan huis") : L("livrée à l'établissement", "delivered to the school", "geleverd op school")) + "</span></div>" +
          '<ul class="ec-order-lines">' + o.lines.map(function (l) {
            var child = childById(l.childId);
            var files = l.pack ? l.lineIds : [l.id];
            return "<li><span>" + l.quantity + " × " + esc(l.name) + (l.pack ? " (" + photoCount(l.pack) + ")" : "") + (child ? " · " + esc(childName(child)) : "") + "</span>" +
              (l.kind === "numerique"
                ? '<span class="ec-downloads">' + files.map(function (id, i) {
                    return '<button type="button" class="ec-link-btn" data-download="' + esc(id) + '">' + (l.pack ? L("Photo ", "Photo ", "Foto ") + (i + 1) : L("Télécharger", "Download", "Downloaden")) + "</button>";
                  }).join("") + "</span>"
                : "") + "</li>";
          }).join("") + "</ul></li>"
        );
      }).join("") +
      "</ul></section>"
    );
  }

  async function downloadFile(btn) {
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = L("Téléchargement…", "Downloading…", "Downloaden…");
    try {
      var response = await fetch(API + "/api/family/download/" + encodeURIComponent(btn.getAttribute("data-download")), {
        headers: { authorization: "Bearer " + state.token },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(L("Le fichier n'est pas disponible pour le moment.", "The file isn't available right now.", "Het bestand is momenteel niet beschikbaar."));
      var blob = await response.blob();
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      var match = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "");
      a.href = url;
      a.download = match ? match[1] : "photo.jpg";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    } catch (err) {
      window.alert(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  /* Panneau : choisir un article (produit, photo, quantité) ou voir le panier. */

  var lastFocus = null;

  function openSheet(html) {
    lastFocus = document.activeElement;
    el.sheetBody.innerHTML = html;
    el.sheet.hidden = false;
    document.body.classList.add("ec-locked");
    el.sheetBody.querySelectorAll("canvas[data-photo]").forEach(function (canvas) {
      if (observer) observer.observe(canvas);
      else loadThumb(canvas);
    });
    var focus = el.sheetBody.querySelector("[autofocus], button, input");
    if (focus) focus.focus();
  }

  function closeSheet() {
    el.sheet.hidden = true;
    el.sheetBody.innerHTML = "";
    document.body.classList.remove("ec-locked");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  document.getElementById("ec-sheet-close").addEventListener("click", closeSheet);
  el.sheet.addEventListener("click", function (event) { if (event.target === el.sheet) closeSheet(); });
  document.getElementById("ec-cartbar-open").addEventListener("click", openCart);

  // Visuel d'exemple d'un produit (planche du labo), servi par l'API.
  function previewUrl(path) {
    return path ? API + path : "";
  }

  // Menu déroulant illustré pour choisir l'article : vignette, nom, contenu
  // et prix. Clavier : flèches, Entrée, Échap.
  function visualSelect(host, opts) {
    var current = opts.value;
    function itemHtml(o) {
      return (o.img ? '<img src="' + esc(o.img) + '" alt="" />' : '<span class="ec-vsel-noimg" aria-hidden="true"></span>') +
        '<span class="ec-vsel-text"><strong>' + esc(o.label) + "</strong>" + (o.sub ? "<small>" + esc(o.sub) + "</small>" : "") + "</span>" +
        '<span class="ec-price">' + esc(o.price) + "</span>";
    }
    host.className = "ec-vsel";
    host.innerHTML =
      '<button type="button" class="ec-vsel-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="' + esc(opts.ariaLabel) + '"></button>' +
      '<ul class="ec-vsel-list" role="listbox" aria-label="' + esc(opts.ariaLabel) + '" hidden>' +
      opts.options.map(function (o) {
        return '<li role="option" tabindex="-1" data-value="' + esc(o.value) + '" aria-selected="' + (o.value === current) + '">' + itemHtml(o) + "</li>";
      }).join("") + "</ul>";
    var btn = host.querySelector(".ec-vsel-btn");
    var list = host.querySelector(".ec-vsel-list");
    var items = Array.prototype.slice.call(list.children);
    function paint() {
      var o = opts.options.find(function (x) { return x.value === current; });
      btn.innerHTML = itemHtml(o) + '<span class="ec-vsel-caret" aria-hidden="true">▾</span>';
      items.forEach(function (li) { li.setAttribute("aria-selected", String(li.getAttribute("data-value") === current)); });
    }
    function outside(event) { if (!host.contains(event.target)) close(); }
    function open() {
      list.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("mousedown", outside);
      (items.find(function (li) { return li.getAttribute("aria-selected") === "true"; }) || items[0]).focus();
    }
    function close(refocus) {
      list.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("mousedown", outside);
      if (refocus) btn.focus();
    }
    function choose(li) {
      current = li.getAttribute("data-value");
      paint();
      close(true);
      opts.onChange(current);
    }
    btn.addEventListener("click", function () { if (list.hidden) open(); else close(); });
    btn.addEventListener("keydown", function (e) { if (e.key === "ArrowDown") { e.preventDefault(); open(); } });
    items.forEach(function (li, i) {
      li.addEventListener("click", function () { choose(li); });
      li.addEventListener("keydown", function (e) {
        if (e.key === "ArrowDown" && items[i + 1]) { e.preventDefault(); items[i + 1].focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); (items[i - 1] || btn).focus(); }
        else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(li); }
        else if (e.key === "Escape") { e.stopPropagation(); close(true); }
        else if (e.key === "Tab") { close(false); }
      });
    });
    paint();
  }

  /* ---------- Aperçu de la planche avec la photo de l'enfant ---------- */

  // La photo source est la vignette protégée déjà affichée (tuiles du niveau
  // 0, filigranées) : l'aperçu ne révèle rien de plus que la galerie.
  var photoSources = {};
  function photoSource(photo) {
    if (!photoSources[photo.id]) {
      var source = document.createElement("canvas");
      photoSources[photo.id] = drawPhoto(source, photo, 0).then(function () { return source; }, function (err) {
        delete photoSources[photo.id];
        throw err;
      });
    }
    return photoSources[photo.id];
  }

  // Recadrage « couverture » : la photo remplit la case, centrée en largeur,
  // un peu plus haut que le centre en hauteur (les visages).
  function coverRect(sw, sh, dw, dh) {
    var scale = Math.max(dw / sw, dh / sh);
    var w = dw / scale;
    var h = dh / scale;
    return { x: (sw - w) / 2, y: (sh - h) * 0.35, w: w, h: h };
  }

  // Teinte d'une case : 1 noir et blanc, 2 sépia.
  function toneBox(ctx, x, y, w, h, tone) {
    try {
      var img = ctx.getImageData(x, y, w, h);
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i], g = d[i + 1], b = d[i + 2];
        if (tone === 1) {
          d[i] = d[i + 1] = d[i + 2] = 0.299 * r + 0.587 * g + 0.114 * b;
        } else {
          d[i] = Math.min(255, 0.393 * r + 0.769 * g + 0.189 * b);
          d[i + 1] = Math.min(255, 0.349 * r + 0.686 * g + 0.168 * b);
          d[i + 2] = Math.min(255, 0.272 * r + 0.534 * g + 0.131 * b);
        }
      }
      ctx.putImageData(img, x, y);
    } catch (err) { /* aperçu en couleur à défaut */ }
  }

  // Compose la planche : chaque case de la mise en page (millièmes du
  // visuel) reçoit la photo, recadrée à son format.
  function renderMockup(canvas, layout, photo, width) {
    var token = (canvas._mockupToken || 0) + 1;
    canvas._mockupToken = token;
    canvas.classList.remove("ec-loaded");
    return photoSource(photo).then(function (source) {
      if (canvas._mockupToken !== token) return;
      var W = width;
      var H = Math.round(width / layout.ratio);
      canvas.width = W;
      canvas.height = H;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
      layout.boxes.forEach(function (b) {
        var x = Math.round(b[0] / 1000 * W);
        var y = Math.round(b[1] / 1000 * H);
        var w = Math.max(1, Math.round(b[2] / 1000 * W));
        var h = Math.max(1, Math.round(b[3] / 1000 * H));
        var r = coverRect(source.width, source.height, w, h);
        ctx.drawImage(source, r.x, r.y, r.w, r.h, x, y, w, h);
        if (b[4]) toneBox(ctx, x, y, w, h, b[4]);
      });
      canvas.classList.add("ec-loaded");
    }).catch(function () { canvas.classList.add("ec-failed"); });
  }

  function mockupPhotoFor(child, product) {
    var list = product.scope === "group" ? child.groupPhotos : child.photos;
    return list && list.length ? list[0] : null;
  }

  function miniPhotoHtml(photo) {
    return '<canvas style="aspect-ratio:' + photo.width + "/" + photo.height + '" data-photo="' + esc(JSON.stringify(photo)) + '"></canvas>';
  }

  // Boutons − / + d'une quantité (choix d'un article, ligne du panier).
  function qtyHtml(tag, cls, attr, value, outputId) {
    return "<" + tag + ' class="' + cls + '" role="group" aria-label="' + esc(L("Quantité", "Quantity", "Aantal")) + '">' +
      '<button type="button" ' + attr + '="-1" aria-label="' + esc(L("Un de moins", "One fewer", "Eén minder")) + '">−</button>' +
      "<output" + (outputId ? ' id="' + outputId + '"' : "") + ">" + value + "</output>" +
      '<button type="button" ' + attr + '="1" aria-label="' + esc(L("Un de plus", "One more", "Eén meer")) + '">+</button>' +
      "</" + tag + ">";
  }

  function openPicker(child, opts) {
    var shop = shopOf(child);
    if (!shop || !shop.delivery) return;
    var preset = opts.productId && shop.products.find(function (p) { return p.id === opts.productId; });
    var scope = preset ? preset.scope : opts.scope || "portrait";
    var products = shop.products.filter(function (p) { return p.scope === scope; });
    var photos = scope === "group" ? child.groupPhotos : child.photos;
    if (!products.length || !photos.length) return;
    var sel = {
      productId: preset ? preset.id : products[0].id,
      photoId: opts.photoId && photos.some(function (p) { return p.id === opts.photoId; }) ? opts.photoId : photos[0].id,
      quantity: 1,
    };

    openSheet(
      '<p class="ec-eyebrow">' + esc(childName(child)) + " · " + esc(child.group.name) + "</p>" +
      '<h2 id="ec-sheet-title">' + L("Ajouter au panier", "Add to basket", "In winkelmandje") + "</h2>" +
      '<div class="ec-pick"><p class="ec-pick-label" id="ec-pick-article">' + L("Article", "Item", "Artikel") + '</p><div id="ec-pick-select"></div>' +
      '<figure class="ec-pick-visual" id="ec-pick-visual" hidden><canvas class="ec-mockup" role="img"></canvas><img alt="" />' +
      "<figcaption></figcaption></figure></div>" +
      '<fieldset class="ec-pick"><legend>' + (photos.length > 1 ? L("Photo choisie", "Chosen photo", "Gekozen foto") : L("Photo", "Photo", "Foto")) + '</legend><div class="ec-pick-photos' + (scope === "group" ? " ec-pick-wide" : "") + '">' +
      photos.map(function (p) {
        return '<button type="button" class="ec-pick-photo" data-photo-id="' + esc(p.id) + '" aria-pressed="' + (p.id === sel.photoId) + '" aria-label="' + esc(L("Choisir cette photo", "Choose this photo", "Deze foto kiezen")) + '">' + miniPhotoHtml(p) + "</button>";
      }).join("") + "</div></fieldset>" +
      '<div class="ec-pick-foot">' + qtyHtml("div", "ec-qty", "data-qty", "1", "ec-qty") +
      '<button type="button" class="ec-btn ec-btn-small" id="ec-pick-add"></button></div>' +
      '<p class="ec-error" id="ec-pick-error" role="alert" hidden></p>'
    );

    var addBtn = document.getElementById("ec-pick-add");
    var visual = document.getElementById("ec-pick-visual");
    function refresh() {
      var product = products.find(function (p) { return p.id === sel.productId; });
      document.getElementById("ec-qty").textContent = String(sel.quantity);
      addBtn.textContent = L("Ajouter · ", "Add · ", "Toevoegen · ") + euros(product.priceCents * sel.quantity);
      var photo = photos.find(function (p) { return p.id === sel.photoId; });
      var mockup = visual.querySelector("canvas");
      var img = visual.querySelector("img");
      visual.hidden = !product.layout && !product.preview;
      mockup.hidden = !product.layout;
      img.hidden = Boolean(product.layout) || !product.preview;
      if (product.layout) {
        mockup.style.aspectRatio = String(product.layout.ratio);
        mockup.setAttribute("aria-label", L("Aperçu : " + product.name + " avec la photo choisie", "Preview: " + product.name + " with the chosen photo", "Voorbeeld: " + product.name + " met de gekozen foto"));
        renderMockup(mockup, product.layout, photo, 640);
        visual.querySelector("figcaption").textContent = L("Aperçu avec la photo choisie. Le filigrane n'apparaît pas sur les tirages.",
          "Preview with the chosen photo. The watermark doesn't appear on the prints.",
          "Voorbeeld met de gekozen foto. Het watermerk staat niet op de afdrukken.");
      } else if (product.preview) {
        img.src = previewUrl(product.preview);
        img.alt = L("Composition de la planche : ", "Sheet layout: ", "Opmaak van het vel: ") + product.name;
        visual.querySelector("figcaption").textContent = L("Composition de la planche : chaque case reçoit la photo choisie.",
          "Sheet layout: each box gets the chosen photo.", "Opmaak van het vel: elk vak krijgt de gekozen foto.");
      }
    }
    visualSelect(document.getElementById("ec-pick-select"), {
      options: products.map(function (p) {
        return { value: p.id, label: p.name, sub: p.description, price: euros(p.priceCents), img: previewUrl(p.preview) };
      }),
      value: sel.productId,
      ariaLabel: L("Article", "Item", "Artikel"),
      onChange: function (value) { sel.productId = value; refresh(); },
    });
    refresh();
    el.sheetBody.querySelectorAll("[data-photo-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        sel.photoId = btn.getAttribute("data-photo-id");
        el.sheetBody.querySelectorAll("[data-photo-id]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
        refresh();
      });
    });
    el.sheetBody.querySelectorAll("[data-qty]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        sel.quantity = Math.max(1, Math.min(MAX_QTY, sel.quantity + Number(btn.getAttribute("data-qty"))));
        refresh();
      });
    });
    addBtn.addEventListener("click", function () {
      var other = cartLines().find(function (l) { return l.child.yearId !== child.yearId; });
      if (other) {
        return show(document.getElementById("ec-pick-error"), otherSchoolText(other.child.school.name));
      }
      var same = state.cart.find(function (i) { return i.childId === child.id && i.productId === sel.productId && i.photoId === sel.photoId; });
      if (same) same.quantity = Math.min(MAX_QTY, same.quantity + sel.quantity);
      else state.cart.push({ childId: child.id, productId: sel.productId, photoId: sel.photoId, quantity: sel.quantity });
      saveCart();
      closeSheet();
      el.cartbar.classList.remove("ec-bump");
      void el.cartbar.offsetWidth;
      el.cartbar.classList.add("ec-bump");
    });
  }

  // Pack « toutes les photos de l'enfant » : rien à choisir, il part droit au
  // panier (une seule fois par enfant).
  function otherSchoolText(school) {
    return L("Votre panier contient déjà des photos de " + school + " : réglez-le d'abord, puis passez une seconde commande.",
      "Your basket already contains photos from " + school + ": please pay for it first, then place a second order.",
      "Je winkelmandje bevat al foto's van " + school + ": reken dat eerst af en plaats daarna een tweede bestelling.");
  }

  function addPack(child, productId) {
    var other = cartLines().find(function (l) { return l.child.yearId !== child.yearId; });
    if (other) {
      return window.alert(otherSchoolText(other.child.school.name));
    }
    if (!state.cart.some(function (i) { return i.childId === child.id && i.productId === productId; })) {
      state.cart.push({ childId: child.id, productId: productId, photoId: "*", quantity: 1 });
      saveCart();
    }
    updateCartBar();
    el.cartbar.classList.remove("ec-bump");
    void el.cartbar.offsetWidth;
    el.cartbar.classList.add("ec-bump");
  }

  function openCart() {
    var lines = cartLines();
    if (!lines.length) return closeSheet();
    var t = cartTotals(lines);
    var byChild = [];
    lines.forEach(function (l, i) {
      var bucket = byChild.find(function (b) { return b.child.id === l.child.id; });
      if (!bucket) byChild.push(bucket = { child: l.child, lines: [] });
      bucket.lines.push({ line: l, index: state.cart.indexOf(l.item) });
      void i;
    });

    openSheet(
      '<h2 id="ec-sheet-title">' + L("Votre panier", "Your basket", "Je winkelmandje") + "</h2>" +
      byChild.map(function (b) {
        return '<div class="ec-cart-child"><p class="ec-eyebrow">' + esc(childName(b.child)) + " · " + esc(b.child.group.name) + "</p>" +
          '<ul class="ec-cart-lines">' + b.lines.map(function (entry) {
            var l = entry.line;
            return '<li data-index="' + entry.index + '">' +
              '<span class="ec-cart-thumb">' + miniPhotoHtml(l.photo) + "</span>" +
              '<span class="ec-cart-name"><strong>' + esc(l.product.name) + "</strong>" +
              (l.product.scope === "all" ? "<small>" + L("Toutes les photos (", "All the photos (", "Alle foto's (") + l.child.photos.length + ")</small>" : "") +
              (l.product.description ? "<small>" + esc(l.product.description) + "</small>" : "") +
              '<button type="button" class="ec-link-btn ec-cart-remove" data-remove>' + L("Retirer", "Remove", "Verwijderen") + "</button></span>" +
              qtyHtml("span", "ec-qty ec-qty-small", "data-step", l.item.quantity) +
              '<span class="ec-price">' + esc(euros(l.product.priceCents * l.item.quantity)) + "</span></li>";
          }).join("") + "</ul></div>";
      }).join("") +
      '<dl class="ec-cart-totals">' +
      "<div><dt>" + L("Articles", "Items", "Artikelen") + "</dt><dd>" + esc(euros(t.items)) + "</dd></div>" +
      "<div><dt>" + (t.shop.delivery === "home" ? L("Livraison à domicile", "Home delivery", "Levering aan huis") : L("Livraison à l'établissement", "Delivery to " + vocab(lines[0].child, "place"), "Levering bij " + vocab(lines[0].child, "place"))) +
      "</dt><dd>" + (t.shipping ? esc(euros(t.shipping)) : L("Offerte", "Free", "Gratis")) + "</dd></div>" +
      '<div class="ec-cart-total"><dt>' + L("Total", "Total", "Totaal") + "</dt><dd>" + esc(euros(t.total)) + "</dd></div></dl>" +
      '<p class="ec-hint">' + esc(deliveryText(t.shop, lines[0].child)) +
      (t.shop.delivery === "home" ? L(" L'adresse vous sera demandée au paiement.", " You'll be asked for the address at checkout.", " Je adres wordt gevraagd bij het betalen.") : "") + "</p>" +
      '<button type="button" class="ec-btn" id="ec-pay">' + esc(L("Payer " + euros(t.total) + " en ligne", "Pay " + euros(t.total) + " online", euros(t.total) + " online betalen")) + "</button>" +
      '<p class="ec-error" id="ec-pay-error" role="alert" hidden></p>' +
      '<p class="ec-hint ec-secure">' + esc(L("Paiement sécurisé par Stripe (carte, Bancontact…). Confirmation envoyée à ",
        "Secure payment by Stripe (card, Bancontact…). Confirmation sent to ",
        "Veilig betalen via Stripe (kaart, Bancontact…). Bevestiging naar ") + state.data.email + ".") + "</p>"
    );

    el.sheetBody.querySelectorAll(".ec-cart-lines li").forEach(function (li) {
      var index = Number(li.getAttribute("data-index"));
      li.querySelector("[data-remove]").addEventListener("click", function () {
        state.cart.splice(index, 1);
        saveCart();
        render();
        openCart();
      });
      li.querySelectorAll("[data-step]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var item = state.cart[index];
          item.quantity = Math.max(1, Math.min(MAX_QTY, item.quantity + Number(btn.getAttribute("data-step"))));
          saveCart();
          openCart();
        });
      });
    });
    document.getElementById("ec-pay").addEventListener("click", async function () {
      var btn = this;
      btn.disabled = true;
      show(document.getElementById("ec-pay-error"), "");
      try {
        var result = await api("POST", "/checkout", { items: state.cart, lang: lang });
        location.href = result.url;
      } catch (err) {
        show(document.getElementById("ec-pay-error"), errorText(err));
        btn.disabled = false;
      }
    });
  }

  // Retour de Stripe : la commande est confirmée sans attendre le webhook.
  async function afterPayment(params) {
    var outcome = params.get("commande");
    if (outcome === "annulee") {
      state.notice = { ok: false, text: function () { return L("Paiement annulé : votre panier est conservé.", "Payment cancelled: your basket has been kept.", "Betaling geannuleerd: je winkelmandje is bewaard."); } };
      return;
    }
    if (outcome !== "merci") return;
    var paid = false;
    try {
      paid = (await api("POST", "/checkout/sync", { sessionId: params.get("session_id") || "" })).paid;
    } catch (err) { /* le webhook confirmera */ }
    state.cart = [];
    saveCart();
    state.notice = paid
      ? { ok: true, text: function () { return L("Merci ! Votre commande est confirmée : un récapitulatif vient de partir par e-mail.", "Thank you! Your order is confirmed: a summary is on its way by email.", "Bedankt! Je bestelling is bevestigd: er is net een overzicht per e-mail verstuurd."); } }
      : { ok: true, text: function () { return L("Merci ! Votre paiement est en cours de confirmation : votre commande apparaîtra ici dans un instant.", "Thank you! Your payment is being confirmed: your order will appear here in a moment.", "Bedankt! Je betaling wordt bevestigd: je bestelling verschijnt hier zo meteen."); } };
  }

  /* ---------- Photo en grand ---------- */

  function openLightbox(child, key, index) {
    state.lightbox = { child: child, key: key, list: child[key], index: index };
    var scope = key === "groupPhotos" ? "group" : "portrait";
    var shop = shopOf(child);
    el.lightboxOrder.hidden = !(shop && shop.delivery && shop.products.some(function (p) { return p.scope === scope; }));
    el.lightbox.hidden = false;
    document.body.classList.add("ec-locked");
    drawLightbox();
  }
  function drawLightbox() {
    var lb = state.lightbox;
    var photo = lb.list[lb.index];
    var canvas = el.lightboxCanvas;
    canvas.classList.remove("ec-loaded");
    drawPhoto(canvas, photo, 1).then(function () { canvas.classList.add("ec-loaded"); }).catch(function () {});
    document.getElementById("ec-prev").hidden = lb.list.length < 2;
    document.getElementById("ec-next").hidden = lb.list.length < 2;
  }
  function step(delta) {
    var lb = state.lightbox;
    if (!lb) return;
    lb.index = (lb.index + delta + lb.list.length) % lb.list.length;
    drawLightbox();
  }
  function closeLightbox() {
    state.lightbox = null;
    el.lightbox.hidden = true;
    document.body.classList.remove("ec-locked");
    var ctx = el.lightboxCanvas.getContext("2d");
    ctx.clearRect(0, 0, el.lightboxCanvas.width, el.lightboxCanvas.height);
  }
  document.getElementById("ec-lightbox-close").addEventListener("click", closeLightbox);
  el.lightboxOrder.addEventListener("click", function () {
    var lb = state.lightbox;
    if (!lb) return;
    closeLightbox();
    openPicker(lb.child, { scope: lb.key === "groupPhotos" ? "group" : "portrait", photoId: lb.list[lb.index].id });
  });
  document.getElementById("ec-prev").addEventListener("click", function () { step(-1); });
  document.getElementById("ec-next").addEventListener("click", function () { step(1); });
  el.lightbox.addEventListener("click", function (event) { if (event.target === el.lightbox) closeLightbox(); });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !el.sheet.hidden) return closeSheet();
    if (!state.lightbox) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") step(-1);
    if (event.key === "ArrowRight") step(1);
  });

  // Pas de clic droit ni de glisser-déposer sur les photos.
  document.addEventListener("contextmenu", function (event) {
    if (event.target.closest("canvas, .ec-thumb")) event.preventDefault();
  });
  document.addEventListener("dragstart", function (event) {
    if (event.target.closest("canvas")) event.preventDefault();
  });

  /* ---------- Démarrage ---------- */

  async function start() {
    var params = new URLSearchParams(location.search);
    var linkToken = params.get("l");
    var code = params.get("c");
    paintLanguage();
    if (params.get("lang")) history.replaceState(null, "", location.pathname + location.search.replace(/([?&])lang=[^&]*&?/, "$1").replace(/[?&]$/, ""));
    // Lien « Ne plus recevoir de rappels » d'un e-mail : sans connexion.
    var stop = params.get("stop");
    if (stop) {
      history.replaceState(null, "", location.pathname);
      var notice = document.getElementById("ec-login-notice");
      try {
        await api("POST", "/unsubscribe", { token: stop });
        var stopped = function () {
          return L("C'est noté : vous ne recevrez plus de rappels de commande. Vous pouvez les réactiver dans votre espace famille.",
            "Done: you won't receive any more order reminders. You can turn them back on in your family area.",
            "Genoteerd: je krijgt geen bestelherinneringen meer. Je kunt ze opnieuw aanzetten in je gezinsruimte.");
        };
        show(notice, stopped);
        state.notice = { ok: true, text: stopped };
      } catch (err) {
        show(notice, errorText(err));
      }
    }
    if (linkToken) {
      history.replaceState(null, "", location.pathname);
      try {
        var data = await api("POST", "/login-link/verify", { token: linkToken, lang: lang });
        saveSession(data.token, data.expiresIn);
        return enter(data);
      } catch (err) {
        showLogin(errorText(err));
        return;
      }
    }
    state.token = loadSession();
    if (state.token) {
      try {
        if (params.get("commande")) {
          history.replaceState(null, "", location.pathname);
          await afterPayment(params);
        }
        var me = await api("GET", "/me");
        // Fiche scannée alors qu'on a déjà un espace : on ajoute l'enfant.
        if (code) {
          history.replaceState(null, "", location.pathname);
          try {
            var added = await api("POST", "/children", { code: code });
            return enter(added, added.childId);
          } catch (err) {
            enter(me);
            return;
          }
        }
        return enter(me);
      } catch (err) {
        /* session expirée : retour à la connexion */
      }
    }
    showLogin("");
    if (code) {
      el.code.value = formatCode(code);
      el.email.focus();
    }
  }

  start();
})();
