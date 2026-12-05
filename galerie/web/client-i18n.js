// Pages des clients (contrat, facture, bon cadeau, réservation) en français,
// anglais ou néerlandais. Le texte fixe de la page reste écrit en français
// dans le HTML ; une fois la langue connue (celle du document, ou celle du
// lien pour la réservation), chaque texte connu du dictionnaire est
// remplacé. Le texte du photographe (conditions, prestations) n'est jamais
// touché : il n'est pas dans le dictionnaire.
//
//   HolypixxLang.browser()                → langue du lien (?lang=…) ou "fr"
//   HolypixxLang.apply(lang, dict, root)  → traduit textes, placeholders, aria-label, title
//   HolypixxLang.t(lang)(fr, en, nl)      → texte dans la langue
//   HolypixxLang.money(cents, lang), .day(ts, lang), .moment(ts, lang)
window.HolypixxLang = (function () {
  "use strict";

  var TZ = "Europe/Brussels";

  function norm(lang) {
    return lang === "en" || lang === "nl" ? lang : "fr";
  }

  // Langue demandée par le lien (?lang=en, posé dans les e-mails et liens
  // envoyés au client), sinon le français. Le réglage du navigateur n'est
  // pas suivi : beaucoup de francophones ont un navigateur en anglais, et le
  // mini-site du photographe est écrit dans sa langue.
  function browser() {
    return norm(new URLSearchParams(location.search).get("lang"));
  }

  function locale(lang) {
    return lang === "en" ? "en-GB" : lang === "nl" ? "nl-BE" : "fr-BE";
  }

  function apply(lang, dict, root) {
    lang = norm(lang);
    document.documentElement.lang = lang;
    if (lang === "fr") return;
    var k = lang === "en" ? 0 : 1;
    var scope = root || document.body;
    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      if (node.parentNode && node.parentNode.closest && node.parentNode.closest("[data-no-i18n]")) return;
      var raw = node.nodeValue;
      var key = raw.replace(/\s+/g, " ").trim();
      var t = key && dict[key];
      if (t) node.nodeValue = raw.replace(/\S[\s\S]*\S|\S/, t[k]);
    });
    scope.querySelectorAll("[placeholder], [aria-label], [title]").forEach(function (el) {
      ["placeholder", "aria-label", "title"].forEach(function (attr) {
        var v = el.getAttribute(attr);
        var t = v && dict[v.trim()];
        if (t) el.setAttribute(attr, t[k]);
      });
    });
    var title = dict[document.title.trim()];
    if (title) document.title = title[k];
  }

  function t(lang) {
    lang = norm(lang);
    return function (fr, en, nl) {
      if (lang === "nl") return nl === undefined ? en : nl;
      return lang === "en" ? en : fr;
    };
  }

  function money(cents, lang) {
    var n = (Number(cents) || 0) / 100;
    var s = n.toLocaleString(locale(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return lang === "en" ? "€" + s : lang === "nl" ? "€ " + s : s + " €";
  }

  function day(ts, lang) {
    return new Date(ts * 1000).toLocaleDateString(locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
  }

  function moment(ts, lang) {
    return new Date(ts * 1000).toLocaleString(locale(lang), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ });
  }

  return { norm: norm, browser: browser, locale: locale, apply: apply, t: t, money: money, day: day, moment: moment };
})();
