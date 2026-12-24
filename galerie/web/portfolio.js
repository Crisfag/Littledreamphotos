// Mini-site du photographe : lit le portfolio publié au Worker et compose
// la page selon sa mise en page (minisite.js côté Worker) : couleurs et
// polices, couverture en diaporama, catégories de séances (une page chacune,
// avec forfaits, options et photos), présentation, travaux, avis, réservation,
// bons cadeaux et contact, dans l'ordre choisi.
//
// Adresses :
//   portfolio.html?s=julie               accueil
//   portfolio.html?s=julie&c=maternite   page d'une catégorie
//   julie.holypixx.com/ et /maternite    mêmes pages sous l'adresse du studio
//   portfolio.html?s=julie&preview=1     aperçu de l'éditeur (espace photographe) :
//                                        le contenu arrive par postMessage, rien n'est envoyé.
(function () {
  "use strict";

  var CONFIG = window.PORTFOLIO_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var STUDIO = Boolean(CONFIG.handle);
  var handle = String(CONFIG.handle || params.get("s") || "").trim().toLowerCase();
  var PREVIEW = params.get("preview") === "1" && window.parent !== window;
  var I = window.HolypixxLang;

  var data = null;
  var site = null;
  var page = initialCategory(); // "" : accueil
  var bookingFlow = null;
  var bookingInfo = null;      // réponse de booking-flow quand la réservation est ouverte
  var giftOpen = false;
  var LANG = "fr";
  var LOCALE = "fr-BE";

  function $(id) { return document.getElementById(id); }
  function T(fr, en, nl) { return LANG === "en" ? en : LANG === "nl" ? nl : fr; }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function initialCategory() {
    if (STUDIO) {
      var m = /^\/([a-z0-9][a-z0-9-]{0,39})$/.exec(location.pathname);
      return m ? m[1] : "";
    }
    return String(params.get("c") || "").toLowerCase();
  }

  // Liens entre les pages du mini-site.
  function homeHref(hash) {
    return (STUDIO ? "/" : location.pathname + "?s=" + encodeURIComponent(handle)) + (hash || "");
  }
  function categoryHref(slug) {
    return STUDIO ? "/" + encodeURIComponent(slug) : location.pathname + "?s=" + encodeURIComponent(handle) + "&c=" + encodeURIComponent(slug);
  }
  function pageBase() {
    return STUDIO ? location.pathname : location.pathname + "?s=" + encodeURIComponent(handle) + (page ? "&c=" + encodeURIComponent(page) : "");
  }

  function photoUrl(id) {
    if (PREVIEW) return API + "/api/portfolio/_preview/photo/" + encodeURIComponent(id) + "?t=" + encodeURIComponent(data.previewToken || "");
    return API + "/api/portfolio/" + encodeURIComponent(handle) + "/photo/" + encodeURIComponent(id);
  }
  function photoById(id) {
    for (var i = 0; i < data.photos.length; i++) if (data.photos[i].id === id) return data.photos[i];
    return null;
  }

  function showMissing() {
    $("pf-loading").hidden = true;
    $("pf-missing").hidden = false;
    document.title = "Portfolio introuvable — Holypixx";
    // Une page vide n'a rien à faire dans les résultats de recherche.
    setRobots("noindex");
  }

  function setRobots(content) {
    var robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = content;
  }

  // Les photos ne se téléchargent pas d'un clic droit ou d'un glisser.
  function guardImage(img) {
    img.draggable = false;
    img.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }

  function setMeta(name, content) {
    var node = document.querySelector('meta[name="' + name + '"]');
    if (node) node.setAttribute("content", content);
  }

  /* ---------- Textes fixes de la page en anglais et en néerlandais ---------- */

  // Le texte du photographe n'est jamais traduit ; seuls les libellés de la
  // page le sont, dans la langue choisie pour le site (Style → Langue).
  var DICT = {
    "Aller au contenu": ["Skip to content", "Naar de inhoud"],
    "Prestations": ["Services", "Diensten"],
    "Travaux": ["Work", "Werk"],
    "À propos": ["About", "Over mij"],
    "Avis": ["Reviews", "Reviews"],
    "Réserver": ["Book", "Boeken"],
    "Offrir": ["Gift", "Cadeau"],
    "Me contacter": ["Contact me", "Contact"],
    "← Toutes les prestations": ["← All services", "← Alle diensten"],
    "Tarifs": ["Pricing", "Tarieven"],
    "Les forfaits": ["Packages", "Pakketten"],
    "Options en supplément": ["Optional extras", "Extra opties"],
    "Découvrir aussi": ["You may also like", "Ontdek ook"],
    "Mes prestations": ["My services", "Mijn diensten"],
    "Ils m'ont fait confiance": ["Kind words", "Zij gingen je voor"],
    "Offrir une séance": ["Give a session as a gift", "Een shoot cadeau doen"],
    "Un bon cadeau à imprimer ou à envoyer : la personne qui le reçoit découvre sa séance en scannant le QR code.": ["A gift voucher to print or send: the person who receives it discovers their session by scanning the QR code.", "Een cadeaubon om af te drukken of te versturen: wie hem krijgt, ontdekt de shoot door de QR-code te scannen."],
    "1. Que souhaitez-vous offrir ?": ["1. What would you like to give?", "1. Wat wil je cadeau doen?"],
    "Quel forfait ?": ["Which package?", "Welk pakket?"],
    "Valeur du bon (€)": ["Voucher value (€)", "Waarde van de bon (€)"],
    "2. Personnalisez le bon": ["2. Personalise the voucher", "2. Personaliseer de bon"],
    "De la part de": ["From", "Van"],
    "Pour": ["For", "Voor"],
    "Petit mot": ["A short note", "Een woordje"],
    "(facultatif, imprimé sur le bon)": ["(optional, printed on the voucher)", "(optioneel, afgedrukt op de bon)"],
    "3. Recevoir le bon": ["3. Receive the voucher", "3. De bon ontvangen"],
    "Votre e-mail": ["Your email", "Jouw e-mail"],
    "E-mail de la personne gâtée": ["Recipient's email", "E-mail van de gelukkige"],
    "(facultatif)": ["(optional)", "(optioneel)"],
    "Ne pas indiquer le montant sur le bon : la personne gâtée découvre sa séance, pas son prix.": ["Don't show the amount on the voucher: the recipient discovers the session, not its price.", "Het bedrag niet op de bon vermelden: de gelukkige ontdekt de shoot, niet de prijs."],
    "Offrir ce bon": ["Give this voucher", "Deze bon cadeau doen"],
    "Un projet, une date, une question ? Écrivez-moi, je vous réponds rapidement.": ["A project, a date, a question? Write to me, I'll get back to you quickly.", "Een project, een datum, een vraag? Schrijf me, ik antwoord snel."],
    "Nom": ["Name", "Naam"],
    "E-mail": ["Email", "E-mail"],
    "Téléphone": ["Phone", "Telefoon"],
    "Date souhaitée": ["Preferred date", "Gewenste datum"],
    "Message": ["Message", "Bericht"],
    "Vos coordonnées sont transmises uniquement à": ["Your details are only shared with", "Je gegevens worden alleen gedeeld met"],
    "pour vous répondre.": ["to reply to you.", "om je te antwoorden."],
    "Politique de confidentialité": ["Privacy policy", "Privacybeleid"],
    "Envoyer le message": ["Send the message", "Bericht versturen"],
    "Merci, votre message est bien parti.": ["Thank you, your message has been sent.", "Bedankt, je bericht is verstuurd."],
    "Vous recevrez une réponse à l'adresse indiquée.": ["You will receive a reply at the address you gave.", "Je krijgt een antwoord op het opgegeven adres."],
    "ce studio": ["this studio", "deze studio"],
    "Mentions légales": ["Legal notice", "Juridische vermeldingen"],
    "Confidentialité": ["Privacy", "Privacy"],
    "Site créé avec Holypixx": ["Website made with Holypixx", "Website gemaakt met Holypixx"],
    "Photo agrandie": ["Enlarged photo", "Vergrote foto"],
    "Fermer": ["Close", "Sluiten"],
    "Photo précédente": ["Previous photo", "Vorige foto"],
    "Photo suivante": ["Next photo", "Volgende foto"],
    "Sections": ["Sections", "Secties"],
    "Menu": ["Menu", "Menu"],
    "Mamie Jeanne": ["Granny Jane", "Oma Jeanne"],
    "Léa et Tom": ["Lea and Tom", "Lea en Tom"],
    "Pour garder un souvenir de ces premiers jours…": ["To remember these first days…", "Om deze eerste dagen nooit te vergeten…"],
    "Pour lui envoyer directement": ["To send it to them directly", "Om hem rechtstreeks te versturen"],
    "ex. 14 juin 2027": ["e.g. 14 June 2027", "bv. 14 juni 2027"],
    "Cagnotte": ["Gift pool", "Pot"],
    "Faites-vous offrir votre séance à plusieurs": ["Let loved ones chip in for your session", "Laat je shoot samen cadeau doen"],
    "Ouvrez une cagnotte : famille et amis participent du montant qu'ils veulent, et le total devient un bon cadeau pour la séance. Idéal pour une naissance, un anniversaire ou un mariage.": ["Open a gift pool: family and friends give what they like, and the total becomes a gift card for the session. Perfect for a birth, a birthday or a wedding.", "Open een pot: familie en vrienden geven wat ze willen, en het totaal wordt een cadeaubon voor de shoot. Ideaal voor een geboorte, een verjaardag of een huwelijk."],
    "Ouvrir une cagnotte": ["Open a gift pool", "Een pot openen"],
    "Pour qui ?": ["Who is it for?", "Voor wie?"],
    "Léa et bébé": ["Lea and baby", "Lea en baby"],
    "Son e-mail": ["Their email", "Haar of zijn e-mail"],
    "Pour lui envoyer le bon à la fin": ["To send them the gift card at the end", "Om de bon op het einde te sturen"],
    "Votre nom": ["Your name", "Jouw naam"],
    "La séance": ["The session", "De shoot"],
    "Le forfait": ["The package", "Het pakket"],
    "Objectif (€)": ["Goal (€)", "Doel (€)"],
    "Jusqu'au": ["Until", "Tot"],
    "Un mot pour les proches": ["A word for loved ones", "Een woordje voor je dierbaren"],
    "Bébé arrive au printemps : aidez-nous à garder un souvenir de ses premiers jours !": ["Baby arrives in spring: help us keep a memory of those first days!", "Baby komt in de lente: help ons de eerste dagen te bewaren!"],
    "C'est une surprise : la personne n'est prévenue de rien, et le bon cadeau m'est envoyé à la fin.": ["It's a surprise: the person isn't told anything, and the gift card is sent to me at the end.", "Het is een verrassing: de persoon weet van niets, en de cadeaubon wordt op het einde naar mij gestuurd."],
    "Ouvrir la cagnotte": ["Open the gift pool", "De pot openen"],
    "Vous recevez par e-mail le lien à partager et votre lien privé pour la suivre et la clôturer.": ["You receive by email the link to share and your private link to follow and close it.", "Je krijgt per e-mail de link om te delen en je privélink om de pot te volgen en te sluiten."],
    "Votre cagnotte est ouverte !": ["Your gift pool is open!", "Je pot is geopend!"],
    "Partagez ce lien avec la famille et les amis :": ["Share this link with family and friends:", "Deel deze link met familie en vrienden:"],
    "Lien de la cagnotte": ["Gift pool link", "Link van de pot"],
    "Copier": ["Copy", "Kopiëren"],
    "Votre lien privé (suivre, clôturer) vient de partir par e-mail.": ["Your private link (follow, close) has just been emailed to you.", "Je privélink (volgen, sluiten) is net per e-mail verstuurd."],
    "Voir la cagnotte": ["See the gift pool", "Bekijk de pot"],
  };

  /* ---------- Thème : couleurs et polices ---------- */

  // Mêmes polices que les galeries (gallery.js).
  var FONTS = {
    cormorant: ["Cormorant Garamond", "Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500", "Georgia, serif"],
    playfair: ["Playfair Display", "Playfair+Display:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif"],
    bodoni: ["Bodoni Moda", "Bodoni+Moda:ital,wght@0,400;0,500;0,600;1,400", "Didot, Georgia, serif"],
    fraunces: ["Fraunces", "Fraunces:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif"],
    dmserif: ["DM Serif Display", "DM+Serif+Display:ital@0;1", "Georgia, serif"],
    marcellus: ["Marcellus", "Marcellus", "Georgia, serif"],
    italiana: ["Italiana", "Italiana", "Georgia, serif"],
    josefin: ["Josefin Sans", "Josefin+Sans:ital,wght@0,300;0,400;0,600;1,400", "sans-serif"],
    manrope: ["Manrope", "Manrope:wght@300;400;500;600;700", "sans-serif"],
    montserrat: ["Montserrat", "Montserrat:ital,wght@0,300;0,400;0,500;0,600;1,400", "sans-serif"],
    syne: ["Syne", "Syne:wght@400;500;600;700", "sans-serif"],
    greatvibes: ["Great Vibes", "Great+Vibes", "cursive", true],
    parisienne: ["Parisienne", "Parisienne", "cursive", true],
    jost: ["Jost", "Jost:ital,wght@0,300;0,400;0,500;1,300;1,400", "sans-serif"],
    nunito: ["Nunito Sans", "Nunito+Sans:ital,wght@0,300;0,400;0,600;1,400", "sans-serif"],
    worksans: ["Work Sans", "Work+Sans:ital,wght@0,300;0,400;0,500;1,400", "sans-serif"],
    karla: ["Karla", "Karla:ital,wght@0,300;0,400;0,500;1,400", "sans-serif"],
    lato: ["Lato", "Lato:ital,wght@0,300;0,400;0,700;1,400", "sans-serif"],
    inter: ["Inter", "Inter:wght@300;400;500;600", "sans-serif"],
    lora: ["Lora", "Lora:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif"],
    ebgaramond: ["EB Garamond", "EB+Garamond:ital,wght@0,400;0,500;0,600;1,400", "Georgia, serif"],
  };
  var loadedFonts = { cormorant: true, jost: true }; // déjà dans la page

  function loadFont(key) {
    if (loadedFonts[key] || !FONTS[key]) return;
    loadedFonts[key] = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=" + FONTS[key][1] + "&display=swap";
    document.head.appendChild(link);
  }
  function fontStack(key) {
    var f = FONTS[key] || FONTS.jost;
    return '"' + f[0] + '", ' + f[2];
  }

  function rgb(hex) {
    var n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(c) {
    return "#" + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"); }).join("");
  }
  function mix(a, b, weight) {
    var x = rgb(a), y = rgb(b);
    return hex([0, 1, 2].map(function (i) { return x[i] * (1 - weight) + y[i] * weight; }));
  }
  function luminance(color) {
    var c = rgb(color).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function applyTheme(theme) {
    var s = document.documentElement.style;
    var dark = luminance(theme.background) < 0.2;
    s.setProperty("--ivory", theme.background);
    s.setProperty("--sand", theme.surface);
    s.setProperty("--ink", theme.ink);
    s.setProperty("--text", theme.text);
    s.setProperty("--muted", mix(theme.text, theme.background, 0.38));
    s.setProperty("--line", mix(theme.ink, theme.background, dark ? 0.78 : 0.86));
    s.setProperty("--card", dark ? mix(theme.background, theme.ink, 0.07) : mix(theme.background, "#ffffff", 0.7));
    s.setProperty("--rose", mix(theme.accent, theme.background, 0.3));
    s.setProperty("--rose-deep", theme.accent);
    s.setProperty("--accent-hover", mix(theme.accent, theme.ink, 0.25));
    s.setProperty("--on-accent", luminance(theme.accent) > 0.45 ? "#1f1915" : "#ffffff");
    s.setProperty("--night", dark ? mix(theme.background, "#000000", 0.35) : mix(theme.ink, "#000000", 0.2));
    loadFont(theme.titleFont);
    loadFont(theme.bodyFont);
    var script = FONTS[theme.titleFont] && FONTS[theme.titleFont][3];
    s.setProperty("--serif", fontStack(theme.titleFont));
    s.setProperty("--sans", fontStack(theme.bodyFont));
    document.body.setAttribute("data-buttons", theme.buttons || "pill");
    document.body.toggleAttribute("data-dark", dark);
    document.body.toggleAttribute("data-title-script", Boolean(script));
  }

  /* ---------- Petits outils de texte ---------- */

  // Paragraphes séparés par une ligne vide ; **gras** autorisé.
  function richInline(parent, textValue) {
    String(textValue || "").split(/(\*\*[^*]+\*\*)/).forEach(function (part) {
      if (/^\*\*[^*]+\*\*$/.test(part)) parent.appendChild(el("strong", "", part.slice(2, -2)));
      else if (part) {
        part.split("\n").forEach(function (lineText, i) {
          if (i) parent.appendChild(document.createElement("br"));
          if (lineText) parent.appendChild(document.createTextNode(lineText));
        });
      }
    });
  }
  function paragraphs(container, textValue) {
    container.textContent = "";
    String(textValue || "").split(/\n{2,}/).forEach(function (block) {
      if (!block.trim()) return;
      var p = document.createElement("p");
      richInline(p, block.trim());
      container.appendChild(p);
    });
    return container.children.length > 0;
  }

  // « 250 », « 250 € » → montant ; sinon le texte tel quel (« Sur devis »).
  function priceAmount(label) {
    var digits = String(label || "").replace(/€/g, "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
    return /^\d{1,6}(\.\d{1,2})?$/.test(digits) ? Math.round(Number(digits) * 100) : null;
  }
  function euros(cents) {
    var n = (cents / 100).toLocaleString(LOCALE, { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
    return LANG === "en" ? "€" + n : LANG === "nl" ? "€ " + n : n + " €";
  }
  function priceText(label) {
    var amount = priceAmount(label);
    return amount === null ? String(label || "") : euros(amount);
  }
  function fromPrice(category) {
    var amounts = category.packages.map(function (p) { return priceAmount(p.price); }).filter(function (a) { return a !== null; });
    return amounts.length ? Math.min.apply(null, amounts) : null;
  }

  /* ---------- Sections ---------- */

  var SECTION_IDS = { categories: "prestations", works: "travaux", about: "apropos", testimonials: "avis", booking: "reserver", gift: "offrir", contact: "contact" };

  function sectionVisible(key) {
    var node = $(SECTION_IDS[key]);
    return Boolean(node && !node.hidden);
  }

  // Ordre choisi par le photographe, pour les sections et pour le menu.
  function arrangeSections() {
    var main = $("pf-content");
    var nav = $("pf-nav");
    site.order.forEach(function (key) {
      var node = $(SECTION_IDS[key]);
      if (node) main.appendChild(node);
      var link = nav.querySelector('[data-section="' + key + '"]');
      if (link && key !== "contact") nav.insertBefore(link, $("pf-nav-contact"));
    });
  }

  function categoriesShown() {
    return site.categoriesSection.enabled && site.categories.length > 0;
  }

  // Bouton de la couverture : sa cible, et un libellé par défaut.
  var CTA_LABELS = {
    categories: function () { return T("Découvrir mes prestations", "Discover my services", "Ontdek mijn diensten"); },
    about: function () { return T("Faire connaissance", "Get to know me", "Maak kennis"); },
    works: function () { return T("Voir mon travail", "See my work", "Bekijk mijn werk"); },
    booking: function () { return T("Réserver une séance", "Book a session", "Een shoot boeken"); },
    gift: function () { return T("Offrir une séance", "Give a session", "Een shoot cadeau doen"); },
    contact: function () { return T("Me contacter", "Contact me", "Contacteer me"); },
  };
  function ctaTarget(target) {
    if (target === "booking" && !bookingAvailable()) return "contact";
    if (target === "gift" && !giftOpen) return "contact";
    if (target === "categories" && !categoriesShown()) return "works";
    return target;
  }
  function setCta(link, cta, auto) {
    var target = cta.label ? ctaTarget(cta.target) : auto;
    link.textContent = cta.label || CTA_LABELS[target]();
    link.setAttribute("href", "#" + SECTION_IDS[target]);
  }
  function updateCtas() {
    if (!site) return;
    // Sans libellé, le premier bouton mène à l'essentiel : réserver si c'est
    // ouvert, sinon les prestations, sinon le contact.
    var auto = bookingAvailable() && !(bookingInfo && bookingInfo.private) ? "booking" : categoriesShown() ? "categories" : sectionVisible("contact") ? "contact" : "works";
    setCta($("pf-hero-cta"), site.hero.cta1, auto);
    var second = $("pf-hero-cta2");
    second.hidden = !site.hero.cta2.label;
    if (site.hero.cta2.label) setCta(second, site.hero.cta2, ctaTarget(site.hero.cta2.target));
  }

  function bookingAvailable() {
    return Boolean(bookingInfo) || (PREVIEW && data.previewBooking);
  }

  /* ---------- Couverture ---------- */

  var slideTimer = null;
  function renderHero() {
    var hero = site.hero;
    var ids = hero.photoIds.length ? hero.photoIds : data.photos.slice(0, 1).map(function (p) { return p.id; });
    var box = $("pf-hero-slides");
    var first = $("pf-hero-img");
    Array.prototype.slice.call(box.querySelectorAll(".pf-hero-img")).forEach(function (img) { if (img !== first) img.remove(); });
    if (slideTimer) { clearInterval(slideTimer); slideTimer = null; }
    first.className = "pf-hero-img pf-hero-on";
    if (ids[0]) {
      first.src = photoUrl(ids[0]);
      guardImage(first);
    }
    ids.slice(1).forEach(function (id) {
      var img = el("img", "pf-hero-img");
      img.alt = "";
      img.loading = "lazy";
      img.src = photoUrl(id);
      guardImage(img);
      box.appendChild(img);
    });
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (ids.length > 1 && !reduce) {
      var index = 0;
      slideTimer = setInterval(function () {
        var slides = box.querySelectorAll(".pf-hero-img");
        slides[index].classList.remove("pf-hero-on");
        index = (index + 1) % slides.length;
        slides[index].classList.add("pf-hero-on");
      }, 6000);
    }
    $("pf-hero").setAttribute("data-layout", hero.layout);
    $("pf-city").textContent = hero.eyebrow;
    $("pf-city").hidden = !hero.eyebrow;
    $("pf-studio").textContent = hero.title || data.studioName;
    $("pf-headline").textContent = hero.text;
    $("pf-headline").hidden = !hero.text;
  }

  /* ---------- Catégories : cartes de l'accueil ---------- */

  function categoryCard(category, small) {
    var card = el("a", "pf-card" + (small ? " pf-card-small" : ""));
    card.href = categoryHref(category.slug);
    card.setAttribute("data-pf-page", category.slug);
    // Sans photo choisie : une carte de texte, sans cadre vide.
    var coverId = category.coverId || category.photoIds[0] || "";
    if (coverId) {
      var media = el("span", "pf-card-media");
      var img = el("img");
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.src = photoUrl(coverId);
      guardImage(img);
      media.appendChild(img);
      card.appendChild(media);
    } else {
      card.classList.add("pf-card-text-only");
    }
    var body = el("span", "pf-card-body");
    body.appendChild(el("strong", "pf-card-title", category.title));
    if (category.cardText && !small) body.appendChild(el("span", "pf-card-text", category.cardText));
    var from = fromPrice(category);
    var foot = el("span", "pf-card-foot");
    if (from !== null) foot.appendChild(el("span", "pf-card-price", T("Dès ", "From ", "Vanaf ") + euros(from)));
    foot.appendChild(el("span", "pf-card-link", (category.packages.length ? T("Voir les tarifs", "See pricing", "Bekijk de tarieven") : T("Découvrir", "Discover", "Ontdek")) + " →"));
    body.appendChild(foot);
    card.appendChild(body);
    return card;
  }

  function renderCategoriesSection() {
    var section = site.categoriesSection;
    var shown = categoriesShown();
    $("prestations").hidden = !shown;
    $("pf-nav-categories").hidden = !shown;
    if (!shown) return;
    $("pf-categories-eyebrow").textContent = section.eyebrow;
    $("pf-categories-eyebrow").hidden = !section.eyebrow;
    $("pf-categories-title").textContent = section.title || T("Mes prestations", "My services", "Mijn diensten");
    $("pf-categories-text").textContent = section.text;
    $("pf-categories-text").hidden = !section.text;
    var cards = $("pf-cards");
    cards.textContent = "";
    cards.setAttribute("data-count", String(Math.min(site.categories.length, 4)));
    site.categories.forEach(function (c) { cards.appendChild(categoryCard(c)); });
  }

  /* ---------- Grilles de photos et visionneuse ---------- */

  var lightboxList = [];
  var current = 0;

  function fillGrid(grid, ids, label) {
    grid.textContent = "";
    ids.forEach(function (id, index) {
      var photo = photoById(id);
      if (!photo) return;
      var btn = el("button", "pf-tile");
      btn.type = "button";
      btn.setAttribute("aria-label", T("Agrandir la photo ", "Enlarge photo ", "Foto vergroten: ") + (index + 1) + T(" sur ", " of ", " van ") + ids.length);
      var img = el("img");
      img.alt = (label || data.studioName) + " — " + T("photo ", "photo ", "foto ") + (index + 1);
      img.width = photo.width;
      img.height = photo.height;
      img.loading = index < 4 ? "eager" : "lazy";
      img.decoding = "async";
      img.addEventListener("load", function () { img.classList.add("pf-loaded"); });
      img.src = photoUrl(id);
      // Déjà en cache (la couverture) : affichée sans attendre l'évènement.
      if (img.complete && img.naturalWidth) img.classList.add("pf-loaded");
      guardImage(img);
      btn.appendChild(img);
      btn.addEventListener("click", function () { openLightbox(ids, index); });
      grid.appendChild(btn);
    });
  }

  function renderWorks() {
    var works = site.works;
    var ids = (works.photoIds.length ? works.photoIds : data.photos.map(function (p) { return p.id; }));
    var shown = works.enabled && ids.length > 0;
    $("travaux").hidden = !shown;
    $("pf-nav-works").hidden = !shown;
    $("pf-works-title").textContent = works.title || T("Travaux", "Work", "Werk");
    fillGrid($("pf-grid"), ids);
  }

  /* ---------- Présentation ---------- */

  function renderAbout() {
    var about = site.about;
    var hasBio = paragraphs($("pf-bio"), about.text);
    // Prestations en simple liste : seulement sans catégories (anciens mini-sites).
    var services = !site.categories.length ? data.services || [] : [];
    var list = $("pf-services");
    list.textContent = "";
    services.forEach(function (s) { list.appendChild(el("li", "", s)); });
    var photo = about.photoId ? photoById(about.photoId) : null;
    var shown = about.enabled && (hasBio || services.length > 0 || Boolean(photo));
    $("apropos").hidden = !shown;
    $("pf-nav-about").hidden = !shown;
    $("pf-about-eyebrow").textContent = about.eyebrow;
    $("pf-about-eyebrow").hidden = !about.eyebrow;
    $("pf-about-title").textContent = about.title || (hasBio || photo ? T("À propos", "About", "Over mij") : T("Prestations", "Services", "Diensten"));
    $("pf-services-wrap").hidden = !services.length;
    $("pf-services-wrap").querySelector("h3").textContent = T("Prestations", "Services", "Diensten");
    $("pf-services-wrap").querySelector("h3").hidden = !hasBio && !photo;
    $("pf-about-photo").hidden = !photo;
    $("pf-about-inner").classList.toggle("pf-about-with-photo", Boolean(photo));
    if (photo) {
      $("pf-about-img").src = photoUrl(photo.id);
      $("pf-about-img").alt = about.title || data.studioName;
      guardImage($("pf-about-img"));
    }
  }

  /* ---------- Avis ---------- */

  function renderTestimonials() {
    var t = site.testimonials;
    var shown = t.enabled && t.items.length > 0;
    $("avis").hidden = !shown;
    $("pf-nav-reviews").hidden = !shown;
    $("pf-reviews-title").textContent = t.title || T("Ils m'ont fait confiance", "Kind words", "Zij gingen je voor");
    var list = $("pf-reviews");
    list.textContent = "";
    t.items.forEach(function (item) {
      var li = el("li", "pf-review");
      var quote = el("blockquote", "pf-review-quote");
      richInline(quote, item.quote);
      li.appendChild(el("span", "pf-review-mark", "“"));
      li.appendChild(quote);
      if (item.name || item.detail) {
        var who = el("p", "pf-review-who");
        if (item.name) who.appendChild(el("strong", "", item.name));
        if (item.detail) who.appendChild(el("span", "", item.detail));
        li.appendChild(who);
      }
      list.appendChild(li);
    });
  }

  /* ---------- Contact et pied de page ---------- */

  function renderContact() {
    var links = $("pf-links");
    links.textContent = "";
    function addLink(label, href, textValue) {
      var li = document.createElement("li");
      li.appendChild(el("span", "", label));
      var a = el("a", "", textValue);
      a.href = href;
      if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener"; }
      li.appendChild(a);
      links.appendChild(li);
    }
    if (data.links.phone) addLink(T("Téléphone", "Phone", "Telefoon"), "tel:" + data.links.phone.replace(/[^+0-9]/g, ""), data.links.phone);
    if (data.links.instagram) addLink("Instagram", data.links.instagram, "@" + data.links.instagramHandle);
    if (data.links.website) addLink(T("Site", "Website", "Website"), data.links.website, data.links.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));

    var hasLinks = links.children.length > 0;
    var shown = data.contact || hasLinks;
    $("contact").hidden = !shown;
    $("pf-nav-contact").hidden = !shown;
    $("pf-form").hidden = !data.contact || !$("pf-sent").hidden;
    $("pf-contact-title").textContent = site.contact.title || T("Me contacter", "Contact me", "Contacteer me");
    $("pf-contact-lede").textContent = site.contact.text || (data.contact
      ? T("Un projet, une date, une question ? Écrivez-moi, je vous réponds rapidement.", "A project, a date, a question? Write to me, I'll get back to you quickly.", "Een project, een datum, een vraag? Schrijf me, ik antwoord snel.")
      : T("Un projet, une date, une question ? Voici où me joindre.", "A project, a date, a question? Here is where to reach me.", "Een project, een datum, een vraag? Hier vind je me."));
  }

  function renderFooter() {
    var name = data.studioName;
    $("pf-foot-brand").textContent = name;
    $("pf-foot-name").textContent = name;
    $("pf-privacy-name").textContent = name;
    $("pf-year").textContent = new Date().getFullYear();
    $("pf-foot-text").textContent = site.footer.text;
    $("pf-foot-text").hidden = !site.footer.text;
    $("pf-credit").hidden = !site.footer.credit;
    var social = $("pf-foot-social");
    social.textContent = "";
    function add(label, href) {
      var li = document.createElement("li");
      var a = el("a", "", label);
      a.href = href;
      if (/^https?:/.test(href)) { a.target = "_blank"; a.rel = "noopener"; }
      li.appendChild(a);
      social.appendChild(li);
    }
    if (data.links.instagram) add("Instagram", data.links.instagram);
    if (data.links.website) add(T("Site", "Website", "Website"), data.links.website);
    if (data.links.phone) add(data.links.phone, "tel:" + data.links.phone.replace(/[^+0-9]/g, ""));
  }

  /* ---------- Page d'une catégorie ---------- */

  function packageCard(p, category) {
    var card = el("div", "pf-package" + (p.highlight ? " pf-package-hl" : ""));
    if (p.badge) card.appendChild(el("span", "pf-package-badge", p.badge));
    card.appendChild(el("p", "pf-package-name", p.name || category.title));
    if (p.price) {
      var price = el("p", "pf-package-price");
      if (p.priceNote) price.appendChild(el("span", "pf-package-note", p.priceNote));
      price.appendChild(el("strong", "", priceText(p.price)));
      card.appendChild(price);
    }
    if (p.text) {
      var desc = el("p", "pf-package-text");
      richInline(desc, p.text);
      card.appendChild(desc);
    }
    if (p.items.length) {
      var list = el("ul", "pf-package-items");
      p.items.forEach(function (item) {
        var li = el("li", item.included ? "pf-yes" : "pf-no");
        li.appendChild(el("span", "pf-package-mark", item.included ? "✓" : "✕")).setAttribute("aria-hidden", "true");
        var label = el("span");
        richInline(label, item.text);
        if (!item.included) label.appendChild(el("span", "pf-sr", T(" (non compris)", " (not included)", " (niet inbegrepen)")));
        li.appendChild(label);
        list.appendChild(li);
      });
      card.appendChild(list);
    }
    if (p.action !== "none") {
      var target = p.action === "booking" && bookingAvailable() ? "booking" : "contact";
      var btn = el("a", "pf-btn" + (p.highlight ? "" : " pf-btn-ghost"), p.actionLabel || (target === "booking" ? T("Réserver", "Book", "Boeken") : T("Me contacter", "Contact me", "Contacteer me")));
      btn.href = "#" + SECTION_IDS[target];
      btn.setAttribute("data-action", p.action);
      card.appendChild(btn);
    }
    return card;
  }

  function renderCategory(category) {
    var coverId = category.coverId || category.photoIds[0] || (data.photos[0] && data.photos[0].id) || "";
    var cover = $("pf-cat-cover");
    if (coverId) { cover.src = photoUrl(coverId); guardImage(cover); }
    cover.hidden = !coverId;
    $("pf-cat-eyebrow").textContent = category.eyebrow;
    $("pf-cat-eyebrow").hidden = !category.eyebrow;
    $("pf-cat-title").textContent = category.title;
    $("pf-cat-back").textContent = "← " + T("Toutes les prestations", "All services", "Alle diensten");
    $("pf-cat-back").href = homeHref(categoriesShown() ? "#prestations" : "");
    $("pf-cat-back").setAttribute("data-pf-page", "");
    $("pf-cat-intro").hidden = !paragraphs($("pf-cat-intro"), category.intro);
    $("pf-cat-grid").hidden = !category.photoIds.length;
    fillGrid($("pf-cat-grid"), category.photoIds, category.title);

    var packs = $("pf-cat-packages");
    packs.textContent = "";
    packs.setAttribute("data-count", String(Math.min(category.packages.length, 3)));
    category.packages.forEach(function (p) { packs.appendChild(packageCard(p, category)); });
    $("pf-cat-packages-wrap").hidden = !category.packages.length;
    $("pf-cat-packages-kicker").textContent = T("Tarifs", "Pricing", "Tarieven");
    $("pf-cat-packages-title").textContent = category.packagesTitle ||
      T("Les forfaits " + category.title.toLowerCase(), category.title + " packages", "Pakketten " + category.title.toLowerCase());

    var options = $("pf-cat-options");
    options.textContent = "";
    category.options.forEach(function (o) {
      var li = el("li");
      li.appendChild(el("span", "pf-option-label", o.label));
      if (o.price) li.appendChild(el("span", "pf-option-price", priceText(o.price)));
      options.appendChild(li);
    });
    $("pf-cat-options-wrap").hidden = !category.options.length;
    $("pf-cat-options-title").textContent = T("Options en supplément", "Optional extras", "Extra opties");
    $("pf-cat-note").textContent = category.note;
    $("pf-cat-note").hidden = !category.note;

    var others = site.categories.filter(function (c) { return c.slug !== category.slug; });
    var more = $("pf-cat-more-cards");
    more.textContent = "";
    others.slice(0, 4).forEach(function (c) { more.appendChild(categoryCard(c, true)); });
    $("pf-cat-more").hidden = !others.length;
    $("pf-cat-more-title").textContent = T("Découvrir aussi", "You may also like", "Ontdek ook");
  }

  /* ---------- Assemblage ---------- */

  // Liens du menu : sur une page de catégorie, les sections de l'accueil
  // ramènent à l'accueil.
  function updateNav(onCategory) {
    var local = { booking: true, contact: true };
    Array.prototype.forEach.call($("pf-nav").querySelectorAll("[data-section]"), function (a) {
      var key = a.getAttribute("data-section");
      var hash = "#" + SECTION_IDS[key];
      if (onCategory && !local[key]) {
        a.href = homeHref(hash);
        a.setAttribute("data-pf-page", "");
        a.setAttribute("data-pf-hash", hash);
      } else {
        a.href = hash;
        a.removeAttribute("data-pf-page");
      }
    });
    $("pf-brand").href = onCategory ? homeHref("") : "#pf-hero";
    if (onCategory) $("pf-brand").setAttribute("data-pf-page", "");
    else $("pf-brand").removeAttribute("data-pf-page");
  }

  function render() {
    site = data.site;
    LOCALE = LANG === "en" ? "en-GB" : LANG === "nl" ? "nl-BE" : "fr-BE";
    applyTheme(site.theme);
    var name = data.studioName;
    var category = page ? site.categories.filter(function (c) { return c.slug === page; })[0] : null;
    if (page && !category) page = "";

    $("pf-brand").textContent = name;
    arrangeSections();
    renderHero();
    renderCategoriesSection();
    renderWorks();
    renderAbout();
    renderTestimonials();
    renderContact();
    renderFooter();

    $("pf-hero").hidden = Boolean(category);
    $("pf-cat").hidden = !category;
    document.body.classList.toggle("pf-on-category", Boolean(category));
    if (category) {
      renderCategory(category);
      // Page d'une catégorie : la séance, puis réserver et contacter.
      ["prestations", "travaux", "apropos", "avis", "offrir"].forEach(function (id) { $(id).hidden = true; });
      document.title = category.title + " — " + name;
      setMeta("description", category.intro || category.cardText || name);
    } else {
      document.title = name + (data.city ? T(" — Photographe à ", " — Photographer in ", " — Fotograaf in ") + data.city : T(" — Photographe", " — Photographer", " — Fotograaf"));
      setMeta("description", site.hero.text || data.headline || name);
    }
    if (!category && !PREVIEW) $("offrir").hidden = !giftOpen;
    // Hors aperçu, booking-flow.js montre la section Réserver quand elle est ouverte.
    if (PREVIEW) showPreviewPlaceholders(Boolean(category));
    updateNav(Boolean(category));
    updateCtas();
    setSeo(category);

    $("pf-loading").hidden = true;
    $("pf-page").hidden = false;
    onScroll();
  }

  // Adresse de référence (celle du studio quand il en a une) et données
  // structurées, si le serveur ne les a pas déjà écrites dans la page.
  function setSeo(category) {
    if (PREVIEW) return;
    var canonical = data.url ? (category ? categoryUrl(data.url, category.slug) : data.url) : "";
    if (canonical && !document.querySelector('link[rel="canonical"]')) {
      var link = document.createElement("link");
      link.rel = "canonical";
      link.href = canonical;
      document.head.appendChild(link);
    }
    if (document.querySelector('script[type="application/ld+json"]')) return;
    var info = category
      ? { "@context": "https://schema.org", "@type": "Service", name: category.title, url: canonical || location.href, provider: { "@type": "ProfessionalService", name: data.studioName, url: data.url || "" } }
      : { "@context": "https://schema.org", "@type": "ProfessionalService", name: data.studioName, url: data.url || location.href };
    if (!category && data.headline) info.description = data.headline;
    if (category && category.intro) info.description = category.intro.slice(0, 300);
    if (data.photos.length) info.image = photoUrl((category && (category.coverId || category.photoIds[0])) || site.hero.photoIds[0] || data.photos[0].id);
    if (!category && data.city) info.address = { "@type": "PostalAddress", addressLocality: data.city };
    if (category && category.packages.length) {
      info.offers = category.packages.map(function (p) {
        var amount = priceAmount(p.price);
        var offer = { "@type": "Offer", name: p.name || category.title };
        if (amount !== null) { offer.price = (amount / 100).toFixed(2); offer.priceCurrency = "EUR"; }
        return offer;
      });
    }
    var sameAs = [data.links.instagram, data.links.website].filter(Boolean);
    if (sameAs.length && !category) info.sameAs = sameAs;
    var script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(info);
    document.head.appendChild(script);
  }

  function categoryUrl(home, slug) {
    return home.indexOf("?") >= 0 ? home + "&c=" + encodeURIComponent(slug) : home.replace(/\/?$/, "/") + encodeURIComponent(slug);
  }

  /* ---------- Barre du haut : transparente sur la couverture ---------- */

  function onScroll() {
    var top = document.querySelector(".pf-top");
    var hero = page ? $("pf-cat-hero") : $("pf-hero");
    if (!top || !hero) return;
    top.classList.toggle("pf-top-solid", window.scrollY > hero.offsetHeight - 80 || hero.offsetHeight === 0);
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  $("pf-menu-btn").addEventListener("click", function () {
    var open = $("pf-menu-btn").getAttribute("aria-expanded") !== "true";
    $("pf-menu-btn").setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("pf-menu-open", open);
  });
  $("pf-nav").addEventListener("click", function (e) {
    if (e.target.closest("a")) {
      $("pf-menu-btn").setAttribute("aria-expanded", "false");
      document.body.classList.remove("pf-menu-open");
    }
  });

  /* ---------- Visionneuse ---------- */

  var lastFocus = null;

  function showPhoto(index) {
    var count = lightboxList.length;
    current = (index + count) % count;
    var img = $("pf-lb-img");
    img.src = photoUrl(lightboxList[current]);
    img.alt = T("Photo ", "Photo ", "Foto ") + (current + 1) + " — " + data.studioName;
    $("pf-lb-count").textContent = (current + 1) + " / " + count;
  }

  function openLightbox(ids, index) {
    lightboxList = ids.filter(function (id) { return photoById(id); });
    lastFocus = document.activeElement;
    showPhoto(index);
    $("pf-lightbox").hidden = false;
    document.body.style.overflow = "hidden";
    $("pf-lb-close").focus();
  }

  function closeLightbox() {
    $("pf-lightbox").hidden = true;
    document.body.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  $("pf-lb-close").addEventListener("click", closeLightbox);
  $("pf-lb-prev").addEventListener("click", function () { showPhoto(current - 1); });
  $("pf-lb-next").addEventListener("click", function () { showPhoto(current + 1); });
  $("pf-lightbox").addEventListener("click", function (e) {
    if (e.target === $("pf-lightbox")) closeLightbox();
  });
  guardImage($("pf-lb-img"));
  document.addEventListener("keydown", function (e) {
    if ($("pf-lightbox").hidden) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") showPhoto(current - 1);
    else if (e.key === "ArrowRight") showPhoto(current + 1);
    else if (e.key === "Tab") {
      // Le focus reste dans la visionneuse tant qu'elle est ouverte.
      var buttons = Array.prototype.filter.call($("pf-lightbox").querySelectorAll("button"), function (b) { return b.offsetParent !== null; });
      var i = buttons.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); buttons[buttons.length - 1].focus(); }
      else if (!e.shiftKey && i === buttons.length - 1) { e.preventDefault(); buttons[0].focus(); }
    }
  });
  var touchX = null;
  $("pf-lightbox").addEventListener("touchstart", function (e) { touchX = e.touches[0].clientX; }, { passive: true });
  $("pf-lightbox").addEventListener("touchend", function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) showPhoto(current + (dx < 0 ? 1 : -1));
  });

  /* ---------- Formulaire de contact ---------- */

  $("pf-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.currentTarget;
    var error = $("pf-form-error");
    if (PREVIEW) {
      error.textContent = T("Aperçu : le formulaire s'envoie depuis le site publié.", "Preview: the form is sent from the published site.", "Voorbeeld: het formulier wordt verstuurd vanaf de gepubliceerde site.");
      error.hidden = false;
      return;
    }
    var fields = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      eventDate: form.elements.eventDate.value.trim(),
      message: form.elements.message.value.trim(),
      website: form.elements.website.value,
    };
    var problem = !fields.name ? T("Indiquez votre nom.", "Please enter your name.", "Vul je naam in.")
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ? T("Indiquez une adresse e-mail valide.", "Please enter a valid email address.", "Vul een geldig e-mailadres in.")
      : fields.message.length < 10 ? T("Écrivez quelques mots sur votre projet.", "Write a few words about your project.", "Schrijf een paar woorden over je project.")
      : "";
    if (problem) {
      error.textContent = problem;
      error.hidden = false;
      return;
    }
    error.hidden = true;
    var submit = $("pf-submit");
    var label = submit.textContent;
    submit.disabled = true;
    submit.textContent = T("Envoi…", "Sending…", "Versturen…");
    try {
      var res = await fetch(API + "/api/portfolio/" + encodeURIComponent(handle) + "/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
      });
      var body = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(body.error || T("Le message n'a pas pu partir.", "The message could not be sent.", "Het bericht kon niet worden verstuurd."));
      form.hidden = true;
      $("pf-sent").hidden = false;
    } catch (err) {
      error.textContent = err.message || T("Le message n'a pas pu partir. Réessayez dans un instant.", "The message could not be sent. Please try again in a moment.", "Het bericht kon niet worden verstuurd. Probeer het zo meteen opnieuw.");
      error.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  /* ---------- Réservation en ligne (booking-flow.js) ---------- */

  var duration, pressOnly, photosText;

  function startBooking() {
    bookingFlow = window.HolypixxBooking.create({
      api: API,
      handle: handle,
      lang: LANG,
      basePath: function () { return pageBase(); },
      studioName: function () { return data && data.studioName; },
      onAvailable: function (info) {
        bookingInfo = info;
        $("pf-nav-booking").hidden = false;
        // Réserver devient l'appel principal de la couverture, et les
        // forfaits mènent à l'agenda.
        render();
      },
    });
    duration = bookingFlow.duration;
    pressOnly = bookingFlow.pressOnly;
    photosText = bookingFlow.photosText;
    if (params.get("reservation")) bookingFlow.handleReturn();
    else bookingFlow.load();
  }

  /* ---------- Bons cadeaux ---------- */

  // Une séance du photographe (et son forfait s'il en a plusieurs), ou une
  // valeur libre ; montant au choix, au moins le minimum du studio.
  var gift = { settings: null, offer: null, tier: 0, amountTouched: false };

  function giftApi(path) {
    return API + "/api/giftcard/" + encodeURIComponent(handle) + path;
  }
  function parseAmount(value) {
    var textValue = String(value || "").replace(/[€\s]/g, "").replace(",", ".");
    return /^\d+(\.\d{1,2})?$/.test(textValue) ? Math.round(Number(textValue) * 100) : NaN;
  }
  function amountInput(cents) {
    return (cents / 100).toLocaleString("fr-BE", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2, useGrouping: false });
  }
  function giftSuggestedCents() {
    var o = gift.offer;
    var min = gift.settings.minCents;
    if (!o) return min;
    var price = o.tiers.length ? o.tiers[gift.tier].priceCents : o.priceCents;
    return Math.max(price || 0, min);
  }

  function renderGiftTiers() {
    var o = gift.offer;
    var tiers = o ? o.tiers : [];
    var box = $("pf-gift-tiers");
    box.textContent = "";
    $("pf-gift-tier-step").hidden = !tiers.length;
    if (gift.tier >= tiers.length) gift.tier = 0;
    tiers.forEach(function (t, i) {
      var b = el("button", "pf-bk-tier");
      b.type = "button";
      b.setAttribute("aria-pressed", String(i === gift.tier));
      b.appendChild(el("strong", "", photosText(t.photos)));
      b.appendChild(el("span", "pf-bk-tier-price", euros(t.priceCents)));
      if (t.label) b.appendChild(el("span", "pf-bk-tier-label", t.label));
      b.addEventListener("click", function () {
        gift.tier = i;
        pressOnly(box, ".pf-bk-tier", b);
        gift.amountTouched = false;
        updateGift();
      });
      box.appendChild(b);
    });
  }

  function updateGift() {
    var form = $("pf-gift-form");
    if (!gift.amountTouched) form.elements.amount.value = amountInput(giftSuggestedCents());
    var cents = parseAmount(form.elements.amount.value);
    var o = gift.offer;
    var tier = o && o.tiers.length ? o.tiers[gift.tier] : null;
    $("pf-gift-summary").textContent = [
      o ? o.title + (o.durationMin ? " (" + duration(o.durationMin) + ")" : "") + (tier ? ", " + photosText(tier.photos) : "") : T("Une séance au choix", "A session of their choice", "Een shoot naar keuze"),
      isNaN(cents) ? "" : T("bon de ", "voucher of ", "bon van ") + euros(cents),
      T("valable ", "valid ", "geldig ") + gift.settings.validityMonths + T(" mois", " months", " maanden"),
    ].filter(Boolean).join(" · ");
    $("pf-gift-submit").textContent = isNaN(cents) ? T("Offrir ce bon", "Give this voucher", "Deze bon cadeau doen") : T("Payer ", "Pay ", "Betaal ") + euros(cents) + T(" et recevoir le bon", " and receive the voucher", " en ontvang de bon");
  }

  function chooseGiftOffer(offer, button) {
    gift.offer = offer;
    gift.tier = 0;
    gift.amountTouched = false;
    pressOnly($("pf-gift-offers"), ".pf-gift-offer", button);
    renderGiftTiers();
    updateGift();
  }

  function renderGift(settings) {
    gift.settings = settings;
    var list = $("pf-gift-offers");
    list.textContent = "";
    var choices = settings.offers.concat([null]);
    choices.forEach(function (o) {
      var b = el("button", "pf-gift-offer");
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      if (o) {
        b.appendChild(el("strong", "", o.title));
        var tiers = o.tiers || [];
        b.appendChild(el("span", "pf-bk-meta", [
          o.durationMin ? duration(o.durationMin) : "",
          tiers.length ? T("à partir de ", "from ", "vanaf ") + euros(tiers[0].priceCents) : (o.priceCents ? euros(o.priceCents) : ""),
        ].filter(Boolean).join(" · ")));
      } else {
        b.appendChild(el("strong", "", T("Un montant libre", "An amount of your choice", "Een vrij bedrag")));
        b.appendChild(el("span", "pf-bk-meta", T("La séance de son choix, à partir de ", "The session of their choice, from ", "De shoot naar keuze, vanaf ") + euros(settings.minCents)));
      }
      b.addEventListener("click", function () { chooseGiftOffer(o, b); });
      list.appendChild(b);
    });
    $("pf-gift-min").textContent = T("Au moins ", "At least ", "Minstens ") + euros(settings.minCents) + T(". Vous pouvez offrir plus.", ". You can give more.", ". Je mag meer geven.");
    // Le studio laisse l'acheteur cacher le montant sur le bon.
    $("pf-gift-hide-value").hidden = !settings.valueChoice;
    $("pf-gift-terms").textContent = T("Le bon est valable " + settings.validityMonths + " mois à partir de l'achat. Vous le recevez aussitôt par e-mail, en PDF à imprimer.",
      "The voucher is valid for " + settings.validityMonths + " months from purchase. You receive it straight away by email, as a PDF to print.",
      "De bon is " + settings.validityMonths + " maanden geldig vanaf de aankoop. Je krijgt hem meteen per e-mail, als pdf om af te drukken.") +
      (settings.terms ? " " + settings.terms : "");
    chooseGiftOffer(settings.offers[0] || null, list.firstChild);
    if (settings.pools) renderPoolForm(settings);
    giftOpen = true;
    $("pf-nav-gift").hidden = false;
    render();
  }

  function loadGift() {
    return fetch(giftApi(""))
      .then(function (res) { return res.ok ? res.json() : { enabled: false }; })
      .then(function (json) {
        if (!json.enabled) return false;
        renderGift(json);
        return true;
      })
      .catch(function () { return false; });
  }

  function showGiftResult(title, lines, done) {
    var box = $("pf-gift-result");
    box.textContent = "";
    box.appendChild(el("h3", "", title));
    lines.filter(Boolean).forEach(function (lineValue) {
      if (typeof lineValue === "string") box.appendChild(el("p", "", lineValue));
      else box.appendChild(lineValue);
    });
    box.hidden = false;
    $("pf-gift-form").hidden = Boolean(done);
    giftOpen = true;
    $("offrir").hidden = false;
  }

  // Retour de Stripe : le bon payé, son code et ses liens.
  function handleGiftReturn() {
    var id = params.get("bon");
    if (!id) return false;
    history.replaceState(null, "", pageBase() + "#offrir");
    if (params.get("annule")) {
      loadGift().then(function () {
        showGiftResult(T("Paiement interrompu", "Payment cancelled", "Betaling onderbroken"), [T("Votre bon cadeau n'a pas été acheté. Vous pouvez recommencer quand vous voulez.", "Your gift voucher was not purchased. You can start again whenever you like.", "Je cadeaubon is niet gekocht. Je kunt opnieuw beginnen wanneer je wilt.")]);
        $("offrir").scrollIntoView();
      });
      return true;
    }
    var session = params.get("session_id") || "";
    var attempts = 0;
    (function poll() {
      fetch(giftApi("/order/" + encodeURIComponent(id) + "?session_id=" + encodeURIComponent(session)))
        .then(function (res) { return res.json(); })
        .then(function (r) {
          if (r.code) {
            var code = el("p", "", T("Code du bon : ", "Voucher code: ", "Code van de bon: "));
            code.appendChild(el("span", "pf-gift-code", r.code));
            var actions = el("div", "pf-gift-actions");
            var view = el("a", "pf-btn", T("Voir le bon cadeau", "View the gift voucher", "De cadeaubon bekijken"));
            view.href = r.pageUrl;
            var pdf = el("a", "pf-btn pf-btn-ghost", T("Télécharger le PDF", "Download the PDF", "De pdf downloaden"));
            pdf.href = API + "/api/gift/" + encodeURIComponent(r.code.replace(/[^A-Z0-9]/g, "")) + "/pdf";
            actions.appendChild(view);
            actions.appendChild(pdf);
            showGiftResult(T("Merci ! Le bon cadeau pour ", "Thank you! The gift voucher for ", "Bedankt! De cadeaubon voor ") + r.toName + T(" est prêt", " is ready", " is klaar"), [
              T("Il vient de partir par e-mail à ", "It has just been emailed to ", "Hij is net per e-mail verstuurd naar ") + r.email + (r.recipientEmail ? T(", et à ", ", and to ", ", en naar ") + r.recipientEmail : "") + T(", en PDF à imprimer.", ", as a PDF to print.", ", als pdf om af te drukken."),
              code,
              actions,
            ], true);
          } else if (r.status === "pending" && attempts++ < 5) {
            showGiftResult(T("Confirmation du paiement…", "Confirming the payment…", "Betaling wordt bevestigd…"), [T("Un instant, nous attendons la confirmation de votre banque.", "One moment, we are waiting for your bank to confirm.", "Even geduld, we wachten op de bevestiging van je bank.")], true);
            setTimeout(poll, 2000);
            return;
          } else {
            showGiftResult(T("Paiement en cours de confirmation", "Payment being confirmed", "Betaling wordt bevestigd"), [T("Vous recevrez le bon par e-mail dès que votre banque aura confirmé le paiement.", "You will receive the voucher by email as soon as your bank confirms the payment.", "Je krijgt de bon per e-mail zodra je bank de betaling bevestigt.")], true);
          }
          $("offrir").scrollIntoView();
        })
        .catch(function () {
          showGiftResult(T("Bon cadeau introuvable", "Gift voucher not found", "Cadeaubon niet gevonden"), [T("Contactez directement le studio si vous avez réglé un bon.", "Contact the studio directly if you paid for a voucher.", "Neem rechtstreeks contact op met de studio als je een bon betaalde.")], true);
        });
    })();
    return true;
  }

  $("pf-gift-form").elements.amount.addEventListener("input", function () {
    gift.amountTouched = true;
    updateGift();
  });

  $("pf-gift-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.currentTarget;
    var error = $("pf-gift-error");
    var cents = parseAmount(form.elements.amount.value);
    var fields = {
      offerId: gift.offer ? gift.offer.id : "",
      tier: gift.offer && gift.offer.tiers.length ? gift.tier : undefined,
      amount: form.elements.amount.value.trim(),
      fromName: form.elements.fromName.value.trim(),
      toName: form.elements.toName.value.trim(),
      message: form.elements.message.value.trim(),
      email: form.elements.email.value.trim(),
      recipientEmail: form.elements.recipientEmail.value.trim(),
      hideValue: Boolean(form.elements.hideValue && form.elements.hideValue.checked && !$("pf-gift-hide-value").hidden),
      website: form.elements.website.value,
      returnUrl: location.origin + pageBase(),
      lang: LANG === "fr" ? undefined : LANG,
    };
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    var problem = isNaN(cents) ? T("Indiquez la valeur du bon, par exemple 80.", "Enter the voucher value, for example 80.", "Vul de waarde van de bon in, bijvoorbeeld 80.")
      : cents < gift.settings.minCents ? T("La valeur d'un bon cadeau est d'au moins ", "A gift voucher is worth at least ", "Een cadeaubon is minstens ") + euros(gift.settings.minCents) + "."
      : !fields.fromName ? T("Indiquez de la part de qui est le bon.", "Enter who the voucher is from.", "Vul in van wie de bon is.")
      : !fields.toName ? T("Indiquez à qui vous l'offrez.", "Enter who it is for.", "Vul in voor wie hij is.")
      : !emailRe.test(fields.email) ? T("Indiquez votre adresse e-mail : le bon vous y sera envoyé.", "Enter your email address: the voucher will be sent there.", "Vul je e-mailadres in: de bon wordt daarheen gestuurd.")
      : fields.recipientEmail && !emailRe.test(fields.recipientEmail) ? T("L'e-mail de la personne gâtée semble incomplet.", "The recipient's email looks incomplete.", "Het e-mailadres van de gelukkige lijkt onvolledig.")
      : "";
    if (problem) { error.textContent = problem; error.hidden = false; return; }
    error.hidden = true;
    var submit = $("pf-gift-submit");
    var label = submit.textContent;
    submit.disabled = true;
    submit.textContent = T("Un instant…", "One moment…", "Even geduld…");
    try {
      var res = await fetch(giftApi("/buy"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fields) });
      var body = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(body.error || T("Le bon n'a pas pu être préparé.", "The voucher could not be prepared.", "De bon kon niet worden voorbereid."));
      location.href = body.url;
    } catch (err) {
      error.textContent = err.message || T("Le bon n'a pas pu être préparé. Réessayez dans un instant.", "The voucher could not be prepared. Please try again in a moment.", "De bon kon niet worden voorbereid. Probeer het zo meteen opnieuw.");
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  /* ---------- Cagnotte : ouverte par un client (pools.js) ---------- */

  function renderPoolForm(settings) {
    var form = $("pf-pool-form");
    var offer = $("pf-pool-offer");
    var tier = $("pf-pool-tier");
    offer.textContent = "";
    settings.offers.forEach(function (o, i) {
      var opt = el("option", "", o.title);
      opt.value = String(i);
      offer.appendChild(opt);
    });
    var free = el("option", "", T("Une séance au choix", "A session of their choice", "Een shoot naar keuze"));
    free.value = "";
    offer.appendChild(free);
    function chosen() { return offer.value === "" ? null : settings.offers[Number(offer.value)]; }
    function suggest() {
      var o = chosen();
      var tiers = o ? o.tiers || [] : [];
      $("pf-pool-tier-field").hidden = !tiers.length;
      if (tiers.length && tier.options.length !== tiers.length) {
        tier.textContent = "";
        tiers.forEach(function (t, i) {
          var opt = el("option", "", photosText(t.photos) + " — " + euros(t.priceCents));
          opt.value = String(i);
          tier.appendChild(opt);
        });
      }
      var price = o ? (tiers.length ? tiers[Number(tier.value) || 0].priceCents : o.priceCents) : 0;
      form.elements.goal.value = price ? amountInput(price) : "";
    }
    offer.onchange = function () { tier.textContent = ""; suggest(); };
    tier.onchange = suggest;
    suggest();
    form.elements.deadline.value = settings.defaultDeadline || "";
    form.elements.deadline.min = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    $("pf-pool").hidden = false;
  }

  $("pf-pool-start").addEventListener("click", function () {
    var form = $("pf-pool-form");
    form.hidden = !form.hidden;
    $("pf-pool-start").setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) form.elements.forName.focus();
  });

  $("pf-pool-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.currentTarget;
    var error = $("pf-pool-error");
    if (PREVIEW) {
      error.textContent = T("Aperçu : la cagnotte s'ouvre depuis le site publié.", "Preview: the gift pool opens from the published site.", "Voorbeeld: de pot opent vanaf de gepubliceerde site.");
      error.hidden = false;
      return;
    }
    var o = $("pf-pool-offer").value === "" ? null : gift.settings.offers[Number($("pf-pool-offer").value)];
    var fields = {
      forName: form.elements.forName.value.trim(),
      forEmail: form.elements.forEmail.value.trim(),
      organizerName: form.elements.organizerName.value.trim(),
      organizerEmail: form.elements.organizerEmail.value.trim(),
      offerId: o ? o.id : "",
      tier: o && o.tiers && o.tiers.length ? Number($("pf-pool-tier").value) || 0 : undefined,
      goal: form.elements.goal.value.trim(),
      deadline: form.elements.deadline.value,
      message: form.elements.message.value.trim(),
      surprise: form.elements.surprise.checked,
      website: form.elements.website.value,
      lang: LANG === "fr" ? undefined : LANG,
    };
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    var problem = !fields.forName ? T("Indiquez pour qui est la cagnotte.", "Enter who the gift pool is for.", "Vul in voor wie de pot is.")
      : fields.forEmail && !emailRe.test(fields.forEmail) ? T("L'e-mail de la personne gâtée semble incomplet.", "The recipient's email looks incomplete.", "Het e-mailadres van de gelukkige lijkt onvolledig.")
      : !fields.organizerName ? T("Indiquez votre nom.", "Enter your name.", "Vul je naam in.")
      : !emailRe.test(fields.organizerEmail) ? T("Indiquez votre adresse e-mail : le lien de la cagnotte vous y sera envoyé.", "Enter your email address: the gift pool link will be sent there.", "Vul je e-mailadres in: de link van de pot wordt daarheen gestuurd.")
      : fields.goal && isNaN(parseAmount(fields.goal)) ? T("Indiquez l'objectif en euros, par exemple 290.", "Enter the goal in euros, for example 290.", "Vul het doel in euro in, bijvoorbeeld 290.")
      : !fields.deadline ? T("Choisissez la date de fin.", "Choose the end date.", "Kies de einddatum.")
      : "";
    if (problem) { error.textContent = problem; error.hidden = false; return; }
    error.hidden = true;
    var submit = $("pf-pool-submit");
    var label = submit.textContent;
    submit.disabled = true;
    submit.textContent = T("Un instant…", "One moment…", "Even geduld…");
    try {
      var res = await fetch(giftApi("/pool"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fields) });
      var body = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(body.error || T("La cagnotte n'a pas pu être ouverte.", "The gift pool could not be opened.", "De pot kon niet worden geopend."));
      form.hidden = true;
      $("pf-pool-start").hidden = true;
      $("pf-pool-link").value = body.pageUrl;
      $("pf-pool-view").href = body.manageUrl;
      $("pf-pool-result").hidden = false;
      $("pf-pool-result").scrollIntoView({ block: "center" });
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  $("pf-pool-copy").addEventListener("click", function () {
    var input = $("pf-pool-link");
    input.select();
    if (navigator.clipboard) navigator.clipboard.writeText(input.value).catch(function () {});
    $("pf-pool-copy").textContent = T("Copié", "Copied", "Gekopieerd");
  });

  /* ---------- Aperçu de l'éditeur (espace photographe) ---------- */

  // Seul l'espace photographe peut remplir l'aperçu.
  function trustedEditor(origin) {
    if (origin === "https://admin.holypixx.com" || origin === "https://holypixx-admin-eu.onrender.com") return true;
    return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  }

  // Réservation et bons cadeaux : un emplacement, à leur place dans la page.
  function showPreviewPlaceholders(onCategory) {
    [["reserver", "pf-bk-flow", data.previewBooking, T("Réserver une séance", "Book a session", "Een shoot boeken"),
      T("Ici, votre agenda : vos clients choisissent leur séance et leur créneau.", "Your calendar goes here: clients pick their session and time slot.", "Hier komt je agenda: klanten kiezen hun shoot en tijdstip.")],
     ["offrir", "pf-gift-form", data.previewGift, T("Offrir une séance", "Give a session as a gift", "Een shoot cadeau doen"),
      T("Ici, vos bons cadeaux à acheter en ligne.", "Your gift vouchers to buy online go here.", "Hier komen je cadeaubonnen om online te kopen.")]].forEach(function (s) {
      var section = $(s[0]);
      section.hidden = !s[2] || (onCategory && s[0] === "offrir");
      $(s[1]).hidden = true;
      var note = section.querySelector(".pf-preview-slot");
      if (!note) {
        note = el("p", "pf-preview-slot");
        section.appendChild(note);
      }
      note.textContent = s[4];
      section.querySelector("h2").textContent = s[3];
    });
    $("pf-nav-booking").hidden = !data.previewBooking;
    $("pf-nav-gift").hidden = !data.previewGift;
  }

  function startPreview() {
    setRobots("noindex");
    window.addEventListener("message", function (e) {
      if (e.source !== window.parent || !trustedEditor(e.origin)) return;
      var msg = e.data || {};
      if (msg.type !== "holypixx-site-preview" || !msg.data || !msg.data.site) return;
      var first = !data;
      data = msg.data;
      if (first) {
        LANG = I ? I.norm(data.site.lang) : "fr";
        if (I && LANG !== "fr") I.apply(LANG, DICT);
      }
      if (typeof msg.page === "string" && msg.page !== page) {
        page = msg.page;
        window.scrollTo(0, 0);
      }
      render();
      if (msg.scroll) {
        var target = msg.scroll === "hero" ? $(page ? "pf-cat" : "pf-hero") : $(SECTION_IDS[msg.scroll] || msg.scroll);
        if (target && !target.hidden) target.scrollIntoView({ block: "start" });
      }
    });
    // Liens internes : l'aperçu change de page sans quitter l'éditeur.
    document.addEventListener("click", function (e) {
      var link = e.target.closest("a");
      if (!link) return;
      if (link.hasAttribute("data-pf-page")) {
        e.preventDefault();
        page = link.getAttribute("data-pf-page");
        render();
        var hash = link.getAttribute("data-pf-hash");
        if (hash && $(hash.slice(1))) $(hash.slice(1)).scrollIntoView();
        else window.scrollTo(0, 0);
        window.parent.postMessage({ type: "holypixx-site-page", page: page }, "*");
      } else if (!/^#/.test(link.getAttribute("href") || "")) {
        e.preventDefault();
      }
    });
    window.parent.postMessage({ type: "holypixx-site-ready" }, "*");
  }

  /* ---------- Démarrage ---------- */

  if (PREVIEW && API) {
    startPreview();
    return;
  }
  if (!handle || !API) {
    showMissing();
    return;
  }
  fetch(API + "/api/portfolio/" + encodeURIComponent(handle))
    .then(function (res) {
      if (!res.ok) throw new Error("introuvable");
      return res.json();
    })
    .then(function (json) {
      data = json;
      if (!data.photos || !data.photos.length) throw new Error("vide");
      // Langue du site, ou celle demandée par le lien (?lang=…).
      LANG = I ? I.norm(params.get("lang") || (data.site && data.site.lang)) : "fr";
      if (I && LANG !== "fr") I.apply(LANG, DICT);
      render();
      document.querySelectorAll(".pf-bk-studio").forEach(function (n) { n.textContent = data.studioName; });
      startBooking();
      if (!handleGiftReturn()) loadGift();
    })
    .catch(showMissing);
})();
