// Réservation en ligne : le parcours commun au mini-site (portfolio.js) et à
// la page de réservation seule (reserver.html, reserver.js) — formules,
// créneaux, tarifs, coordonnées, acompte par Stripe, créneau privé ouvert par
// son lien (?creneau=…). Les deux pages portent les mêmes éléments
// (#reserver, #pf-bk-…).
//
//   var flow = HolypixxBooking.create({ api, handle, page, basePath, studioName, onAvailable });
//   flow.load();          // ou flow.handleReturn() au retour de Stripe
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }

  // Texte fixe des pages de réservation (mini-site et page seule) en anglais
  // et en néerlandais ; le texte du photographe n'y figure pas.
  var DICT = {
    "Réserver une séance": ["Book a session", "Een shoot boeken"],
    "Réserver": ["Book", "Boeken"],
    "1. Choisissez votre séance": ["1. Choose your session", "1. Kies je shoot"],
    "2. Choisissez votre date et votre heure": ["2. Choose your date and time", "2. Kies je datum en uur"],
    "3. Combien de photos ?": ["3. How many photos?", "3. Hoeveel foto's?"],
    "3. Vos coordonnées": ["3. Your details", "3. Je gegevens"],
    "Choisissez votre formule": ["Choose your package", "Kies je pakket"],
    "Conseil vestimentaire": ["What to wear", "Kledingtip"],
    "Nom": ["Name", "Naam"],
    "E-mail": ["Email", "E-mail"],
    "Téléphone": ["Phone", "Telefoon"],
    "(facultatif)": ["(optional)", "(optioneel)"],
    "Un mot pour le photographe": ["A word for the photographer", "Een woordje voor de fotograaf"],
    "Prénoms et âges des enfants, envies, questions…": ["Children's names and ages, wishes, questions…", "Namen en leeftijden van de kinderen, wensen, vragen…"],
    "J'accepte de recevoir les offres et nouvelles de": ["I'd like to receive offers and news from", "Ik ontvang graag aanbiedingen en nieuws van"],
    "ce studio": ["this studio", "deze studio"],
    "(désinscription en un clic).": ["(unsubscribe in one click).", "(uitschrijven met één klik)."],
    "Vos coordonnées sont transmises uniquement à": ["Your details are only shared with", "Je gegevens worden alleen gedeeld met"],
    "pour organiser la séance.": ["to organise the session.", "om de shoot te regelen."],
    "Ou passez directement à l'agenda : il montre toutes les séances, jour par jour.": ["Or go straight to the calendar: it shows every session, day by day.", "Of ga meteen naar de agenda: die toont alle shoots, dag per dag."],
    "Site web": ["Website", "Website"],
    "Chargement des disponibilités…": ["Loading availability…", "Beschikbaarheid laden…"],
    "Aucun créneau n'est ouvert pour le moment. Revenez bientôt, ou contactez directement le studio.": ["No slots are open at the moment. Come back soon, or contact the studio directly.", "Er zijn op dit moment geen tijdsloten open. Kom binnenkort terug, of neem rechtstreeks contact op met de studio."],
    "Cette page de réservation n'est pas disponible": ["This booking page is not available", "Deze boekingspagina is niet beschikbaar"],
    "Le studio ne prend pas de réservation en ligne pour le moment. Vérifiez l'adresse reçue, ou contactez-le directement.": ["The studio isn't taking online bookings at the moment. Check the address you received, or contact the studio directly.", "De studio neemt op dit moment geen online boekingen aan. Controleer het adres dat je kreeg, of neem rechtstreeks contact op."],
    "Le studio": ["The studio", "De studio"],
    "Retour au site": ["Back to the website", "Terug naar de website"],
    "Réservation en ligne avec": ["Online booking with", "Online boeken met"],
  };

  function create(options) {
    var API = options.api;
    var handle = options.handle;
    var pageMode = Boolean(options.page);


    var BOOKING_ZONE = "Europe/Brussels";
    // Langue demandée par le lien (?lang=…, sinon le français) : le parcours,
    // et les e-mails de sa réservation.
    var I = window.HolypixxLang;
    var LANG = I ? I.norm(options.lang || I.browser()) : "fr";
    var T = I ? I.t(LANG) : function (fr) { return fr; };
    var LOCALE = I ? I.locale(LANG) : "fr-BE";
    // Page de réservation seule : toute la page ; mini-site : la section.
    if (I && LANG !== "fr") I.apply(LANG, DICT, pageMode ? document.body : $("reserver"));
    // Créneau privé : lien secret envoyé par le photographe (?creneau=…), qui
    // n'affiche que ce créneau et pré-remplit les coordonnées du client.
    // Bon cadeau : lien « Réserver ma séance » de la page du bon (?cadeau=… ;
    // ?bon= est le retour d'un achat de bon, voir portfolio.js).
    var startParams = new URLSearchParams(location.search);
    var booking = {
      offers: [], offer: null, slot: null, tier: 0, filter: "", date: "", month: "",
      privateToken: startParams.get("creneau") || "", private: null,
      giftCode: startParams.get("cadeau") || "", gift: null,
    };

    function euros(cents) {
      var n = (cents / 100).toLocaleString(LOCALE, { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
      return LANG === "en" ? "€" + n : LANG === "nl" ? "€ " + n : n + " €";
    }
    function duration(minutes) {
      if (minutes < 60) return minutes + " min";
      var m = minutes % 60;
      return Math.floor(minutes / 60) + " h" + (m ? " " + String(m).padStart(2, "0") : "");
    }
    function slotDay(ts) {
      return new Date(ts * 1000).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long", timeZone: BOOKING_ZONE });
    }
    function slotTime(ts) {
      var time = new Date(ts * 1000).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: BOOKING_ZONE });
      return LANG === "fr" ? time.replace(":", " h ") : time;
    }
    // ?page=1 : appel depuis la page de réservation seule (le Worker vérifie
    // que cette porte d'entrée est ouverte).
    function bookingApi(path) {
      var url = API + "/api/booking/" + encodeURIComponent(handle) + path;
      return pageMode ? url + (url.indexOf("?") === -1 ? "?" : "&") + "page=1" : url;
    }
    function el(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function pressOnly(container, selector, active) {
      container.querySelectorAll(selector).forEach(function (n) { n.setAttribute("aria-pressed", String(n === active)); });
    }

    /* ---------- Agenda : un mois, les jours où une séance est libre ---------- */

    // « 2026-11-30 » à l'heure de Bruxelles.
    function dayKey(ts) {
      return new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: BOOKING_ZONE });
    }
    function keyLabel(key) {
      var p = key.split("-").map(Number);
      return new Date(Date.UTC(p[0], p[1] - 1, p[2], 12)).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    }
    function monthOf(key) { return key.slice(0, 7); }
    function shiftMonth(month, delta) {
      var p = month.split("-").map(Number);
      var d = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
      return d.toISOString().slice(0, 7);
    }

    // Créneaux visibles (formule choisie, ou toutes), groupés par jour.
    function slotsByDay() {
      var map = {};
      booking.offers.forEach(function (o) {
        if (booking.filter && booking.filter !== o.id) return;
        o.slots.forEach(function (s) {
          var key = dayKey(s.startsAt);
          (map[key] = map[key] || []).push({ slot: s, offer: o });
        });
      });
      Object.keys(map).forEach(function (k) { map[k].sort(function (a, b) { return a.slot.startsAt - b.slot.startsAt; }); });
      return map;
    }

    function renderCalendar() {
      var map = slotsByDay();
      var keys = Object.keys(map).sort();
      var cal = $("pf-bk-cal");
      cal.textContent = "";
      if (!keys.length) {
        cal.appendChild(el("p", "pf-bk-cal-empty", T("Plus aucun créneau libre pour cette séance. Choisissez-en une autre, ou contactez le studio.", "No free slots left for this session. Choose another one, or contact the studio.", "Geen vrije tijdsloten meer voor deze shoot. Kies een andere, of neem contact op met de studio.")));
        $("pf-bk-days").textContent = "";
        return;
      }
      var first = monthOf(keys[0]);
      var last = monthOf(keys[keys.length - 1]);
      if (!booking.month || booking.month < first) booking.month = first;
      if (booking.month > last) booking.month = last;
      var month = booking.month;
      var p = month.split("-").map(Number);

      var head = el("div", "pf-bk-cal-head");
      var prev = el("button", "pf-bk-cal-nav", "‹");
      prev.type = "button";
      prev.setAttribute("aria-label", T("Mois précédent", "Previous month", "Vorige maand"));
      prev.disabled = month <= first;
      prev.addEventListener("click", function () { booking.month = shiftMonth(month, -1); renderCalendar(); });
      var next = el("button", "pf-bk-cal-nav", "›");
      next.type = "button";
      next.setAttribute("aria-label", T("Mois suivant", "Next month", "Volgende maand"));
      next.disabled = month >= last;
      next.addEventListener("click", function () { booking.month = shiftMonth(month, 1); renderCalendar(); });
      var title = el("h3", "pf-bk-cal-month", new Date(Date.UTC(p[0], p[1] - 1, 1)).toLocaleDateString(LOCALE, { month: "long", year: "numeric", timeZone: "UTC" }));
      title.id = "pf-bk-cal-title";
      head.appendChild(prev);
      head.appendChild(title);
      head.appendChild(next);
      cal.appendChild(head);

      var grid = el("div", "pf-bk-cal-grid");
      grid.setAttribute("role", "group");
      grid.setAttribute("aria-labelledby", "pf-bk-cal-title");
      (LANG === "en" ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : LANG === "nl" ? ["ma", "di", "wo", "do", "vr", "za", "zo"] : ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"]).forEach(function (d) {
        var h = el("span", "pf-bk-cal-wd", d);
        h.setAttribute("aria-hidden", "true");
        grid.appendChild(h);
      });
      var offset = (new Date(Date.UTC(p[0], p[1] - 1, 1)).getUTCDay() + 6) % 7;
      for (var i = 0; i < offset; i++) grid.appendChild(el("span", "pf-bk-cal-pad"));
      var daysInMonth = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
      var today = new Date().toLocaleDateString("en-CA", { timeZone: BOOKING_ZONE });
      for (var d = 1; d <= daysInMonth; d++) {
        var key = month + "-" + String(d).padStart(2, "0");
        var list = map[key];
        if (!list) {
          var off = el("span", "pf-bk-cal-day" + (key === today ? " pf-bk-cal-today" : ""), String(d));
          off.setAttribute("aria-hidden", "true");
          grid.appendChild(off);
          continue;
        }
        var b = el("button", "pf-bk-cal-day pf-bk-cal-open" + (key === today ? " pf-bk-cal-today" : ""));
        b.type = "button";
        b.appendChild(el("span", "pf-bk-cal-num", String(d)));
        // Un point par créneau (trois au plus) : le nombre exact est dans l'étiquette.
        var dots = el("span", "pf-bk-cal-count");
        dots.setAttribute("data-count", String(list.length));
        for (var k = 0; k < Math.min(3, list.length); k++) dots.appendChild(el("i"));
        b.appendChild(dots);
        b.setAttribute("aria-pressed", String(key === booking.date));
        b.setAttribute("aria-label", keyLabel(key) + (LANG === "fr" ? " : " : ": ") + list.length + (list.length > 1 ? T(" créneaux libres", " free slots", " vrije tijdsloten") : T(" créneau libre", " free slot", " vrij tijdslot")));
        b.setAttribute("data-date", key);
        b.addEventListener("click", (function (k) { return function () { chooseDate(k, true); }; })(key));
        grid.appendChild(b);
      }
      cal.appendChild(grid);
    }

    // Les séances libres d'un jour, groupées par formule.
    function chooseDate(key, byUser) {
      booking.date = key;
      booking.month = monthOf(key);
      booking.slot = null;
      $("pf-bk-form").hidden = true;
      renderCalendar();
      var list = slotsByDay()[key] || [];
      var days = $("pf-bk-days");
      days.textContent = "";
      var label = keyLabel(key);
      var heading = el("h3", "pf-bk-day-title", label.charAt(0).toUpperCase() + label.slice(1));
      heading.appendChild(el("span", "pf-bk-day-count", list.length + (list.length > 1 ? T(" créneaux libres", " free slots", " vrije tijdsloten") : T(" créneau libre", " free slot", " vrij tijdslot"))));
      days.appendChild(heading);
      var groups = [];
      var index = {};
      list.forEach(function (item) {
        if (!(item.offer.id in index)) { index[item.offer.id] = groups.length; groups.push({ offer: item.offer, slots: [] }); }
        groups[index[item.offer.id]].slots.push(item.slot);
      });
      groups.forEach(function (g) {
        var o = g.offer;
        var wrap = el("div", "pf-bk-day");
        var name = el("p", "pf-bk-day-offer");
        name.appendChild(el("strong", "", o.title));
        var tiers = o.tiers || [];
        name.appendChild(el("span", "", " · " + [duration(o.durationMin), tiers.length ? T("dès ", "from ", "vanaf ") + euros(o.priceCents) : (o.priceCents ? euros(o.priceCents) : "")].filter(Boolean).join(" · ")));
        wrap.appendChild(name);
        var times = el("div", "pf-bk-times");
        g.slots.forEach(function (s) {
          var b = el("button", "pf-bk-time", slotTime(s.startsAt));
          b.type = "button";
          b.setAttribute("aria-pressed", "false");
          b.setAttribute("aria-label", o.title + ", " + label + " à " + slotTime(s.startsAt));
          b.addEventListener("click", function () {
            if (booking.offer !== o) booking.tier = 0;
            booking.offer = o;
            chooseSlot(s, b);
          });
          times.appendChild(b);
        });
        wrap.appendChild(times);
        days.appendChild(wrap);
      });
      if (byUser) days.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // Une formule choisie filtre l'agenda ; un second clic les remontre toutes.
    function chooseOffer(offer, button) {
      var all = booking.offers.length > 1 && booking.filter === offer.id;
      booking.filter = all ? "" : offer.id;
      pressOnly($("pf-bk-offers"), ".pf-bk-offer", all ? null : button);
      showCalendar(true);
    }

    function showCalendar(byUser) {
      var map = slotsByDay();
      var keys = Object.keys(map).sort();
      if (!booking.date || !map[booking.date]) booking.date = keys[0] || "";
      booking.month = booking.date ? monthOf(booking.date) : "";
      $("pf-bk-when").hidden = false;
      if (booking.date) chooseDate(booking.date, false);
      else renderCalendar();
      if (byUser) $("pf-bk-when").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function photosText(n) {
      return n + (LANG === "nl" ? (n > 1 ? " foto's" : " foto") : " photo" + (n > 1 ? "s" : ""));
    }

    // Formule à plusieurs tarifs : « 10 photos · 120 € », au choix du client.
    // Tarif offert par le bon cadeau (même nombre de photos et même nom), ou -1.
    function giftTierIndex(o) {
      var g = booking.gift;
      var tiers = o.tiers || [];
      if (!g || !tiers.length || (g.tierPhotos === null && !g.tierLabel)) return -1;
      var exact = -1;
      var photos = -1;
      tiers.forEach(function (t, i) {
        if (t.photos === g.tierPhotos && (t.label || "") === (g.tierLabel || "") && exact < 0) exact = i;
        if (t.photos === g.tierPhotos && photos < 0) photos = i;
      });
      return exact >= 0 ? exact : photos;
    }

    function renderTiers(o) {
      var tiers = o.tiers || [];
      var box = $("pf-bk-tiers");
      box.textContent = "";
      $("pf-bk-tier-step").hidden = !tiers.length;
      $("pf-bk-step-contact").textContent = (tiers.length ? "4" : "3") + T(". Vos coordonnées", ". Your details", ". Je gegevens");
      if (booking.tier >= tiers.length) booking.tier = 0;
      var locked = giftTierIndex(o);
      if (locked >= 0) booking.tier = locked;
      tiers.forEach(function (t, i) {
        var b = el("button", "pf-bk-tier");
        b.type = "button";
        if (locked >= 0 && i !== locked) b.disabled = true;
        b.setAttribute("aria-pressed", String(i === booking.tier));
        b.appendChild(el("strong", "", photosText(t.photos)));
        b.appendChild(el("span", "pf-bk-tier-price", euros(t.priceCents)));
        if (t.label) b.appendChild(el("span", "pf-bk-tier-label", t.label));
        b.addEventListener("click", function () {
          booking.tier = i;
          pressOnly(box, ".pf-bk-tier", b);
          updateSummary();
        });
        box.appendChild(b);
      });
    }

    function updateSummary() {
      var o = booking.offer;
      var slot = booking.slot;
      var tier = o.tiers && o.tiers.length ? o.tiers[booking.tier] : null;
      $("pf-bk-summary").textContent = o.title + " · " + slotDay(slot.startsAt) + T(" à ", " at ", " om ") + slotTime(slot.startsAt) + " · " + duration(o.durationMin) +
        // Séance offerte par un bon cadeau : pas de prix.
        (tier ? " · " + photosText(tier.photos) + (booking.gift ? "" : ", " + euros(tier.priceCents)) : "") +
        (o.location ? " · " + o.location : "");
      $("pf-bk-dress-text").textContent = o.dressCode || "";
      $("pf-bk-dress").hidden = !o.dressCode;
    }

    function chooseSlot(slot, button) {
      booking.slot = slot;
      pressOnly($("pf-bk-days"), ".pf-bk-time", button);
      var o = booking.offer;
      renderTiers(o);
      updateSummary();
      $("pf-bk-submit").textContent = booking.gift ? T("Réserver avec mon bon cadeau", "Book with my gift card", "Boeken met mijn cadeaubon")
        : o.depositCents ? T("Réserver et payer l'acompte (", "Book and pay the deposit (", "Boeken en voorschot betalen (") + euros(o.depositCents) + ")"
          : T("Confirmer la réservation", "Confirm the booking", "Boeking bevestigen");
      $("pf-bk-error").hidden = true;
      $("pf-bk-form").hidden = false;
      $("pf-bk-form").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function showBookingResult(title, lines, retry) {
      var box = $("pf-bk-result");
      box.textContent = "";
      box.appendChild(el("h3", "", title));
      lines.filter(Boolean).forEach(function (line) { box.appendChild(el("p", "", line)); });
      if (retry === true) {
        var again = el("button", "pf-btn pf-btn-ghost", T("Choisir un autre créneau", "Choose another slot", "Een ander tijdslot kiezen"));
        again.type = "button";
        again.addEventListener("click", function () { box.hidden = true; $("pf-bk-flow").hidden = false; loadBooking(); });
        box.appendChild(again);
      }
      box.hidden = false;
      // Après un échec, le parcours reste affiché sous le message ; après une
      // réservation réussie, seul le message reste.
      $("pf-bk-flow").hidden = retry !== true;
      $("reserver").hidden = false;
    }

    function confirmedLines(r) {
      var rest = r.priceCents > r.depositCents ? r.priceCents - r.depositCents : 0;
      return [
        r.offerTitle + ", " + slotDay(r.startsAt) + T(" à ", " at ", " om ") + slotTime(r.startsAt) + " (" + duration(r.durationMin) + ")" + (r.location ? ", " + r.location : "") + ".",
        r.photos ? T("Votre formule : ", "Your package: ", "Je pakket: ") +
          T(photosText(r.photos) + " retouchée" + (r.photos > 1 ? "s" : ""), r.photos + " edited photo" + (r.photos > 1 ? "s" : ""), r.photos + " bewerkte foto" + (r.photos > 1 ? "'s" : "")) +
          (r.tierLabel ? " (" + r.tierLabel + ")" : "") + (r.giftCode ? "." : ", " + euros(r.priceCents) + ".") : "",
        r.giftCode ? T("Bon cadeau ", "Gift card ", "Cadeaubon ") + r.giftCode + T(" utilisé pour cette séance.", " used for this session.", " gebruikt voor deze shoot.") : "",
        r.depositCents ? T("Acompte réglé : ", "Deposit paid: ", "Voorschot betaald: ") + euros(r.depositCents) +
          (rest ? T(" ; reste à régler : ", "; balance due: ", "; nog te betalen: ") + euros(rest) + "." : ".") : "",
        r.dressCode ? T("Conseil vestimentaire : ", "What to wear: ", "Kledingtip: ") + r.dressCode : "",
        T("Un e-mail de confirmation vient de partir, avec l'invitation pour votre agenda.", "A confirmation email is on its way, with the invitation for your calendar.", "Er is een bevestigingsmail onderweg, met de uitnodiging voor je agenda."),
      ];
    }

    function renderOffers(offers) {
      booking.offers = offers;
      var list = $("pf-bk-offers");
      list.textContent = "";
      offers.forEach(function (o) {
        var b = el("button", "pf-bk-offer" + (o.imageId ? " pf-bk-offer-pic" : ""));
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        if (o.imageId) {
          var pic = el("img", "pf-bk-offer-img");
          pic.src = bookingApi("/image/" + encodeURIComponent(o.imageId));
          pic.alt = "";
          pic.loading = "lazy";
          pic.decoding = "async";
          pic.addEventListener("error", function () { pic.remove(); b.classList.remove("pf-bk-offer-pic"); });
          b.appendChild(pic);
        }
        b.appendChild(el("strong", "", o.title));
        var tiers = o.tiers || [];
        var fewest = tiers.length ? Math.min.apply(null, tiers.map(function (t) { return t.photos; })) : 0;
        var most = tiers.length ? Math.max.apply(null, tiers.map(function (t) { return t.photos; })) : 0;
        b.appendChild(el("span", "pf-bk-meta", [
          duration(o.durationMin),
          tiers.length ? (fewest === most ? photosText(fewest) : fewest + T(" à ", " to ", " tot ") + photosText(most)) + T(", à partir de ", ", from ", ", vanaf ") + euros(o.priceCents) : (o.priceCents ? euros(o.priceCents) : ""),
          o.depositCents ? T("acompte de ", "deposit of ", "voorschot van ") + euros(o.depositCents) + T(" à la réservation", " when booking", " bij het boeken") : "",
          o.location,
        ].filter(Boolean).join(" · ")));
        if (o.description) b.appendChild(el("span", "pf-bk-desc", o.description));
        // « Compris dans votre forfait » : une ligne par élément.
        var included = String(o.included || "").split(/\n+/).map(function (l) { return l.replace(/^[-•*·\s]+/, "").trim(); }).filter(Boolean);
        if (included.length) {
          var box = el("span", "pf-bk-included");
          box.appendChild(el("span", "pf-bk-included-title", T("Compris dans votre forfait", "Included in your package", "Inbegrepen in je pakket")));
          included.forEach(function (line) { box.appendChild(el("span", "pf-bk-included-item", line)); });
          b.appendChild(box);
        }
        b.addEventListener("click", function () { chooseOffer(o, b); });
        list.appendChild(b);
      });
      $("pf-bk-form").hidden = true;
      // Une seule formule : choisie d'office ; plusieurs : l'agenda les montre toutes.
      booking.filter = offers.length === 1 ? offers[0].id : "";
      booking.date = "";
      if (offers.length === 1) pressOnly(list, ".pf-bk-offer", list.firstChild);
      var hint = $("pf-bk-offers-hint");
      if (hint) hint.hidden = offers.length < 2;
      showCalendar(false);
    }

    function showPrivateNote(text, isError) {
      var note = $("pf-bk-private");
      if (!note) return;
      note.textContent = text || "";
      note.className = "pf-bk-private" + (isError ? " pf-bk-private-error" : "");
      note.hidden = !text;
    }

    // Bon cadeau : seules les séances qu'il offre, et une note qui le dit.
    function applyGift(json, offers) {
      booking.gift = json.gift || null;
      if (json.giftError) {
        booking.giftCode = "";
        showPrivateNote((LANG === "fr" ? json.giftError : T("", "This gift card can't be used for an online booking.", "Deze cadeaubon kan niet gebruikt worden om online te boeken.")) +
          (offers.length ? T(" Voici les disponibilités du studio.", " Here is the studio's availability.", " Hier is de beschikbaarheid van de studio.") : ""), true);
        return offers;
      }
      var g = booking.gift;
      if (!g) return offers;
      var from = g.fromName ? T(", offert par ", ", from ", ", van ") + g.fromName : "";
      if (g.offerId) {
        offers = offers.filter(function (o) { return o.id === g.offerId; });
        if (!offers.length) {
          showPrivateNote(T("Bon cadeau ", "Gift card ", "Cadeaubon ") + g.code + from + T(" : aucune date n'est ouverte en ligne pour votre séance « " + g.offerTitle + " » pour le moment. Contactez le studio en indiquant le code de votre bon.",
          ": no dates are open online for your “" + g.offerTitle + "” session at the moment. Contact the studio with your gift card code.",
          ": er zijn op dit moment geen data online open voor je shoot ‘" + g.offerTitle + "’. Neem contact op met de studio met de code van je bon."), false);
          return offers;
        }
        showPrivateNote(T("Bon cadeau ", "Gift card ", "Cadeaubon ") + g.code + from + T(" : choisissez la date de votre séance « " + g.offerTitle + " ». Votre bon est appliqué automatiquement, sans rien à payer en ligne.",
          ": choose the date of your “" + g.offerTitle + "” session. Your gift card is applied automatically, with nothing to pay online.",
          ": kies de datum van je shoot ‘" + g.offerTitle + "’. Je bon wordt automatisch toegepast, je hoeft niets online te betalen."), false);
      } else {
        showPrivateNote(T("Bon cadeau ", "Gift card ", "Cadeaubon ") + g.code + (g.amountCents != null ? T(" de ", " worth ", " van ") + euros(g.amountCents) : "") + from +
          T(" : choisissez votre séance et votre date. Votre bon est appliqué automatiquement, sans acompte en ligne ; un éventuel complément se règle avec le studio.",
            ": choose your session and your date. Your gift card is applied automatically, with no deposit online; any balance is settled with the studio.",
            ": kies je shoot en je datum. Je bon wordt automatisch toegepast, zonder voorschot online; een eventueel verschil regel je met de studio."), false);
      }
      return offers;
    }

    function prefillFromGift() {
      var g = booking.gift;
      if (!g) return;
      var form = $("pf-bk-form");
      if (!form.elements.name.value) form.elements.name.value = g.toName || "";
      if (!form.elements.email.value) form.elements.email.value = g.recipientEmail || "";
    }

    function loadBooking() {
      var token = booking.privateToken;
      var query = [];
      if (token) query.push("creneau=" + encodeURIComponent(token));
      if (booking.giftCode) query.push("cadeau=" + encodeURIComponent(booking.giftCode));
      return fetch(bookingApi(query.length ? "?" + query.join("&") : ""))
        .then(function (res) { return res.ok ? res.json() : { offers: [] }; })
        .then(function (json) {
          var offers = json.offers || [];
          if (options.onData) options.onData(json);
          var hadGift = Boolean(booking.giftCode);
          if (hadGift && !json.private) {
            offers = applyGift(json, offers);
            if (!offers.length) {
              $("pf-bk-flow").hidden = true;
              $("reserver").hidden = false;
              $("reserver").scrollIntoView();
              return true;
            }
          } else if (hadGift) {
            booking.gift = json.gift || null;
          }
          booking.private = json.private || null;
          if (booking.private) {
            var studio = (options.studioName && options.studioName()) || json.studioName || T("Le studio", "The studio", "De studio");
            showPrivateNote(studio + T(" a gardé ce créneau pour vous : il n'est visible par personne d'autre. Il ne reste qu'à le confirmer.",
              " has kept this slot for you: nobody else can see it. All that's left is to confirm it.",
              " heeft dit tijdslot voor jou vrijgehouden: niemand anders ziet het. Je hoeft het alleen nog te bevestigen."));
            renderOffers([booking.private.offer]);
            var only = $("pf-bk-days").querySelector(".pf-bk-time");
            if (only) only.click();
            var form = $("pf-bk-form");
            if (!form.elements.name.value) form.elements.name.value = booking.private.clientName || "";
            if (!form.elements.email.value) form.elements.email.value = booking.private.clientEmail || "";
            prefillFromGift();
            $("reserver").hidden = false;
            if (options.onAvailable) options.onAvailable({ private: true, data: json });
            $("reserver").scrollIntoView();
            return true;
          }
          if (json.privateError) {
            showPrivateNote((LANG === "fr" ? json.privateError : T("", "This private slot is no longer available.", "Dit privétijdslot is niet meer beschikbaar.")) +
              (offers.length ? T(" Voici les autres disponibilités du studio.", " Here is the studio's other availability.", " Hier is de andere beschikbaarheid van de studio.") : ""), true);
            booking.privateToken = "";
            if (!offers.length) {
              $("pf-bk-flow").hidden = true;
              $("reserver").hidden = false;
              $("reserver").scrollIntoView();
              return true;
            }
          }
          if (!offers.length) return false;
          renderOffers(offers);
          prefillFromGift();
          if (json.privateError || booking.gift) $("reserver").scrollIntoView();
          $("reserver").hidden = false;
          if (options.onAvailable) options.onAvailable({ private: false, data: json });
          return true;
        })
        .catch(function () { return false; });
    }

    // Retour de Stripe (paiement de l'acompte réussi ou abandonné).
    function handleBookingReturn() {
      var params = new URLSearchParams(location.search);
      var id = params.get("reservation");
      if (!id) return;
      var cleanUrl = options.basePath() + "#reserver";
      history.replaceState(null, "", cleanUrl);
      if (params.get("annule")) {
        fetch(bookingApi("/release/" + encodeURIComponent(id)), { method: "POST" }).finally(function () {
          loadBooking().then(function () {
            showBookingResult(T("Paiement interrompu", "Payment interrupted", "Betaling onderbroken"), [T("Votre créneau n'a pas été réservé. Vous pouvez en choisir un autre, ou le même s'il est toujours libre.", "Your slot has not been booked. You can choose another one, or the same one if it's still free.", "Je tijdslot werd niet geboekt. Je kunt een ander kiezen, of hetzelfde als het nog vrij is.")], true);
            $("reserver").scrollIntoView();
          });
        });
        return;
      }
      var session = params.get("session_id") || "";
      var attempts = 0;
      (function poll() {
        fetch(bookingApi("/reservation/" + encodeURIComponent(id) + (session ? "?session_id=" + encodeURIComponent(session) : "")))
          .then(function (res) { return res.json(); })
          .then(function (json) {
            var r = json.reservation;
            if (!r) throw new Error();
            if (r.status === "confirmed") {
              showBookingResult(T("Votre séance est réservée", "Your session is booked", "Je shoot is geboekt"), confirmedLines(r), "hide");
            } else if (r.status === "pending" && attempts++ < 5) {
              showBookingResult(T("Confirmation du paiement…", "Confirming the payment…", "Betaling wordt bevestigd…"), [T("Un instant, nous attendons la confirmation de votre banque.", "One moment, we're waiting for your bank's confirmation.", "Even geduld, we wachten op de bevestiging van je bank.")], "hide");
              setTimeout(poll, 2000);
              return;
            } else if (r.status === "pending") {
              showBookingResult(T("Paiement en cours de confirmation", "Payment being confirmed", "Betaling wordt bevestigd"), [T("Vous recevrez un e-mail dès que votre banque l'aura confirmé.", "You'll get an email as soon as your bank confirms it.", "Je krijgt een e-mail zodra je bank de betaling bevestigt.")], "hide");
            } else {
              showBookingResult(T("Réservation non aboutie", "Booking not completed", "Boeking niet voltooid"), [T("Le délai de paiement est dépassé ou le créneau n'est plus disponible. Choisissez-en un autre.", "The payment time ran out or the slot is no longer available. Choose another one.", "De betaaltermijn is verstreken of het tijdslot is niet meer beschikbaar. Kies een ander.")], true);
              loadBooking();
            }
            $("reserver").scrollIntoView();
          })
          .catch(function () {
            showBookingResult(T("Réservation introuvable", "Booking not found", "Boeking niet gevonden"), [T("Contactez directement le studio si vous avez réglé un acompte.", "Contact the studio directly if you paid a deposit.", "Neem rechtstreeks contact op met de studio als je een voorschot betaald hebt.")], "hide");
          });
      })();
    }

    $("pf-bk-form").addEventListener("submit", async function (e) {
      e.preventDefault();
      var form = e.currentTarget;
      var error = $("pf-bk-error");
      var fields = {
        slotId: booking.slot && booking.slot.id,
        privateToken: booking.private ? booking.privateToken : undefined,
        giftCode: booking.gift ? booking.giftCode : undefined,
        tier: booking.offer && booking.offer.tiers && booking.offer.tiers.length ? booking.tier : undefined,
        name: form.elements.name.value.trim(),
        email: form.elements.email.value.trim(),
        phone: form.elements.phone.value.trim(),
        message: form.elements.message.value.trim(),
        website: form.elements.website.value,
        marketingConsent: Boolean(form.elements.marketing && form.elements.marketing.checked),
        returnUrl: location.origin + options.basePath(),
        // Langue demandée par le lien : elle passe avant la fiche du client.
        // Page en français : la fiche (ou sa dernière galerie) décide.
        lang: LANG === "fr" ? undefined : LANG,
      };
      var problem = !fields.slotId ? T("Choisissez un créneau.", "Choose a slot.", "Kies een tijdslot.")
        : !fields.name ? T("Indiquez votre nom.", "Enter your name.", "Vul je naam in.")
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ? T("Indiquez une adresse e-mail valide.", "Enter a valid email address.", "Vul een geldig e-mailadres in.")
        : "";
      if (problem) { error.textContent = problem; error.hidden = false; return; }
      error.hidden = true;
      var submit = $("pf-bk-submit");
      var label = submit.textContent;
      submit.disabled = true;
      submit.textContent = T("Un instant…", "One moment…", "Even geduld…");
      try {
        var res = await fetch(bookingApi("/book"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(fields),
        });
        var body = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          if (res.status === 409) loadBooking();
          throw new Error(LANG === "fr" && body.error ? body.error : T("La réservation n'a pas pu aboutir.", "The booking could not be completed. Please choose another slot or try again.", "De boeking is niet gelukt. Kies een ander tijdslot of probeer opnieuw."));
        }
        if (body.url) {
          // Page intégrée à un autre site : le paiement Stripe ne s'ouvre
          // pas dans un cadre, la page hôte décide (reserver.js).
          if (options.openPayment) options.openPayment(body.url);
          else location.href = body.url;
          return;
        }
        var o = booking.offer;
        var chosen = o.tiers && o.tiers.length ? o.tiers[booking.tier] : null;
        showBookingResult(T("Votre séance est réservée", "Your session is booked", "Je shoot is geboekt"), confirmedLines({
          offerTitle: o.title, startsAt: booking.slot.startsAt, durationMin: o.durationMin, location: o.location, depositCents: 0,
          priceCents: chosen ? chosen.priceCents : o.priceCents, photos: chosen ? chosen.photos : null, tierLabel: chosen ? chosen.label : "",
          dressCode: o.dressCode || "", giftCode: booking.gift ? booking.gift.code : "",
        }), "hide");
        booking.gift = null;
        booking.giftCode = "";
        $("reserver").scrollIntoView();
      } catch (err) {
        error.textContent = err.message || T("La réservation n'a pas pu aboutir. Réessayez dans un instant.", "The booking could not be completed. Please try again in a moment.", "De boeking is niet gelukt. Probeer het zo meteen opnieuw.");
        error.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = label;
      }
    });

    return { load: loadBooking, handleReturn: handleBookingReturn, euros: euros, duration: duration, el: el, pressOnly: pressOnly, photosText: photosText, lang: LANG, t: T };
  }

  window.HolypixxBooking = { create: create, DICT: DICT };
})();
