// Page privée d'un bon cadeau : lit le bon au Worker d'après son code (dans
// l'adresse « ?c=… » du QR code, ou saisi à la main) et le met en page :
// pour qui, de la part de qui, le petit mot, la séance offerte, comment en
// profiter, le QR code et le PDF à imprimer.
(function () {
  "use strict";

  var CONFIG = window.GIFT_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");

  function $(id) { return document.getElementById(id); }

  // Langue : celle de la page d'achat du bon (donnée par le Worker), sinon
  // celle du lien (?lang=…), sinon le français.
  var I = window.HolypixxLang;
  var LANG = I.browser();
  var T = I.t(LANG);
  var translated = false;
  function setLang(lang) {
    if (translated) return;
    translated = true;
    LANG = I.norm(lang || I.browser());
    T = I.t(LANG);
    I.apply(LANG, DICT);
  }
  var DICT = {
    "Votre bon cadeau": ["Your gift card", "Je cadeaubon"],
    "Bon cadeau": ["Gift card", "Cadeaubon"],
    "Ouverture de votre bon cadeau…": ["Opening your gift card…", "Je cadeaubon wordt geopend…"],
    "Découvrez ce qui vous est offert": ["Discover your gift", "Ontdek wat je krijgt"],
    "Entrez le code imprimé sur votre bon, sous le QR code.": ["Enter the code printed on your card, under the QR code.", "Vul de code in die op je bon staat, onder de QR-code."],
    "Code du bon cadeau": ["Gift card code", "Code van de cadeaubon"],
    "Ouvrir mon bon": ["Open my gift card", "Mijn bon openen"],
    "Un cadeau pour": ["A gift for", "Een cadeau voor"],
    "Ce qui vous est offert": ["Your gift", "Wat je krijgt"],
    "Compris": ["Included", "Inbegrepen"],
    "Comment en profiter": ["How to use it", "Hoe gebruik je hem"],
    "Réserver ma séance": ["Book my session", "Mijn shoot boeken"],
    "Télécharger le bon (PDF)": ["Download the gift card (PDF)", "Bon downloaden (pdf)"],
    "Imprimer": ["Print", "Afdrukken"],
    "QR code du bon cadeau": ["Gift card QR code", "QR-code van de cadeaubon"],
    "Code": ["Code", "Code"],
    "Bon cadeau propulsé par": ["Gift card powered by", "Cadeaubon mogelijk gemaakt door"],
  };

  function normalize(code) {
    return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  }

  function euros(cents) { return I.money(cents, LANG); }

  function longDate(ts) { return I.day(ts, LANG); }

  function duration(minutes) {
    var h = Math.floor(minutes / 60);
    var m = minutes % 60;
    if (!h) return m + " min";
    return m ? h + " h " + String(m).padStart(2, "0") : h + " h";
  }

  function show(id) {
    ["gc-loading", "gc-enter", "gc-card"].forEach(function (key) { $(key).hidden = key !== id; });
  }

  function showError(text) {
    setLang("");
    show("gc-enter");
    $("gc-error").textContent = text;
    $("gc-error").hidden = !text;
  }

  var STATUS = {
    valid: function (v) { return T("Valable jusqu'au ", "Valid until ", "Geldig tot ") + longDate(v.validUntil); },
    redeemed: function (v) { return v.redeemedAt ? T("Utilisé le ", "Used on ", "Gebruikt op ") + longDate(v.redeemedAt) : T("Déjà utilisé", "Already used", "Al gebruikt"); },
    expired: function (v) { return T("Périmé depuis le ", "Expired on ", "Verlopen sinds ") + longDate(v.validUntil); },
    cancelled: function () { return T("Ce bon a été annulé", "This gift card has been cancelled", "Deze bon werd geannuleerd"); },
  };

  function fact(list, label, value) {
    var row = document.createElement("div");
    var dt = document.createElement("dt");
    var dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    row.appendChild(dt);
    row.appendChild(dd);
    list.appendChild(row);
  }

  function render(v, code) {
    setLang(v.lang);
    document.title = T("Bon cadeau pour ", "Gift card for ", "Cadeaubon voor ") + v.toName + " — " + v.studioName;
    $("gc-studio").textContent = v.studioName;
    $("gc-status").textContent = (STATUS[v.status] || STATUS.valid)(v);
    $("gc-status").setAttribute("data-status", v.status);
    $("gc-to").textContent = v.toName;
    $("gc-from").innerHTML = "";
    if (v.fromName) {
      $("gc-from").appendChild(document.createTextNode(T("De la part de ", "From ", "Van ")));
      var who = document.createElement("strong");
      who.textContent = v.fromName;
      $("gc-from").appendChild(who);
    }
    $("gc-message").textContent = v.message || "";
    $("gc-message").hidden = !v.message;

    // Mise en page du studio : le bon tel qu'il est imprimé (SVG préparé
    // par le serveur, textes échappés). Le petit mot y figure déjà.
    var design = $("gc-design");
    design.innerHTML = v.design ? v.design.svg : "";
    design.className = "gc-design" + (v.design ? " gc-design-" + v.design.orientation : "");
    design.hidden = !v.design;
    if (v.design) {
      var svg = design.querySelector("svg");
      if (svg) svg.setAttribute("aria-label", T("Bon cadeau pour ", "Gift card for ", "Cadeaubon voor ") + v.toName);
      $("gc-message").hidden = true;
    }

    if (v.hasImage) {
      $("gc-image").src = API + "/api/gift/" + encodeURIComponent(code) + "/image";
      $("gc-image").alt = v.offerTitle;
      $("gc-image").addEventListener("error", function () { $("gc-figure").hidden = true; });
      $("gc-figure").hidden = false;
    }

    $("gc-gift-title").textContent = v.offerTitle || T("Une séance photo, au choix", "A photo session of your choice", "Een fotoshoot naar keuze");
    $("gc-description").textContent = v.description || "";
    $("gc-description").hidden = !v.description;
    var facts = $("gc-facts");
    facts.innerHTML = "";
    if (v.durationMin) fact(facts, T("Durée", "Duration", "Duur"), duration(v.durationMin));
    if (v.tierPhotos) fact(facts, T("Photos", "Photos", "Foto's"), v.tierPhotos + (v.tierLabel ? " · " + v.tierLabel : ""));
    else if (v.tierLabel) fact(facts, T("Forfait", "Package", "Pakket"), v.tierLabel);
    // Valeur masquée par l'acheteur ou le studio : pas affichée.
    if (v.amountCents != null) fact(facts, T("Valeur", "Value", "Waarde"), euros(v.amountCents));
    fact(facts, T("Valable jusqu'au", "Valid until", "Geldig tot"), longDate(v.validUntil));
    var included = String(v.included || "").split(/\n+/).map(function (l) { return l.replace(/^[-•*·\s]+/, "").trim(); }).filter(Boolean);
    $("gc-included-list").innerHTML = "";
    included.forEach(function (line) {
      var li = document.createElement("li");
      li.textContent = line;
      $("gc-included-list").appendChild(li);
    });
    $("gc-included").hidden = !included.length;

    // Séance déjà réservée avec ce bon ; sinon, réservation en ligne avec le
    // bon (appliqué d'office) quand le studio la propose ; sinon, contact.
    var s = v.studioName;
    $("gc-use-lede").textContent = v.booked
      ? T("Votre séance « " + v.booked.offerTitle + " » est réservée le " + longDate(v.booked.startsAt) + ". Pour la déplacer, contactez " + s + ".",
        "Your “" + v.booked.offerTitle + "” session is booked for " + longDate(v.booked.startsAt) + ". To move it, contact " + s + ".",
        "Je shoot ‘" + v.booked.offerTitle + "’ is geboekt op " + longDate(v.booked.startsAt) + ". Wil je hem verplaatsen, neem dan contact op met " + s + ".")
      : v.status !== "valid"
        ? T("Une question sur ce bon ? Contactez " + s + ".", "A question about this gift card? Contact " + s + ".", "Een vraag over deze bon? Neem contact op met " + s + ".")
        : v.bookWithCardUrl
          ? T("Choisissez votre date en ligne : votre bon est pris en compte automatiquement. Vous pouvez aussi contacter " + s + " en indiquant le code de votre bon.",
            "Choose your date online: your gift card is applied automatically. You can also contact " + s + " with your gift card code.",
            "Kies je datum online: je bon wordt automatisch toegepast. Je kunt ook contact opnemen met " + s + " met de code van je bon.")
          : T("Contactez " + s + " pour convenir de votre séance, en indiquant le code de votre bon.",
            "Contact " + s + " to arrange your session, with your gift card code.",
            "Neem contact op met " + s + " om je shoot af te spreken, met de code van je bon.");
    var contact = $("gc-contact");
    contact.innerHTML = "";
    if (v.studioEmail) {
      var mail = document.createElement("a");
      mail.href = "mailto:" + v.studioEmail + "?subject=" + encodeURIComponent(T("Mon bon cadeau ", "My gift card ", "Mijn cadeaubon ") + v.code);
      mail.textContent = v.studioEmail;
      contact.appendChild(document.createElement("li")).appendChild(mail);
    }
    if (v.studioPhone) {
      var tel = document.createElement("a");
      tel.href = "tel:" + v.studioPhone.replace(/\s+/g, "");
      tel.textContent = v.studioPhone;
      contact.appendChild(document.createElement("li")).appendChild(tel);
    }
    var bookUrl = v.bookWithCardUrl || (v.siteUrl ? v.siteUrl + "#reserver" : "");
    $("gc-book").hidden = !(bookUrl && v.status === "valid" && !v.booked);
    // La réservation s'ouvre dans la même langue.
    if (bookUrl) $("gc-book").href = LANG === "fr" ? bookUrl : bookUrl.replace(/(#|$)/, (bookUrl.indexOf("?") >= 0 ? "&" : "?") + "lang=" + LANG + "$1");
    $("gc-pdf").href = API + "/api/gift/" + encodeURIComponent(code) + "/pdf";

    var qr = $("gc-qr");
    qr.setAttribute("viewBox", "0 0 " + v.qr.size + " " + v.qr.size);
    qr.innerHTML = '<path fill="#1f1915" d="' + v.qr.path + '"/>';
    $("gc-code-text").textContent = v.code;
    $("gc-terms").textContent = v.terms || "";
    $("gc-terms").hidden = !v.terms;
    show("gc-card");
  }

  function load(code) {
    show("gc-loading");
    // Aperçu du photographe, lien de l'acheteur : pas comptés comme une
    // ouverture par la personne qui a reçu le bon.
    var params = new URLSearchParams(location.search);
    var query = params.get("apercu") === "1" ? "?apercu=1" : params.get("de") === "acheteur" ? "?de=acheteur" : "";
    fetch(API + "/api/gift/" + encodeURIComponent(code) + query, { cache: "no-store" })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) { return { ok: res.ok, body: body }; });
      })
      .then(function (r) {
        if (!r.ok || !r.body.voucher) {
          setLang("");
          return showError(LANG === "fr" && r.body.error ? r.body.error : T("Ce bon cadeau est introuvable.", "This gift card could not be found.", "Deze cadeaubon werd niet gevonden."));
        }
        render(r.body.voucher, code);
      })
      .catch(function () { setLang(""); showError(T("Connexion impossible. Vérifiez votre réseau et réessayez.", "Can't connect. Check your network and try again.", "Geen verbinding. Controleer je netwerk en probeer opnieuw.")); });
  }

  $("gc-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var code = normalize($("gc-code").value);
    if (code.length !== 8) return showError(T("Le code compte 8 caractères, par exemple ABCD-2345.", "The code has 8 characters, for example ABCD-2345.", "De code telt 8 tekens, bijvoorbeeld ABCD-2345."));
    $("gc-error").hidden = true;
    // Code tapé à la main : garder l'éventuel aperçu (?apercu=1).
    var keep = new URLSearchParams(location.search).get("apercu") === "1" ? "&apercu=1" : "";
    history.replaceState(null, "", location.pathname + "?c=" + code + keep);
    load(code);
  });
  $("gc-print").addEventListener("click", function () { window.print(); });

  var initial = normalize(new URLSearchParams(location.search).get("c"));
  if (initial) load(initial);
  else { setLang(""); show("gc-enter"); }
})();
