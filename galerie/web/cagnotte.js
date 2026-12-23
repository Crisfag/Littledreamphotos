// Page publique d'une cagnotte de séance (pools.js côté Worker) : la séance
// visée, la jauge, les mots des proches, et « Participer » (paiement Stripe
// sur le compte du photographe). Avec « &k=… » (lien privé de
// l'organisateur) : le lien à partager, le QR code et « Clôturer ».
(function () {
  "use strict";

  var CONFIG = window.POOL_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var token = String(params.get("t") || "").trim();
  var key = String(params.get("k") || "").trim();
  var I = window.HolypixxLang;
  var LANG = "fr";
  var LOCALE = "fr-BE";
  var data = null;
  var main = document.getElementById("pl-main");

  function T(fr, en, nl) { return LANG === "en" ? en : LANG === "nl" ? nl : fr; }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function euros(cents) {
    var n = (cents / 100).toLocaleString(LOCALE, { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
    return LANG === "en" ? "€" + n : LANG === "nl" ? "€ " + n : n + " €";
  }
  function day(ts) {
    return new Date(ts * 1000).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" });
  }
  function api(path) {
    return API + "/api/pool/" + encodeURIComponent(token) + path + (key ? (path.indexOf("?") >= 0 ? "&" : "?") + "k=" + encodeURIComponent(key) : "");
  }
  function pageUrl() {
    return location.origin + location.pathname + "?t=" + encodeURIComponent(token);
  }
  function parseAmount(value) {
    var text = String(value || "").replace(/[€\s]/g, "").replace(",", ".");
    return /^\d+(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
  }

  function showError(title, text) {
    main.textContent = "";
    var box = el("div", "pl-state");
    var inner = el("div");
    inner.appendChild(el("h1", "", title));
    inner.appendChild(el("p", "pl-meta", text));
    box.appendChild(inner);
    main.appendChild(box);
  }

  function title() {
    return data.offerTitle
      ? T(data.offerTitle + " pour " + data.forName, data.offerTitle + " for " + data.forName, data.offerTitle + " voor " + data.forName)
      : T("Une séance photo pour " + data.forName, "A photo session for " + data.forName, "Een fotoshoot voor " + data.forName);
  }

  /* ---------- Rendu ---------- */

  function render(notice) {
    main.textContent = "";
    document.title = title() + " — " + T("Cagnotte", "Gift pool", "Pot");
    main.appendChild(el("p", "pl-studio", data.studioName));
    var grid = el("div", "pl-grid");

    // La séance et la jauge.
    var card = el("article", "pl-card");
    if (data.hasImage) {
      var media = el("div", "pl-media");
      var img = el("img");
      img.alt = data.offerTitle || "";
      img.src = api("/image");
      media.appendChild(img);
      card.appendChild(media);
    }
    var body = el("div", "pl-body");
    body.appendChild(el("p", "pl-eyebrow", T("Cagnotte", "Gift pool", "Pot")));
    body.appendChild(el("h1", "", title()));
    var meta = [data.tierLabel, data.tierPhotos ? T(data.tierPhotos + " photos", data.tierPhotos + " photos", data.tierPhotos + " foto's") : "",
      data.durationMin ? (data.durationMin >= 60 ? Math.floor(data.durationMin / 60) + " h" + (data.durationMin % 60 ? " " + String(data.durationMin % 60).padStart(2, "0") : "") : data.durationMin + " min") : ""].filter(Boolean).join(" · ");
    if (meta) body.appendChild(el("p", "pl-meta", meta));
    if (data.message) {
      var message = el("div", "pl-message", data.message);
      if (data.organizerName) message.appendChild(el("small", "", "— " + data.organizerName));
      body.appendChild(message);
    }
    var gauge = el("div", "pl-gauge");
    var amounts = el("div", "pl-amounts");
    amounts.appendChild(el("span", "pl-raised", euros(data.raisedCents)));
    if (data.goalCents) amounts.appendChild(el("span", "pl-goal", T("sur ", "of ", "van ") + euros(data.goalCents)));
    gauge.appendChild(amounts);
    if (data.goalCents) {
      var bar = el("div", "pl-bar");
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", String(data.goalCents / 100));
      bar.setAttribute("aria-valuenow", String(data.raisedCents / 100));
      bar.setAttribute("aria-label", T("Montant récolté", "Amount raised", "Ingezameld bedrag"));
      var fill = el("i");
      fill.style.width = Math.min(100, Math.round((data.raisedCents / data.goalCents) * 100)) + "%";
      bar.appendChild(fill);
      gauge.appendChild(bar);
    }
    var sub = el("div", "pl-sub");
    sub.appendChild(el("span", "", data.count + " " + T(data.count > 1 ? "participations" : "participation", data.count === 1 ? "contribution" : "contributions", data.count === 1 ? "bijdrage" : "bijdragen")));
    sub.appendChild(el("span", "", data.status === "open"
      ? T("Jusqu'au ", "Until ", "Tot ") + day(data.deadline)
      : T("Cagnotte clôturée", "Gift pool closed", "Pot gesloten")));
    gauge.appendChild(sub);
    if (data.goalCents && data.raisedCents >= data.goalCents) gauge.appendChild(el("span", "pl-reached", T("Objectif atteint, merci à tous !", "Goal reached, thank you all!", "Doel bereikt, bedankt iedereen!")));
    body.appendChild(gauge);
    card.appendChild(body);
    grid.appendChild(card);

    var side = el("div", "pl-side");
    if (data.manage) side.appendChild(managePanel());
    side.appendChild(givePanel(notice));
    grid.appendChild(side);
    main.appendChild(grid);

    // Les mots des proches.
    var wall = el("section", "pl-wall");
    wall.appendChild(el("h2", "", T("Les mots des proches", "Messages from loved ones", "Berichtjes van dierbaren")));
    if (data.contributions.length) {
      var list = el("ul");
      data.contributions.forEach(function (c) {
        var li = el("li", "pl-word");
        var head = el("div", "pl-word-head");
        head.appendChild(el("strong", "", c.name));
        if (c.amountCents !== null) head.appendChild(el("span", "", euros(c.amountCents)));
        li.appendChild(head);
        if (c.message) li.appendChild(el("p", "", c.message));
        list.appendChild(li);
      });
      wall.appendChild(list);
    } else {
      wall.appendChild(el("p", "pl-empty", T("Soyez le premier ou la première à participer.", "Be the first to contribute.", "Wees de eerste die bijdraagt.")));
    }
    main.appendChild(wall);

    var foot = el("p", "pl-foot");
    foot.appendChild(document.createTextNode(T("Le montant récolté devient un bon cadeau pour la séance chez ", "The amount raised becomes a gift card for the session with ", "Het ingezamelde bedrag wordt een cadeaubon voor de shoot bij ") + data.studioName + ". "));
    var link = el("a", "", T("Cagnotte propulsée par Holypixx", "Gift pool powered by Holypixx", "Pot aangedreven door Holypixx"));
    link.href = "https://www.holypixx.com/";
    link.target = "_blank";
    link.rel = "noopener";
    foot.appendChild(link);
    main.appendChild(foot);
  }

  function givePanel(notice) {
    var panel = el("section", "pl-panel");
    panel.setAttribute("aria-labelledby", "pl-give-title");
    var h = el("h2", "", T("Participer", "Contribute", "Bijdragen"));
    h.id = "pl-give-title";
    panel.appendChild(h);
    if (notice) {
      var done = el("div", "pl-done");
      done.appendChild(el("strong", "", notice.title));
      done.appendChild(document.createTextNode(notice.text));
      panel.appendChild(done);
    }
    if (!data.canGive) {
      panel.appendChild(el("p", "", data.status === "open"
        ? T("Les participations en ligne ne sont pas disponibles pour le moment.", "Online contributions are not available at the moment.", "Online bijdragen zijn op dit moment niet mogelijk.")
        : T("Cette cagnotte est clôturée : merci à toutes celles et ceux qui ont participé.", "This gift pool is closed: thank you to everyone who contributed.", "Deze pot is gesloten: bedankt aan iedereen die bijdroeg.")));
      return panel;
    }
    panel.appendChild(el("p", "", T("Le montant de votre choix, à partir de ", "The amount of your choice, from ", "Het bedrag van je keuze, vanaf ") + euros(data.minCents) + T(". Paiement sécurisé.", ". Secure payment.", ". Veilige betaling.")));
    var form = el("form", "pl-form");
    form.noValidate = true;
    var chips = el("div", "pl-amount-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", T("Montants proposés", "Suggested amounts", "Voorgestelde bedragen"));
    var amountField = el("label", "pl-field");
    amountField.appendChild(el("span", "", T("Montant (€)", "Amount (€)", "Bedrag (€)")));
    var amount = el("input");
    amount.name = "amount";
    amount.inputMode = "decimal";
    amount.autocomplete = "off";
    amount.required = true;
    amountField.appendChild(amount);
    [20, 30, 50, 100].forEach(function (v) {
      var b = el("button", "pl-chip", euros(v * 100));
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () {
        amount.value = String(v);
        chips.querySelectorAll(".pl-chip").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      });
      chips.appendChild(b);
    });
    amount.addEventListener("input", function () { chips.querySelectorAll(".pl-chip").forEach(function (x) { x.setAttribute("aria-pressed", "false"); }); });
    form.appendChild(chips);
    form.appendChild(amountField);
    function input(name, label, type, opts) {
      var f = el("label", "pl-field");
      var span = el("span", "", label);
      if (opts && opts.optional) span.appendChild(el("em", "", " " + T("(facultatif)", "(optional)", "(optioneel)")));
      f.appendChild(span);
      var node = el(type === "textarea" ? "textarea" : "input");
      node.name = name;
      if (type !== "textarea") node.type = type;
      if (opts && opts.max) node.maxLength = opts.max;
      if (opts && opts.autocomplete) node.autocomplete = opts.autocomplete;
      if (opts && opts.placeholder) node.placeholder = opts.placeholder;
      if (type === "textarea") node.rows = 3;
      f.appendChild(node);
      form.appendChild(f);
      return node;
    }
    input("name", T("Votre nom (affiché)", "Your name (shown)", "Je naam (zichtbaar)"), "text", { max: 80, autocomplete: "name", placeholder: T("Mamie Jeanne", "Granny Jane", "Oma Jeanne") });
    input("email", T("Votre e-mail (pour le reçu)", "Your email (for the receipt)", "Je e-mail (voor het ontvangstbewijs)"), "email", { max: 200, autocomplete: "email" });
    input("message", T("Un petit mot", "A short message", "Een berichtje"), "textarea", { max: 300, optional: true, placeholder: T("Plein de bonheur à vous trois !", "So much happiness to the three of you!", "Veel geluk met z'n drietjes!") });
    var hide = el("label", "pl-check");
    var box = el("input");
    box.type = "checkbox";
    box.name = "hideAmount";
    hide.appendChild(box);
    hide.appendChild(el("span", "", T("Ne pas afficher mon montant (seulement mon nom)", "Don't show my amount (only my name)", "Mijn bedrag niet tonen (alleen mijn naam)")));
    form.appendChild(hide);
    var trap = el("label", "pl-trap");
    trap.setAttribute("aria-hidden", "true");
    var trapInput = el("input");
    trapInput.name = "website";
    trapInput.tabIndex = -1;
    trapInput.autocomplete = "off";
    trap.appendChild(trapInput);
    form.appendChild(trap);
    var error = el("p", "pl-error");
    error.setAttribute("role", "alert");
    error.hidden = true;
    form.appendChild(error);
    var submit = el("button", "pl-btn", T("Participer", "Contribute", "Bijdragen"));
    submit.type = "submit";
    form.appendChild(submit);
    form.appendChild(el("p", "pl-note", T("Le paiement est reçu par ", "Payment is received by ", "De betaling wordt ontvangen door ") + data.studioName + T(". Vous recevez votre reçu par e-mail.", ". You receive your receipt by email.", ". Je krijgt je ontvangstbewijs per e-mail.")));
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var cents = parseAmount(amount.value);
      var fields = {
        amount: amount.value.trim(),
        name: form.elements.name.value.trim(),
        email: form.elements.email.value.trim(),
        message: form.elements.message.value.trim(),
        hideAmount: box.checked,
        website: trapInput.value,
        returnUrl: pageUrl(),
        lang: LANG === "fr" ? undefined : LANG,
      };
      var problem = isNaN(cents) || cents < data.minCents ? T("Indiquez un montant d'au moins ", "Enter an amount of at least ", "Vul een bedrag van minstens ") + euros(data.minCents) + T(".", ".", " in.")
        : !fields.name ? T("Indiquez votre nom.", "Enter your name.", "Vul je naam in.")
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ? T("Indiquez votre adresse e-mail : votre reçu vous y sera envoyé.", "Enter your email address: your receipt will be sent there.", "Vul je e-mailadres in: je ontvangstbewijs wordt daarheen gestuurd.")
        : "";
      if (problem) { error.textContent = problem; error.hidden = false; return; }
      error.hidden = true;
      submit.disabled = true;
      submit.textContent = T("Un instant…", "One moment…", "Even geduld…");
      fetch(API + "/api/pool/" + encodeURIComponent(token) + "/give", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fields) })
        .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
        .then(function (r) {
          if (!r.ok) throw new Error(r.body.error || "");
          location.href = r.body.url;
        })
        .catch(function (err) {
          error.textContent = err.message || T("Le paiement n'a pas pu être préparé. Réessayez dans un instant.", "The payment could not be prepared. Please try again in a moment.", "De betaling kon niet worden voorbereid. Probeer het zo meteen opnieuw.");
          error.hidden = false;
          submit.disabled = false;
          submit.textContent = T("Participer", "Contribute", "Bijdragen");
        });
    });
    panel.appendChild(form);
    return panel;
  }

  // Organisateur : partager, et clôturer quand il veut.
  function managePanel() {
    var panel = el("section", "pl-panel");
    panel.appendChild(el("h2", "", T("Votre cagnotte", "Your gift pool", "Jouw pot")));
    if (data.status !== "open") {
      panel.appendChild(el("p", "", data.giftCode
        ? T("Clôturée : le montant est devenu le bon cadeau ", "Closed: the amount has become gift card ", "Gesloten: het bedrag is cadeaubon ") + data.giftCode + T(", envoyé par e-mail.", ", sent by email.", " geworden, per e-mail verstuurd.")
        : T("Cette cagnotte est fermée.", "This gift pool is closed.", "Deze pot is gesloten.")));
      return panel;
    }
    panel.appendChild(el("p", "", T("Partagez ce lien avec la famille et les amis (WhatsApp, e-mail, faire-part…).", "Share this link with family and friends (WhatsApp, email, announcement…).", "Deel deze link met familie en vrienden (WhatsApp, e-mail, geboortekaartje…).")));
    var share = el("div", "pl-share");
    var row = el("div", "pl-share-row");
    var input = el("input");
    input.readOnly = true;
    input.value = pageUrl();
    input.setAttribute("aria-label", T("Lien de la cagnotte", "Gift pool link", "Link van de pot"));
    var copy = el("button", "pl-btn pl-btn-ghost", T("Copier", "Copy", "Kopiëren"));
    copy.type = "button";
    copy.addEventListener("click", function () {
      input.select();
      (navigator.clipboard ? navigator.clipboard.writeText(input.value) : Promise.reject()).catch(function () { document.execCommand && document.execCommand("copy"); });
      copy.textContent = T("Copié", "Copied", "Gekopieerd");
    });
    row.appendChild(input);
    row.appendChild(copy);
    share.appendChild(row);
    if (navigator.share) {
      var native = el("button", "pl-btn pl-btn-ghost", T("Partager…", "Share…", "Delen…"));
      native.type = "button";
      native.addEventListener("click", function () { navigator.share({ title: title(), url: pageUrl() }).catch(function () {}); });
      share.appendChild(native);
    }
    panel.appendChild(share);
    if (data.surprise) panel.appendChild(el("p", "pl-note", T("Mode surprise : " + data.forName + " ne reçoit rien ; le bon cadeau vous sera envoyé à la clôture.", "Surprise mode: " + data.forName + " receives nothing; the gift card will be sent to you when it closes.", "Verrassing: " + data.forName + " krijgt niets; de cadeaubon wordt bij het sluiten naar jou gestuurd.")));
    var close = el("button", "pl-btn", T("Clôturer et créer le bon cadeau", "Close and create the gift card", "Sluiten en de cadeaubon maken"));
    close.type = "button";
    close.style.marginTop = "1rem";
    close.addEventListener("click", function () {
      if (!data.count) { alert(T("Personne n'a encore participé.", "Nobody has contributed yet.", "Nog niemand heeft bijgedragen.")); return; }
      if (!confirm(T("Clôturer la cagnotte ? Plus personne ne pourra participer, et " + euros(data.raisedCents) + " deviennent un bon cadeau.", "Close the gift pool? Nobody will be able to contribute any more, and " + euros(data.raisedCents) + " becomes a gift card.", "De pot sluiten? Niemand kan dan nog bijdragen, en " + euros(data.raisedCents) + " wordt een cadeaubon."))) return;
      close.disabled = true;
      fetch(api("/close"), { method: "POST" })
        .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
        .then(function (r) {
          if (!r.ok) throw new Error(r.body.error || "");
          data = r.body;
          render({ title: T("Cagnotte clôturée", "Gift pool closed", "Pot gesloten"), text: T(" Le bon cadeau est parti par e-mail.", " The gift card has been sent by email.", " De cadeaubon is per e-mail verstuurd.") });
        })
        .catch(function (err) { close.disabled = false; alert(err.message || "Erreur"); });
    });
    panel.appendChild(close);
    return panel;
  }

  /* ---------- Démarrage ---------- */

  function load(notice) {
    return fetch(api(""))
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
      .then(function (r) {
        if (!r.ok) throw new Error(r.body.error || "");
        data = r.body;
        LANG = I ? I.norm(params.get("lang") || data.lang) : "fr";
        LOCALE = LANG === "en" ? "en-GB" : LANG === "nl" ? "nl-BE" : "fr-BE";
        document.documentElement.lang = LANG;
        render(typeof notice === "function" ? notice() : notice);
      });
  }

  // Retour de Stripe : la participation confirmée, puis la page à jour.
  function handleReturn() {
    var id = params.get("don");
    if (!id) return false;
    var cancelled = params.get("annule");
    var session = params.get("session_id") || "";
    history.replaceState(null, "", location.pathname + "?t=" + encodeURIComponent(token) + (key ? "&k=" + encodeURIComponent(key) : ""));
    if (cancelled) {
      load(function () { return { title: T("Paiement interrompu", "Payment cancelled", "Betaling onderbroken"), text: T(" Rien n'a été prélevé. Vous pouvez recommencer.", " Nothing was charged. You can try again.", " Er is niets aangerekend. Je kunt opnieuw proberen.") }; })
        .catch(function () { showError(T("Cagnotte introuvable", "Gift pool not found", "Pot niet gevonden"), ""); });
      return true;
    }
    var attempts = 0;
    (function poll() {
      fetch(API + "/api/pool/" + encodeURIComponent(token) + "/order/" + encodeURIComponent(id) + "?session_id=" + encodeURIComponent(session))
        .then(function (res) { return res.json(); })
        .then(function (r) {
          if (r.status === "pending" && attempts++ < 5) { setTimeout(poll, 2000); return; }
          return load(function () {
            return r.status === "paid"
              ? { title: T("Merci, " + r.name + " !", "Thank you, " + r.name + "!", "Bedankt, " + r.name + "!"), text: T(" Votre participation de " + euros(r.amountCents) + " est bien reçue. Le reçu part à " + r.email + ".", " Your contribution of " + euros(r.amountCents) + " has been received. The receipt is on its way to " + r.email + ".", " Je bijdrage van " + euros(r.amountCents) + " is ontvangen. Het ontvangstbewijs gaat naar " + r.email + ".") }
              : { title: T("Paiement en cours de confirmation", "Payment being confirmed", "Betaling wordt bevestigd"), text: T(" Votre participation apparaîtra dès que votre banque l'aura confirmée.", " Your contribution will appear as soon as your bank confirms it.", " Je bijdrage verschijnt zodra je bank ze bevestigt.") };
          });
        })
        .catch(function () { load(); });
    })();
    return true;
  }

  if (!token || !API) {
    showError("Cagnotte introuvable", "Vérifiez le lien reçu.");
    return;
  }
  if (!handleReturn()) {
    load().catch(function (err) {
      showError(T("Cagnotte introuvable", "Gift pool not found", "Pot niet gevonden"), err.message || T("Vérifiez le lien reçu.", "Check the link you received.", "Controleer de link die je kreeg."));
    });
  }
})();
