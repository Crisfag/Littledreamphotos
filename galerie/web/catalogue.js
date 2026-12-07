// Catalogue d'une séance : lit au Worker les catalogues envoyés par le
// studio grâce au lien secret (?t=…), affiche les articles en grandes
// images, laisse le client toucher ce qui lui plaît, puis envoie ses choix
// (avec un mot facultatif). Ses choix déjà envoyés sont repris ; il peut
// les modifier jusqu'à la séance.
(function () {
  "use strict";

  var CONFIG = window.CATALOG_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var token = params.get("t") || "";

  var I = window.HolypixxLang;
  var LANG = I.browser();
  var T = I.t(LANG);
  var DICT = {
    "Catalogue de votre séance": ["Your session catalogue", "Catalogus van je shoot"],
    "Chargement du catalogue…": ["Loading the catalogue…", "Catalogus laden…"],
    "Catalogue introuvable": ["Catalogue not found", "Catalogus niet gevonden"],
    "Le lien est incomplet, ou le studio l'a retiré. Vérifiez l'adresse reçue par e-mail.": ["The link is incomplete, or the studio has withdrawn it. Check the address you received by email.", "De link is onvolledig, of de studio heeft hem ingetrokken. Controleer het adres dat je per e-mail kreeg."],
    "Choisissez vos préférences": ["Choose your favourites", "Kies je favorieten"],
    "Touchez ce qui vous plaît, puis envoyez vos choix au studio : tout sera prêt pour le jour J.": ["Tap what you like, then send your choices to the studio: everything will be ready on the day.", "Tik aan wat je mooi vindt en stuur je keuze naar de studio: alles is klaar op de dag zelf."],
    "Un mot pour le studio": ["A note for the studio", "Een berichtje voor de studio"],
    "(taille, couleur, envie…)": ["(size, colour, wishes…)", "(maat, kleur, wensen…)"],
    "Par exemple : je fais du 38, j'hésite entre les deux robes longues.": ["For example: I'm a size 10, torn between the two long dresses.", "Bijvoorbeeld: ik heb maat 38 en twijfel tussen de twee lange jurken."],
    "Envoyer mes choix": ["Send my choices", "Mijn keuze versturen"],
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var chosen = {};
  var open = true;
  var sentOnce = false;

  function count() {
    return Object.keys(chosen).filter(function (k) { return chosen[k]; }).length;
  }
  function refreshCount() {
    var n = count();
    document.getElementById("cg-count").textContent = n
      ? T(n + " choix", n + (n > 1 ? " choices" : " choice"), n + (n > 1 ? " keuzes" : " keuze"))
      : T("Rien de choisi pour l'instant", "Nothing chosen yet", "Nog niets gekozen");
    document.getElementById("cg-submit").textContent = sentOnce
      ? T("Mettre à jour mes choix", "Update my choices", "Mijn keuze bijwerken")
      : T("Envoyer mes choix", "Send my choices", "Mijn keuze versturen");
  }
  function banner(kind, text) {
    var box = document.getElementById("cg-banner");
    box.className = "cg-banner cg-banner-" + kind;
    box.textContent = text;
    box.hidden = !text;
  }

  var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

  function render(data) {
    document.getElementById("cg-studio").textContent = data.studioName || "";
    var meta = [data.offerTitle, data.startsAt ? I.moment(data.startsAt, LANG) : ""].filter(Boolean).join(" · ");
    document.getElementById("cg-meta").textContent = meta;
    var box = document.getElementById("cg-catalogs");
    box.textContent = "";
    data.catalogs.forEach(function (c) {
      var section = el("section", "cg-catalog");
      section.setAttribute("data-no-i18n", "");
      var h = el("h2", "", c.title);
      h.id = "cg-" + c.id;
      section.setAttribute("aria-labelledby", h.id);
      section.appendChild(h);
      if (c.intro) section.appendChild(el("p", "cg-intro", c.intro));
      var grid = el("ul", "cg-grid");
      c.items.forEach(function (item) {
        var li = el("li", "cg-item");
        var card = el("button", "cg-card");
        card.type = "button";
        card.setAttribute("aria-pressed", String(Boolean(chosen[item.id])));
        card.disabled = !open;
        var photo = el("span", "cg-photo");
        if (item.imageId) {
          var img = document.createElement("img");
          img.src = API + "/api/booking-catalog/" + encodeURIComponent(token) + "/images/" + encodeURIComponent(item.imageId);
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          photo.appendChild(img);
        }
        var text = el("span", "cg-text");
        text.appendChild(el("strong", "", item.title));
        if (item.note) text.appendChild(el("span", "", item.note));
        card.appendChild(photo);
        card.appendChild(text);
        var mark = el("span", "cg-mark");
        mark.innerHTML = chosen[item.id] ? CHECK : PLUS;
        card.addEventListener("click", function () {
          chosen[item.id] = !chosen[item.id];
          card.setAttribute("aria-pressed", String(chosen[item.id]));
          mark.innerHTML = chosen[item.id] ? CHECK : PLUS;
          refreshCount();
        });
        li.appendChild(card);
        li.appendChild(mark);
        grid.appendChild(li);
      });
      section.appendChild(grid);
      box.appendChild(section);
    });
  }

  function missing(text) {
    document.getElementById("cg-loading").hidden = true;
    if (text) document.getElementById("cg-missing-text").textContent = text;
    document.getElementById("cg-missing").hidden = false;
  }

  I.apply(LANG, DICT);
  if (!token || !API) { missing(); return; }

  fetch(API + "/api/booking-catalog/" + encodeURIComponent(token))
    .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
    .then(function (res) {
      if (!res.ok) { missing(); return; }
      var data = res.body;
      // La langue du lien prime ; sinon celle de la réservation.
      if (!params.get("lang") && data.lang && data.lang !== LANG) {
        LANG = I.norm(data.lang);
        T = I.t(LANG);
        I.apply(LANG, DICT);
      }
      (data.picks || []).forEach(function (id) { chosen[id] = true; });
      open = data.open !== false;
      sentOnce = Boolean(data.pickedAt);
      document.querySelector('#cg-send [name="note"]').value = data.note || "";
      render(data);
      document.getElementById("cg-loading").hidden = true;
      document.getElementById("cg-page").hidden = false;
      if (!open) {
        banner("warn", T("La séance est passée : vos choix ne peuvent plus être modifiés.", "The session is over: your choices can no longer be changed.", "De shoot is voorbij: je keuze kan niet meer gewijzigd worden."));
        document.getElementById("cg-send").hidden = true;
      } else if (sentOnce) {
        banner("ok", T("Vos choix ont bien été envoyés au studio. Vous pouvez encore les modifier jusqu'à la séance.",
          "Your choices have been sent to the studio. You can still change them until the session.",
          "Je keuze is naar de studio gestuurd. Je kunt ze nog wijzigen tot de shoot."));
      }
      refreshCount();
    })
    .catch(function () {
      missing(T("Le catalogue n'a pas pu être chargé. Vérifiez votre connexion et réessayez.", "The catalogue could not be loaded. Check your connection and try again.", "De catalogus kon niet geladen worden. Controleer je verbinding en probeer opnieuw."));
    });

  document.getElementById("cg-send").addEventListener("submit", function (e) {
    e.preventDefault();
    var picks = Object.keys(chosen).filter(function (k) { return chosen[k]; });
    var note = e.target.elements.note.value.trim();
    if (!picks.length && !note) {
      banner("alert", T("Touchez au moins un article, ou écrivez un mot au studio.", "Tap at least one item, or write a note to the studio.", "Tik minstens één item aan, of schrijf een berichtje aan de studio."));
      return;
    }
    var submit = document.getElementById("cg-submit");
    submit.disabled = true;
    fetch(API + "/api/booking-catalog/" + encodeURIComponent(token), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ picks: picks, note: note }),
    })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (res) {
        submit.disabled = false;
        if (!res.ok) {
          banner("alert", T("Vos choix n'ont pas pu être envoyés. Réessayez dans un instant.", "Your choices could not be sent. Try again in a moment.", "Je keuze kon niet verstuurd worden. Probeer het zo meteen opnieuw."));
          return;
        }
        sentOnce = true;
        refreshCount();
        banner("ok", T("Merci ! Vos choix sont envoyés au studio. Vous pouvez encore les modifier jusqu'à la séance.",
          "Thank you! Your choices have been sent to the studio. You can still change them until the session.",
          "Bedankt! Je keuze is naar de studio gestuurd. Je kunt ze nog wijzigen tot de shoot."));
        window.scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch(function () {
        submit.disabled = false;
        banner("alert", T("Vos choix n'ont pas pu être envoyés. Vérifiez votre connexion et réessayez.", "Your choices could not be sent. Check your connection and try again.", "Je keuze kon niet verstuurd worden. Controleer je verbinding en probeer opnieuw."));
      });
  });
})();
