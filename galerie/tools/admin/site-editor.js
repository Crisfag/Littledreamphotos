// Éditeur du mini-site (onglet Portfolio) : les réglages à gauche, le vrai
// site à droite, en direct, sur ordinateur ou sur téléphone.
//
// L'aperçu est la page publique elle-même (portfolio.html sur le site
// principal, « ?preview=1 ») : l'éditeur lui envoie le brouillon par
// postMessage à chaque modification ; ses photos sont lues avec un jeton
// signé (le portfolio n'est pas forcément publié). Rien n'est enregistré
// avant « Enregistrer » (PUT /local/portfolio/site → minisite.js).
//
// window.HolypixxSiteEditor = { open, slugify }

(function () {
  "use strict";

  var FONT_LIST = [
    ["cormorant", "Cormorant Garamond"], ["playfair", "Playfair Display"], ["bodoni", "Bodoni Moda"], ["fraunces", "Fraunces"],
    ["dmserif", "DM Serif Display"], ["marcellus", "Marcellus"], ["italiana", "Italiana"], ["lora", "Lora"], ["ebgaramond", "EB Garamond"],
    ["josefin", "Josefin Sans"], ["manrope", "Manrope"], ["montserrat", "Montserrat"], ["syne", "Syne"], ["jost", "Jost"],
    ["nunito", "Nunito Sans"], ["worksans", "Work Sans"], ["karla", "Karla"], ["lato", "Lato"], ["inter", "Inter"],
    ["greatvibes", "Great Vibes"], ["parisienne", "Parisienne"],
  ];
  var RESERVED = ["api", "reserver", "galerie", "bon-cadeau", "portfolio", "robots", "sitemap", "index", "contrat", "facture",
    "presse", "stand", "ecole", "catalogue", "admin", "www", "static", "assets", "cagnotte"];
  var SECTION_KEYS = ["categories", "about", "works", "testimonials", "booking", "gift", "contact"];

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function uid(prefix) { return prefix + "_" + Math.random().toString(36).slice(2, 10); }
  function slugify(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  }
  function getPath(obj, path) {
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }
  function setPath(obj, path, value) {
    var keys = path.split(".");
    var last = keys.pop();
    var target = keys.reduce(function (o, k) { return o[k]; }, obj);
    target[last] = value;
  }
  function move(list, index, delta) {
    var to = index + delta;
    if (to < 0 || to >= list.length) return false;
    list.splice(to, 0, list.splice(index, 1)[0]);
    return true;
  }

  /* ---------- Palettes de départ ---------- */

  function presets(L) {
    return [
      { key: "creme", name: L("Crème et rose", "Cream and rose", "Crème en roze"), theme: { background: "#fbf8f4", surface: "#f3e9e1", ink: "#2b211c", text: "#4a3f38", accent: "#b07a68", titleFont: "cormorant", bodyFont: "jost", buttons: "pill" } },
      { key: "blanc", name: L("Blanc galerie", "Gallery white", "Galeriewit"), theme: { background: "#ffffff", surface: "#f4f4f2", ink: "#111111", text: "#3a3a3a", accent: "#1c1c1c", titleFont: "marcellus", bodyFont: "worksans", buttons: "square" } },
      { key: "sauge", name: L("Sauge", "Sage", "Salie"), theme: { background: "#f6f5f0", surface: "#e6e9df", ink: "#25302a", text: "#435048", accent: "#6f8b74", titleFont: "fraunces", bodyFont: "karla", buttons: "soft" } },
      { key: "terre", name: L("Terracotta", "Terracotta", "Terracotta"), theme: { background: "#faf4ee", surface: "#f0e0d2", ink: "#3a2418", text: "#5a4033", accent: "#c0673f", titleFont: "playfair", bodyFont: "lato", buttons: "pill" } },
      { key: "ardoise", name: L("Bleu ardoise", "Slate blue", "Leisteenblauw"), theme: { background: "#f5f7f9", surface: "#e3e9ef", ink: "#18232e", text: "#3b4a57", accent: "#3d6283", titleFont: "bodoni", bodyFont: "manrope", buttons: "soft" } },
      { key: "nuit", name: L("Nuit", "Night", "Nacht"), theme: { background: "#141110", surface: "#1f1a18", ink: "#f4ede6", text: "#d8cec5", accent: "#c9a27e", titleFont: "italiana", bodyFont: "jost", buttons: "square" } },
    ];
  }

  /* ---------- Modèles de catégories (exemples à adapter) ---------- */

  function pack(name, price, items, extra) {
    return Object.assign({ id: uid("pk"), name: name, price: price, priceNote: "", badge: "", highlight: false, text: "", items: items.map(function (t) {
      var no = t.charAt(0) === "-";
      return { text: no ? t.slice(1) : t, included: !no };
    }), action: "booking", actionLabel: "" }, extra || {});
  }

  function templates(L) {
    return [
      { key: "grossesse", label: L("Grossesse", "Maternity", "Zwangerschap"), make: function () {
        return {
          title: L("Grossesse", "Maternity", "Zwangerschap"), eyebrow: L("Séance photo", "Photo session", "Fotoshoot"),
          cardText: L("Célébrer ce ventre rond, en studio ou en extérieur, avec ou sans votre partenaire.", "Celebrate your bump, in the studio or outdoors, with or without your partner.", "Je buikje vieren, in de studio of buiten, met of zonder je partner."),
          intro: L("Une séance douce, entre le 7e et le 8e mois, pour garder une trace de ces semaines uniques.\n\nRobes et voiles fournis : vous n'avez qu'à venir.",
            "A gentle session between months 7 and 8, to keep a memory of these unique weeks.\n\nDresses and veils provided: all you have to do is come.",
            "Een zachte shoot tussen de 7e en 8e maand, om deze unieke weken te bewaren.\n\nJurken en sluiers voorzien: je hoeft alleen te komen."),
          packages: [
            pack(L("Essentielle", "Essential", "Essentieel"), "190", [L("**45 minutes** de séance", "**45-minute** session", "**45 minuten** shoot"), L("**10 photos** retouchées", "**10** edited photos", "**10** bewerkte foto's"), L("Galerie privée en ligne", "Private online gallery", "Privégalerij online"), L("-Robes du studio", "-Studio dresses", "-Jurken van de studio")]),
            pack(L("Signature", "Signature", "Signature"), "290", [L("**1 h 15** de séance", "**1 h 15** session", "**1 u 15** shoot"), L("**20 photos** retouchées", "**20** edited photos", "**20** bewerkte foto's"), L("Galerie privée en ligne", "Private online gallery", "Privégalerij online"), L("Robes et accessoires du studio", "Studio dresses and accessories", "Jurken en accessoires van de studio")], { badge: L("Le plus demandé", "Most popular", "Meest gekozen"), highlight: true }),
            pack(L("Prestige", "Prestige", "Prestige"), "390", [L("**1 h 30**, studio et extérieur", "**1 h 30**, studio and outdoors", "**1 u 30**, studio en buiten"), L("**Toutes les photos** retouchées", "**All photos** edited", "**Alle foto's** bewerkt"), L("Un tirage d'art 30 × 40", "A 30 × 40 fine art print", "Een fine-art print 30 × 40"), L("Robes et accessoires du studio", "Studio dresses and accessories", "Jurken en accessoires van de studio")]),
          ],
          options: [
            { label: L("Photo retouchée supplémentaire", "Extra edited photo", "Extra bewerkte foto"), price: "15" },
            { label: L("Coiffure et maquillage", "Hair and make-up", "Haar en make-up"), price: "80" },
            { label: L("Album photo 20 × 20", "20 × 20 photo album", "Fotoalbum 20 × 20"), price: "120" },
          ],
          note: L("Un acompte de 30 % confirme la réservation de votre date.", "A 30% deposit confirms your date.", "Een voorschot van 30 % bevestigt je datum."),
        };
      } },
      { key: "naissance", label: L("Naissance", "Newborn", "Newborn"), make: function () {
        return {
          title: L("Naissance", "Newborn", "Newborn"), eyebrow: L("Les premiers jours", "The first days", "De eerste dagen"),
          cardText: L("Les premiers jours de bébé, tout en douceur, entre 5 et 15 jours.", "Your baby's first days, gently, between 5 and 15 days old.", "De eerste dagen van je baby, heel zacht, tussen 5 en 15 dagen."),
          intro: L("Une séance à son rythme : pauses tétées et câlins compris. Le studio est chauffé et tout le matériel est désinfecté.",
            "A session at baby's pace, feeding and cuddle breaks included. The studio is heated and all props are disinfected.",
            "Een shoot op het ritme van je baby, voedings- en knuffelpauzes inbegrepen. De studio is verwarmd en al het materiaal ontsmet."),
          packages: [
            pack(L("Douceur", "Gentle", "Zacht"), "250", [L("Jusqu'à **3 heures**", "Up to **3 hours**", "Tot **3 uur**"), L("**12 photos** retouchées", "**12** edited photos", "**12** bewerkte foto's"), L("Bébé seul", "Baby only", "Alleen de baby")]),
            pack(L("Cocon", "Cocoon", "Cocon"), "350", [L("Jusqu'à **3 heures**", "Up to **3 hours**", "Tot **3 uur**"), L("**20 photos** retouchées", "**20** edited photos", "**20** bewerkte foto's"), L("Photos avec les parents et la fratrie", "Photos with parents and siblings", "Foto's met ouders en broers of zussen")], { badge: L("Coup de cœur", "Favourite", "Favoriet"), highlight: true }),
          ],
          options: [{ label: L("Photo retouchée supplémentaire", "Extra edited photo", "Extra bewerkte foto"), price: "15" }, { label: L("Boîte de 10 tirages", "Box of 10 prints", "Doos met 10 afdrukken"), price: "90" }],
          note: L("Réservez pendant la grossesse : la date est ajustée à la naissance.", "Book during pregnancy: the date is adjusted after the birth.", "Boek tijdens de zwangerschap: de datum wordt na de geboorte aangepast."),
        };
      } },
      { key: "famille", label: L("Famille", "Family", "Gezin"), make: function () {
        return {
          title: L("Famille", "Family", "Gezin"), eyebrow: L("En extérieur ou à la maison", "Outdoors or at home", "Buiten of thuis"),
          cardText: L("Des moments vrais, des rires et des câlins, sans pose figée.", "Real moments, laughter and cuddles, no stiff poses.", "Echte momenten, lachen en knuffels, zonder stijve poses."),
          intro: L("Une balade, un pique-nique, un après-midi à la maison : on joue, je capte.", "A walk, a picnic, an afternoon at home: you play, I capture.", "Een wandeling, een picknick, een middag thuis: jullie spelen, ik leg vast."),
          packages: [
            pack(L("Mini-séance", "Mini session", "Minishoot"), "120", [L("**30 minutes**", "**30 minutes**", "**30 minuten**"), L("**8 photos** retouchées", "**8** edited photos", "**8** bewerkte foto's")]),
            pack(L("Séance famille", "Family session", "Gezinsshoot"), "220", [L("**1 heure**", "**1 hour**", "**1 uur**"), L("**20 photos** retouchées", "**20** edited photos", "**20** bewerkte foto's"), L("Lieu de votre choix (30 km)", "Location of your choice (30 km)", "Locatie naar keuze (30 km)")], { highlight: true }),
          ],
          options: [{ label: L("Déplacement au-delà de 30 km", "Travel beyond 30 km", "Verplaatsing boven 30 km"), price: L("0,40 € / km", "€0.40 / km", "€ 0,40 / km") }],
          note: "",
        };
      } },
      { key: "mariage", label: L("Mariage", "Wedding", "Huwelijk"), make: function () {
        return {
          title: L("Mariage", "Wedding", "Huwelijk"), eyebrow: L("Le grand jour", "The big day", "De grote dag"),
          cardText: L("Votre journée racontée avec naturel, des préparatifs à la première danse.", "Your day told naturally, from getting ready to the first dance.", "Jullie dag op een natuurlijke manier verteld, van de voorbereidingen tot de openingsdans."),
          intro: L("Discrète le jour J, présente dans chaque détail.", "Discreet on the day, present in every detail.", "Discreet op de dag zelf, aanwezig in elk detail."),
          packages: [
            pack(L("Cérémonie", "Ceremony", "Ceremonie"), "900", [L("**4 heures** de présence", "**4 hours** of coverage", "**4 uur** aanwezig"), L("Galerie privée en ligne", "Private online gallery", "Privégalerij online"), L("-Séance couple", "-Couple session", "-Koppelshoot")], { priceNote: L("à partir de", "from", "vanaf") }),
            pack(L("Journée", "Full day", "Volledige dag"), "1800", [L("**10 heures** de présence", "**10 hours** of coverage", "**10 uur** aanwezig"), L("Séance couple offerte", "Couple session included", "Koppelshoot inbegrepen"), L("Album 30 × 30", "30 × 30 album", "Album 30 × 30")], { badge: L("Le plus complet", "Most complete", "Meest volledig"), highlight: true, priceNote: L("à partir de", "from", "vanaf") }),
          ],
          options: [{ label: L("Second photographe", "Second photographer", "Tweede fotograaf"), price: "450" }],
          note: L("Chaque mariage est unique : écrivez-moi pour un devis sur mesure.", "Every wedding is unique: write to me for a tailored quote.", "Elk huwelijk is uniek: schrijf me voor een offerte op maat."),
        };
      } },
      { key: "vide", label: L("Page vide", "Blank page", "Lege pagina"), make: function () {
        return { title: L("Nouvelle catégorie", "New category", "Nieuwe categorie"), eyebrow: "", cardText: "", intro: "", packages: [], options: [], note: "" };
      } },
    ];
  }

  function newCategory(base) {
    return Object.assign({ id: uid("cat"), slug: slugify(base.title), title: "", cardText: "", coverId: "", eyebrow: "", intro: "", photoIds: [],
      packagesTitle: "", packages: [], options: [], note: "", hidden: false }, base);
  }

  /* ---------- Éditeur ---------- */

  function open(options) {
    var L = options.L;
    var api = options.request;
    var data = options.data;
    var state = {
      site: clone(data.site),
      saved: JSON.stringify(data.site),
      tab: "style",
      category: -1,        // catégorie ouverte dans l'onglet Catégories
      openPacks: {},
      device: "desktop",
      page: "",
      autoSlug: {},
    };
    state.site.categories.forEach(function (c) { state.autoSlug[c.id] = c.slug === slugify(c.title); });

    var root = document.createElement("div");
    root.className = "se-root";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", L("Éditeur du site", "Website editor", "Website-editor"));
    document.body.appendChild(root);
    document.body.classList.add("ge-open");

    root.innerHTML =
      '<header class="se-top">' +
      '<div class="se-title"><strong>' + esc(L("Mon site", "My website", "Mijn website")) + '</strong><span class="se-dirty" id="se-dirty" hidden>' + esc(L("Modifications non enregistrées", "Unsaved changes", "Niet-opgeslagen wijzigingen")) + "</span></div>" +
      '<label class="se-page"><select id="se-page" aria-label="' + esc(L("Page affichée dans l'aperçu", "Page shown in the preview", "Getoonde pagina in het voorbeeld")) + '"></select></label>' +
      '<div class="ge-seg se-device" role="group" aria-label="' + esc(L("Taille de l'aperçu", "Preview size", "Grootte van het voorbeeld")) + '">' +
      '<button type="button" data-device="desktop" aria-pressed="true">' + esc(L("Ordinateur", "Desktop", "Computer")) + "</button>" +
      '<button type="button" data-device="phone" aria-pressed="false">' + esc(L("Téléphone", "Phone", "Telefoon")) + "</button></div>" +
      '<div class="se-top-actions">' +
      '<button type="button" class="ad-btn se-show-preview" id="se-show-preview">' + esc(L("Aperçu", "Preview", "Voorbeeld")) + "</button>" +
      '<button type="button" class="ad-btn ad-btn-ghost" id="se-close">' + esc(L("Fermer", "Close", "Sluiten")) + "</button>" +
      '<button type="button" class="ad-btn ad-btn-primary" id="se-save">' + esc(L("Enregistrer", "Save", "Opslaan")) + "</button></div>" +
      "</header>" +
      '<div class="se-body">' +
      '<aside class="se-panel">' +
      '<nav class="se-tabs" role="tablist">' +
      tabButton("style", L("Style", "Style", "Stijl")) +
      tabButton("home", L("Couverture", "Cover", "Omslag")) +
      tabButton("categories", L("Catégories", "Categories", "Categorieën")) +
      tabButton("sections", L("Sections", "Sections", "Secties")) +
      "</nav>" +
      '<div class="se-form" id="se-form"></div>' +
      '<p class="ad-error se-error" id="se-error" role="alert" hidden></p>' +
      "</aside>" +
      '<div class="se-stage" id="se-stage"><div class="se-frame-box" id="se-frame-box">' +
      '<iframe id="se-frame" title="' + esc(L("Aperçu du site", "Website preview", "Voorbeeld van de website")) + '"></iframe></div>' +
      '<p class="se-stage-hint">' + esc(L("Aperçu en direct : les liens de l'aperçu changent de page ; les formulaires ne s'envoient pas.",
        "Live preview: links in the preview switch pages; forms are not sent.",
        "Live voorbeeld: links in het voorbeeld wisselen van pagina; formulieren worden niet verstuurd.")) + "</p></div>" +
      "</div>";

    function tabButton(key, label) {
      return '<button type="button" role="tab" data-tab="' + key + '" aria-selected="' + (key === state.tab) + '">' + esc(label) + "</button>";
    }

    var form = root.querySelector("#se-form");
    var frame = root.querySelector("#se-frame");
    var frameBox = root.querySelector("#se-frame-box");
    var stage = root.querySelector("#se-stage");
    var frameReady = false;
    var origin = data.preview.origin;

    /* ----- Aperçu ----- */

    function previewSrc() {
      return origin + "/portfolio.html?s=" + encodeURIComponent(data.handle || "apercu") + "&preview=1&v=" + Date.now();
    }
    function loadFrame() {
      frameReady = false;
      frame.src = previewSrc();
    }
    function previewData() {
      var site = clone(state.site);
      // Une catégorie masquée reste visible dans l'aperçu tant qu'on la modifie.
      site.categories = site.categories.filter(function (c) { return !c.hidden || c.slug === state.page; });
      if (data.siteLimits.creditForced) site.footer.credit = true;
      return {
        studioName: data.studioName,
        headline: data.headline,
        city: data.city,
        bio: data.bio,
        services: data.services,
        links: {
          instagram: data.instagram ? "https://www.instagram.com/" + data.instagram + "/" : "",
          instagramHandle: data.instagram || "",
          website: data.website || "",
          phone: data.phone || "",
        },
        contact: Boolean(data.contactEnabled),
        photos: data.photos.map(function (p) { return { id: p.id, width: p.width, height: p.height }; }),
        site: site,
        url: "",
        previewToken: data.preview.token,
        previewBooking: true,
        previewGift: true,
      };
    }
    var pushTimer = null;
    var pendingScroll = "";
    function push(scroll) {
      if (scroll) pendingScroll = scroll;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(function () {
        if (!frameReady || !frame.contentWindow) return;
        frame.contentWindow.postMessage({ type: "holypixx-site-preview", data: previewData(), page: state.page, scroll: pendingScroll }, origin);
        pendingScroll = "";
      }, 120);
      markDirty();
    }
    function onMessage(e) {
      if (e.source !== frame.contentWindow || e.origin !== origin) return;
      var msg = e.data || {};
      if (msg.type === "holypixx-site-ready") {
        frameReady = true;
        push();
      } else if (msg.type === "holypixx-site-page") {
        state.page = msg.page || "";
        syncPageSelect();
      }
    }
    window.addEventListener("message", onMessage);

    function fitFrame() {
      var phone = state.device === "phone";
      var width = phone ? 390 : 1280;
      var boxW = stage.clientWidth - 32;
      var boxH = stage.clientHeight - 56;
      var height = phone ? 844 : Math.max(700, boxH / Math.min(1, boxW / width));
      var scale = Math.min(1, boxW / width, phone ? boxH / height : 1);
      frame.style.width = width + "px";
      frame.style.height = height + "px";
      frame.style.transform = "scale(" + scale + ")";
      frameBox.style.width = width * scale + "px";
      frameBox.style.height = height * scale + "px";
      frameBox.classList.toggle("se-phone", phone);
    }
    window.addEventListener("resize", fitFrame);

    function syncPageSelect() {
      var select = root.querySelector("#se-page");
      select.innerHTML = '<option value="">' + esc(L("Accueil", "Home", "Home")) + "</option>" +
        state.site.categories.map(function (c) { return c.slug ? '<option value="' + esc(c.slug) + '">' + esc(c.title || c.slug) + "</option>" : ""; }).join("");
      select.value = state.page;
      if (select.value !== state.page) { state.page = ""; select.value = ""; }
    }

    function goPage(slug, scroll) {
      if (state.page === slug && !scroll) return;
      state.page = slug;
      syncPageSelect();
      push(scroll);
    }

    /* ----- Champs ----- */

    function value(path) { var v = getPath(state.site, path); return v == null ? "" : v; }
    function field(label, path, opts) {
      opts = opts || {};
      return '<label class="ge-field se-field"><span>' + label + "</span><input type=\"text\" data-k=\"" + path + '" value="' + esc(value(path)) + '"' +
        (opts.max ? ' maxlength="' + opts.max + '"' : "") + (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : "") +
        (opts.scroll ? ' data-scroll="' + opts.scroll + '"' : "") + " />" + (opts.tip ? '<small class="ge-tip">' + opts.tip + "</small>" : "") + "</label>";
    }
    function area(label, path, opts) {
      opts = opts || {};
      return '<label class="ge-field se-field"><span>' + label + '</span><textarea data-k="' + path + '" rows="' + (opts.rows || 4) + '"' +
        (opts.max ? ' maxlength="' + opts.max + '"' : "") + (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : "") +
        (opts.scroll ? ' data-scroll="' + opts.scroll + '"' : "") + ">" + esc(value(path)) + "</textarea>" +
        (opts.tip ? '<small class="ge-tip">' + opts.tip + "</small>" : "") + "</label>";
    }
    function check(label, path, opts) {
      opts = opts || {};
      return '<label class="ad-check se-check"><input type="checkbox" data-k="' + path + '"' + (value(path) ? " checked" : "") + (opts.disabled ? " disabled" : "") +
        (opts.scroll ? ' data-scroll="' + opts.scroll + '"' : "") + " /> " + label + "</label>";
    }
    function select(label, path, choices, opts) {
      opts = opts || {};
      return '<label class="ge-field se-field"><span>' + label + '</span><select data-k="' + path + '"' + (opts.scroll ? ' data-scroll="' + opts.scroll + '"' : "") + ">" +
        choices.map(function (c) { return '<option value="' + esc(c[0]) + '"' + (String(value(path)) === c[0] ? " selected" : "") + ">" + esc(c[1]) + "</option>"; }).join("") +
        "</select></label>";
    }
    function seg(label, path, choices) {
      return '<div class="ge-field se-field"><span>' + label + '</span><div class="ge-seg" role="group">' +
        choices.map(function (c) { return '<button type="button" data-seg="' + path + '" data-value="' + esc(c[0]) + '" aria-pressed="' + (value(path) === c[0]) + '">' + esc(c[1]) + "</button>"; }).join("") +
        "</div></div>";
    }
    function thumb(id) {
      return '<img src="/local/portfolio/photos/' + encodeURIComponent(id) + '" alt="" loading="lazy" />';
    }
    function photoField(label, path, opts) {
      opts = opts || {};
      var v = value(path);
      var ids = opts.multi ? (v || []) : (v ? [v] : []);
      return '<div class="ge-field se-field"><span>' + label + "</span>" +
        '<div class="se-photos">' + ids.map(thumb).join("") +
        '<button type="button" class="se-photo-pick" data-pick="' + path + '"' + (opts.multi ? ' data-multi="' + (opts.max || 40) + '"' : "") + (opts.scroll ? ' data-scroll="' + opts.scroll + '"' : "") + ">" +
        esc(ids.length ? L("Changer", "Change", "Wijzigen") : L("Choisir", "Choose", "Kiezen")) + "</button>" +
        (ids.length && !opts.required ? '<button type="button" class="se-photo-clear" data-clear="' + path + '"' + (opts.multi ? " data-multi" : "") + ' aria-label="' + esc(L("Retirer", "Remove", "Verwijderen")) + '">×</button>' : "") +
        "</div>" + (opts.tip ? '<small class="ge-tip">' + opts.tip + "</small>" : "") + "</div>";
    }
    function group(title, body, opts) {
      opts = opts || {};
      return '<section class="se-group"' + (opts.scroll ? ' data-group-scroll="' + opts.scroll + '"' : "") + "><h3>" + title + "</h3>" + body + "</section>";
    }
    var CTA_TARGETS = function () {
      return [["categories", L("Prestations", "Services", "Diensten")], ["works", L("Travaux", "Work", "Werk")], ["about", L("À propos", "About", "Over mij")],
        ["booking", L("Réserver", "Book", "Boeken")], ["gift", L("Offrir", "Gift", "Cadeau")], ["contact", L("Contact", "Contact", "Contact")]];
    };
    var BOLD_TIP = L("Astuce : **mot** s'affiche en gras.", "Tip: **word** shows in bold.", "Tip: **woord** wordt vet weergegeven.");

    /* ----- Onglets ----- */

    function drawStyle() {
      var t = state.site.theme;
      var list = presets(L);
      return group(L("Ambiance", "Look", "Sfeer"),
        '<div class="se-presets">' + list.map(function (p) {
          var on = p.theme.background === t.background && p.theme.accent === t.accent && p.theme.ink === t.ink;
          return '<button type="button" class="se-preset' + (on ? " is-on" : "") + '" data-preset="' + p.key + '" style="background:' + p.theme.background + ";color:" + p.theme.ink + '">' +
            '<span class="se-preset-dots"><i style="background:' + p.theme.surface + '"></i><i style="background:' + p.theme.accent + '"></i><i style="background:' + p.theme.ink + '"></i></span>' +
            "<strong>" + esc(p.name) + "</strong></button>";
        }).join("") + "</div>") +
        group(L("Couleurs", "Colours", "Kleuren"),
          '<div class="se-colors">' +
          colorField(L("Fond", "Background", "Achtergrond"), "theme.background") +
          colorField(L("Fond des sections", "Section background", "Achtergrond van secties"), "theme.surface") +
          colorField(L("Titres", "Headings", "Titels"), "theme.ink") +
          colorField(L("Texte", "Text", "Tekst"), "theme.text") +
          colorField(L("Accent (boutons, liens)", "Accent (buttons, links)", "Accent (knoppen, links)"), "theme.accent") +
          "</div>") +
        group(L("Polices", "Fonts", "Lettertypes"),
          select(L("Titres", "Headings", "Titels"), "theme.titleFont", FONT_LIST) +
          select(L("Texte", "Text", "Tekst"), "theme.bodyFont", FONT_LIST) +
          seg(L("Boutons", "Buttons", "Knoppen"), "theme.buttons", [["pill", L("Arrondis", "Rounded", "Rond")], ["soft", L("Doux", "Soft", "Zacht")], ["square", L("Droits", "Square", "Recht")]])) +
        group(L("Langue du site", "Website language", "Taal van de website"),
          seg("", "lang", [["fr", "Français"], ["en", "English"], ["nl", "Nederlands"]]) +
          '<p class="ge-tip">' + esc(L("Langue des boutons et des libellés de la page (Réserver, Tarifs…). Vos textes restent comme vous les écrivez.",
            "Language of the page's buttons and labels (Book, Pricing…). Your own text stays as you write it.",
            "Taal van de knoppen en labels van de pagina (Boeken, Tarieven…). Je eigen teksten blijven zoals je ze schrijft.")) + "</p>");
    }
    function colorField(label, path) {
      return '<label class="se-color"><input type="color" data-k="' + path + '" value="' + esc(value(path)) + '" /><span>' + esc(label) + "</span></label>";
    }

    function drawHome() {
      return group(L("Photos de couverture", "Cover photos", "Omslagfoto's"),
        photoField("", "hero.photoIds", { multi: true, max: 6, scroll: "hero", tip: esc(L("Une photo : image fixe. Jusqu'à six : diaporama en fondu. Sans choix, la première photo du portfolio.",
          "One photo: a still image. Up to six: a fading slideshow. Without a choice, the first portfolio photo.",
          "Eén foto: een vaste afbeelding. Tot zes: een diavoorstelling. Zonder keuze: de eerste foto van het portfolio.")) }) +
        seg(L("Texte", "Text", "Tekst"), "hero.layout", [["left", L("En bas à gauche", "Bottom left", "Linksonder")], ["center", L("Centré", "Centred", "Gecentreerd")]]), { scroll: "hero" }) +
        group(L("Textes", "Text", "Teksten"),
          field(L("Surtitre", "Eyebrow", "Bovenregel"), "hero.eyebrow", { max: 80, scroll: "hero", placeholder: L("Photographe à Liège", "Photographer in Brussels", "Fotograaf in Gent") }) +
          field(L("Titre", "Title", "Titel"), "hero.title", { max: 120, scroll: "hero", placeholder: data.studioName }) +
          area(L("Texte", "Text", "Tekst"), "hero.text", { max: 300, rows: 3, scroll: "hero", placeholder: L("Des images douces et lumineuses, pour garder ce qui compte.", "Soft, luminous images, to keep what matters.", "Zachte, lichte beelden om te bewaren wat telt.") }), { scroll: "hero" }) +
        group(L("Boutons", "Buttons", "Knoppen"),
          '<div class="se-two">' + field(L("Bouton principal", "Main button", "Hoofdknop"), "hero.cta1.label", { max: 40, scroll: "hero", placeholder: L("Automatique", "Automatic", "Automatisch") }) +
          select(L("Mène à", "Goes to", "Gaat naar"), "hero.cta1.target", CTA_TARGETS(), { scroll: "hero" }) + "</div>" +
          '<div class="se-two">' + field(L("Second bouton", "Second button", "Tweede knop"), "hero.cta2.label", { max: 40, scroll: "hero", placeholder: L("Aucun", "None", "Geen") }) +
          select(L("Mène à", "Goes to", "Gaat naar"), "hero.cta2.target", CTA_TARGETS(), { scroll: "hero" }) + "</div>" +
          '<p class="ge-tip">' + esc(L("Bouton principal sans texte : « Réserver une séance » si la réservation en ligne est ouverte, sinon vos prestations ou le contact.",
            "Main button left empty: “Book a session” when online booking is open, otherwise your services or contact.",
            "Hoofdknop zonder tekst: “Een shoot boeken” als online boeken open staat, anders je diensten of contact.")) + "</p>", { scroll: "hero" });
    }

    function drawCategoriesList() {
      var cats = state.site.categories;
      var limit = data.siteLimits.maxCategories;
      var full = cats.length >= limit;
      return group(L("Vos catégories de séances", "Your session categories", "Je categorieën van shoots"),
        '<p class="ge-tip">' + esc(L("Chaque catégorie a sa carte sur l'accueil (avec sa photo) et sa propre page : présentation, photos, forfaits et options.",
          "Each category has its card on the home page (with its photo) and its own page: introduction, photos, packages and extras.",
          "Elke categorie heeft een kaart op de homepage (met foto) en een eigen pagina: voorstelling, foto's, pakketten en opties.")) + "</p>" +
        (cats.length ? '<ol class="se-cat-list">' + cats.map(function (c, i) {
          return '<li class="se-cat-row">' +
            '<button type="button" class="se-cat-open" data-act="open-cat" data-i="' + i + '">' +
            '<span class="se-cat-thumb">' + (c.coverId || c.photoIds[0] ? thumb(c.coverId || c.photoIds[0]) : "") + "</span>" +
            '<span class="se-cat-name"><strong>' + esc(c.title || L("Sans titre", "Untitled", "Zonder titel")) + "</strong><small>" +
            esc(c.packages.length + " " + L("forfait", "package", "pakket") + (c.packages.length > 1 ? L("s", "s", "ten") : "") + (c.hidden ? " · " + L("masquée", "hidden", "verborgen") : "")) + "</small></span></button>" +
            '<span class="se-row-tools">' +
            '<button type="button" class="ad-btn ad-btn-small" data-act="move-cat" data-i="' + i + '" data-d="-1"' + (i === 0 ? " disabled" : "") + ' aria-label="' + esc(L("Monter", "Move up", "Omhoog")) + '">↑</button>' +
            '<button type="button" class="ad-btn ad-btn-small" data-act="move-cat" data-i="' + i + '" data-d="1"' + (i === cats.length - 1 ? " disabled" : "") + ' aria-label="' + esc(L("Descendre", "Move down", "Omlaag")) + '">↓</button>' +
            "</span></li>";
        }).join("") + "</ol>" : '<p class="se-empty">' + esc(L("Aucune catégorie pour l'instant.", "No categories yet.", "Nog geen categorieën.")) + "</p>") +
        (full
          ? '<p class="se-limit">' + esc(data.siteLimits.free
            ? L("La formule Découverte permet " + limit + " catégories. Passez à Essentiel pour en ajouter autant que vous voulez (onglet Abonnement).",
              "The Free plan allows " + limit + " categories. Upgrade to Essentials to add as many as you like (Subscription tab).",
              "De formule Ontdekken laat " + limit + " categorieën toe. Kies Essentieel om er zoveel toe te voegen als je wilt (tabblad Abonnement).")
            : L(limit + " catégories au plus.", limit + " categories at most.", "Maximaal " + limit + " categorieën.")) + "</p>"
          : '<div class="se-add-cat"><p class="se-add-title">' + esc(L("Ajouter une catégorie, à partir de :", "Add a category, starting from:", "Een categorie toevoegen, vanaf:")) + "</p>" +
            '<div class="se-templates">' + templates(L).map(function (t) {
              return '<button type="button" class="ad-btn" data-act="add-cat" data-template="' + t.key + '">' + esc(t.label) + "</button>";
            }).join("") + "</div>" +
            '<p class="ge-tip">' + esc(L("Les modèles sont des exemples : textes et prix se modifient ensuite.", "Templates are examples: text and prices can be changed afterwards.", "Sjablonen zijn voorbeelden: teksten en prijzen pas je daarna aan.")) + "</p></div>") +
        (data.siteLimits.free && !full ? '<p class="ge-tip">' + esc(L("Formule Découverte : " + limit + " catégories. Illimitées à partir d'Essentiel.", "Free plan: " + limit + " categories. Unlimited from Essentials.", "Formule Ontdekking: " + limit + " categorieën. Onbeperkt vanaf Essentieel.")) + "</p>" : ""));
    }

    function drawCategory(i) {
      var c = state.site.categories[i];
      var p = "categories." + i;
      var prefix = data.urls && data.urls.studio ? data.urls.studio.replace(/^https?:\/\//, "") : "…?s=" + (data.handle || "") + "&c=";
      return '<div class="se-cat-head"><button type="button" class="ad-btn ad-btn-ghost ad-btn-small" data-act="back-cats">← ' + esc(L("Toutes les catégories", "All categories", "Alle categorieën")) + "</button>" +
        '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-act="del-cat" data-i="' + i + '">' + esc(L("Supprimer", "Delete", "Verwijderen")) + "</button></div>" +
        group(L("Catégorie", "Category", "Categorie"),
          field(L("Nom", "Name", "Naam"), p + ".title", { max: 60 }) +
          '<label class="ge-field se-field"><span>' + esc(L("Adresse de la page", "Page address", "Adres van de pagina")) + '</span><span class="se-slug"><small>' + esc(prefix) + "</small>" +
          '<input type="text" data-k="' + p + '.slug" data-slug value="' + esc(c.slug) + '" maxlength="40" autocapitalize="off" spellcheck="false" /></span></label>' +
          check(esc(L("Masquer cette catégorie (brouillon)", "Hide this category (draft)", "Deze categorie verbergen (concept)")), p + ".hidden")) +
        group(L("Carte sur l'accueil", "Card on the home page", "Kaart op de homepage"),
          photoField(L("Photo de la carte", "Card photo", "Foto van de kaart"), p + ".coverId", { tip: esc(L("Aussi en grand en haut de la page de la catégorie.", "Also shown large at the top of the category page.", "Ook groot bovenaan de pagina van de categorie.")) }) +
          area(L("Texte court", "Short text", "Korte tekst"), p + ".cardText", { max: 220, rows: 2 })) +
        group(L("Page de la catégorie", "Category page", "Pagina van de categorie"),
          field(L("Surtitre", "Eyebrow", "Bovenregel"), p + ".eyebrow", { max: 80, placeholder: L("Séance photo", "Photo session", "Fotoshoot") }) +
          area(L("Présentation", "Introduction", "Voorstelling"), p + ".intro", { max: 3000, rows: 5, tip: esc(BOLD_TIP) }) +
          photoField(L("Photos d'illustration", "Illustration photos", "Illustratiefoto's"), p + ".photoIds", { multi: true, max: 40 })) +
        group(L("Forfaits", "Packages", "Pakketten"),
          field(L("Titre de la section", "Section title", "Titel van de sectie"), p + ".packagesTitle", { max: 80, placeholder: L("Les forfaits " + (c.title || "").toLowerCase(), (c.title || "") + " packages", "Pakketten " + (c.title || "").toLowerCase()) }) +
          c.packages.map(function (pk, j) { return drawPackage(i, j); }).join("") +
          (c.packages.length < 6 ? '<button type="button" class="ad-btn" data-act="add-pack" data-i="' + i + '">+ ' + esc(L("Ajouter un forfait", "Add a package", "Een pakket toevoegen")) + "</button>" : "")) +
        group(L("Options en supplément", "Optional extras", "Extra opties"),
          (c.options.length ? '<ul class="se-options">' + c.options.map(function (o, j) {
            var op = p + ".options." + j;
            return '<li><input type="text" data-k="' + op + '.label" value="' + esc(o.label) + '" maxlength="100" aria-label="' + esc(L("Option", "Extra", "Optie")) + '" placeholder="' + esc(L("Photo supplémentaire", "Extra photo", "Extra foto")) + '" />' +
              '<input type="text" class="se-price" data-k="' + op + '.price" value="' + esc(o.price) + '" maxlength="30" aria-label="' + esc(L("Prix", "Price", "Prijs")) + '" placeholder="15" />' +
              '<button type="button" class="ad-btn ad-btn-small" data-act="del-opt" data-i="' + i + '" data-j="' + j + '" aria-label="' + esc(L("Retirer", "Remove", "Verwijderen")) + '">×</button></li>';
          }).join("") + "</ul>" : "") +
          (c.options.length < 20 ? '<button type="button" class="ad-btn ad-btn-small" data-act="add-opt" data-i="' + i + '">+ ' + esc(L("Ajouter une option", "Add an extra", "Een optie toevoegen")) + "</button>" : "") +
          area(L("Note sous les tarifs", "Note below the prices", "Opmerking onder de prijzen"), p + ".note", { max: 400, rows: 2, placeholder: L("Un acompte confirme la réservation de votre date.", "A deposit confirms your date.", "Een voorschot bevestigt je datum.") }));
    }

    function drawPackage(i, j) {
      var pk = state.site.categories[i].packages[j];
      var p = "categories." + i + ".packages." + j;
      var openKey = pk.id;
      var isOpen = Boolean(state.openPacks[openKey]);
      var count = state.site.categories[i].packages.length;
      return '<div class="se-pack' + (isOpen ? " is-open" : "") + (pk.highlight ? " is-hl" : "") + '">' +
        '<div class="se-pack-head"><button type="button" class="se-pack-toggle" data-act="toggle-pack" data-id="' + esc(openKey) + '" aria-expanded="' + isOpen + '">' +
        "<strong>" + esc(pk.name || L("Forfait", "Package", "Pakket")) + "</strong><span>" + esc(pk.price ? pk.price : "") + "</span></button>" +
        '<span class="se-row-tools">' +
        '<button type="button" class="ad-btn ad-btn-small" data-act="move-pack" data-i="' + i + '" data-j="' + j + '" data-d="-1"' + (j === 0 ? " disabled" : "") + ' aria-label="' + esc(L("Avancer", "Move left", "Naar voren")) + '">←</button>' +
        '<button type="button" class="ad-btn ad-btn-small" data-act="move-pack" data-i="' + i + '" data-j="' + j + '" data-d="1"' + (j === count - 1 ? " disabled" : "") + ' aria-label="' + esc(L("Reculer", "Move right", "Naar achteren")) + '">→</button>' +
        '<button type="button" class="ad-btn ad-btn-small" data-act="del-pack" data-i="' + i + '" data-j="' + j + '" aria-label="' + esc(L("Supprimer le forfait", "Delete the package", "Pakket verwijderen")) + '">×</button></span></div>' +
        (isOpen ? '<div class="se-pack-body">' +
          '<div class="se-two">' + field(L("Nom", "Name", "Naam"), p + ".name", { max: 60, placeholder: L("Signature", "Signature", "Signature") }) +
          field(L("Prix", "Price", "Prijs"), p + ".price", { max: 30, placeholder: "290", tip: esc(L("Un nombre (290) ou un texte (Sur devis).", "A number (290) or text (On request).", "Een getal (290) of tekst (Op aanvraag).")) }) + "</div>" +
          '<div class="se-two">' + field(L("Avant le prix", "Before the price", "Voor de prijs"), p + ".priceNote", { max: 40, placeholder: L("à partir de", "from", "vanaf") }) +
          field(L("Badge", "Badge", "Badge"), p + ".badge", { max: 30, placeholder: L("Le plus demandé", "Most popular", "Meest gekozen") }) + "</div>" +
          check(esc(L("Mettre ce forfait en avant", "Highlight this package", "Dit pakket in de kijker zetten")), p + ".highlight") +
          area(L("Description", "Description", "Beschrijving"), p + ".text", { max: 300, rows: 2 }) +
          '<div class="ge-field se-field"><span>' + esc(L("Ce qui est compris", "What's included", "Wat inbegrepen is")) + "</span>" +
          '<ul class="se-items">' + pk.items.map(function (it, k) {
            var ip = p + ".items." + k;
            return '<li><button type="button" class="se-incl' + (it.included ? " is-yes" : "") + '" data-act="toggle-item" data-path="' + ip + '" aria-pressed="' + it.included + '" title="' +
              esc(it.included ? L("Compris (cliquer pour barrer)", "Included (click to cross out)", "Inbegrepen (klik om door te strepen)") : L("Non compris (cliquer pour inclure)", "Not included (click to include)", "Niet inbegrepen (klik om op te nemen)")) + '">' + (it.included ? "✓" : "✕") + "</button>" +
              '<input type="text" data-k="' + ip + '.text" value="' + esc(it.text) + '" maxlength="140" aria-label="' + esc(L("Élément", "Item", "Element")) + '" />' +
              '<button type="button" class="ad-btn ad-btn-small" data-act="del-item" data-path="' + p + '" data-k2="' + k + '" aria-label="' + esc(L("Retirer", "Remove", "Verwijderen")) + '">×</button></li>';
          }).join("") + "</ul>" +
          (pk.items.length < 20 ? '<button type="button" class="ad-btn ad-btn-small" data-act="add-item" data-path="' + p + '">+ ' + esc(L("Ajouter une ligne", "Add a line", "Een regel toevoegen")) + "</button>" : "") +
          '<small class="ge-tip">' + esc(L("✓ compris, ✕ non compris (barré). ", "✓ included, ✕ not included (crossed out). ", "✓ inbegrepen, ✕ niet inbegrepen (doorgestreept). ") + BOLD_TIP) + "</small></div>" +
          '<div class="se-two">' + select(L("Bouton", "Button", "Knop"), p + ".action", [["booking", L("Réserver", "Book", "Boeken")], ["contact", L("Me contacter", "Contact me", "Contacteer me")], ["none", L("Aucun", "None", "Geen")]]) +
          field(L("Texte du bouton", "Button text", "Tekst van de knop"), p + ".actionLabel", { max: 40, placeholder: L("Automatique", "Automatic", "Automatisch") }) + "</div>" +
          "</div>" : "") +
        "</div>";
    }

    function sectionLabel(key) {
      return {
        categories: L("Prestations (cartes des catégories)", "Services (category cards)", "Diensten (kaarten van de categorieën)"),
        about: L("À propos", "About", "Over mij"),
        works: L("Travaux (grille de photos)", "Work (photo grid)", "Werk (fotoraster)"),
        testimonials: L("Avis de clients", "Client reviews", "Reviews van klanten"),
        booking: L("Réserver", "Book", "Boeken"),
        gift: L("Bons cadeaux", "Gift vouchers", "Cadeaubonnen"),
        contact: L("Contact", "Contact", "Contact"),
      }[key];
    }
    var TOGGLES = { categories: "categoriesSection.enabled", about: "about.enabled", works: "works.enabled", testimonials: "testimonials.enabled" };

    function drawSections() {
      var s = state.site;
      return group(L("Ordre de l'accueil", "Home page order", "Volgorde van de homepage"),
        '<ol class="se-order">' + s.order.map(function (key, i) {
          var toggle = TOGGLES[key];
          return '<li><span class="se-order-name">' + (toggle ? '<input type="checkbox" data-k="' + toggle + '" data-scroll="' + key + '"' + (getPath(s, toggle) ? " checked" : "") + ' aria-label="' + esc(L("Afficher", "Show", "Tonen")) + '" /> ' : '<span class="se-order-fixed" aria-hidden="true">•</span> ') +
            esc(sectionLabel(key)) + "</span>" +
            '<span class="se-row-tools"><button type="button" class="ad-btn ad-btn-small" data-act="move-section" data-i="' + i + '" data-d="-1"' + (i === 0 ? " disabled" : "") + ' aria-label="' + esc(L("Monter", "Move up", "Omhoog")) + '">↑</button>' +
            '<button type="button" class="ad-btn ad-btn-small" data-act="move-section" data-i="' + i + '" data-d="1"' + (i === s.order.length - 1 ? " disabled" : "") + ' aria-label="' + esc(L("Descendre", "Move down", "Omlaag")) + '">↓</button></span></li>';
        }).join("") + "</ol>" +
        '<p class="ge-tip">' + esc(L("Réserver, Bons cadeaux et Contact apparaissent quand ils sont ouverts (onglets Réservations et Bons cadeaux, formulaire de contact ci-dessous).",
          "Book, Gift vouchers and Contact appear when they are open (Bookings and Gift vouchers tabs, contact form below).",
          "Boeken, Cadeaubonnen en Contact verschijnen als ze open staan (tabbladen Boekingen en Cadeaubonnen, contactformulier hieronder).")) + "</p>") +
        group(L("Prestations", "Services", "Diensten"),
          field(L("Surtitre", "Eyebrow", "Bovenregel"), "categoriesSection.eyebrow", { max: 80, scroll: "categories" }) +
          field(L("Titre", "Title", "Titel"), "categoriesSection.title", { max: 120, scroll: "categories", placeholder: L("Mes prestations", "My services", "Mijn diensten") }) +
          area(L("Texte", "Text", "Tekst"), "categoriesSection.text", { max: 400, rows: 2, scroll: "categories" })) +
        group(L("À propos", "About", "Over mij"),
          photoField(L("Votre photo", "Your photo", "Je foto"), "about.photoId", { scroll: "about" }) +
          field(L("Surtitre", "Eyebrow", "Bovenregel"), "about.eyebrow", { max: 80, scroll: "about", placeholder: L("Derrière l'objectif", "Behind the lens", "Achter de lens") }) +
          field(L("Titre", "Title", "Titel"), "about.title", { max: 120, scroll: "about", placeholder: L("Enchantée, moi c'est Julie", "Nice to meet you, I'm Julie", "Aangenaam, ik ben Julie") }) +
          area(L("Texte", "Text", "Tekst"), "about.text", { max: 4000, rows: 7, scroll: "about", tip: esc(BOLD_TIP) })) +
        group(L("Travaux", "Work", "Werk"),
          field(L("Titre", "Title", "Titel"), "works.title", { max: 80, scroll: "works", placeholder: L("Travaux", "Work", "Werk") }) +
          photoField(L("Photos de la grille", "Grid photos", "Foto's van het raster"), "works.photoIds", { multi: true, max: 150, scroll: "works", tip: esc(L("Sans choix : toutes les photos du portfolio.", "Without a choice: all portfolio photos.", "Zonder keuze: alle foto's van het portfolio.")) })) +
        group(L("Avis de clients", "Client reviews", "Reviews van klanten"),
          field(L("Titre", "Title", "Titel"), "testimonials.title", { max: 80, scroll: "testimonials", placeholder: L("Ils m'ont fait confiance", "Kind words", "Zij gingen je voor") }) +
          s.testimonials.items.map(function (t, i) {
            var tp = "testimonials.items." + i;
            return '<div class="se-review">' + area(L("Avis", "Review", "Review") + " " + (i + 1), tp + ".quote", { max: 600, rows: 3, scroll: "testimonials" }) +
              '<div class="se-two">' + field(L("Nom", "Name", "Naam"), tp + ".name", { max: 60, scroll: "testimonials", placeholder: L("Camille et Tom", "Camille and Tom", "Camille en Tom") }) +
              field(L("Détail", "Detail", "Detail"), tp + ".detail", { max: 80, scroll: "testimonials", placeholder: L("Séance naissance", "Newborn session", "Newbornshoot") }) + "</div>" +
              '<button type="button" class="ad-btn ad-btn-small" data-act="del-review" data-i="' + i + '">' + esc(L("Retirer cet avis", "Remove this review", "Deze review verwijderen")) + "</button></div>";
          }).join("") +
          (s.testimonials.items.length < 12 ? '<button type="button" class="ad-btn ad-btn-small" data-act="add-review">+ ' + esc(L("Ajouter un avis", "Add a review", "Een review toevoegen")) + "</button>" : "")) +
        group(L("Contact", "Contact", "Contact"),
          field(L("Titre", "Title", "Titel"), "contact.title", { max: 80, scroll: "contact", placeholder: L("Me contacter", "Contact me", "Contacteer me") }) +
          area(L("Texte", "Text", "Tekst"), "contact.text", { max: 400, rows: 2, scroll: "contact" })) +
        group(L("Pied de page", "Footer", "Voettekst"),
          area(L("Texte", "Text", "Tekst"), "footer.text", { max: 200, rows: 2, scroll: "footer", placeholder: L("Studio sur rendez-vous à Liège", "Studio by appointment in Brussels", "Studio op afspraak in Gent") }) +
          check(esc(L("Afficher « Site créé avec Holypixx »", "Show “Website made with Holypixx”", "“Website gemaakt met Holypixx” tonen")), "footer.credit", { disabled: data.siteLimits.creditForced, scroll: "footer" }) +
          (data.siteLimits.creditForced ? '<p class="ge-tip">' + esc(L("Avec la formule Découverte, la mention reste affichée. Elle peut être retirée à partir d'Essentiel.",
            "With the Free plan, the mention stays. It can be removed from Essentials.",
            "Met de formule Ontdekken blijft de vermelding staan. Vanaf Essentieel kan ze weg.")) + "</p>" : ""));
    }

    function draw() {
      root.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === state.tab)); });
      var scrollTop = form.scrollTop;
      if (state.tab === "style") form.innerHTML = drawStyle();
      else if (state.tab === "home") form.innerHTML = drawHome();
      else if (state.tab === "categories") form.innerHTML = state.category >= 0 && state.site.categories[state.category] ? drawCategory(state.category) : drawCategoriesList();
      else form.innerHTML = drawSections();
      form.scrollTop = scrollTop;
      syncPageSelect();
    }

    function markDirty() {
      var dirty = JSON.stringify(state.site) !== state.saved;
      root.querySelector("#se-dirty").hidden = !dirty;
    }

    /* ----- Sélecteur de photos ----- */

    function pickPhotos(path, multi, max) {
      var current = getPath(state.site, path);
      var chosen = multi ? (current || []).slice() : (current ? [current] : []);
      var dialog = document.createElement("div");
      dialog.className = "se-picker";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-label", L("Choisir des photos", "Choose photos", "Foto's kiezen"));
      function paint() {
        dialog.innerHTML = '<div class="se-picker-box"><header><h3>' + esc(multi ? L("Choisissez les photos", "Choose the photos", "Kies de foto's") : L("Choisissez une photo", "Choose a photo", "Kies een foto")) + "</h3>" +
          (multi ? '<span class="ge-tip">' + esc(L("Dans l'ordre de vos clics. ", "In the order you click. ", "In de volgorde van je klikken. ") + chosen.length + " / " + max) + "</span>" : "") +
          '<label class="ad-btn ad-btn-small se-picker-upload">' + esc(L("Ajouter des photos", "Add photos", "Foto's toevoegen")) + '<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden /></label></header>' +
          '<p class="ge-tip se-picker-progress" hidden></p>' +
          (data.photos.length ? '<ul class="se-picker-grid">' + data.photos.map(function (p) {
            var n = chosen.indexOf(p.id);
            return '<li><button type="button" data-photo="' + esc(p.id) + '" aria-pressed="' + (n >= 0) + '">' + thumb(p.id) + (n >= 0 ? '<span class="se-picker-n">' + (multi ? n + 1 : "✓") + "</span>" : "") + "</button></li>";
          }).join("") + "</ul>" : '<p class="se-empty">' + esc(L("Aucune photo dans le portfolio : ajoutez-en ci-dessus.", "No photos in the portfolio: add some above.", "Geen foto's in het portfolio: voeg er hierboven toe.")) + "</p>") +
          '<footer><button type="button" class="ad-btn ad-btn-ghost" data-picker="cancel">' + esc(L("Annuler", "Cancel", "Annuleren")) + "</button>" +
          '<button type="button" class="ad-btn ad-btn-primary" data-picker="ok">' + esc(L("Valider", "Confirm", "Bevestigen")) + "</button></footer></div>";
        dialog.querySelector('input[type="file"]').addEventListener("change", upload);
      }
      async function upload(e) {
        var files = Array.prototype.slice.call(e.target.files || []);
        var room = data.maxPhotos - data.photos.length;
        files = files.slice(0, Math.max(0, room));
        var progress = dialog.querySelector(".se-picker-progress");
        var failures = 0;
        for (var i = 0; i < files.length; i++) {
          progress.hidden = false;
          progress.textContent = L("Envoi de la photo " + (i + 1) + " sur " + files.length + "…", "Uploading photo " + (i + 1) + " of " + files.length + "…", "Foto " + (i + 1) + " van " + files.length + " uploaden…");
          var body = new FormData();
          body.append("file", files[i]);
          try {
            var res = await fetch("/local/portfolio/photos", { method: "POST", body: body });
            if (!res.ok) { failures++; continue; }
            var photo = await res.json();
            data.photos.push(photo);
            if (multi ? chosen.length < max : true) {
              if (multi) chosen.push(photo.id);
              else chosen = [photo.id];
            }
          } catch (err) {
            failures++;
          }
        }
        if (failures) options.toast(L(failures + " photo(s) refusée(s)", failures + " photo(s) refused", failures + " foto('s) geweigerd"), true);
        paint();
        options.onPhotosChanged && options.onPhotosChanged();
      }
      dialog.addEventListener("click", function (e) {
        var b = e.target.closest("[data-photo]");
        if (b) {
          var id = b.getAttribute("data-photo");
          var n = chosen.indexOf(id);
          if (!multi) chosen = n >= 0 ? [] : [id];
          else if (n >= 0) chosen.splice(n, 1);
          else if (chosen.length < max) chosen.push(id);
          paint();
          var again = dialog.querySelector('[data-photo="' + id + '"]');
          if (again) again.focus();
          return;
        }
        var action = e.target.closest("[data-picker]");
        if (action || e.target === dialog) {
          if (action && action.getAttribute("data-picker") === "ok") {
            setPath(state.site, path, multi ? chosen : chosen[0] || "");
            draw();
            push(scrollOf(path));
          }
          dialog.remove();
        }
      });
      root.appendChild(dialog);
      paint();
      var first = dialog.querySelector("[data-photo], [data-picker='ok']");
      if (first) first.focus();
    }

    function scrollOf(path) {
      if (/^hero\./.test(path)) return "hero";
      if (/^about\./.test(path)) return "about";
      if (/^works\./.test(path)) return "works";
      if (/^categories\./.test(path)) return state.page ? "" : "categories";
      return "";
    }

    /* ----- Évènements ----- */

    form.addEventListener("input", function (e) {
      var t = e.target;
      var path = t.getAttribute("data-k");
      if (!path) return;
      var v = t.type === "checkbox" ? t.checked : t.value;
      if (t.hasAttribute("data-slug")) {
        v = slugify(v.replace(/\s/g, "-")) || "";
        var cat = state.site.categories[state.category];
        if (cat) state.autoSlug[cat.id] = false;
      }
      setPath(state.site, path, v);
      // Nom de la catégorie : l'adresse suit tant qu'elle n'a pas été changée.
      var m = /^categories\.(\d+)\.title$/.exec(path);
      if (m) {
        var c = state.site.categories[Number(m[1])];
        if (state.autoSlug[c.id] !== false) {
          var wasPage = state.page === c.slug;
          c.slug = slugify(c.title);
          var slugInput = form.querySelector("[data-slug]");
          if (slugInput) slugInput.value = c.slug;
          if (wasPage) state.page = c.slug;
        }
      }
      if (/\.packages\.\d+\.(name|price)$/.test(path)) {
        var head = t.closest(".se-pack");
        if (head) {
          var pk = getPath(state.site, path.replace(/\.(name|price)$/, ""));
          head.querySelector(".se-pack-toggle strong").textContent = pk.name || L("Forfait", "Package", "Pakket");
          head.querySelector(".se-pack-toggle span").textContent = pk.price || "";
        }
      }
      if (/\.highlight$/.test(path)) t.closest(".se-pack") && t.closest(".se-pack").classList.toggle("is-hl", t.checked);
      if (path === "lang") return;
      push(t.getAttribute("data-scroll") || "");
    });
    form.addEventListener("change", function (e) {
      // Les catégories et l'ordre se redessinent quand un choix change.
      var path = e.target.getAttribute("data-k") || "";
      if (/^categories\.\d+\.(title|hidden)$/.test(path)) syncPageSelect();
      if (/^categories\.\d+\.slug$/.test(path)) {
        var c = state.site.categories[state.category];
        if (c) { state.page = c.slug; syncPageSelect(); push(); }
      }
    });
    form.addEventListener("focusin", function (e) {
      var scroll = e.target.getAttribute && e.target.getAttribute("data-scroll");
      if (scroll) push(scroll);
    });

    form.addEventListener("click", function (e) {
      var preset = e.target.closest("[data-preset]");
      if (preset) {
        var p = presets(L).filter(function (x) { return x.key === preset.getAttribute("data-preset"); })[0];
        state.site.theme = clone(p.theme);
        draw();
        push();
        return;
      }
      var segBtn = e.target.closest("[data-seg]");
      if (segBtn) {
        var segPath = segBtn.getAttribute("data-seg");
        setPath(state.site, segPath, segBtn.getAttribute("data-value"));
        draw();
        if (segPath === "lang") { markDirty(); loadFrame(); }
        else push(segPath === "hero.layout" ? "hero" : "");
        return;
      }
      var pick = e.target.closest("[data-pick]");
      if (pick) {
        pickPhotos(pick.getAttribute("data-pick"), pick.hasAttribute("data-multi"), Number(pick.getAttribute("data-multi")) || 1);
        return;
      }
      var clear = e.target.closest("[data-clear]");
      if (clear) {
        setPath(state.site, clear.getAttribute("data-clear"), clear.hasAttribute("data-multi") ? [] : "");
        draw();
        push(scrollOf(clear.getAttribute("data-clear")));
        return;
      }
      var act = e.target.closest("[data-act]");
      if (!act) return;
      var a = act.getAttribute("data-act");
      var i = Number(act.getAttribute("data-i"));
      var j = Number(act.getAttribute("data-j"));
      var d = Number(act.getAttribute("data-d"));
      var cats = state.site.categories;
      if (a === "add-cat") {
        var t = templates(L).filter(function (x) { return x.key === act.getAttribute("data-template"); })[0];
        var cat = newCategory(t.make());
        var base = cat.slug || "categorie";
        var n = 2;
        while (cats.some(function (c) { return c.slug === cat.slug; }) || RESERVED.indexOf(cat.slug) >= 0) cat.slug = base + "-" + n++;
        state.autoSlug[cat.id] = cat.slug === slugify(cat.title);
        cats.push(cat);
        state.category = cats.length - 1;
        if (cat.packages[0]) state.openPacks[cat.packages[0].id] = true;
        draw();
        goPage(cat.slug);
        form.scrollTop = 0;
      } else if (a === "open-cat") {
        state.category = i;
        draw();
        form.scrollTop = 0;
        goPage(cats[i].slug);
      } else if (a === "back-cats") {
        state.category = -1;
        draw();
        goPage("", "categories");
      } else if (a === "del-cat") {
        if (!window.confirm(L("Supprimer la catégorie « " + (cats[i].title || "") + " » et ses forfaits ?", "Delete the “" + (cats[i].title || "") + "” category and its packages?", "De categorie “" + (cats[i].title || "") + "” en haar pakketten verwijderen?"))) return;
        cats.splice(i, 1);
        state.category = -1;
        draw();
        goPage("", "categories");
      } else if (a === "move-cat") {
        if (move(cats, i, d)) { draw(); push("categories"); }
      } else if (a === "add-pack") {
        var np = pack("", "", []);
        cats[i].packages.push(np);
        state.openPacks[np.id] = true;
        draw();
        push();
      } else if (a === "del-pack") {
        cats[i].packages.splice(j, 1);
        draw();
        push();
      } else if (a === "move-pack") {
        if (move(cats[i].packages, j, d)) { draw(); push(); }
      } else if (a === "toggle-pack") {
        var id = act.getAttribute("data-id");
        state.openPacks[id] = !state.openPacks[id];
        draw();
      } else if (a === "add-item") {
        getPath(state.site, act.getAttribute("data-path")).items.push({ text: "", included: true });
        draw();
        var inputs = form.querySelectorAll('[data-k^="' + act.getAttribute("data-path") + '.items."][data-k$=".text"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
      } else if (a === "del-item") {
        getPath(state.site, act.getAttribute("data-path")).items.splice(Number(act.getAttribute("data-k2")), 1);
        draw();
        push();
      } else if (a === "toggle-item") {
        var item = getPath(state.site, act.getAttribute("data-path"));
        item.included = !item.included;
        draw();
        push();
      } else if (a === "add-opt") {
        cats[i].options.push({ label: "", price: "" });
        draw();
        var opts = form.querySelectorAll('[data-k^="categories.' + i + '.options."][data-k$=".label"]');
        if (opts.length) opts[opts.length - 1].focus();
      } else if (a === "del-opt") {
        cats[i].options.splice(j, 1);
        draw();
        push();
      } else if (a === "add-review") {
        state.site.testimonials.items.push({ quote: "", name: "", detail: "" });
        draw();
        var reviews = form.querySelectorAll('[data-k$=".quote"]');
        if (reviews.length) reviews[reviews.length - 1].focus();
      } else if (a === "del-review") {
        state.site.testimonials.items.splice(i, 1);
        draw();
        push("testimonials");
      } else if (a === "move-section") {
        if (move(state.site.order, i, d)) { draw(); push(state.site.order[i + d]); }
      }
    });

    root.querySelectorAll("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.tab = b.getAttribute("data-tab");
        if (state.tab !== "categories") state.category = -1;
        draw();
        form.scrollTop = 0;
        if (state.tab === "categories" && state.category < 0) goPage("", "categories");
        else if (state.tab !== "categories") goPage("", state.tab === "home" ? "hero" : "");
      });
    });
    root.querySelector("#se-page").addEventListener("change", function (e) {
      state.page = e.target.value;
      if (state.page) {
        var idx = -1;
        state.site.categories.forEach(function (c, k) { if (c.slug === state.page) idx = k; });
        if (idx >= 0) { state.tab = "categories"; state.category = idx; draw(); }
      }
      push();
    });
    root.querySelectorAll("[data-device]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.device = b.getAttribute("data-device");
        root.querySelectorAll("[data-device]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        fitFrame();
      });
    });
    root.querySelector("#se-show-preview").addEventListener("click", function () {
      var on = !root.classList.contains("se-previewing");
      root.classList.toggle("se-previewing", on);
      root.querySelector("#se-show-preview").textContent = on ? L("Réglages", "Settings", "Instellingen") : L("Aperçu", "Preview", "Voorbeeld");
      fitFrame();
    });

    /* ----- Enregistrer, fermer ----- */

    function problem() {
      var seen = {};
      var cats = state.site.categories;
      if (cats.length > data.siteLimits.maxCategories) {
        return L("Trop de catégories pour votre formule (" + data.siteLimits.maxCategories + " au plus).", "Too many categories for your plan (" + data.siteLimits.maxCategories + " at most).", "Te veel categorieën voor je formule (maximaal " + data.siteLimits.maxCategories + ").");
      }
      for (var k = 0; k < cats.length; k++) {
        var c = cats[k];
        if (!c.title.trim()) return L("Donnez un nom à chaque catégorie.", "Give each category a name.", "Geef elke categorie een naam.");
        if (!c.slug) return L("Adresse de page manquante pour « " + c.title + " ».", "Page address missing for “" + c.title + "”.", "Paginaadres ontbreekt voor “" + c.title + "”.");
        if (RESERVED.indexOf(c.slug) >= 0) return L("L'adresse « " + c.slug + " » est réservée : choisissez-en une autre.", "The address “" + c.slug + "” is reserved: choose another one.", "Het adres “" + c.slug + "” is gereserveerd: kies een ander.");
        if (seen[c.slug]) return L("Deux catégories ont la même adresse « " + c.slug + " ».", "Two categories have the same address “" + c.slug + "”.", "Twee categorieën hebben hetzelfde adres “" + c.slug + "”.");
        seen[c.slug] = true;
      }
      return "";
    }

    var saving = false;
    root.querySelector("#se-save").addEventListener("click", async function () {
      if (saving) return;
      var error = root.querySelector("#se-error");
      var issue = problem();
      if (issue) { error.textContent = issue; error.hidden = false; return; }
      error.hidden = true;
      saving = true;
      var btn = root.querySelector("#se-save");
      btn.disabled = true;
      try {
        var saved = await api("PUT", "/portfolio/site", { site: state.site });
        Object.assign(data, saved);
        state.site = clone(saved.site);
        state.saved = JSON.stringify(saved.site);
        markDirty();
        draw();
        push();
        options.toast(L("Site enregistré", "Website saved", "Website opgeslagen") + (saved.published ? "" : L(" — publiez le portfolio pour le mettre en ligne", " — publish the portfolio to put it online", " — publiceer het portfolio om het online te zetten")));
        if (options.onSaved) options.onSaved(saved);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        saving = false;
        btn.disabled = false;
      }
    });

    function close() {
      if (JSON.stringify(state.site) !== state.saved &&
          !window.confirm(L("Fermer sans enregistrer les modifications ?", "Close without saving your changes?", "Sluiten zonder je wijzigingen op te slaan?"))) return;
      window.removeEventListener("message", onMessage);
      window.removeEventListener("resize", fitFrame);
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      document.body.classList.remove("ge-open");
      if (options.onClose) options.onClose();
    }
    function onKey(e) {
      if (e.key !== "Escape") return;
      var picker = root.querySelector(".se-picker");
      if (picker) { picker.remove(); e.stopPropagation(); return; }
      e.stopPropagation();
      close();
    }
    document.addEventListener("keydown", onKey, true);
    root.querySelector("#se-close").addEventListener("click", close);

    draw();
    fitFrame();
    loadFrame();
    return { close: close, state: state };
  }

  window.HolypixxSiteEditor = { open: open, slugify: slugify };
})();
