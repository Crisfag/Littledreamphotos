// Facture libre envoyée au client : lit la facture au Worker grâce au lien
// secret (?t=…), l'affiche (lignes, TVA, échéancier), propose de régler
// l'échéance suivante en ligne, et gère le retour de Stripe.
(function () {
  "use strict";

  var CONFIG = window.INVOICE_CONFIG || {};
  var API = String(CONFIG.api || "").replace(/\/+$/, "");
  var params = new URLSearchParams(location.search);
  var token = params.get("t") || "";
  var invoice = null;

  // Langue du client (donnée par le Worker avec la facture) ; avant cela,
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
    "Facture": ["Invoice", "Factuur"],
    "Chargement de la facture…": ["Loading the invoice…", "Factuur laden…"],
    "Facture introuvable": ["Invoice not found", "Factuur niet gevonden"],
    "Le lien est incomplet, ou la facture a été retirée. Vérifiez l'adresse reçue par e-mail.": ["The link is incomplete, or the invoice has been withdrawn. Check the address you received by email.", "De link is onvolledig, of de factuur werd ingetrokken. Controleer het adres dat je per e-mail kreeg."],
    "Télécharger (PDF)": ["Download (PDF)", "Downloaden (pdf)"],
    "Émise par": ["Issued by", "Uitgereikt door"],
    "Client": ["Client", "Klant"],
    "Description": ["Description", "Omschrijving"],
    "Qté": ["Qty", "Aantal"],
    "Prix TTC": ["Price incl. VAT", "Prijs incl. btw"],
    "TVA": ["VAT", "Btw"],
    "Total": ["Total", "Totaal"],
    "Échéancier": ["Payment schedule", "Betalingsschema"],
    "Télécharger la facture (PDF)": ["Download the invoice (PDF)", "Factuur downloaden (pdf)"],
    "Facture établie via": ["Invoice issued with", "Factuur opgemaakt via"],
  };

  function euros(cents) { return I.money(cents, LANG); }
  function dayText(day) {
    return day ? new Date(day + "T12:00:00Z").toLocaleDateString(I.locale(LANG), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
  }
  function tsText(ts) { return I.day(ts, LANG); }
  function $(id) { return document.getElementById(id); }
  function today() {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  }
  function endpoint(path) {
    return API + "/api/invoice/" + encodeURIComponent(token) + (path || "");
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
    var el = $("fa-banner");
    el.textContent = text;
    el.className = "ct-banner" + (tone ? " ct-banner-" + tone : "");
    el.hidden = !text;
  }
  function lines(target, values) {
    target.textContent = "";
    values.filter(Boolean).forEach(function (v, i) {
      if (i) target.appendChild(document.createElement("br"));
      target.appendChild(document.createTextNode(v));
    });
  }
  function cell(tr, value, numeric) {
    var td = document.createElement("td");
    td.textContent = value;
    if (numeric) td.className = "ct-num";
    tr.appendChild(td);
  }

  function render() {
    var f = invoice;
    var credit = f.kind === "credit";
    var creditWord = T("Note de crédit", "Credit note", "Creditnota");
    var invoiceWord = T("Facture", "Invoice", "Factuur");
    document.title = (credit ? creditWord : invoiceWord) + " " + f.number + " — " + f.seller.name;
    $("fa-studio").textContent = f.seller.name;
    $("fa-title").textContent = f.title || (credit ? creditWord : invoiceWord);
    $("fa-meta").textContent = (credit ? creditWord : invoiceWord) + T(" n° ", " no. ", " nr. ") + f.number + T(" · émise le ", " · issued on ", " · uitgereikt op ") + tsText(f.issuedAt);
    $("fa-seller").textContent = f.seller.name;
    lines($("fa-seller-lines"), String(f.seller.address || "").split("\n").concat([f.seller.vat ? T("TVA ", "VAT ", "Btw ") + f.seller.vat : "", f.seller.email]));
    $("fa-client").textContent = f.client.name || f.client.email;
    lines($("fa-client-lines"), String(f.client.address || "").split("\n").concat([f.client.vat ? T("TVA ", "VAT ", "Btw ") + f.client.vat : "", f.client.name ? f.client.email : ""]));

    var body = $("fa-lines");
    body.textContent = "";
    f.lines.forEach(function (l) {
      var tr = document.createElement("tr");
      var unit = credit ? -Math.abs(l.unitCents) : l.unitCents;
      cell(tr, l.description);
      cell(tr, LANG === "en" ? String(l.quantity) : String(l.quantity).replace(".", ","), true);
      cell(tr, euros(unit), true);
      cell(tr, l.vatRate + " %", true);
      cell(tr, euros(Math.round(l.quantity * unit)), true);
      body.appendChild(tr);
    });

    var totals = $("fa-totals");
    totals.textContent = "";
    function total(label, value, grand) {
      var dt = document.createElement("dt");
      var dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      if (grand) { dt.className = "fa-grand"; dd.className = "fa-grand"; }
      totals.appendChild(dt);
      totals.appendChild(dd);
    }
    total(T("Total HT", "Total excl. VAT", "Totaal excl. btw"), euros(f.netCents));
    f.breakdown.forEach(function (b) { if (b.rate) total(T("TVA ", "VAT ", "Btw ") + b.rate + " %", euros(b.vatCents)); });
    total(credit ? T("Total crédité", "Total credited", "Totaal gecrediteerd") : T("Total TTC", "Total incl. VAT", "Totaal incl. btw"), euros(f.totalCents), true);

    var list = $("fa-schedule");
    list.textContent = "";
    var now = today();
    f.schedule.forEach(function (s) {
      var li = document.createElement("li");
      var label = document.createElement("span");
      label.textContent = s.label + " — " + euros(s.amountCents);
      var state = document.createElement("span");
      state.className = "fa-state" + (s.paidAt ? " fa-state-paid" : s.dueDate < now ? " fa-state-late" : "");
      state.textContent = s.paidAt ? T("Réglé le ", "Paid on ", "Betaald op ") + tsText(s.paidAt)
        : (s.dueDate < now ? T("En retard · prévu le ", "Overdue · due on ", "Te laat · vervaldag ") : T("À régler le ", "Due on ", "Te betalen op ")) + dayText(s.dueDate);
      li.appendChild(label);
      li.appendChild(state);
      list.appendChild(li);
    });
    $("fa-schedule-title").textContent = f.schedule.length > 1 ? T("Échéancier", "Payment schedule", "Betalingsschema") : T("Paiement", "Payment", "Betaling");
    $("fa-schedule-box").hidden = credit || !f.schedule.length;
    $("fa-notes").textContent = f.notes || "";
    $("fa-notes").hidden = !f.notes;
    $("fa-pdf").href = endpoint("/pdf");
    $("fa-pdf-top").href = endpoint("/pdf");

    var due = f.nextDue;
    if (credit) {
      banner(T("Cette note de crédit annule une facture précédente.", "This credit note cancels a previous invoice.", "Deze creditnota annuleert een vorige factuur."), "");
    } else if (f.status === "credited") {
      banner(T("Cette facture a été annulée par une note de crédit : rien n'est à régler.", "This invoice was cancelled by a credit note: nothing is due.", "Deze factuur werd geannuleerd door een creditnota: er moet niets betaald worden."), "");
    } else if (!due) {
      banner(T("Facture réglée, merci !", "Invoice paid, thank you!", "Factuur betaald, bedankt!"), "ok");
    } else if (due.dueDate < now) {
      banner(T("L'échéance du ", "The payment due on ", "De betaling met vervaldag ") + dayText(due.dueDate) + T(" est dépassée.", " is overdue.", " is te laat."), "alert");
    }
    var payable = !credit && f.status !== "credited" && due;
    $("fa-pay-box").hidden = !payable;
    if (payable) {
      var colon = LANG === "fr" ? " : " : ": ";
      $("fa-due-text").textContent = (f.schedule.length > 1 ? due.label + colon : T("À régler : ", "To pay: ", "Te betalen: ")) + euros(due.amountCents) + T(" pour le ", " by ", " tegen ") + dayText(due.dueDate) + ".";
      $("fa-pay").hidden = !f.canPayOnline;
      $("fa-pay").textContent = T("Régler ", "Pay ", "Betaal ") + euros(due.amountCents) + T(" en ligne", " online", " online");
      $("fa-iban").hidden = !f.seller.iban;
      $("fa-iban").textContent = f.seller.iban ? (f.canPayOnline ? T("Ou par virement : ", "Or by bank transfer: ", "Of via overschrijving: ") : T("Par virement : ", "By bank transfer: ", "Via overschrijving: ")) +
        f.seller.iban + T(", communication « facture ", ", reference “invoice ", ", mededeling ‘factuur ") + f.number + T(" ».", "”.", "’.") : "";
    }
    $("fa-loading").hidden = true;
    $("fa-page").hidden = false;
  }

  $("fa-pay").addEventListener("click", async function () {
    var btn = $("fa-pay");
    btn.disabled = true;
    $("fa-error").hidden = true;
    try {
      var result = await call("POST", "/pay", { index: invoice.nextDue.index, returnUrl: location.origin + location.pathname });
      location.href = result.url;
    } catch (err) {
      $("fa-error").textContent = err.message;
      $("fa-error").hidden = false;
      btn.disabled = false;
    }
  });

  function showMissing() {
    setLang(I.browser());
    $("fa-loading").hidden = true;
    $("fa-missing").hidden = false;
  }

  function load() {
    return call("GET", "").then(function (data) { invoice = data.invoice; setLang(invoice.lang); render(); });
  }

  if (!token || !API) return showMissing();
  var session = params.get("session_id");
  var start = session
    ? call("POST", "/sync", { sessionId: session }).catch(function () { return null; }).then(function () {
      history.replaceState(null, "", location.pathname + "?t=" + encodeURIComponent(token));
      return load().then(function () { if (!invoice.nextDue || invoice.paidCents) banner(T("Merci, votre paiement est bien reçu.", "Thank you, your payment has been received.", "Bedankt, je betaling is goed ontvangen."), "ok"); });
    })
    : load();
  start.catch(showMissing);
})();
