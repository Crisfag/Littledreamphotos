// Devis et contrat à signer : lit le document au Worker grâce au lien
// secret (?t=…), l'affiche, recueille la signature (case d'acceptation +
// nom tapé), envoie vers le paiement de l'acompte s'il y en a un, et gère
// le retour de Stripe.
(function () {
  "use strict";

  var CONFIG = window.CONTRACT_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var token = params.get("t") || "";
  var contract = null;

  // Langue du client (donnée par le Worker avec le document) ; avant cela,
  // celle du lien (?lang=…), sinon le français.
  var I = window.HolypixxLang;
  var LANG = I.browser();
  var T = I.t(LANG);
  var translated = false;
  function setLang(lang) {
    if (translated) return;
    translated = true;
    LANG = I.norm(lang);
    T = I.t(LANG);
    I.apply(LANG, DICT);
  }
  var DICT = {
    "Devis et contrat": ["Quote and contract", "Offerte en contract"],
    "Chargement du document…": ["Loading the document…", "Document laden…"],
    "Document introuvable": ["Document not found", "Document niet gevonden"],
    "Le lien est incomplet, ou le document a été retiré par le photographe. Vérifiez l'adresse reçue par e-mail.": ["The link is incomplete, or the photographer has withdrawn the document. Check the address you received by email.", "De link is onvolledig, of de fotograaf heeft het document ingetrokken. Controleer het adres dat je per e-mail kreeg."],
    "Devis": ["Quote", "Offerte"],
    "Photographe": ["Photographer", "Fotograaf"],
    "Client": ["Client", "Klant"],
    "Prestation": ["Service", "Dienst"],
    "Montant": ["Amount", "Bedrag"],
    "Total TTC": ["Total incl. VAT", "Totaal incl. btw"],
    "Acompte à la signature": ["Deposit on signing", "Voorschot bij ondertekening"],
    "Conditions": ["Terms", "Voorwaarden"],
    "Signer le contrat": ["Sign the contract", "Contract ondertekenen"],
    "Droit à l'image": ["Image rights", "Portretrecht"],
    "(facultatif)": ["(optional)", "(optioneel)"],
    "J'autorise": ["I allow", "Ik geef"],
    "à utiliser des photos de ma séance pour présenter son travail :": ["to use photos from my session to showcase their work:", "toestemming om foto's van mijn shoot te gebruiken om zijn werk te tonen:"],
    "sur ses réseaux sociaux (Instagram, Facebook…)": ["on their social media (Instagram, Facebook…)", "op de sociale media (Instagram, Facebook…)"],
    "sur son site web et son portfolio": ["on their website and portfolio", "op de website en het portfolio"],
    "sur ses supports imprimés (salons, expositions, cartes)": ["on their printed materials (fairs, exhibitions, cards)", "op drukwerk (beurzen, tentoonstellingen, kaartjes)"],
    "pour des concours et publications photo": ["for photo contests and publications", "voor fotowedstrijden en publicaties"],
    "dans ses publicités payantes (annonces sponsorisées)": ["in their paid advertising (sponsored ads)", "in betaalde advertenties (gesponsorde berichten)"],
    "dans la presse et les médias (articles, interviews)": ["in the press and media (articles, interviews)", "in de pers en de media (artikels, interviews)"],
    "S'il y a des enfants sur les photos, je donne cet accord en tant que parent, avec l'accord de l'autre parent.": ["If there are children in the photos, I give this consent as a parent, with the other parent's agreement.", "Als er kinderen op de foto's staan, geef ik deze toestemming als ouder, met het akkoord van de andere ouder."],
    "Sans votre nom ni le lieu. Votre séance ne change pas si vous ne cochez rien. Vous pouvez retirer votre accord à tout moment, depuis votre galerie ou en écrivant au studio.": ["Without your name or the location. Your session doesn't change if you tick nothing. You can withdraw your consent at any time, from your gallery or by writing to the studio.", "Zonder je naam of de plaats. Je shoot verandert niet als je niets aanvinkt. Je kunt je toestemming op elk moment intrekken, vanuit je galerij of door de studio te schrijven."],
    "J'ai lu le devis et les conditions ci-dessus, et je les accepte.": ["I have read the quote and the terms above, and I accept them.", "Ik heb de offerte en de voorwaarden hierboven gelezen en ga ermee akkoord."],
    "Votre nom complet, en guise de signature": ["Your full name, as your signature", "Je volledige naam, als handtekening"],
    "Votre signature électronique est enregistrée avec sa date et l'empreinte du document ; vous recevez le contrat signé en PDF par e-mail.": ["Your electronic signature is recorded with its date and the document's fingerprint; you receive the signed contract as a PDF by email.", "Je elektronische handtekening wordt bewaard met de datum en de vingerafdruk van het document; je krijgt het ondertekende contract als pdf per e-mail."],
    "Signer": ["Sign", "Ondertekenen"],
    "Refuser ce devis": ["Decline this quote", "Deze offerte weigeren"],
    "Un mot pour le photographe": ["A word for the photographer", "Een woordje voor de fotograaf"],
    "(facultatif)": ["(optional)", "(optioneel)"],
    "Confirmer le refus": ["Confirm and decline", "Weigering bevestigen"],
    "Revenir au devis": ["Back to the quote", "Terug naar de offerte"],
    "Télécharger le contrat signé (PDF)": ["Download the signed contract (PDF)", "Ondertekend contract downloaden (pdf)"],
    "Document établi et signé via": ["Document drawn up and signed with", "Document opgesteld en ondertekend via"],
  };

  function euros(cents) { return I.money(cents, LANG); }
  function day(ts) { return I.day(ts, LANG); }
  function moment(ts) { return I.moment(ts, LANG); }
  function $(id) { return document.getElementById(id); }
  function endpoint(path) {
    return API + "/api/contract/" + encodeURIComponent(token) + (path || "");
  }
  async function call(method, path, body) {
    var res = await fetch(endpoint(path), {
      method: method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    var data = await res.json().catch(function () { return {}; });
    // Les messages du Worker sont en français : ailleurs, un message général.
    if (!res.ok) throw new Error(LANG === "fr" && data.error ? data.error : T("Le service ne répond pas. Réessayez dans un instant.", "Something went wrong. Please try again in a moment, or reply to the photographer's email.", "Er ging iets mis. Probeer het zo meteen opnieuw, of antwoord op de e-mail van de fotograaf."));
    return data;
  }

  function banner(text, tone) {
    var el = $("ct-banner");
    el.textContent = text;
    el.className = "ct-banner" + (tone ? " ct-banner-" + tone : "");
    el.hidden = !text;
  }

  function render() {
    var c = contract;
    document.title = c.title + " — " + c.studioName;
    $("ct-studio").textContent = c.studioName;
    $("ct-title").textContent = c.title;
    $("ct-meta").textContent = T("Devis et contrat n° ", "Quote and contract no. ", "Offerte en contract nr. ") + c.number +
      (c.validUntil ? T(" · valable jusqu'au ", " · valid until ", " · geldig tot ") + day(c.validUntil) : "");
    $("ct-seller").textContent = c.studioName;
    $("ct-seller-email").textContent = c.studioEmail || "";
    $("ct-client").textContent = c.clientName;
    $("ct-client-email").textContent = c.clientEmail;
    if (c.sessionDate) { $("ct-session").textContent = T("Date prévue : ", "Planned date: ", "Geplande datum: ") + c.sessionDate; $("ct-session").hidden = false; }

    var body = $("ct-lines");
    body.textContent = "";
    c.lines.forEach(function (line) {
      var tr = document.createElement("tr");
      var label = document.createElement("td");
      label.textContent = line.label;
      var amount = document.createElement("td");
      amount.className = "ct-num";
      amount.textContent = euros(line.amountCents);
      tr.appendChild(label);
      tr.appendChild(amount);
      body.appendChild(tr);
    });
    $("ct-total").textContent = euros(c.totalCents);
    if (c.depositCents) { $("ct-deposit").textContent = euros(c.depositCents); $("ct-deposit-row").hidden = false; }
    $("ct-terms").textContent = c.terms;

    var signable = (c.status === "sent" || c.status === "viewed") && !c.expired;
    $("ct-sign").hidden = !signable;
    $("ct-consent-studio").textContent = c.studioName;
    $("ct-sign-submit").textContent = c.depositOnline
      ? T("Signer et régler l'acompte (", "Sign and pay the deposit (", "Ondertekenen en voorschot betalen (") + euros(c.depositCents) + ")"
      : T("Signer le contrat", "Sign the contract", "Contract ondertekenen");

    var signed = c.status === "signed" || c.status === "paid";
    $("ct-done").hidden = !signed;
    if (signed) {
      $("ct-done-text").textContent = T("Signé électroniquement par ", "Signed electronically by ", "Elektronisch ondertekend door ") + c.signerName +
        T(" le ", " on ", " op ") + moment(c.signedAt) + "." +
        (c.paidAt ? T(" Acompte de ", " Deposit of ", " Voorschot van ") + euros(c.depositCents) + T(" réglé le ", " paid on ", " betaald op ") + day(c.paidAt) + "." : "");
      $("ct-pdf").href = endpoint("/pdf");
      // Droit à l'image : rappel du choix fait à la signature.
      var given = $("ct-consent-given");
      if (!given) {
        given = document.createElement("p");
        given.id = "ct-consent-given";
        given.className = "ct-consent-given";
        $("ct-done-text").after(given);
      }
      var ic = c.imageConsent;
      given.hidden = !ic;
      if (ic) {
        var names = { social: T("réseaux sociaux", "social media", "sociale media"), website: T("site web et portfolio", "website and portfolio", "website en portfolio"),
          print: T("supports imprimés", "printed materials", "drukwerk"), contest: T("concours et publications", "contests and publications", "wedstrijden en publicaties"),
          ads: T("publicité payante", "paid advertising", "betaalde advertenties"), press: T("presse et médias", "press and media", "pers en media") };
        given.textContent = ic.scopes.length
          ? T("Droit à l'image : vous avez autorisé ", "Image rights: you allowed ", "Portretrecht: je gaf toestemming voor ") + ic.scopes.map(function (s) { return names[s]; }).join(", ") +
            T(". Vous pouvez retirer cet accord à tout moment en écrivant au studio.", ". You can withdraw this consent at any time by writing to the studio.", ". Je kunt deze toestemming op elk moment intrekken door de studio te schrijven.")
          : T("Droit à l'image : vous n'avez autorisé aucune publication.", "Image rights: you did not allow any publication.", "Portretrecht: je gaf geen toestemming voor publicatie.");
      }
      $("ct-pay").hidden = !c.depositDue;
      $("ct-pay").textContent = T("Régler l'acompte (", "Pay the deposit (", "Voorschot betalen (") + euros(c.depositCents) + ")";
    }

    if (c.status === "paid") banner(T("Contrat signé et acompte reçu : votre réservation est confirmée.", "Contract signed and deposit received: your booking is confirmed.", "Contract ondertekend en voorschot ontvangen: je boeking is bevestigd."), "ok");
    else if (c.status === "signed") banner(c.depositDue
      ? T("Contrat signé. Il reste à régler l'acompte pour confirmer la réservation.", "Contract signed. The deposit still needs to be paid to confirm the booking.", "Contract ondertekend. Het voorschot moet nog betaald worden om de boeking te bevestigen.")
      : T("Contrat signé : merci !", "Contract signed: thank you!", "Contract ondertekend: bedankt!"), c.depositDue ? "warn" : "ok");
    else if (c.status === "declined") banner(T("Vous avez refusé ce devis. Le photographe en a été prévenu.", "You declined this quote. The photographer has been told.", "Je hebt deze offerte geweigerd. De fotograaf is op de hoogte."), "");
    else if (c.status === "cancelled") banner(T("Ce devis a été retiré par le photographe.", "The photographer has withdrawn this quote.", "De fotograaf heeft deze offerte ingetrokken."), "alert");
    else if (c.expired) banner(T("Ce devis a expiré : demandez-en un nouveau au photographe.", "This quote has expired: ask the photographer for a new one.", "Deze offerte is verlopen: vraag de fotograaf om een nieuwe."), "alert");
    else banner("", "");
  }

  async function pay(button) {
    button.disabled = true;
    try {
      var data = await call("POST", "/pay", { returnUrl: location.origin + location.pathname });
      if (data.url) location.href = data.url;
    } catch (err) {
      banner(err.message, "alert");
      button.disabled = false;
    }
  }

  $("ct-sign-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var form = e.currentTarget;
    var error = $("ct-sign-error");
    var signerName = form.elements.signerName.value.trim();
    var choice = consentChoice(form);
    var problem = !form.elements.accept.checked ? T("Cochez la case pour accepter le devis et les conditions.", "Tick the box to accept the quote and the terms.", "Vink het vakje aan om de offerte en de voorwaarden te aanvaarden.")
      : choice.scopes.length && !choice.minors ? T("Cochez la mention sur les enfants pour donner votre accord de diffusion (ou décochez les usages).", "Tick the line about children to give your consent (or untick the uses).", "Vink de regel over kinderen aan om je toestemming te geven (of vink de toepassingen uit).")
      : signerName.length < 3 ? T("Tapez votre nom complet pour signer.", "Type your full name to sign.", "Typ je volledige naam om te ondertekenen.")
      : "";
    if (problem) { error.textContent = problem; error.hidden = false; return; }
    error.hidden = true;
    var submit = $("ct-sign-submit");
    var label = submit.textContent;
    submit.disabled = true;
    submit.textContent = T("Signature…", "Signing…", "Ondertekenen…");
    try {
      var data = await call("POST", "/sign", { accept: true, signerName: signerName, returnUrl: location.origin + location.pathname, imageConsent: consentChoice(form) });
      contract = data.contract;
      if (data.url) { location.href = data.url; return; }
      render();
      if (data.paymentError) banner(LANG === "fr" ? "Contrat signé. " + data.paymentError + " Vous pourrez régler l'acompte depuis ce même lien."
        : T("", "Contract signed. The payment could not be prepared: you can pay the deposit later from this same link.", "Contract ondertekend. De betaling kon niet worden voorbereid: je kunt het voorschot later via deze link betalen."), "warn");
      $("ct-done").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });

  // Droit à l'image : les usages cochés (aucun = pas d'autorisation).
  function consentChoice(form) {
    var scopes = Array.prototype.filter.call(form.querySelectorAll('[name="scope"]'), function (i) { return i.checked; }).map(function (i) { return i.value; });
    return { scopes: scopes, minors: scopes.length > 0 && form.elements.minors.checked };
  }
  // La mention « enfants » n'apparaît qu'une fois un usage coché.
  $("ct-sign-form").addEventListener("change", function () {
    var any = $("ct-sign-form").querySelector('[name="scope"]:checked');
    $("ct-consent-minors").hidden = !any;
  });

  $("ct-pay").addEventListener("click", function () { pay($("ct-pay")); });
  $("ct-decline-open").addEventListener("click", function () { $("ct-decline-form").hidden = false; $("ct-decline-form").elements.reason.focus(); });
  $("ct-decline-cancel").addEventListener("click", function () { $("ct-decline-form").hidden = true; });
  $("ct-decline-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    try {
      var data = await call("POST", "/decline", { reason: e.currentTarget.elements.reason.value });
      contract = data.contract;
      render();
    } catch (err) {
      banner(err.message, "alert");
    }
  });

  function showMissing() {
    setLang(I.browser());
    $("ct-loading").hidden = true;
    $("ct-missing").hidden = false;
  }

  if (!token || !API) { showMissing(); return; }
  var returning = params.get("paye") === "1" ? params.get("session_id") || "" : "";
  // Le lien secret reste dans l'adresse ; les paramètres de retour de Stripe, non.
  if (params.get("paye") || params.get("session_id")) history.replaceState(null, "", location.pathname + "?t=" + encodeURIComponent(token));
  (returning ? call("POST", "/sync", { sessionId: returning }) : call("GET", ""))
    .then(function (data) {
      contract = data.contract;
      setLang(contract.lang);
      $("ct-loading").hidden = true;
      $("ct-page").hidden = false;
      render();
    })
    .catch(showMissing);
})();
