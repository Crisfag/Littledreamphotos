// Bons cadeaux personnalisés : modèles de mise en page créés par le
// photographe dans l'éditeur (onglet Bons cadeaux), puis rendus à
// l'identique dans le PDF du bon et sur sa page en ligne.
//
// Un modèle est un document JSON : une page A5 (paysage ou portrait, en
// points PDF, origine en haut à gauche), un fond (couleur, image) et des
// éléments posés dessus, dans l'ordre (le dernier au-dessus) :
//   texte  : boîte (x, y, w, h), police, graisse, taille, couleur, alignement,
//            interligne, espacement des lettres, majuscules ; le texte peut
//            contenir les champs du bon ({to}, {from}, {message}…), remplis à
//            l'émission ; il rétrécit pour tenir dans sa boîte ;
//   image  : photo ou logo du photographe (JPEG ou PNG), remplie ou entière ;
//   forme  : rectangle (coins arrondis), ellipse, trait ;
//   qr     : QR code de la page du bon.
//
// La mise en page des textes (coupure des lignes, réduction, position de
// chaque ligne) se calcule avec les largeurs des caractères des polices
// embarquées (giftfonts.js) : l'éditeur (tools/admin/gift-editor.js) fait
// exactement le même calcul, d'où un rendu identique à l'écran et au PDF.

import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, setCharacterSpacing } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { GIFT_FONT_FILES } from "./giftfonts.js";

export const PAGE_SIZES = { landscape: { w: 595.28, h: 419.53 }, portrait: { w: 419.53, h: 595.28 } };
export const MAX_ELEMENTS = 60;
export const MAX_TEXT = 800;
export const MIN_TEXT_SIZE = 5;
export const IMAGE_ID_RE = /^gdi_[A-Za-z0-9_-]{8,24}$/;

// Familles proposées, et leurs graisses disponibles.
export const GIFT_FONTS = [
  { key: "playfair", label: "Playfair Display", styles: ["regular", "bold", "italic"] },
  { key: "cormorant", label: "Cormorant Garamond", styles: ["regular", "bold", "italic"] },
  { key: "dmserif", label: "DM Serif Display", styles: ["regular"] },
  { key: "montserrat", label: "Montserrat", styles: ["regular", "bold"] },
  { key: "jost", label: "Jost", styles: ["regular", "bold"] },
  { key: "greatvibes", label: "Great Vibes", styles: ["regular"] },
  { key: "caveat", label: "Caveat", styles: ["regular", "bold"] },
];

// Champs du bon utilisables dans les textes : {to}, {from}…
export const GIFT_FIELDS = ["to", "from", "message", "session", "package", "duration", "value", "code", "validity", "studio", "website", "email", "phone"];

/* ---------- Polices : métriques ---------- */

const metricsCache = new Map();

export function fontFileKey(family, style) {
  const fam = GIFT_FONTS.find((f) => f.key === family) || GIFT_FONTS.find((f) => f.key === "montserrat");
  return `${fam.key}-${fam.styles.includes(style) ? style : "regular"}`;
}

export function parseWidths(text) {
  const widths = new Map();
  for (const pair of String(text || "").split(",")) {
    const [cp, w] = pair.split(":");
    if (cp && w) widths.set(parseInt(cp, 16), parseInt(w, 16));
  }
  return widths;
}

export function fontMetrics(fileKey) {
  if (metricsCache.has(fileKey)) return metricsCache.get(fileKey);
  const raw = GIFT_FONT_FILES[fileKey];
  if (!raw) return null;
  const m = { upm: raw.upm, ascent: raw.ascent, descent: raw.descent, missing: raw.missing, widths: parseWidths(raw.widths) };
  metricsCache.set(fileKey, m);
  return m;
}

// Ce que l'éditeur reçoit pour mesurer comme le serveur (sans les fichiers).
export function fontsForEditor() {
  const files = {};
  for (const [key, raw] of Object.entries(GIFT_FONT_FILES)) {
    files[key] = { upm: raw.upm, ascent: raw.ascent, descent: raw.descent, missing: raw.missing, widths: raw.widths };
  }
  return { families: GIFT_FONTS, files, fields: GIFT_FIELDS, pages: PAGE_SIZES };
}

export function fontBytes(fileKey) {
  const raw = GIFT_FONT_FILES[fileKey];
  if (!raw) return null;
  const binary = atob(raw.b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/* ---------- Mise en page des textes (même calcul que l'éditeur) ---------- */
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

export { fillFields, cleanForFont, textWidth, wrapText };

export function layoutText(el, values) {
  const fileKey = fontFileKey(el.font, el.style);
  return { fileKey, ...layoutTextElement(el, values, fontMetrics, fileKey) };
}

/* ---------- Validation d'un modèle ---------- */

const num = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : fallback;
};
const color = (value, fallback = "") => (/^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : fallback);

export function normalizeDesign(input) {
  if (!input || typeof input !== "object") return { error: "Mise en page illisible" };
  const orientation = input.orientation === "portrait" ? "portrait" : "landscape";
  const page = PAGE_SIZES[orientation];
  const bg = input.background && typeof input.background === "object" ? input.background : {};
  const doc = {
    v: 1,
    orientation,
    background: {
      color: color(bg.color, "#ffffff"),
      imageId: IMAGE_ID_RE.test(String(bg.imageId || "")) ? String(bg.imageId) : "",
      opacity: num(bg.opacity, 0, 1, 1),
    },
    elements: [],
  };
  const list = Array.isArray(input.elements) ? input.elements : [];
  if (list.length > MAX_ELEMENTS) return { error: `${MAX_ELEMENTS} éléments au plus par modèle` };
  const limit = Math.max(page.w, page.h) * 2;
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const base = {
      id: String(raw.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24) || Math.random().toString(36).slice(2, 10),
      x: num(raw.x, -limit, limit, 0),
      y: num(raw.y, -limit, limit, 0),
      w: num(raw.w, 1, limit, 100),
      h: num(raw.h, 1, limit, 40),
      opacity: num(raw.opacity, 0, 1, 1),
    };
    if (raw.type === "text") {
      const text = String(raw.text ?? "").slice(0, MAX_TEXT);
      const font = GIFT_FONTS.some((f) => f.key === raw.font) ? raw.font : "montserrat";
      doc.elements.push({
        ...base, type: "text", text, font,
        style: ["regular", "bold", "italic"].includes(raw.style) ? raw.style : "regular",
        size: num(raw.size, MIN_TEXT_SIZE, 160, 14),
        color: color(raw.color, "#222222"),
        align: ["left", "center", "right"].includes(raw.align) ? raw.align : "left",
        valign: ["top", "middle", "bottom"].includes(raw.valign) ? raw.valign : "top",
        lineHeight: num(raw.lineHeight, 0.8, 3, 1.25),
        spacing: num(raw.spacing, -2, 20, 0),
        upper: raw.upper === true,
      });
    } else if (raw.type === "image") {
      if (!IMAGE_ID_RE.test(String(raw.imageId || ""))) continue;
      doc.elements.push({ ...base, type: "image", imageId: String(raw.imageId), fit: raw.fit === "contain" ? "contain" : "cover" });
    } else if (raw.type === "shape") {
      const shape = ["rect", "ellipse", "line"].includes(raw.shape) ? raw.shape : "rect";
      doc.elements.push({
        ...base, type: "shape", shape,
        fill: shape === "line" ? "" : color(raw.fill),
        stroke: color(raw.stroke, shape === "line" ? "#222222" : ""),
        strokeWidth: num(raw.strokeWidth, 0, 40, shape === "line" ? 1 : 0),
        radius: shape === "rect" ? num(raw.radius, 0, 300, 0) : 0,
      });
    } else if (raw.type === "qr") {
      const size = num(raw.w, 30, limit, 110);
      doc.elements.push({ ...base, w: size, h: size, type: "qr", color: color(raw.color, "#222222"), background: color(raw.background) });
    }
  }
  return { doc };
}

export function designImageIds(doc) {
  const ids = new Set();
  if (doc?.background?.imageId) ids.add(doc.background.imageId);
  for (const el of doc?.elements || []) if (el.type === "image") ids.add(el.imageId);
  return [...ids];
}

export function parseDesign(json) {
  if (!json) return null;
  try {
    const { doc } = normalizeDesign(JSON.parse(json));
    return doc || null;
  } catch {
    return null;
  }
}

/* ---------- Rendu SVG (page du bon en ligne) ---------- */

const escapeXml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => String(Math.round(n * 100) / 100);

function roundRectPath(w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!rr) return `M0 0 H${fmt(w)} V${fmt(h)} H0 Z`;
  return `M${fmt(rr)} 0 H${fmt(w - rr)} A${fmt(rr)} ${fmt(rr)} 0 0 1 ${fmt(w)} ${fmt(rr)} V${fmt(h - rr)} A${fmt(rr)} ${fmt(rr)} 0 0 1 ${fmt(w - rr)} ${fmt(h)} H${fmt(rr)} A${fmt(rr)} ${fmt(rr)} 0 0 1 0 ${fmt(h - rr)} V${fmt(rr)} A${fmt(rr)} ${fmt(rr)} 0 0 1 ${fmt(rr)} 0 Z`;
}

// Trait : le long du plus grand côté de sa boîte, au milieu.
export function lineEnds(el) {
  return el.w >= el.h
    ? { x1: el.x, y1: el.y + el.h / 2, x2: el.x + el.w, y2: el.y + el.h / 2 }
    : { x1: el.x + el.w / 2, y1: el.y, x2: el.x + el.w / 2, y2: el.y + el.h };
}

export function renderDesignSvg(doc, values, { fontUrl, imageUrl, qr }) {
  const page = PAGE_SIZES[doc.orientation];
  const used = new Set();
  const parts = [];
  const bg = doc.background;
  parts.push(`<rect width="${fmt(page.w)}" height="${fmt(page.h)}" fill="${bg.color}"/>`);
  if (bg.imageId) {
    parts.push(`<image href="${escapeXml(imageUrl(bg.imageId))}" width="${fmt(page.w)}" height="${fmt(page.h)}" preserveAspectRatio="xMidYMid slice" opacity="${bg.opacity}"/>`);
  }
  doc.elements.forEach((el, index) => {
    const op = el.opacity < 1 ? ` opacity="${el.opacity}"` : "";
    if (el.type === "text") {
      const lay = layoutText(el, values);
      used.add(lay.fileKey);
      for (const line of lay.lines) {
        parts.push(`<text x="${fmt(line.x)}" y="${fmt(line.baseline)}" font-family="hpx-${lay.fileKey}" font-size="${fmt(lay.size)}" fill="${el.color}"` +
          `${lay.spacing ? ` letter-spacing="${fmt(lay.spacing)}"` : ""}${op} xml:space="preserve">${escapeXml(line.text)}</text>`);
      }
    } else if (el.type === "image") {
      const clipId = `c${index}`;
      parts.push(`<clipPath id="${clipId}"><rect x="${fmt(el.x)}" y="${fmt(el.y)}" width="${fmt(el.w)}" height="${fmt(el.h)}"/></clipPath>` +
        `<image href="${escapeXml(imageUrl(el.imageId))}" x="${fmt(el.x)}" y="${fmt(el.y)}" width="${fmt(el.w)}" height="${fmt(el.h)}" clip-path="url(#${clipId})"` +
        ` preserveAspectRatio="${el.fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"}"${op}/>`);
    } else if (el.type === "shape") {
      const paint = `fill="${el.fill || "none"}"${el.stroke && el.strokeWidth ? ` stroke="${el.stroke}" stroke-width="${fmt(el.strokeWidth)}"` : ""}${op}`;
      if (el.shape === "ellipse") parts.push(`<ellipse cx="${fmt(el.x + el.w / 2)}" cy="${fmt(el.y + el.h / 2)}" rx="${fmt(el.w / 2)}" ry="${fmt(el.h / 2)}" ${paint}/>`);
      else if (el.shape === "line") {
        const l = lineEnds(el);
        parts.push(`<line x1="${fmt(l.x1)}" y1="${fmt(l.y1)}" x2="${fmt(l.x2)}" y2="${fmt(l.y2)}" stroke="${el.stroke || "#222222"}" stroke-width="${fmt(el.strokeWidth || 1)}"${op}/>`);
      } else parts.push(`<path transform="translate(${fmt(el.x)} ${fmt(el.y)})" d="${roundRectPath(el.w, el.h, el.radius)}" ${paint}/>`);
    } else if (el.type === "qr" && qr) {
      if (el.background) parts.push(`<rect x="${fmt(el.x - el.w * 0.06)}" y="${fmt(el.y - el.w * 0.06)}" width="${fmt(el.w * 1.12)}" height="${fmt(el.w * 1.12)}" fill="${el.background}"${op}/>`);
      parts.push(`<path transform="translate(${fmt(el.x)} ${fmt(el.y)}) scale(${fmt(el.w / qr.size * 1000) / 1000})" d="${qr.path}" fill="${el.color}"${op}/>`);
    }
  });
  const faces = [...used].map((key) => `@font-face{font-family:"hpx-${key}";src:url("${escapeXml(fontUrl(key))}") format("truetype");}`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(page.w)} ${fmt(page.h)}" role="img" style="font-kerning:none;font-variant-ligatures:none">` +
    (faces ? `<style>${faces}</style>` : "") + parts.join("") + "</svg>";
}

/* ---------- Rendu PDF ---------- */

const pdfColor = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

function isPng(bytes) {
  return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}
export function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
export function isDesignImage(bytes) {
  return isPng(bytes) || isJpeg(bytes);
}

// Image posée dans sa boîte : remplie (rognée) ou entière.
function drawImageIn(page, H, image, box, fit, opacity) {
  const scale = fit === "contain" ? Math.min(box.w / image.width, box.h / image.height) : Math.max(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  const x = box.x + (box.w - w) / 2;
  const top = box.y + (box.h - h) / 2;
  page.pushOperators(pushGraphicsState(), rectangle(box.x, H - box.y - box.h, box.w, box.h), clip(), endPath());
  page.drawImage(image, { x, y: H - top - h, width: w, height: h, opacity });
  page.pushOperators(popGraphicsState());
}

// loadImage(imageId) → Uint8Array (JPEG ou PNG) ou null (image retirée : ignorée).
export async function buildDesignedPdf(doc, values, { title = "Bon cadeau", qrMatrix = null, loadImage = async () => null } = {}) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  const size = PAGE_SIZES[doc.orientation];
  const page = pdf.addPage([size.w, size.h]);
  const H = size.h;
  const fonts = new Map();
  const fontFor = async (key) => {
    if (!fonts.has(key)) fonts.set(key, await pdf.embedFont(fontBytes(key), { subset: false }));
    return fonts.get(key);
  };
  const images = new Map();
  const imageFor = async (id) => {
    if (!images.has(id)) {
      let embedded = null;
      try {
        const bytes = await loadImage(id);
        if (bytes && isPng(bytes)) embedded = await pdf.embedPng(bytes);
        else if (bytes && isJpeg(bytes)) embedded = await pdf.embedJpg(bytes);
      } catch (err) {
        console.error("Bon cadeau : image illisible", id, err);
      }
      images.set(id, embedded);
    }
    return images.get(id);
  };

  page.drawRectangle({ x: 0, y: 0, width: size.w, height: size.h, color: pdfColor(doc.background.color) });
  if (doc.background.imageId) {
    const image = await imageFor(doc.background.imageId);
    if (image) drawImageIn(page, H, image, { x: 0, y: 0, w: size.w, h: size.h }, "cover", doc.background.opacity);
  }

  for (const el of doc.elements) {
    if (el.type === "text") {
      const lay = layoutText(el, values);
      if (!lay.lines.length) continue;
      const font = await fontFor(lay.fileKey);
      if (lay.spacing) page.pushOperators(setCharacterSpacing(lay.spacing));
      for (const line of lay.lines) {
        page.drawText(line.text, { x: line.x, y: H - line.baseline, size: lay.size, font, color: pdfColor(el.color), opacity: el.opacity });
      }
      if (lay.spacing) page.pushOperators(setCharacterSpacing(0));
    } else if (el.type === "image") {
      const image = await imageFor(el.imageId);
      if (image) drawImageIn(page, H, image, el, el.fit, el.opacity);
    } else if (el.type === "shape") {
      const stroke = el.stroke && el.strokeWidth ? { borderColor: pdfColor(el.stroke), borderWidth: el.strokeWidth, borderOpacity: el.opacity } : {};
      const fill = el.fill ? { color: pdfColor(el.fill), opacity: el.opacity } : {};
      if (el.shape === "ellipse") {
        page.drawEllipse({ x: el.x + el.w / 2, y: H - el.y - el.h / 2, xScale: el.w / 2, yScale: el.h / 2, ...fill, ...stroke });
      } else if (el.shape === "line") {
        const l = lineEnds(el);
        page.drawLine({ start: { x: l.x1, y: H - l.y1 }, end: { x: l.x2, y: H - l.y2 }, thickness: el.strokeWidth || 1, color: pdfColor(el.stroke || "#222222"), opacity: el.opacity });
      } else if (el.radius > 0) {
        page.drawSvgPath(roundRectPath(el.w, el.h, el.radius), { x: el.x, y: H - el.y, ...fill, ...stroke });
      } else if (el.fill || stroke.borderWidth) {
        page.drawRectangle({ x: el.x, y: H - el.y - el.h, width: el.w, height: el.h, ...fill, ...stroke });
      }
    } else if (el.type === "qr" && qrMatrix) {
      if (el.background) {
        const pad = el.w * 0.06;
        page.drawRectangle({ x: el.x - pad, y: H - el.y - el.h - pad, width: el.w + 2 * pad, height: el.h + 2 * pad, color: pdfColor(el.background), opacity: el.opacity });
      }
      const n = qrMatrix.length;
      const cell = el.w / n;
      qrMatrix.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          if (!row[c]) continue;
          let end = c;
          while (end + 1 < row.length && row[end + 1]) end++;
          page.drawRectangle({ x: el.x + c * cell, y: H - el.y - (r + 1) * cell - 0.2, width: (end - c + 1) * cell, height: cell + 0.4, color: pdfColor(el.color), opacity: el.opacity });
          c = end;
        }
      });
    }
  }
  return pdf.save();
}
