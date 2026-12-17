// Stand photo : la famille scanne le QR de son ticket (?t=CODE), laisse son
// e-mail (et, si elle veut, son nom), puis retrouve ses photos dans sa
// galerie privée. Sans code : un champ pour le taper. En français, anglais
// ou néerlandais (?lang=…, sinon la langue choisie par le studio).
(function () {
  "use strict";

  var CONFIG = window.STAND_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var code = String(params.get("t") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  var I = window.HolypixxLang;
  var asked = params.get("lang");
  var LANG = asked ? I.norm(asked) : "fr";
  var T = I.t(LANG);
  var root = document.getElementById("st-root");
  var data = null;
  var editing = false;
  var notice = null;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function setLang(lang) {
    LANG = I.norm(lang);
    T = I.t(LANG);
    document.documentElement.lang = LANG;
    document.title = T("Vos photos", "Your photos", "Je foto's");
  }

  function langsHtml() {
    return '<div class="st-langs" role="group" aria-label="Langue / Language / Taal">' + ["fr", "en", "nl"].map(function (l) {
      return '<button type="button" data-lang="' + l + '" aria-pressed="' + (l === LANG ? "true" : "false") + '">' + l.toUpperCase() + "</button>";
    }).join("") + "</div>";
  }

  function formatCode(c) {
    return c.length === 8 ? c.slice(0, 4) + "-" + c.slice(4) : c;
  }

  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function codeForm(message) {
    root.innerHTML = langsHtml() +
      '<section class="st-card">' +
      "<h1>" + T("Vos photos du stand", "Your photos from the stand", "Je foto's van de stand") + "</h1>" +
      '<p class="st-lead">' + T("Tapez le code imprimé sur votre ticket (8 caractères).", "Type the code printed on your ticket (8 characters).", "Typ de code die op je ticket staat (8 tekens).") + "</p>" +
      (message ? '<p class="st-banner st-banner-alert" role="alert">' + esc(message) + "</p>" : "") +
      '<form class="st-form" id="st-code" novalidate>' +
      '<label class="st-field"><span>' + T("Code du ticket", "Ticket code", "Ticketcode") + '</span><input name="code" autocomplete="off" autocapitalize="characters" maxlength="12" placeholder="ABCD-EFGH" value="' + esc(code ? formatCode(code) : "") + '" required /></label>' +
      '<button type="submit" class="st-btn">' + T("Continuer", "Continue", "Verder") + "</button></form></section>";
    wireLangs();
    document.getElementById("st-code").addEventListener("submit", function (e) {
      e.preventDefault();
      var typed = e.target.elements.code.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (typed.length !== 8) {
        codeForm(T("Le code compte 8 caractères : vérifiez votre ticket.", "The code has 8 characters: check your ticket.", "De code heeft 8 tekens: controleer je ticket."));
        return;
      }
      code = typed;
      history.replaceState(null, "", location.pathname + "?t=" + code + (asked ? "&lang=" + LANG : ""));
      load();
    });
  }

  function factsHtml(d) {
    var facts = [];
    if (d.printOnSite) facts.push(T("Vous repartez avec votre photo imprimée.", "You leave with your printed photo.", "Je gaat naar huis met je afgedrukte foto."));
    if (d.includedPhotos > 0) {
      facts.push(T(d.includedPhotos + " photo" + (d.includedPhotos > 1 ? "s" : "") + " numérique" + (d.includedPhotos > 1 ? "s" : "") + " comprise" + (d.includedPhotos > 1 ? "s" : "") + ", à choisir dans votre galerie.",
        d.includedPhotos + " digital photo" + (d.includedPhotos > 1 ? "s" : "") + " included, to choose in your gallery.",
        d.includedPhotos + " digitale foto" + (d.includedPhotos > 1 ? "'s" : "") + " inbegrepen, te kiezen in je galerij."));
    }
    if (d.extraPhotoPriceCents > 0) {
      facts.push(T("Photos supplémentaires : " + I.money(d.extraPhotoPriceCents, LANG) + " l'une, réglées en ligne.",
        "Extra photos: " + I.money(d.extraPhotoPriceCents, LANG) + " each, paid online.",
        "Extra foto's: " + I.money(d.extraPhotoPriceCents, LANG) + " per stuk, online betaald."));
    }
    facts.push(T("Votre galerie est privée : vous seuls la voyez.", "Your gallery is private: only you can see it.", "Je galerij is privé: alleen jij ziet ze."));
    return '<ul class="st-facts">' + facts.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>";
  }

  function headHtml(d) {
    var when = [d.eventDate ? I.day(Date.parse(d.eventDate + "T12:00:00Z") / 1000, LANG) : "", d.place].filter(Boolean).join(" · ");
    return '<p class="st-studio">' + esc(d.studioName) + "</p>" +
      '<div class="st-ticket"><span class="st-event">' + esc(d.standTitle) + (when ? " · " + esc(when) : "") + "</span>" +
      '<span class="st-no">' + T("N° ", "No. ", "Nr. ") + String(d.number).padStart(3, "0") + "</span></div>";
  }

  function render() {
    var d = data;
    var html = langsHtml() + '<section class="st-card">' + headHtml(d);
    if (!d.registered || editing) {
      html +=
        "<h1>" + T("Recevez vos photos", "Get your photos", "Ontvang je foto's") + "</h1>" +
        '<p class="st-lead">' + (d.printOnSite
          ? T("Toutes les autres photos de votre passage vous attendent dans une galerie privée. Laissez votre e-mail : on vous l'envoie dès qu'elles sont prêtes.",
            "All the other photos from your visit are waiting for you in a private gallery. Leave your email: we'll send it as soon as they are ready.",
            "Alle andere foto's van je bezoek wachten op je in een privégalerij. Laat je e-mailadres achter: we sturen ze zodra ze klaar zijn.")
          : T("Vos photos vous attendent dans une galerie privée. Laissez votre e-mail : on vous l'envoie dès qu'elles sont prêtes.",
            "Your photos are waiting for you in a private gallery. Leave your email: we'll send it as soon as they are ready.",
            "Je foto's wachten op je in een privégalerij. Laat je e-mailadres achter: we sturen ze zodra ze klaar zijn.")) + "</p>" +
        factsHtml(d) +
        (notice ? '<p class="st-banner st-banner-' + notice[0] + '" role="alert">' + esc(notice[1]) + "</p>" : "") +
        '<form class="st-form" id="st-form" novalidate>' +
        '<label class="st-field"><span>' + T("Votre e-mail", "Your email", "Je e-mailadres") + '</span><input type="email" name="email" autocomplete="email" inputmode="email" maxlength="200" required /></label>' +
        '<label class="st-field"><span>' + T("Votre nom", "Your name", "Je naam") + " <em>" + T("(facultatif)", "(optional)", "(optioneel)") + '</em></span><input name="name" autocomplete="name" maxlength="120" value="' + esc(d.clientName || "") + '" /></label>' +
        '<label class="st-check"><input type="checkbox" name="marketing" /> <span>' + T("Recevoir les nouvelles et les offres de " + esc(d.studioName || "studio") + " (séances, mini-séances…). Désinscription en un clic.",
          "Receive news and offers from " + esc(d.studioName || "the studio") + " (sessions, mini-sessions…). Unsubscribe in one click.",
          "Nieuws en aanbiedingen van " + esc(d.studioName || "de studio") + " ontvangen (shoots, minishoots…). Uitschrijven met één klik.") + "</span></label>" +
        '<button type="submit" class="st-btn">' + T("Recevoir mes photos", "Get my photos", "Mijn foto's ontvangen") + "</button>" +
        '<p class="st-small">' + T("Votre e-mail sert à vous envoyer vos photos. Aucun compte à créer.", "Your email is used to send you your photos. No account needed.", "Je e-mailadres dient om je foto's te sturen. Geen account nodig.") + "</p>" +
        "</form>";
    } else if (d.ready && d.galleryUrl) {
      html +=
        '<span class="st-done">' + CHECK + "</span>" +
        "<h1>" + T("Vos photos sont prêtes", "Your photos are ready", "Je foto's zijn klaar") + "</h1>" +
        '<p class="st-lead">' + T("Choisissez vos préférées dans votre galerie privée. Le lien vous a aussi été envoyé par e-mail.",
          "Choose your favourites in your private gallery. The link has also been sent to you by email.",
          "Kies je favorieten in je privégalerij. De link is je ook per e-mail gestuurd.") + "</p>" +
        factsHtml(d) +
        '<p style="margin-top:1.4rem"><a class="st-btn" id="st-open" href="' + esc(d.galleryUrl) + '">' + T("Voir mes photos", "See my photos", "Mijn foto's bekijken") + "</a></p>";
    } else {
      html +=
        '<span class="st-done">' + CHECK + "</span>" +
        "<h1>" + T("C'est noté, merci !", "All set, thank you!", "Genoteerd, bedankt!") + "</h1>" +
        '<p class="st-lead">' + T("Vous recevrez un e-mail dès que vos photos seront prêtes, en général dans les jours qui suivent. Gardez votre ticket : son code ouvre votre galerie.",
          "You'll receive an email as soon as your photos are ready, usually within a few days. Keep your ticket: its code opens your gallery.",
          "Je krijgt een e-mail zodra je foto's klaar zijn, meestal binnen enkele dagen. Bewaar je ticket: de code opent je galerij.") + "</p>" +
        factsHtml(d) +
        '<button type="button" class="st-link" id="st-edit">' + T("Changer d'adresse e-mail", "Change email address", "E-mailadres wijzigen") + "</button>";
    }
    html += "</section>" +
      '<p class="st-foot">' + T("Code du ticket : ", "Ticket code: ", "Ticketcode: ") + '<span data-no-i18n>' + esc(formatCode(code)) + "</span> · Holypixx</p>";
    root.innerHTML = html;
    wireLangs();
    var edit = document.getElementById("st-edit");
    if (edit) edit.addEventListener("click", function () { editing = true; notice = null; render(); });
    var form = document.getElementById("st-form");
    if (form) form.addEventListener("submit", submit);
  }

  function wireLangs() {
    root.querySelectorAll("[data-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        asked = btn.getAttribute("data-lang");
        setLang(asked);
        if (data) render(); else codeForm();
      });
    });
  }

  function submit(e) {
    e.preventDefault();
    var f = e.target.elements;
    var email = f.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      notice = ["alert", T("Vérifiez votre adresse e-mail.", "Check your email address.", "Controleer je e-mailadres.")];
      var keep = { email: email, name: f.name.value, marketing: f.marketing.checked };
      render();
      var again = document.getElementById("st-form").elements;
      again.email.value = keep.email; again.name.value = keep.name; again.marketing.checked = keep.marketing;
      again.email.focus();
      return;
    }
    var button = e.target.querySelector("button[type=submit]");
    button.disabled = true;
    fetch(API + "/api/stand/" + encodeURIComponent(code) + "/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: email, name: f.name.value.trim(), marketing: f.marketing.checked, lang: LANG }),
    })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error("refusé");
        data = res.body;
        editing = false;
        notice = null;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch(function () {
        button.disabled = false;
        notice = ["alert", T("L'envoi n'a pas abouti. Vérifiez votre connexion et réessayez.", "This didn't go through. Check your connection and try again.", "Dat is niet gelukt. Controleer je verbinding en probeer opnieuw.")];
        render();
      });
  }

  function load() {
    root.innerHTML = '<p class="st-state" role="status">' + T("Chargement…", "Loading…", "Laden…") + "</p>";
    fetch(API + "/api/stand/" + encodeURIComponent(code))
      .then(function (r) {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (d) {
        if (!d) {
          codeForm(T("Ce code ne correspond à aucun ticket : vérifiez-le.", "This code doesn't match any ticket: check it.", "Deze code hoort bij geen enkel ticket: controleer hem."));
          return;
        }
        data = d;
        if (!asked) setLang(d.language || "fr");
        render();
      })
      .catch(function () {
        root.innerHTML = langsHtml() + '<section class="st-card"><h1>' + T("Page indisponible", "Page unavailable", "Pagina niet beschikbaar") + '</h1><p class="st-lead">' +
          T("La page n'a pas pu être chargée. Vérifiez votre connexion et réessayez.", "The page could not be loaded. Check your connection and try again.", "De pagina kon niet geladen worden. Controleer je verbinding en probeer opnieuw.") + "</p></section>";
        wireLangs();
      });
  }

  setLang(LANG);
  if (code.length === 8) load(); else codeForm();
})();
