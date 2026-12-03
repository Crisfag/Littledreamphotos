// Éditeur de mise en page des bons cadeaux (onglet Bons cadeaux) : une page
// A5 où le photographe pose des textes (avec les champs du bon : pour, de la
// part de, valeur, code…), des images, des formes et le QR code, puis
// enregistre le tout comme modèle réutilisable.
//
// Le rendu est un SVG en points PDF : la mise en page des textes reprend
// exactement le calcul du Worker (worker/src/giftdesign.js, bloc « CALCUL
// PARTAGÉ » recopié plus bas), avec les largeurs des caractères des mêmes
// polices : ce qui s'affiche ici est ce qui s'imprime.
//
// window.HolypixxGiftEditor = { open, thumbnail, loadFonts, starters, layout }

(function () {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";
  var FONTS = null;        // { families, files: { key: metrics }, fields, pages, qr }
  var fontsPromise = null;
  var metricsCache = {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function fmt(n) { return String(Math.round(n * 100) / 100); }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- Polices ---------- */

  function parseWidths(text) {
    var widths = new Map();
    String(text || "").split(",").forEach(function (pair) {
      var p = pair.split(":");
      if (p[0] && p[1]) widths.set(parseInt(p[0], 16), parseInt(p[1], 16));
    });
    return widths;
  }
  function metricsFor(key) {
    if (!metricsCache[key]) {
      var raw = FONTS.files[key];
      metricsCache[key] = { upm: raw.upm, ascent: raw.ascent, descent: raw.descent, missing: raw.missing, widths: parseWidths(raw.widths) };
    }
    return metricsCache[key];
  }
  function fontFileKey(family, style) {
    var fam = FONTS.families.filter(function (f) { return f.key === family; })[0] || FONTS.families.filter(function (f) { return f.key === "montserrat"; })[0];
    return fam.key + "-" + (fam.styles.indexOf(style) >= 0 ? style : "regular");
  }

  // Métriques (même source que le Worker) et polices chargées dans la page.
  function loadFonts(request) {
    if (fontsPromise) return fontsPromise;
    fontsPromise = request("GET", "/giftcards/designs/fonts").then(function (data) {
      FONTS = data;
      var loads = Object.keys(data.files).map(function (key) {
        if (typeof FontFace === "undefined") return Promise.resolve();
        var face = new FontFace("hpx-" + key, "url(/local/giftfonts/" + key + ".ttf)");
        document.fonts.add(face);
        return face.load().catch(function () {});
      });
      return Promise.all(loads).then(function () { return data; });
    }).catch(function (err) { fontsPromise = null; throw err; });
    return fontsPromise;
  }

  // DÉBUT DU CALCUL PARTAGÉ — recopié tel quel dans tools/admin/gift-editor.js.

  // Remplit les champs ; une ligne dont tous les champs sont vides disparaît.
  function fillFields(text, values) {
    return String(text || "").split("\n").map(function (line) {
      var fields = 0;
      var empty = 0;
      var out = line.replace(/\{([a-z]+)\}/g, function (all, key) {
        if (!Object.prototype.hasOwnProperty.call(values, key)) return all;
        fields++;
        var value = String(values[key] == null ? "" : values[key]);
        if (!value.trim()) empty++;
        return value;
      });
      if (fields && empty === fields) return null;
      // Séparateurs « · » d'un champ vide : pas de « · · » ni de « · » au bord.
      return fields ? out.replace(/(\s*·\s*){2,}/g, " · ").replace(/^\s*·\s*|\s*·\s*$/g, "") : out;
    }).filter(function (line) { return line !== null; }).join("\n");
  }

  // Caractères absents de la police : équivalent simple, sinon retirés.
  var CHAR_FALLBACK = { "\t": " ", " ": "\n", "­": "" };
  function cleanForFont(text, m) {
    var out = "";
    for (var ch of String(text || "").replace(/\r\n?/g, "\n")) {
      if (ch === "\n") { out += ch; continue; }
      var cp = ch.codePointAt(0);
      if (m.widths.has(cp)) { out += ch; continue; }
      if (Object.prototype.hasOwnProperty.call(CHAR_FALLBACK, ch)) { out += CHAR_FALLBACK[ch]; continue; }
      var base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (base && base !== ch && [...base].every(function (c) { return m.widths.has(c.codePointAt(0)); })) out += base;
    }
    return out;
  }

  function textWidth(m, text, size, spacing) {
    var units = 0;
    var count = 0;
    for (var ch of text) {
      var w = m.widths.get(ch.codePointAt(0));
      units += w === undefined ? m.missing : w;
      count++;
    }
    return units * size / m.upm + (spacing || 0) * count;
  }

  function wrapText(m, text, maxWidth, size, spacing) {
    var lines = [];
    text.split("\n").forEach(function (paragraph) {
      var words = paragraph.split(" ").filter(function (w) { return w !== ""; });
      if (!words.length) { lines.push(""); return; }
      var line = "";
      words.forEach(function (word) {
        var candidate = line ? line + " " + word : word;
        if (textWidth(m, candidate, size, spacing) <= maxWidth + 0.01) { line = candidate; return; }
        if (line) lines.push(line);
        // Mot plus long que la boîte (adresse web…) : coupé après un « / »,
        // un « . » ou un « - » quand c'est possible, sinon où il faut.
        line = "";
        for (var ch of word) {
          if (line && textWidth(m, line + ch, size, spacing) > maxWidth + 0.01) {
            var cut = Math.max(line.lastIndexOf("/"), line.lastIndexOf("."));
            if (cut <= 0) cut = line.lastIndexOf("-");
            if (cut > 0 && cut < line.length - 1) { lines.push(line.slice(0, cut + 1)); line = line.slice(cut + 1); }
            else { lines.push(line); line = ""; }
          }
          line += ch;
        }
      });
      lines.push(line);
    });
    return lines;
  }

  // Texte d'un élément, champs remplis : taille retenue (réduite au besoin
  // pour tenir dans la boîte) et lignes posées (x, ligne de base, largeur).
  function layoutTextElement(el, values, metricsFor, fileKey) {
    var m = metricsFor(fileKey);
    var filled = fillFields(el.text, values);
    var text = cleanForFont(el.upper ? filled.toUpperCase() : filled, m);
    var spacing = el.spacing || 0;
    var size = el.size;
    var lines;
    for (;;) {
      lines = wrapText(m, text, el.w, size, spacing * size / el.size);
      if (lines.length * size * el.lineHeight <= el.h + 0.01 || size <= 5) break;
      size = Math.max(5, Math.round((size - 0.5) * 2) / 2);
    }
    var scaledSpacing = spacing * size / el.size;
    var lh = size * el.lineHeight;
    var ascent = m.ascent * size / m.upm;
    var descent = m.descent * size / m.upm;
    var half = (lh - ascent - descent) / 2;
    var free = el.h - lines.length * lh;
    var top = el.y + (free > 0 ? free * (el.valign === "middle" ? 0.5 : el.valign === "bottom" ? 1 : 0) : 0);
    return {
      size: size,
      spacing: scaledSpacing,
      lines: lines.map(function (line, i) {
        var width = textWidth(m, line, size, scaledSpacing);
        var x = el.align === "center" ? el.x + (el.w - width) / 2 : el.align === "right" ? el.x + el.w - width : el.x;
        return { text: line, x: Math.round(x * 100) / 100, baseline: Math.round((top + i * lh + half + ascent) * 100) / 100, width: Math.round(width * 100) / 100 };
      }).filter(function (line) { return line.text !== ""; }),
    };
  }
  // FIN DU CALCUL PARTAGÉ

  function layout(el, values) {
    var key = fontFileKey(el.font, el.style);
    var out = layoutTextElement(el, values, metricsFor, key);
    out.fileKey = key;
    return out;
  }

  /* ---------- Champs du bon, dans la langue de l'espace ---------- */

  var FIELD_NAMES = {
    fr: { to: "pour", from: "de", message: "message", session: "seance", package: "forfait", duration: "duree", value: "valeur", code: "code", validity: "validite", studio: "studio", website: "adresse", email: "email", phone: "telephone" },
    en: { to: "to", from: "from", message: "message", session: "session", package: "package", duration: "duration", value: "value", code: "code", validity: "validity", studio: "studio", website: "website", email: "email", phone: "phone" },
    nl: { to: "voor", from: "van", message: "bericht", session: "shoot", package: "pakket", duration: "duur", value: "waarde", code: "code", validity: "geldig", studio: "studio", website: "adres", email: "email", phone: "telefoon" },
  };
  var ALIASES = {};
  Object.keys(FIELD_NAMES).forEach(function (lang) {
    Object.keys(FIELD_NAMES[lang]).forEach(function (key) { ALIASES[FIELD_NAMES[lang][key]] = key; });
  });
  function toDisplay(text, lang) {
    var names = FIELD_NAMES[lang] || FIELD_NAMES.fr;
    return String(text || "").replace(/\{([a-z]+)\}/g, function (all, key) { return names[key] ? "{" + names[key] + "}" : all; });
  }
  function toStored(text) {
    return String(text || "").replace(/\{([A-Za-zéè_]+)\}/g, function (all, name) {
      var key = ALIASES[name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
      return key ? "{" + key + "}" : all;
    });
  }

  function sampleValues(L, studio) {
    return {
      to: L("Léa et Tom", "Lea and Tom", "Lea en Tom"),
      from: L("Mamie Jeanne", "Grandma Jean", "Oma Jeanne"),
      message: L("Pour garder un souvenir de ces premiers jours.", "To remember these very first days.", "Om deze eerste dagen nooit te vergeten."),
      session: L("Séance naissance", "Newborn session", "Newbornshoot"),
      package: "20 photos", duration: "1 h 30", value: "220,00 €", code: "ABCD-2345",
      validity: L("27 octobre 2027", "27 October 2027", "27 oktober 2027"),
      studio: studio.name || "Studio", website: studio.website || "studio.holypixx.com/bon-cadeau",
      email: studio.email || "studio@exemple.be", phone: studio.phone || "+32 470 00 00 00",
    };
  }

  /* ---------- Rendu SVG ---------- */

  function roundRectPath(w, h, r) {
    var rr = Math.max(0, Math.min(r, w / 2, h / 2));
    if (!rr) return "M0 0 H" + fmt(w) + " V" + fmt(h) + " H0 Z";
    return "M" + fmt(rr) + " 0 H" + fmt(w - rr) + " A" + fmt(rr) + " " + fmt(rr) + " 0 0 1 " + fmt(w) + " " + fmt(rr) + " V" + fmt(h - rr) +
      " A" + fmt(rr) + " " + fmt(rr) + " 0 0 1 " + fmt(w - rr) + " " + fmt(h) + " H" + fmt(rr) + " A" + fmt(rr) + " " + fmt(rr) + " 0 0 1 0 " + fmt(h - rr) +
      " V" + fmt(rr) + " A" + fmt(rr) + " " + fmt(rr) + " 0 0 1 " + fmt(rr) + " 0 Z";
  }
  function lineEnds(el) {
    return el.w >= el.h
      ? { x1: el.x, y1: el.y + el.h / 2, x2: el.x + el.w, y2: el.y + el.h / 2 }
      : { x1: el.x + el.w / 2, y1: el.y, x2: el.x + el.w / 2, y2: el.y + el.h };
  }
  function imageUrl(id) { return "/local/giftcards/designs/images/" + encodeURIComponent(id); }

  function elementSvg(el, values, index, editable) {
    var op = el.opacity < 1 ? ' opacity="' + el.opacity + '"' : "";
    var out = "";
    if (el.type === "text") {
      var lay = layout(el, values);
      lay.lines.forEach(function (line) {
        out += '<text x="' + fmt(line.x) + '" y="' + fmt(line.baseline) + '" font-family="hpx-' + lay.fileKey + '" font-size="' + fmt(lay.size) + '" fill="' + el.color + '"' +
          (lay.spacing ? ' letter-spacing="' + fmt(lay.spacing) + '"' : "") + op + ' xml:space="preserve">' + esc(line.text) + "</text>";
      });
      if (editable && !lay.lines.length) {
        out += '<rect x="' + fmt(el.x) + '" y="' + fmt(el.y) + '" width="' + fmt(el.w) + '" height="' + fmt(el.h) + '" class="ge-empty"/>';
      }
    } else if (el.type === "image") {
      out += '<clipPath id="ge-c' + index + '"><rect x="' + fmt(el.x) + '" y="' + fmt(el.y) + '" width="' + fmt(el.w) + '" height="' + fmt(el.h) + '"/></clipPath>' +
        '<image href="' + esc(imageUrl(el.imageId)) + '" x="' + fmt(el.x) + '" y="' + fmt(el.y) + '" width="' + fmt(el.w) + '" height="' + fmt(el.h) + '" clip-path="url(#ge-c' + index + ')"' +
        ' preserveAspectRatio="' + (el.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice") + '"' + op + "/>";
    } else if (el.type === "shape") {
      var paint = 'fill="' + (el.fill || "none") + '"' + (el.stroke && el.strokeWidth ? ' stroke="' + el.stroke + '" stroke-width="' + fmt(el.strokeWidth) + '"' : "") + op;
      if (el.shape === "ellipse") out += '<ellipse cx="' + fmt(el.x + el.w / 2) + '" cy="' + fmt(el.y + el.h / 2) + '" rx="' + fmt(el.w / 2) + '" ry="' + fmt(el.h / 2) + '" ' + paint + "/>";
      else if (el.shape === "line") {
        var l = lineEnds(el);
        out += '<line x1="' + fmt(l.x1) + '" y1="' + fmt(l.y1) + '" x2="' + fmt(l.x2) + '" y2="' + fmt(l.y2) + '" stroke="' + (el.stroke || "#222222") + '" stroke-width="' + fmt(el.strokeWidth || 1) + '"' + op + "/>";
      } else out += '<path transform="translate(' + fmt(el.x) + " " + fmt(el.y) + ')" d="' + roundRectPath(el.w, el.h, el.radius) + '" ' + paint + "/>";
    } else if (el.type === "qr" && FONTS && FONTS.qr) {
      if (el.background) out += '<rect x="' + fmt(el.x - el.w * 0.06) + '" y="' + fmt(el.y - el.w * 0.06) + '" width="' + fmt(el.w * 1.12) + '" height="' + fmt(el.w * 1.12) + '" fill="' + el.background + '"' + op + "/>";
      out += '<path transform="translate(' + fmt(el.x) + " " + fmt(el.y) + ") scale(" + fmt(el.w / FONTS.qr.size * 1000) / 1000 + ')" d="' + FONTS.qr.path + '" fill="' + el.color + '"' + op + "/>";
    }
    if (editable) {
      var pad = el.type === "shape" && el.shape === "line" ? 6 : 0;
      out = '<g class="ge-el" data-id="' + esc(el.id) + '">' + out +
        '<rect class="ge-hit" x="' + fmt(el.x - pad) + '" y="' + fmt(el.y - pad) + '" width="' + fmt(el.w + 2 * pad) + '" height="' + fmt(el.h + 2 * pad) + '"/></g>';
    }
    return out;
  }

  function pageOf(doc) { return FONTS.pages[doc.orientation] || FONTS.pages.landscape; }

  function renderSvg(doc, values, opts) {
    opts = opts || {};
    var page = pageOf(doc);
    var bg = doc.background || {};
    var html = '<svg xmlns="' + SVGNS + '" viewBox="0 0 ' + fmt(page.w) + " " + fmt(page.h) + '" class="ge-svg" role="img"' +
      (opts.label ? ' aria-label="' + esc(opts.label) + '"' : "") + ">" +
      '<rect width="' + fmt(page.w) + '" height="' + fmt(page.h) + '" fill="' + (bg.color || "#ffffff") + '" class="ge-page"/>';
    if (bg.imageId) html += '<image href="' + esc(imageUrl(bg.imageId)) + '" width="' + fmt(page.w) + '" height="' + fmt(page.h) + '" preserveAspectRatio="xMidYMid slice" opacity="' + (bg.opacity == null ? 1 : bg.opacity) + '" class="ge-page"/>';
    doc.elements.forEach(function (el, i) { html += elementSvg(el, values, i, opts.editable); });
    if (opts.guides) {
      opts.guides.forEach(function (g) {
        html += g.x !== undefined
          ? '<line class="ge-guide" x1="' + fmt(g.x) + '" y1="0" x2="' + fmt(g.x) + '" y2="' + fmt(page.h) + '"/>'
          : '<line class="ge-guide" x1="0" y1="' + fmt(g.y) + '" x2="' + fmt(page.w) + '" y2="' + fmt(g.y) + '"/>';
      });
    }
    if (opts.selected) {
      var el = opts.selected;
      var hs = 8 / (opts.scale || 1);
      html += '<rect class="ge-sel" x="' + fmt(el.x) + '" y="' + fmt(el.y) + '" width="' + fmt(el.w) + '" height="' + fmt(el.h) + '"/>';
      var handles = el.type === "qr" ? ["se"] : el.type === "text" ? ["nw", "ne", "sw", "se", "e", "w"] : ["nw", "ne", "sw", "se", "e", "w", "n", "s"];
      handles.forEach(function (h) {
        var x = h.indexOf("w") >= 0 ? el.x : h.indexOf("e") >= 0 ? el.x + el.w : el.x + el.w / 2;
        var y = h.indexOf("n") >= 0 ? el.y : h.indexOf("s") >= 0 ? el.y + el.h : el.y + el.h / 2;
        html += '<rect class="ge-handle ge-h-' + h + '" data-handle="' + h + '" x="' + fmt(x - hs / 2) + '" y="' + fmt(y - hs / 2) + '" width="' + fmt(hs) + '" height="' + fmt(hs) + '" rx="' + fmt(hs / 4) + '"/>';
      });
    }
    return html + "</svg>";
  }

  function thumbnail(doc, L, studio) {
    if (!FONTS || !doc) return "";
    return renderSvg(doc, sampleValues(L, studio || {}), {});
  }

  /* ---------- Modèles de départ ---------- */

  function text(x, y, w, h, value, o) {
    var el = { id: uid(), type: "text", x: x, y: y, w: w, h: h, text: value, font: "montserrat", style: "regular", size: 12, color: "#2b2521",
      align: "left", valign: "top", lineHeight: 1.25, spacing: 0, upper: false, opacity: 1 };
    Object.keys(o || {}).forEach(function (k) { el[k] = o[k]; });
    return el;
  }
  function shape(kind, x, y, w, h, o) {
    var el = { id: uid(), type: "shape", shape: kind, x: x, y: y, w: w, h: h, fill: "", stroke: "", strokeWidth: 0, radius: 0, opacity: 1 };
    Object.keys(o || {}).forEach(function (k) { el[k] = o[k]; });
    return el;
  }
  function qr(x, y, w, o) {
    var el = { id: uid(), type: "qr", x: x, y: y, w: w, h: w, color: "#2b2521", background: "#ffffff", opacity: 1 };
    Object.keys(o || {}).forEach(function (k) { el[k] = o[k]; });
    return el;
  }

  function starters(L) {
    var gift = L("Bon cadeau", "Gift card", "Cadeaubon");
    var forTo = L("Pour {to}", "For {to}", "Voor {to}");
    var fromFrom = L("De la part de {from}", "From {from}", "Van {from}");
    var until = L("Valable jusqu'au {validity}", "Valid until {validity}", "Geldig tot {validity}");
    var scan = L("Scannez le QR code, ou rendez-vous sur {website} et entrez le code.", "Scan the QR code, or go to {website} and enter the code.", "Scan de QR-code, of ga naar {website} en vul de code in.");
    var book = L("Pour réserver votre séance : {email} · {phone}", "To book your session: {email} · {phone}", "Je shoot boeken: {email} · {phone}");
    return [
      { key: "elegant", name: L("Élégant", "Elegant", "Elegant"), doc: { orientation: "landscape", background: { color: "#f7f1ea", imageId: "", opacity: 1 }, elements: [
        shape("rect", 14, 14, 567.28, 391.53, { stroke: "#b08d57", strokeWidth: 0.8 }),
        shape("rect", 18, 18, 559.28, 383.53, { stroke: "#b08d57", strokeWidth: 0.3 }),
        text(44, 42, 330, 14, "{studio}", { style: "bold", size: 9, color: "#b08d57", spacing: 2, upper: true }),
        text(44, 60, 330, 62, gift, { font: "greatvibes", size: 50 }),
        text(44, 126, 330, 30, forTo, { font: "playfair", size: 21 }),
        text(44, 158, 330, 16, fromFrom, { size: 10.5, color: "#7c716a" }),
        text(44, 184, 330, 66, "« {message} »", { font: "cormorant", style: "italic", size: 15 }),
        text(44, 258, 330, 18, "{session}", { style: "bold", size: 12 }),
        text(44, 278, 330, 16, "{duration} · {package} · {value}", { size: 10 }),
        text(44, 296, 330, 16, until, { size: 9.5, color: "#7c716a" }),
        qr(451.28, 70, 100),
        text(431.28, 186, 140, 12, "Code", { size: 8, color: "#7c716a", align: "center" }),
        text(431.28, 199, 140, 20, "{code}", { style: "bold", size: 15, align: "center" }),
        text(426.28, 224, 150, 40, scan, { size: 7.5, color: "#7c716a", align: "center" }),
        text(44, 366, 507, 14, book, { size: 8.5 }),
      ] } },
      { key: "panel", name: L("Bandeau", "Side panel", "Zijbalk"), doc: { orientation: "landscape", background: { color: "#ffffff", imageId: "", opacity: 1 }, elements: [
        shape("rect", 0, 0, 232, 419.53, { fill: "#b5694a" }),
        text(22, 34, 188, 14, "{studio}", { size: 9, color: "#ffffff", spacing: 2, upper: true, align: "center" }),
        text(22, 70, 188, 110, gift, { font: "playfair", style: "italic", size: 40, color: "#ffffff", align: "center", valign: "middle", lineHeight: 1.1 }),
        qr(71, 248, 90, { background: "#ffffff" }),
        text(22, 352, 188, 18, "{code}", { style: "bold", size: 13, color: "#ffffff", align: "center" }),
        text(262, 58, 300, 14, L("Pour", "For", "Voor"), { size: 9, color: "#b5694a", spacing: 2, upper: true }),
        text(262, 74, 300, 44, "{to}", { font: "playfair", size: 30 }),
        text(262, 122, 300, 22, fromFrom, { font: "cormorant", style: "italic", size: 16 }),
        text(262, 152, 300, 82, "{message}", { font: "cormorant", style: "italic", size: 14, color: "#5a4a42" }),
        shape("line", 262, 244, 300, 2, { stroke: "#e2cfc5", strokeWidth: 1 }),
        text(262, 256, 300, 18, "{session}", { style: "bold", size: 12 }),
        text(262, 276, 300, 16, "{duration} · {package} · {value}", { size: 10 }),
        text(262, 362, 300, 28, until + "\n" + "{website}", { size: 8.5, color: "#7c716a" }),
      ] } },
      { key: "minimal", name: L("Minimal", "Minimal", "Minimalistisch"), doc: { orientation: "landscape", background: { color: "#ffffff", imageId: "", opacity: 1 }, elements: [
        text(40, 62, 515.28, 40, gift, { size: 26, spacing: 8, upper: true, align: "center" }),
        shape("line", 247.64, 112, 100, 2, { stroke: "#222222", strokeWidth: 0.8 }),
        text(60, 130, 475.28, 36, "{to}", { font: "playfair", size: 24, align: "center" }),
        text(60, 168, 475.28, 18, L("de la part de {from}", "from {from}", "van {from}"), { font: "jost", size: 11, color: "#666666", align: "center" }),
        text(90, 196, 415.28, 52, "{message}", { font: "cormorant", style: "italic", size: 15, align: "center" }),
        text(60, 256, 475.28, 18, "{session} · {value}", { font: "jost", style: "bold", size: 11, align: "center" }),
        qr(270.64, 284, 54, { background: "" }),
        text(60, 348, 475.28, 14, "Code {code} · " + until, { font: "jost", size: 9, align: "center" }),
        text(60, 378, 475.28, 12, "{studio} · {website}", { font: "jost", size: 8, color: "#888888", align: "center" }),
      ] } },
      { key: "soft", name: L("Douceur (portrait)", "Soft (portrait)", "Zacht (staand)"), doc: { orientation: "portrait", background: { color: "#f6e4de", imageId: "", opacity: 1 }, elements: [
        shape("ellipse", 270, -70, 230, 230, { fill: "#eccabf", opacity: 0.7 }),
        shape("ellipse", -90, 450, 230, 230, { fill: "#e9d3c4" }),
        text(30, 56, 359.53, 66, gift, { font: "greatvibes", size: 48, color: "#8a4f3d", align: "center" }),
        text(30, 128, 359.53, 36, L("pour {to}", "for {to}", "voor {to}"), { font: "caveat", size: 28, align: "center", color: "#3d2b25" }),
        text(50, 172, 319.53, 112, "{message}", { font: "caveat", size: 19, align: "center", color: "#5a4038", valign: "middle" }),
        shape("line", 149.76, 296, 120, 2, { stroke: "#8a4f3d", strokeWidth: 0.8 }),
        text(30, 310, 359.53, 22, "{session}", { font: "playfair", style: "bold", size: 14, align: "center" }),
        text(30, 336, 359.53, 16, "{package} · {value}", { font: "jost", size: 11, align: "center" }),
        qr(164.76, 376, 90, { background: "#ffffff" }),
        text(30, 486, 359.53, 18, "Code {code}", { font: "jost", style: "bold", size: 12, align: "center" }),
        text(30, 508, 359.53, 14, until, { font: "jost", size: 9, align: "center", color: "#7c716a" }),
        text(30, 548, 359.53, 14, "{studio}", { size: 8, spacing: 2, upper: true, align: "center", color: "#8a4f3d" }),
      ] } },
      { key: "blank", name: L("Page blanche", "Blank page", "Lege pagina"), doc: { orientation: "landscape", background: { color: "#ffffff", imageId: "", opacity: 1 }, elements: [
        qr(460, 290, 100),
      ] } },
    ];
  }

  /* ---------- L'éditeur ---------- */

  var SWATCHES = ["#2b2521", "#ffffff", "#7c716a", "#b08d57", "#b5694a", "#8a4f3d", "#e8c9bd", "#f7f1ea", "#3b5b4f", "#2f4a6b"];

  // options : { L, lang, request, toast, studio, design: { id, name, isDefault, doc } | null, onSaved(data) }
  function open(options) {
    var L = options.L;
    var lang = options.lang || "fr";
    return loadFonts(options.request).then(function () { return start(options, L, lang); });
  }

  function start(options, L, lang) {
    var design = options.design;
    var root = document.createElement("div");
    root.className = "ge-root";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", L("Éditeur de bon cadeau", "Gift card editor", "Editor voor cadeaubonnen"));
    document.body.appendChild(root);
    document.body.classList.add("ge-open");
    var values = sampleValues(L, options.studio || {});
    var state = {
      id: design ? design.id : "",
      name: design ? design.name : "",
      doc: design ? clone(design.doc) : null,
      selected: "",
      history: [],
      future: [],
      saved: "",
      drag: null,
      guides: null,
    };

    function close(force) {
      if (!force && state.doc && JSON.stringify(state.doc) !== state.saved &&
          !window.confirm(L("Fermer sans enregistrer les modifications ?", "Close without saving your changes?", "Sluiten zonder je wijzigingen op te slaan?"))) return;
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      document.body.classList.remove("ge-open");
    }

    /* Choix du modèle de départ (nouveau modèle). */
    function chooseStarter() {
      var list = starters(L);
      root.innerHTML = '<div class="ge-start"><div class="ge-start-head"><h2>' + esc(L("Nouveau modèle de bon", "New gift card design", "Nieuw ontwerp voor cadeaubon")) + "</h2>" +
        '<button type="button" class="ad-btn ad-btn-ghost" data-ge-close>' + esc(L("Fermer", "Close", "Sluiten")) + "</button></div>" +
        "<p>" + esc(L("Partez d'une mise en page, puis changez couleurs, polices, textes et images comme vous voulez.",
          "Start from a layout, then change colours, fonts, text and images as you like.",
          "Begin met een lay-out en pas daarna kleuren, lettertypes, teksten en afbeeldingen aan zoals je wilt.")) + "</p>" +
        '<div class="ge-start-grid">' + list.map(function (s, i) {
          return '<button type="button" class="ge-start-card" data-starter="' + i + '"><span class="ge-start-thumb ge-' + s.doc.orientation + '">' +
            renderSvg(s.doc, values, {}) + "</span><strong>" + esc(s.name) + "</strong></button>";
        }).join("") + "</div></div>";
      root.querySelector("[data-ge-close]").addEventListener("click", function () { close(true); });
      root.querySelectorAll("[data-starter]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var s = list[Number(btn.getAttribute("data-starter"))];
          state.doc = clone(s.doc);
          state.name = s.key === "blank" ? L("Mon modèle", "My design", "Mijn ontwerp") : s.name;
          state.saved = "";
          build();
        });
      });
    }

    var svgBox, props, scale = 1;

    function build() {
      state.history = [JSON.stringify(state.doc)];
      state.future = [];
      if (!state.saved && state.id) state.saved = JSON.stringify(state.doc);
      root.innerHTML =
        '<div class="ge-top">' +
          '<label class="ge-name"><span class="ad-visually-hidden">' + esc(L("Nom du modèle", "Design name", "Naam van het ontwerp")) + "</span>" +
          '<input type="text" maxlength="80" id="ge-name" value="' + esc(state.name) + '" placeholder="' + esc(L("Nom du modèle", "Design name", "Naam van het ontwerp")) + '"/></label>' +
          '<div class="ge-top-actions">' +
            '<button type="button" class="ad-btn ad-btn-ghost ad-btn-small" data-ge="undo" title="' + esc(L("Annuler (Ctrl+Z)", "Undo (Ctrl+Z)", "Ongedaan maken (Ctrl+Z)")) + '">↶</button>' +
            '<button type="button" class="ad-btn ad-btn-ghost ad-btn-small" data-ge="redo" title="' + esc(L("Rétablir (Ctrl+Maj+Z)", "Redo (Ctrl+Shift+Z)", "Opnieuw (Ctrl+Shift+Z)")) + '">↷</button>' +
            '<button type="button" class="ad-btn ad-btn-ghost" data-ge="preview">' + esc(L("Aperçu PDF", "PDF preview", "Pdf-voorbeeld")) + "</button>" +
            '<button type="button" class="ad-btn ad-btn-ghost" data-ge="close">' + esc(L("Fermer", "Close", "Sluiten")) + "</button>" +
            '<button type="button" class="ad-btn" data-ge="save">' + esc(L("Enregistrer le modèle", "Save the design", "Ontwerp opslaan")) + "</button>" +
          "</div>" +
        "</div>" +
        '<div class="ge-body">' +
          '<div class="ge-tools" role="toolbar" aria-label="' + esc(L("Ajouter", "Add", "Toevoegen")) + '">' +
            tool("text", "T", L("Texte", "Text", "Tekst")) +
            '<div class="ge-tool-menu"><button type="button" class="ge-tool" data-ge="fields" aria-expanded="false"><span aria-hidden="true">{ }</span>' + esc(L("Champ du bon", "Card field", "Veld van de bon")) + "</button>" +
              '<div class="ge-menu" hidden>' + fieldButtons() + "</div></div>" +
            tool("image", "▣", L("Image", "Image", "Afbeelding")) +
            tool("rect", "■", L("Rectangle", "Rectangle", "Rechthoek")) +
            tool("ellipse", "●", L("Cercle", "Circle", "Cirkel")) +
            tool("line", "—", L("Trait", "Line", "Lijn")) +
            tool("qr", "▦", L("QR code", "QR code", "QR-code")) +
            '<input type="file" accept="image/jpeg,image/png,image/webp" id="ge-file" hidden/>' +
          "</div>" +
          '<div class="ge-stage"><div class="ge-board ge-' + state.doc.orientation + '" id="ge-board"></div>' +
            '<p class="ge-hint">' + esc(L("Cliquez sur un élément pour le modifier, glissez pour le déplacer, tirez les poignées pour le redimensionner. Les champs entre accolades sont remplis pour chaque bon.",
              "Click an element to edit it, drag to move it, pull the handles to resize it. Fields in braces are filled in for each card.",
              "Klik op een element om het te bewerken, sleep om het te verplaatsen, trek aan de grepen om de grootte te wijzigen. Velden tussen accolades worden per bon ingevuld.")) + "</p></div>" +
          '<aside class="ge-props" id="ge-props"></aside>' +
        "</div>";
      svgBox = root.querySelector("#ge-board");
      props = root.querySelector("#ge-props");
      root.querySelector("#ge-name").addEventListener("input", function (e) { state.name = e.target.value; });
      root.querySelectorAll("[data-ge]").forEach(function (btn) { btn.addEventListener("click", function () { action(btn.getAttribute("data-ge"), btn); }); });
      root.querySelectorAll("[data-field]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          root.querySelector(".ge-menu").hidden = true;
          insertField(btn.getAttribute("data-field"));
        });
      });
      root.querySelector("#ge-file").addEventListener("change", onFile);
      svgBox.addEventListener("pointerdown", onDown);
      svgBox.addEventListener("dblclick", function () {
        var ta = props.querySelector("#ge-p-text");
        if (ta) ta.focus();
      });
      window.addEventListener("resize", render);
      render();
      renderProps();
    }

    function tool(key, icon, label) {
      return '<button type="button" class="ge-tool" data-ge="add-' + key + '"><span aria-hidden="true">' + esc(icon) + "</span>" + esc(label) + "</button>";
    }
    function fieldLabel(key) {
      return {
        to: L("Pour (bénéficiaire)", "For (recipient)", "Voor (ontvanger)"), from: L("De la part de", "From", "Van"), message: L("Petit mot", "Short note", "Berichtje"),
        session: L("Séance offerte", "Session given", "Geschonken shoot"), package: L("Forfait", "Package", "Pakket"), duration: L("Durée", "Duration", "Duur"),
        value: L("Valeur", "Value", "Waarde"), code: L("Code du bon", "Card code", "Code van de bon"), validity: L("Valable jusqu'au", "Valid until", "Geldig tot"),
        studio: L("Nom du studio", "Studio name", "Naam van de studio"), website: L("Adresse de la page du bon", "Card page address", "Adres van de bonpagina"),
        email: L("E-mail du studio", "Studio email", "E-mail van de studio"), phone: L("Téléphone du studio", "Studio phone", "Telefoon van de studio"),
      }[key] || key;
    }
    function fieldButtons() {
      return FONTS.fields.map(function (key) {
        return '<button type="button" data-field="' + key + '"><span>' + esc(fieldLabel(key)) + "</span><code>{" + esc(FIELD_NAMES[lang][key] || key) + "}</code></button>";
      }).join("");
    }

    function selectedEl() {
      return state.doc.elements.filter(function (el) { return el.id === state.selected; })[0] || null;
    }
    function page() { return pageOf(state.doc); }

    function render() {
      if (!svgBox) return;
      var p = page();
      scale = svgBox.clientWidth ? svgBox.clientWidth / p.w : 1;
      svgBox.innerHTML = renderSvg(state.doc, values, { editable: true, selected: selectedEl(), scale: scale, guides: state.guides,
        label: L("Aperçu du bon", "Card preview", "Voorbeeld van de bon") });
    }

    function commit() {
      var snap = JSON.stringify(state.doc);
      if (state.history[state.history.length - 1] !== snap) {
        state.history.push(snap);
        if (state.history.length > 100) state.history.shift();
        state.future = [];
      }
    }
    function restore(snap) {
      state.doc = JSON.parse(snap);
      if (!selectedEl()) state.selected = "";
      render();
      renderProps();
    }

    function add(el) {
      state.doc.elements.push(el);
      state.selected = el.id;
      commit();
      render();
      renderProps();
    }
    function centred(w, h) {
      var p = page();
      return { x: Math.round((p.w - w) / 2), y: Math.round((p.h - h) / 2) };
    }

    function insertField(key) {
      var token = "{" + key + "}";
      var el = selectedEl();
      if (el && el.type === "text") {
        var ta = props.querySelector("#ge-p-text");
        var display = toDisplay(token, lang);
        if (ta) {
          var start = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
          var end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
          ta.value = ta.value.slice(0, start) + display + ta.value.slice(end);
          el.text = toStored(ta.value);
        } else el.text += token;
        commit();
        render();
        renderProps();
        return;
      }
      var c = centred(260, 28);
      add(text(c.x, c.y, 260, 28, token, { size: 14, align: "center" }));
    }

    function action(name, btn) {
      var c;
      if (name === "close") return close(false);
      if (name === "save") return save();
      if (name === "preview") return preview();
      if (name === "undo" && state.history.length > 1) { state.future.push(state.history.pop()); return restore(state.history[state.history.length - 1]); }
      if (name === "redo" && state.future.length) { var snap = state.future.pop(); state.history.push(snap); return restore(snap); }
      if (name === "fields") {
        var menu = root.querySelector(".ge-menu");
        menu.hidden = !menu.hidden;
        btn.setAttribute("aria-expanded", String(!menu.hidden));
        return;
      }
      if (name === "add-text") { c = centred(240, 30); return add(text(c.x, c.y, 240, 30, L("Votre texte", "Your text", "Je tekst"), { size: 18, align: "center" })); }
      if (name === "add-rect") { c = centred(160, 100); return add(shape("rect", c.x, c.y, 160, 100, { fill: "#e8c9bd" })); }
      if (name === "add-ellipse") { c = centred(110, 110); return add(shape("ellipse", c.x, c.y, 110, 110, { fill: "#e8c9bd" })); }
      if (name === "add-line") { c = centred(200, 4); return add(shape("line", c.x, c.y, 200, 4, { stroke: "#2b2521", strokeWidth: 1 })); }
      if (name === "add-qr") { c = centred(100, 100); return add(qr(c.x, c.y, 100)); }
      if (name === "add-image") { state.uploadFor = "element"; return root.querySelector("#ge-file").click(); }
      if (name === "bg-image") { state.uploadFor = "background"; return root.querySelector("#ge-file").click(); }
    }

    function onFile(e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      var target = state.uploadFor;
      var replacing = target === "replace" ? selectedEl() : null;
      var form = new FormData();
      form.append("file", file);
      options.toast(L("Envoi de l'image…", "Uploading the image…", "Afbeelding wordt verstuurd…"));
      fetch("/local/giftcards/designs/images", { method: "POST", body: form, credentials: "same-origin" })
        .then(function (res) { return res.json().then(function (body) { if (!res.ok) throw new Error(body.error || "Erreur"); return body; }); })
        .then(function (body) {
          var img = new Image();
          img.onload = function () { placeImage(body.imageId, img.naturalWidth, img.naturalHeight, target, replacing); };
          img.onerror = function () { placeImage(body.imageId, 4, 3, target, replacing); };
          img.src = imageUrl(body.imageId);
        })
        .catch(function (err) { options.toast(options.serverText ? options.serverText(err.message) : err.message, true); });
    }
    function placeImage(imageId, nw, nh, target, replacing) {
      if (target === "background") {
        state.doc.background.imageId = imageId;
        commit();
        render();
        renderProps();
        return;
      }
      if (replacing) {
        replacing.imageId = imageId;
        commit();
        render();
        renderProps();
        return;
      }
      var p = page();
      var k = Math.min(p.w * 0.45 / nw, p.h * 0.6 / nh);
      var w = Math.round(nw * k);
      var h = Math.round(nh * k);
      var c = centred(w, h);
      add({ id: uid(), type: "image", x: c.x, y: c.y, w: w, h: h, imageId: imageId, fit: "cover", opacity: 1 });
    }

    /* Déplacer, redimensionner (souris, doigt, stylet). */
    function point(e) {
      var svg = svgBox.querySelector("svg");
      var r = svg.getBoundingClientRect();
      var p = page();
      return { x: (e.clientX - r.left) * p.w / r.width, y: (e.clientY - r.top) * p.h / r.height };
    }
    function onDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      var handle = e.target.closest ? e.target.closest("[data-handle]") : null;
      var group = e.target.closest ? e.target.closest("[data-id]") : null;
      if (!handle && !group) {
        if (state.selected) { state.selected = ""; render(); renderProps(); }
        return;
      }
      if (group && !handle) {
        var id = group.getAttribute("data-id");
        if (state.selected !== id) { state.selected = id; render(); renderProps(); }
      }
      var el = selectedEl();
      if (!el) return;
      e.preventDefault();
      var start = point(e);
      state.drag = { mode: handle ? handle.getAttribute("data-handle") : "move", start: start, orig: { x: el.x, y: el.y, w: el.w, h: el.h }, moved: false };
      svgBox.setPointerCapture(e.pointerId);
      svgBox.addEventListener("pointermove", onMove);
      svgBox.addEventListener("pointerup", onUp);
      svgBox.addEventListener("pointercancel", onUp);
    }
    function snap(value, targets, threshold) {
      var best = null;
      targets.forEach(function (t) { if (Math.abs(t - value) <= threshold && (best === null || Math.abs(t - value) < Math.abs(best - value))) best = t; });
      return best;
    }
    function onMove(e) {
      var d = state.drag;
      if (!d) return;
      var el = selectedEl();
      var p = point(e);
      var dx = p.x - d.start.x;
      var dy = p.y - d.start.y;
      if (!d.moved && Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) return;
      d.moved = true;
      var o = d.orig;
      var pg = page();
      var threshold = 5 / scale;
      var guides = [];
      if (d.mode === "move") {
        var x = o.x + dx;
        var y = o.y + dy;
        var xs = [0, pg.w / 2, pg.w];
        var ys = [0, pg.h / 2, pg.h];
        state.doc.elements.forEach(function (other) {
          if (other.id === el.id) return;
          xs.push(other.x, other.x + other.w / 2, other.x + other.w);
          ys.push(other.y, other.y + other.h / 2, other.y + other.h);
        });
        var bestX = null;
        [[0, x], [o.w / 2, x + o.w / 2], [o.w, x + o.w]].forEach(function (pair) {
          var s = snap(pair[1], xs, threshold);
          if (s !== null && (bestX === null || Math.abs(s - pair[1]) < Math.abs(bestX.s - bestX.v))) bestX = { s: s, v: pair[1], off: pair[0] };
        });
        if (bestX) { x = bestX.s - bestX.off; guides.push({ x: bestX.s }); }
        var bestY = null;
        [[0, y], [o.h / 2, y + o.h / 2], [o.h, y + o.h]].forEach(function (pair) {
          var s = snap(pair[1], ys, threshold);
          if (s !== null && (bestY === null || Math.abs(s - pair[1]) < Math.abs(bestY.s - bestY.v))) bestY = { s: s, v: pair[1], off: pair[0] };
        });
        if (bestY) { y = bestY.s - bestY.off; guides.push({ y: bestY.s }); }
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) y = o.y; else x = o.x; }
        el.x = Math.round(x * 2) / 2;
        el.y = Math.round(y * 2) / 2;
      } else {
        var m = d.mode;
        var nx = o.x, ny = o.y, nw = o.w, nh = o.h;
        if (m.indexOf("e") >= 0) nw = Math.max(8, o.w + dx);
        if (m.indexOf("w") >= 0) { nw = Math.max(8, o.w - dx); nx = o.x + o.w - nw; }
        if (m.indexOf("s") >= 0) nh = Math.max(4, o.h + dy);
        if (m.indexOf("n") >= 0) { nh = Math.max(4, o.h - dy); ny = o.y + o.h - nh; }
        // QR code carré ; images et ronds gardent leurs proportions avec Maj.
        if (el.type === "qr" || ((e.shiftKey || el.type === "image") && m.length === 2)) {
          var ratio = o.w / o.h;
          if (el.type === "qr") ratio = 1;
          if (nw / nh > ratio) nw = nh * ratio; else nh = nw / ratio;
          if (m.indexOf("w") >= 0) nx = o.x + o.w - nw;
          if (m.indexOf("n") >= 0) ny = o.y + o.h - nh;
        }
        el.x = Math.round(nx * 2) / 2;
        el.y = Math.round(ny * 2) / 2;
        el.w = Math.round(nw * 2) / 2;
        el.h = Math.round(nh * 2) / 2;
      }
      state.guides = guides;
      render();
    }
    function onUp(e) {
      svgBox.removeEventListener("pointermove", onMove);
      svgBox.removeEventListener("pointerup", onUp);
      svgBox.removeEventListener("pointercancel", onUp);
      try { svgBox.releasePointerCapture(e.pointerId); } catch (err) { /* déjà relâché */ }
      var moved = state.drag && state.drag.moved;
      state.drag = null;
      state.guides = null;
      if (moved) { commit(); renderProps(); }
      render();
    }

    function onKey(e) {
      if (!root.isConnected) return;
      var tag = (e.target.tagName || "").toLowerCase();
      var typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); action(e.shiftKey ? "redo" : "undo"); return; }
      if (mod && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); action("redo"); return; }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (state.selected) { state.selected = ""; render(); renderProps(); } else if (state.doc) close(false); else close(true);
        return;
      }
      if (typing || !state.doc) return;
      var el = selectedEl();
      if (!el) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return removeSelected(); }
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); return duplicateSelected(); }
      var step = e.shiftKey ? 10 : 1;
      var moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) {
        e.preventDefault();
        el.x += moves[e.key][0];
        el.y += moves[e.key][1];
        commit();
        render();
      }
    }
    document.addEventListener("keydown", onKey, true);

    function removeSelected() {
      state.doc.elements = state.doc.elements.filter(function (el) { return el.id !== state.selected; });
      state.selected = "";
      commit();
      render();
      renderProps();
    }
    function duplicateSelected() {
      var el = selectedEl();
      if (!el) return;
      var copy = clone(el);
      copy.id = uid();
      copy.x += 12;
      copy.y += 12;
      add(copy);
    }
    function reorder(delta) {
      var list = state.doc.elements;
      var i = list.indexOf(selectedEl());
      var j = Math.max(0, Math.min(list.length - 1, i + delta));
      if (i < 0 || i === j) return;
      list.splice(j, 0, list.splice(i, 1)[0]);
      commit();
      render();
    }

    /* Panneau des propriétés. */
    function swatches(prop, current, allowNone) {
      return '<div class="ge-swatches" data-prop="' + prop + '">' +
        (allowNone ? '<button type="button" class="ge-swatch ge-swatch-none' + (!current ? " is-on" : "") + '" data-color="" title="' + esc(L("Aucune", "None", "Geen")) + '"></button>' : "") +
        SWATCHES.map(function (c) {
          return '<button type="button" class="ge-swatch' + (c === current ? " is-on" : "") + '" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>';
        }).join("") +
        '<input type="color" value="' + (current || "#ffffff") + '" data-color-input aria-label="' + esc(L("Autre couleur", "Other colour", "Andere kleur")) + '"/></div>';
    }
    function range(prop, label, value, min, max, step, unit) {
      return '<label class="ge-field"><span>' + esc(label) + ' <output>' + fmt(value) + (unit || "") + '</output></span><input type="range" data-prop="' + prop + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"/></label>';
    }
    function seg(prop, current, items) {
      return '<div class="ge-seg" role="group" data-prop="' + prop + '">' + items.map(function (it) {
        return '<button type="button" data-value="' + it[0] + '" aria-pressed="' + (current === it[0]) + '" title="' + esc(it[2] || it[1]) + '">' + esc(it[1]) + "</button>";
      }).join("") + "</div>";
    }

    function renderProps() {
      var el = selectedEl();
      var html = "";
      if (!el) {
        var bg = state.doc.background;
        html += "<h3>" + esc(L("Page", "Page", "Pagina")) + "</h3>" +
          '<div class="ge-field"><span>' + esc(L("Format A5", "A5 format", "A5-formaat")) + "</span>" +
          seg("orientation", state.doc.orientation, [["landscape", L("Paysage", "Landscape", "Liggend")], ["portrait", L("Portrait", "Portrait", "Staand")]]) + "</div>" +
          '<div class="ge-field"><span>' + esc(L("Couleur du fond", "Background colour", "Achtergrondkleur")) + "</span>" + swatches("bg", bg.color, false) + "</div>" +
          '<div class="ge-field"><span>' + esc(L("Image de fond", "Background image", "Achtergrondafbeelding")) + "</span>" +
          '<div class="ge-row"><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="bg-image">' + esc(bg.imageId ? L("Remplacer", "Replace", "Vervangen") : L("Ajouter une image", "Add an image", "Afbeelding toevoegen")) + "</button>" +
          (bg.imageId ? '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="bg-remove">' + esc(L("Retirer", "Remove", "Verwijderen")) + "</button>" : "") + "</div></div>" +
          (bg.imageId ? range("bgOpacity", L("Opacité de l'image", "Image opacity", "Dekking van de afbeelding"), Math.round((bg.opacity == null ? 1 : bg.opacity) * 100), 5, 100, 5, " %") : "") +
          '<p class="ge-tip">' + esc(L("Astuce : sélectionnez un élément pour changer sa police, sa couleur ou sa taille. Suppr pour l'effacer, Ctrl+D pour le dupliquer, flèches pour l'ajuster.",
            "Tip: select an element to change its font, colour or size. Delete to remove it, Ctrl+D to duplicate it, arrow keys to nudge it.",
            "Tip: selecteer een element om lettertype, kleur of grootte te wijzigen. Delete om het te verwijderen, Ctrl+D om het te dupliceren, pijltjestoetsen om het te verschuiven.")) + "</p>";
      } else {
        var titles = { text: L("Texte", "Text", "Tekst"), image: L("Image", "Image", "Afbeelding"), qr: L("QR code", "QR code", "QR-code"),
          rect: L("Rectangle", "Rectangle", "Rechthoek"), ellipse: L("Cercle", "Circle", "Cirkel"), line: L("Trait", "Line", "Lijn") };
        html += "<h3>" + esc(titles[el.type === "shape" ? el.shape : el.type]) + "</h3>";
        if (el.type === "text") {
          var fam = FONTS.families.filter(function (f) { return f.key === el.font; })[0] || FONTS.families[0];
          html += '<label class="ge-field"><span>' + esc(L("Texte", "Text", "Tekst")) + '</span><textarea id="ge-p-text" rows="3" maxlength="800">' + esc(toDisplay(el.text, lang)) + "</textarea></label>" +
            '<p class="ge-tip">' + esc(L("Les champs entre accolades, comme {pour}, sont remplis pour chaque bon ; une ligne dont les champs sont vides disparaît.",
              "Fields in braces, like {to}, are filled in for each card; a line whose fields are empty disappears.",
              "Velden tussen accolades, zoals {voor}, worden per bon ingevuld; een regel met alleen lege velden verdwijnt.")) + "</p>" +
            '<label class="ge-field"><span>' + esc(L("Police", "Font", "Lettertype")) + '</span><select data-prop="font">' + FONTS.families.map(function (f) {
              return '<option value="' + f.key + '"' + (f.key === el.font ? " selected" : "") + ' style="font-family:hpx-' + f.key + '-regular">' + esc(f.label) + "</option>";
            }).join("") + "</select></label>" +
            (fam.styles.length > 1 ? '<div class="ge-field"><span>' + esc(L("Style", "Style", "Stijl")) + "</span>" + seg("style", el.style, fam.styles.map(function (s) {
              return [s, s === "bold" ? L("Gras", "Bold", "Vet") : s === "italic" ? L("Italique", "Italic", "Cursief") : L("Normal", "Regular", "Normaal")];
            })) + "</div>" : "") +
            range("size", L("Taille", "Size", "Grootte"), el.size, 5, 120, 0.5, " pt") +
            '<div class="ge-field"><span>' + esc(L("Couleur", "Colour", "Kleur")) + "</span>" + swatches("color", el.color, false) + "</div>" +
            '<div class="ge-field"><span>' + esc(L("Alignement", "Alignment", "Uitlijning")) + "</span>" +
            seg("align", el.align, [["left", "⇤", L("À gauche", "Left", "Links")], ["center", "↔", L("Centré", "Centred", "Gecentreerd")], ["right", "⇥", L("À droite", "Right", "Rechts")]]) +
            seg("valign", el.valign, [["top", "⤒", L("En haut", "Top", "Boven")], ["middle", "↕", L("Au milieu", "Middle", "Midden")], ["bottom", "⤓", L("En bas", "Bottom", "Onder")]]) + "</div>" +
            range("lineHeight", L("Interligne", "Line spacing", "Regelafstand"), el.lineHeight, 0.8, 2.5, 0.05, "") +
            range("spacing", L("Espacement des lettres", "Letter spacing", "Letterafstand"), el.spacing, 0, 12, 0.25, " pt") +
            '<label class="ad-check ge-check"><input type="checkbox" data-prop="upper"' + (el.upper ? " checked" : "") + "/> " + esc(L("Tout en majuscules", "All capitals", "Alles in hoofdletters")) + "</label>";
        } else if (el.type === "image") {
          html += '<div class="ge-row"><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="replace">' + esc(L("Remplacer l'image", "Replace the image", "Afbeelding vervangen")) + "</button></div>" +
            '<div class="ge-field"><span>' + esc(L("Cadrage", "Framing", "Uitsnede")) + "</span>" +
            seg("fit", el.fit, [["cover", L("Remplir", "Fill", "Vullen")], ["contain", L("Entière", "Whole", "Volledig")]]) + "</div>";
        } else if (el.type === "shape") {
          if (el.shape !== "line") html += '<div class="ge-field"><span>' + esc(L("Remplissage", "Fill", "Opvulling")) + "</span>" + swatches("fill", el.fill, true) + "</div>";
          html += '<div class="ge-field"><span>' + esc(el.shape === "line" ? L("Couleur", "Colour", "Kleur") : L("Contour", "Outline", "Rand")) + "</span>" + swatches("stroke", el.stroke, el.shape !== "line") + "</div>" +
            range("strokeWidth", L("Épaisseur", "Thickness", "Dikte"), el.strokeWidth, el.shape === "line" ? 0.25 : 0, 12, 0.25, " pt");
          if (el.shape === "rect") html += range("radius", L("Coins arrondis", "Rounded corners", "Afgeronde hoeken"), el.radius, 0, 120, 1, " pt");
        } else if (el.type === "qr") {
          html += '<p class="ge-tip">' + esc(L("Mène à la page du bon. Gardez une couleur foncée sur fond clair pour qu'il se scanne bien.",
            "Leads to the card's page. Keep a dark colour on a light background so it scans well.",
            "Leidt naar de pagina van de bon. Houd een donkere kleur op een lichte achtergrond zodat hij goed scant.")) + "</p>" +
            '<div class="ge-field"><span>' + esc(L("Couleur", "Colour", "Kleur")) + "</span>" + swatches("color", el.color, false) + "</div>" +
            '<div class="ge-field"><span>' + esc(L("Fond", "Background", "Achtergrond")) + "</span>" + swatches("background", el.background, true) + "</div>";
        }
        html += range("opacity", L("Opacité", "Opacity", "Dekking"), Math.round(el.opacity * 100), 5, 100, 5, " %") +
          '<div class="ge-field"><span>' + esc(L("Position", "Position", "Positie")) + '</span><div class="ge-row">' +
          '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="center-x">' + esc(L("Centrer ↔", "Centre ↔", "Centreren ↔")) + "</button>" +
          '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="center-y">' + esc(L("Centrer ↕", "Centre ↕", "Centreren ↕")) + "</button>" +
          '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="front">' + esc(L("Devant", "Forward", "Naar voren")) + "</button>" +
          '<button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="back">' + esc(L("Derrière", "Backward", "Naar achteren")) + "</button></div></div>" +
          '<div class="ge-row ge-row-end"><button type="button" class="ad-btn ad-btn-small ad-btn-ghost" data-ge-act="duplicate">' + esc(L("Dupliquer", "Duplicate", "Dupliceren")) + "</button>" +
          '<button type="button" class="ad-btn ad-btn-small ad-btn-danger" data-ge-act="delete">' + esc(L("Supprimer", "Delete", "Verwijderen")) + "</button></div>";
      }
      props.innerHTML = html;
      bindProps(el);
    }

    function setProp(el, prop, value, final) {
      if (!el) {
        if (prop === "bg") state.doc.background.color = value;
        else if (prop === "bgOpacity") state.doc.background.opacity = value / 100;
        else if (prop === "orientation" && value !== state.doc.orientation) {
          // Les éléments gardent leur place relative sur la page tournée.
          var from = page();
          state.doc.orientation = value;
          var to = page();
          state.doc.elements.forEach(function (it) {
            it.x = Math.round((it.x + it.w / 2) * to.w / from.w - it.w / 2);
            it.y = Math.round((it.y + it.h / 2) * to.h / from.h - it.h / 2);
          });
          svgBox.className = "ge-board ge-" + value;
        }
      } else if (prop === "opacity") el.opacity = value / 100;
      else el[prop] = value;
      if (el && prop === "font") {
        var fam = FONTS.families.filter(function (f) { return f.key === value; })[0];
        if (fam && fam.styles.indexOf(el.style) < 0) el.style = "regular";
      }
      render();
      if (final) { commit(); if (prop === "font" || prop === "orientation") renderProps(); }
    }

    function bindProps(el) {
      props.querySelectorAll("[data-ge-act]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var act = btn.getAttribute("data-ge-act");
          var p = page();
          if (act === "bg-image") return action("bg-image");
          if (act === "bg-remove") { state.doc.background.imageId = ""; commit(); render(); return renderProps(); }
          if (act === "replace") { state.uploadFor = "replace"; return root.querySelector("#ge-file").click(); }
          if (act === "delete") return removeSelected();
          if (act === "duplicate") return duplicateSelected();
          if (act === "front") return reorder(1);
          if (act === "back") return reorder(-1);
          if (act === "center-x") el.x = Math.round((p.w - el.w) / 2 * 2) / 2;
          if (act === "center-y") el.y = Math.round((p.h - el.h) / 2 * 2) / 2;
          commit();
          render();
        });
      });
      var ta = props.querySelector("#ge-p-text");
      if (ta) {
        ta.addEventListener("input", function () { el.text = toStored(ta.value); render(); });
        ta.addEventListener("change", function () { commit(); });
      }
      props.querySelectorAll("select[data-prop]").forEach(function (sel) {
        sel.addEventListener("change", function () { setProp(el, sel.getAttribute("data-prop"), sel.value, true); });
      });
      props.querySelectorAll("input[type=range][data-prop]").forEach(function (input) {
        var out = input.parentNode.querySelector("output");
        var unit = (out.textContent.match(/[^\d.,-]+$/) || [""])[0];
        input.addEventListener("input", function () {
          out.textContent = fmt(Number(input.value)) + unit;
          setProp(el, input.getAttribute("data-prop"), Number(input.value), false);
        });
        input.addEventListener("change", function () { commit(); });
      });
      props.querySelectorAll("input[type=checkbox][data-prop]").forEach(function (input) {
        input.addEventListener("change", function () { setProp(el, input.getAttribute("data-prop"), input.checked, true); });
      });
      props.querySelectorAll(".ge-seg").forEach(function (group) {
        group.querySelectorAll("button").forEach(function (btn) {
          btn.addEventListener("click", function () {
            group.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)); });
            setProp(el, group.getAttribute("data-prop"), btn.getAttribute("data-value"), true);
          });
        });
      });
      props.querySelectorAll(".ge-swatches").forEach(function (box) {
        var prop = box.getAttribute("data-prop");
        var mark = function (value) { box.querySelectorAll(".ge-swatch").forEach(function (b) { b.classList.toggle("is-on", b.getAttribute("data-color") === value); }); };
        box.querySelectorAll(".ge-swatch").forEach(function (btn) {
          btn.addEventListener("click", function () { mark(btn.getAttribute("data-color")); setProp(el, prop, btn.getAttribute("data-color"), true); });
        });
        var picker = box.querySelector("[data-color-input]");
        picker.addEventListener("input", function () { mark(picker.value); setProp(el, prop, picker.value, false); });
        picker.addEventListener("change", function () { commit(); });
      });
    }

    function payload() {
      return { name: (state.name || "").trim(), doc: state.doc };
    }
    function save() {
      var body = payload();
      if (!body.name) {
        options.toast(L("Donnez un nom au modèle.", "Give the design a name.", "Geef het ontwerp een naam."), true);
        root.querySelector("#ge-name").focus();
        return;
      }
      var btn = root.querySelector('[data-ge="save"]');
      btn.disabled = true;
      options.request("POST", "/giftcards/designs" + (state.id ? "/" + encodeURIComponent(state.id) : ""), body)
        .then(function (data) {
          state.id = data.savedId || state.id;
          state.saved = JSON.stringify(state.doc);
          options.toast(L("Modèle enregistré.", "Design saved.", "Ontwerp opgeslagen."));
          if (options.onSaved) options.onSaved(data);
        })
        .catch(function (err) { options.toast(options.serverText ? options.serverText(err.message) : err.message, true); })
        .then(function () { btn.disabled = false; });
    }
    function preview() {
      var win = window.open("", "_blank");
      fetch("/local/giftcards/designs/preview", {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: state.doc }),
      }).then(function (res) {
        if (!res.ok) return res.json().then(function (b) { throw new Error(b.error || "Erreur"); });
        return res.blob();
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        if (win) win.location = url; else window.open(url, "_blank");
      }).catch(function (err) {
        if (win) win.close();
        options.toast(options.serverText ? options.serverText(err.message) : err.message, true);
      });
    }

    // Pour les tests : l'état en cours.
    root.geState = state;
    if (state.doc) build(); else chooseStarter();
    return { close: close, state: state };
  }

  window.HolypixxGiftEditor = {
    open: open,
    thumbnail: thumbnail,
    loadFonts: loadFonts,
    starters: starters,
    layout: function (el, values) { return layout(el, values); },
    toDisplay: toDisplay,
    toStored: toStored,
  };
})();
