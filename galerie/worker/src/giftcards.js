// Bons cadeaux : le photographe ouvre la vente sur son mini-site, avec une
// valeur minimum et une durée de validité ; un client offre une séance (une
// de ses formules, et son forfait s'il y en a plusieurs) ou une valeur
// libre, au montant de son choix tant qu'il atteint le minimum, avec « de la
// part de », « pour » et un petit mot. Il paie par Stripe, directement sur le
// compte du photographe (comme l'acompte d'une réservation), et reçoit le
// bon en PDF à imprimer ou à transférer.
//
// Le bon porte un code (8 caractères sans 0/O ni 1/I) et un QR code vers sa
// page privée, sur l'adresse du studio quand il en a une : la personne qui
// le reçoit scanne, ou tape l'adresse imprimée et le code, et découvre ce
// qui lui est offert (séance, durée, forfait, compris, petit mot, validité).
// Le photographe suit ses bons, les marque comme utilisés à la séance, et
// peut en émettre à la main (vendu en studio, offert…).
//
//   Public (mini-site)  /api/giftcard/:handle                  réglages et formules offrables
//                       /api/giftcard/:handle/buy              acheter (→ paiement Stripe)
//                       /api/giftcard/:handle/order/:id        retour de Stripe
//   Public (le bon)     /api/gift/:code[/pdf|/image]           page privée, PDF, image de la séance
//   Photographe         /api/admin/giftcards[/settings|/manual|/:id/redeem|/:id/cancel|/:id/pdf]
//                       /api/admin/giftcards/designs[…]         modèles de mise en page (giftdesign.js)
//   Polices des modèles /api/giftfonts/:fichier.ttf

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCodeCore from "qrcode/lib/core/qrcode.js";
import { json, fail } from "./http.js";
import { randomBytes, b64url, hashIp } from "./auth.js";
import { hasFeature, featureRefusal } from "./subscription.js";
import { publishedPortfolioByHandle, cleanLine, cleanText, displayName, portfolioUrls, bookingEntryUrl } from "./portfolio.js";
import { parseTiers, localToEpoch, serveOfferImage, BOOKING_TIME_ZONE, createManualBooking, openPrivateSlotAt } from "./booking.js";
import { createCheckoutSession, retrieveCheckoutSession } from "./stripe.js";
import { paymentFeeCents } from "./fees.js";
import { sendGiftCardToBuyer, sendGiftCardToRecipient, sendGiftCardSoldNotice, sendGiftCardOpened } from "./notify.js";
import { ensureClientRecord } from "./clients.js";
import { languageForClient } from "./mailing.js";
import { pick } from "./i18n.js";
import { openPoolFromSite, handlePoolAdmin, poolsForAdmin, defaultDeadlineDay } from "./pools.js";
import {
  normalizeDesign, parseDesign, designImageIds, buildDesignedPdf, renderDesignSvg, fontsForEditor, fontBytes, layoutText,
  isDesignImage, isJpeg, IMAGE_ID_RE, GIFT_FIELDS,
} from "./giftdesign.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_AMOUNT_CENTS = 1000;
const MAX_AMOUNT_CENTS = 500000;
const DEFAULT_MIN_CENTS = 5000;
const DEFAULT_VALIDITY_MONTHS = 12;
const CHECKOUT_SECONDS = 30 * 60 + 30;
const PURCHASES_PER_VISITOR_PER_HOUR = 8;
// Codes erronés tolérés par adresse IP, comme pour les fiches parents.
const MAX_FAILED_CODES = 12;
const FAILED_WINDOW_SECONDS = 15 * 60;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(9))}`;
}

export function newGiftCode() {
  return [...randomBytes(8)].map((b) => CODE_ALPHABET[b % 32]).join("");
}

// Ce que tape la personne : espaces, tirets et minuscules acceptés.
export function normalizeGiftCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

export function formatGiftCode(code) {
  return code ? `${code.slice(0, 4)}-${code.slice(4)}` : "";
}

// « 45 », « 45,50 », « 45.5 € » → centimes ; NaN si illisible.
export function parseEuros(value) {
  if (typeof value === "number") return Math.round(value * 100);
  const text = String(value ?? "").replace(/[€\s]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Math.round(Number(text) * 100);
}

function formatEuros(cents) {
  return (cents / 100).toLocaleString("fr-BE", { style: "currency", currency: "EUR" });
}

export function formatGiftDate(ts, lang = "fr") {
  return new Date(ts * 1000).toLocaleDateString(pick(lang, "fr-BE", "en-GB", "nl-BE"), { day: "numeric", month: "long", year: "numeric", timeZone: BOOKING_TIME_ZONE });
}

// Fin de validité : même jour, `months` mois plus tard, à 23 h 59 (heure de
// Bruxelles). Le 31 janvier + 1 mois donne le dernier jour de février.
export function validUntil(fromTs, months) {
  const day = new Date(fromTs * 1000).toLocaleDateString("en-CA", { timeZone: BOOKING_TIME_ZONE }); // AAAA-MM-JJ
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  const date = `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  return localToEpoch(date, "23:59");
}

export function durationText(minutes) {
  if (!minutes) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function stripeReady(photographer) {
  return Boolean(photographer?.stripe_account_id && photographer?.stripe_charges_enabled);
}

export async function photographerById(env, id) {
  return env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(id).first();
}

/* ---------- Réglages ---------- */

const VALUE_DISPLAYS = ["show", "hide", "buyer"];

export async function settingsOf(env, photographerId) {
  const row = await env.DB.prepare("SELECT * FROM gift_settings WHERE photographer_id = ?").bind(photographerId).first();
  return {
    enabled: Boolean(row?.enabled),
    minCents: row?.min_cents ?? DEFAULT_MIN_CENTS,
    // Valeur sur le bon : « show » toujours, « hide » jamais, « buyer » au choix de l'acheteur.
    valueDisplay: VALUE_DISPLAYS.includes(row?.value_display) ? row.value_display : "show",
    validityMonths: row?.validity_months ?? DEFAULT_VALIDITY_MONTHS,
    terms: row?.terms || "",
  };
}

export async function offersOf(env, photographerId) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM booking_offers WHERE photographer_id = ? AND active = 1 ORDER BY position ASC, created_at ASC"
  ).bind(photographerId).all();
  return (results || []).map((o) => ({
    id: o.id,
    title: o.title,
    description: o.description || "",
    durationMin: o.duration_min,
    priceCents: o.price_cents,
    tiers: parseTiers(o.tiers),
    included: o.included || "",
    imageId: o.image_id || "",
  }));
}

/* ---------- Adresses ---------- */

// Page du bon : sur l'adresse du studio quand il en a une (formule Pro),
// sinon sur le site principal. `typed` est l'adresse à recopier à la main.
export function giftPageUrls(env, photographer, code) {
  const origin = env.STUDIO_DOMAIN && photographer?.subdomain && hasFeature(env, photographer, "subdomain")
    ? `https://${photographer.subdomain}.${env.STUDIO_DOMAIN}`
    : (env.PUBLIC_SITE_ORIGIN || "https://www.holypixx.com").replace(/\/+$/, "");
  const base = `${origin}/bon-cadeau`;
  return { page: `${base}?c=${encodeURIComponent(code)}`, typed: base.replace(/^https?:\/\//, "") };
}

// Ajoute ?clé=valeur à une adresse, avant son ancre (#reserver).
export function withParam(url, key, value) {
  if (!url) return "";
  const [base, hash] = String(url).split("#");
  return `${base}${base.includes("?") ? "&" : "?"}${encodeURIComponent(key)}=${encodeURIComponent(value)}${hash !== undefined ? `#${hash}` : ""}`;
}

/* ---------- QR code ---------- */

// Modules du QR code (vrai = noir), avec la marge blanche réglementaire
// laissée à l'appelant.
export function qrMatrix(text) {
  const qr = QRCodeCore.create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const rows = [];
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) row.push(Boolean(qr.modules.get(r, c)));
    rows.push(row);
  }
  return rows;
}

// Chemin SVG (une unité par module) : la page le dessine sans bibliothèque.
export function qrSvgPath(matrix) {
  let d = "";
  matrix.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x} ${y}h1v1h-1z`; }));
  return d;
}

/* ---------- PDF ---------- */

// Les polices standard du PDF (WinAnsi) ne connaissent ni les émojis ni
// certains signes : on les remplace plutôt que de faire échouer le PDF.
function pdfSafe(text) {
  return String(text || "")
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[  ]/g, " ")
    .replace(/\t/g, "  ")
    .replace(/[^\n\x20-\x7E -ÿŒœŸ€]/g, "");
}

function wrap(text, font, size, width, maxLines) {
  const lines = [];
  for (const paragraph of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) line = candidate;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, "") + "...";
  return kept;
}

const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const PDF_CREAM = hex("#f7f2ec");
const PDF_ROSE = hex("#b98a7a");
const PDF_INK = hex("#2b2521");
const PDF_MUTED = hex("#7c716a");

// Le bon à imprimer : A5 paysage, une seule page. Fonction pure de ses
// paramètres (vérifiable sans réseau).
export async function buildGiftCardPdf(card, { design = null, loadImage } = {}) {
  // Modèle du photographe : rendu par giftdesign.js.
  if (design) {
    return buildDesignedPdf(design, giftValues(card), { title: pdfSafe(`Bon cadeau ${card.studioName}`), qrMatrix: qrMatrix(card.pageUrl), loadImage });
  }
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(`Bon cadeau ${card.studioName}`));
  const page = doc.addPage([595.28, 419.53]);
  const { width: W, height: H } = page.getSize();
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: PDF_CREAM });
  page.drawRectangle({ x: 14, y: 14, width: W - 28, height: H - 28, borderColor: PDF_ROSE, borderWidth: 0.8 });
  page.drawRectangle({ x: 18, y: 18, width: W - 36, height: H - 36, borderColor: PDF_ROSE, borderWidth: 0.3 });

  const left = 44;
  const colWidth = 330;
  let y = H - 62;
  const text = (value, { font = sans, size = 10, color = PDF_INK, x = left } = {}) => {
    page.drawText(pdfSafe(value), { x, y, size, font, color });
  };

  text(String(card.studioName || "").toUpperCase(), { size: 9, color: PDF_ROSE, font: bold });
  y -= 46;
  text("Bon cadeau", { font: italic, size: 42 });
  y -= 34;
  if (card.toName) {
    text(`Pour ${card.toName}`, { font: serif, size: 20 });
    y -= 18;
  }
  if (card.fromName) {
    text(`De la part de ${card.fromName}`, { size: 10.5, color: PDF_MUTED });
    y -= 10;
  }
  if (card.message) {
    y -= 12;
    for (const line of wrap(`« ${card.message} »`, italic, 13, colWidth, 4)) {
      text(line, { font: italic, size: 13 });
      y -= 16;
    }
  }

  y -= 14;
  text(card.offerTitle || "Une séance photo, au choix", { font: bold, size: 12 });
  y -= 16;
  const details = [
    card.durationMin ? `Séance de ${durationText(card.durationMin)}` : "",
    card.tierPhotos ? `${card.tierPhotos} photo${card.tierPhotos > 1 ? "s" : ""}${card.tierLabel ? ` (${card.tierLabel})` : ""}` : card.tierLabel || "",
    card.hideValue ? "" : `Valeur ${formatEuros(card.amountCents)}`,
  ].filter(Boolean).join("  ·  ");
  text(details, { size: 10 });
  y -= 15;
  text(`Valable jusqu'au ${formatGiftDate(card.validUntil)}`, { size: 10, color: PDF_MUTED });

  // QR code et code, à droite.
  const matrix = qrMatrix(card.pageUrl);
  const qrSize = 132;
  const qrX = W - 44 - qrSize;
  const qrY = H - 66 - qrSize - 40;
  const cell = qrSize / matrix.length;
  page.drawRectangle({ x: qrX - 8, y: qrY - 8, width: qrSize + 16, height: qrSize + 16, color: rgb(1, 1, 1) });
  // Modules noirs regroupés par ligne et légèrement chevauchants : pas de
  // fins liserés blancs entre deux modules à l'affichage.
  matrix.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let end = c;
      while (end + 1 < row.length && row[end + 1]) end++;
      page.drawRectangle({ x: qrX + c * cell, y: qrY + (matrix.length - 1 - r) * cell - 0.2, width: (end - c + 1) * cell, height: cell + 0.4, color: PDF_INK });
      c = end;
    }
  });
  const centre = (value, font, size, at, color = PDF_INK) => {
    const s = pdfSafe(value);
    page.drawText(s, { x: qrX + qrSize / 2 - font.widthOfTextAtSize(s, size) / 2, y: at, size, font, color });
  };
  centre("Code", sans, 8.5, qrY - 26, PDF_MUTED);
  centre(formatGiftCode(card.code), bold, 15, qrY - 43);
  const hint = wrap(`Scannez le QR code, ou rendez-vous sur ${card.typedUrl} et entrez le code.`, sans, 7.5, qrSize + 20, 4);
  hint.forEach((line, i) => centre(line, sans, 7.5, qrY - 60 - i * 10, PDF_MUTED));

  // Pied : conditions et contact du studio.
  let foot = 40;
  const contact = [card.studioEmail, card.studioPhone].filter(Boolean).join("  ·  ");
  if (contact) {
    page.drawText(pdfSafe(`Pour réserver votre séance : ${contact}`), { x: left, y: foot, size: 8.5, font: sans, color: PDF_INK });
    foot += 12;
  }
  for (const line of wrap(card.terms || "", sans, 7.5, W - 88, 2).reverse()) {
    if (!line) continue;
    page.drawText(line, { x: left, y: foot, size: 7.5, font: sans, color: PDF_MUTED });
    foot += 10;
  }
  return doc.save();
}

/* ---------- Modèles de mise en page ---------- */

// Valeurs des champs d'un modèle ({to}, {from}…), depuis cardForPdf().
export function giftValues(card) {
  const pkg = card.tierPhotos ? `${card.tierPhotos} photo${card.tierPhotos > 1 ? "s" : ""}${card.tierLabel ? ` (${card.tierLabel})` : ""}` : card.tierLabel || "";
  const values = {
    to: card.toName || "", from: card.fromName || "", message: card.message || "",
    session: card.offerTitle || "Une séance photo, au choix", package: pkg, duration: card.durationMin ? durationText(card.durationMin) : "",
    value: card.hideValue ? "" : formatEuros(card.amountCents), code: formatGiftCode(card.code), validity: card.validUntil ? formatGiftDate(card.validUntil) : "",
    studio: card.studioName || "", website: card.typedUrl || "", email: card.studioEmail || "", phone: card.studioPhone || "",
  };
  for (const key of GIFT_FIELDS) if (!(key in values)) values[key] = "";
  return values;
}

// Exemple affiché dans l'aperçu PDF d'un modèle.
function sampleCard(env, photographer, portfolio) {
  const urls = giftPageUrls(env, photographer, "ABCD2345");
  return {
    studioName: displayName(photographer), studioEmail: photographer.email || "", studioPhone: portfolio?.phone || "",
    code: "ABCD2345", pageUrl: urls.page, typedUrl: urls.typed, amountCents: 22000, offerTitle: "Séance naissance", durationMin: 90,
    tierLabel: "", tierPhotos: 20, fromName: "Mamie Jeanne", toName: "Léa et Tom",
    message: "Pour garder un souvenir de ces premiers jours.", validUntil: validUntil(now(), 12), terms: "",
  };
}

function designImageKey(photographerId, imageId) {
  return `giftdesign/${photographerId}/${imageId}`;
}

function designImageLoader(env, photographerId) {
  return async (imageId) => {
    const object = await env.TILES.get(designImageKey(photographerId, imageId));
    return object ? new Uint8Array(await object.arrayBuffer()) : null;
  };
}

async function serveDesignImage(env, photographerId, imageId, cacheControl) {
  const object = IMAGE_ID_RE.test(imageId) ? await env.TILES.get(designImageKey(photographerId, imageId)) : null;
  if (!object) return fail(404, "Image introuvable");
  const bytes = new Uint8Array(await object.arrayBuffer());
  return new Response(bytes, { headers: { "content-type": isJpeg(bytes) ? "image/jpeg" : "image/png", "cache-control": cacheControl } });
}

// GET /api/giftfonts/:fichier.ttf — polices des modèles (page du bon, éditeur).
export function serveGiftFont(path) {
  const match = /^\/api\/giftfonts\/([a-z]+-(?:regular|bold|italic))\.ttf$/.exec(path);
  const bytes = match ? fontBytes(match[1]) : null;
  if (!bytes) return fail(404, "Police introuvable");
  return new Response(bytes, {
    headers: { "content-type": "font/ttf", "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" },
  });
}

const MAX_DESIGNS = 30;
const MAX_DESIGN_IMAGES = 200;
const MAX_DESIGN_IMAGE_BYTES = 4 * 1024 * 1024;

function designOut(row) {
  return { id: row.id, name: row.name, isDefault: Boolean(row.is_default), doc: parseDesign(row.doc), updatedAt: row.updated_at };
}

async function designsOf(env, photographerId) {
  const { results } = await env.DB.prepare("SELECT * FROM gift_designs WHERE photographer_id = ? ORDER BY is_default DESC, updated_at DESC")
    .bind(photographerId).all();
  return (results || []).map(designOut);
}

// Le modèle choisi (ou celui par défaut) recopié dans le bon à son émission :
// modifier le modèle ensuite ne change pas les bons déjà envoyés.
export async function designSnapshot(env, photographerId, designId) {
  const row = designId === undefined
    ? await env.DB.prepare("SELECT doc FROM gift_designs WHERE photographer_id = ? AND is_default = 1").bind(photographerId).first()
    : designId ? await env.DB.prepare("SELECT doc FROM gift_designs WHERE photographer_id = ? AND id = ?").bind(photographerId, String(designId)).first() : null;
  const doc = row ? parseDesign(row.doc) : null;
  return doc ? JSON.stringify(doc) : "";
}

async function readDesignBody(body) {
  const name = cleanLine(body.name, 80);
  const { doc, error } = normalizeDesign(body.doc);
  return { name, doc, error };
}

// /api/admin/giftcards/designs[/…]
async function handleDesigns(request, env, photographer, parts, body) {
  const method = request.method;
  const ts = now();
  const list = async (extra = {}) => json({ designs: await designsOf(env, photographer.id), ...extra });
  if (parts.length === 1 && method === "GET") return list();
  // Polices et champs, pour que l'éditeur mesure comme le serveur.
  if (parts[1] === "fonts" && parts.length === 2 && method === "GET") {
    const m = qrMatrix(giftPageUrls(env, photographer, "ABCD2345").page);
    return json({ ...fontsForEditor(), qr: { size: m.length, path: qrSvgPath(m) } }, { headers: { "cache-control": "private, max-age=3600" } });
  }
  // Images des modèles : JPEG ou PNG (préparées par l'espace photographe).
  if (parts[1] === "images" && parts.length === 2 && method === "PUT") {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_DESIGN_IMAGE_BYTES) return fail(413, "Image trop lourde (4 Mo maximum)");
    if (!isDesignImage(bytes)) return fail(400, "Image illisible (JPEG ou PNG attendu)");
    const listed = await env.TILES.list({ prefix: `giftdesign/${photographer.id}/`, limit: MAX_DESIGN_IMAGES + 1 });
    if ((listed.objects || []).length >= MAX_DESIGN_IMAGES) return fail(409, `${MAX_DESIGN_IMAGES} images au plus pour les modèles de bons`);
    const imageId = "gdi_" + b64url(randomBytes(9));
    await env.TILES.put(designImageKey(photographer.id, imageId), bytes, { httpMetadata: { contentType: isJpeg(bytes) ? "image/jpeg" : "image/png" } });
    return json({ imageId }, { status: 201 });
  }
  if (parts[1] === "images" && parts[2] && parts.length === 3 && method === "GET") {
    return serveDesignImage(env, photographer.id, decodeURIComponent(parts[2]), "private, max-age=3600");
  }
  // Aperçu : PDF d'un bon d'exemple avec la mise en page en cours.
  if (parts[1] === "preview" && parts.length === 2 && method === "POST") {
    const { doc, error } = normalizeDesign(body.doc);
    if (error) return fail(400, error);
    const portfolio = await portfolioOf(env, photographer.id);
    const sample = sampleCard(env, photographer, portfolio);
    if (body.format === "layout") {
      const values = giftValues(sample);
      return json({ values, texts: doc.elements.filter((el) => el.type === "text").map((el) => ({ id: el.id, ...layoutText(el, values) })) });
    }
    const bytes = await buildGiftCardPdf(sample, { design: doc, loadImage: designImageLoader(env, photographer.id) });
    return new Response(bytes, { headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="apercu-bon-cadeau.pdf"', "cache-control": "no-store" } });
  }
  if (parts.length === 1 && method === "POST") {
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_designs WHERE photographer_id = ?").bind(photographer.id).first();
    if ((count?.n || 0) >= MAX_DESIGNS) return fail(409, `${MAX_DESIGNS} modèles au plus : supprimez-en un d'abord`);
    const { name, doc, error } = await readDesignBody(body);
    if (error) return fail(400, error);
    if (!name) return fail(400, "Donnez un nom au modèle");
    const id = newId("gdz");
    const first = !(count?.n);
    await env.DB.prepare("INSERT INTO gift_designs (id, photographer_id, name, doc, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, photographer.id, name, JSON.stringify(doc), first || body.isDefault === true ? 1 : 0, ts, ts).run();
    if (!first && body.isDefault === true) {
      await env.DB.prepare("UPDATE gift_designs SET is_default = 0 WHERE photographer_id = ? AND id != ?").bind(photographer.id, id).run();
    }
    return list({ savedId: id });
  }
  const id = parts[1] ? decodeURIComponent(parts[1]) : "";
  const row = id ? await env.DB.prepare("SELECT * FROM gift_designs WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first() : null;
  if (!row) return fail(404, "Modèle introuvable");
  if (parts.length === 2 && method === "POST") {
    const name = body.name === undefined ? row.name : cleanLine(body.name, 80);
    if (!name) return fail(400, "Donnez un nom au modèle");
    let docJson = row.doc;
    if (body.doc !== undefined) {
      const { doc, error } = normalizeDesign(body.doc);
      if (error) return fail(400, error);
      docJson = JSON.stringify(doc);
    }
    await env.DB.prepare("UPDATE gift_designs SET name = ?, doc = ?, updated_at = ? WHERE id = ?").bind(name, docJson, ts, id).run();
    return list({ savedId: id });
  }
  if (parts[2] === "default" && parts.length === 3 && method === "POST") {
    // Modèle des bons vendus en ligne ; « aucun » : la présentation classique.
    await env.DB.prepare("UPDATE gift_designs SET is_default = CASE WHEN id = ? AND ? THEN 1 ELSE 0 END WHERE photographer_id = ?")
      .bind(id, body.off === true ? 0 : 1, photographer.id).run();
    return list();
  }
  if (parts[2] === "duplicate" && parts.length === 3 && method === "POST") {
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_designs WHERE photographer_id = ?").bind(photographer.id).first();
    if ((count?.n || 0) >= MAX_DESIGNS) return fail(409, `${MAX_DESIGNS} modèles au plus : supprimez-en un d'abord`);
    const copyId = newId("gdz");
    await env.DB.prepare("INSERT INTO gift_designs (id, photographer_id, name, doc, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)")
      .bind(copyId, photographer.id, cleanLine(`${row.name} (copie)`, 80), row.doc, ts, ts).run();
    return list({ savedId: copyId });
  }
  if (parts[2] === "delete" && parts.length === 3 && method === "POST") {
    await env.DB.prepare("DELETE FROM gift_designs WHERE id = ?").bind(id).run();
    return list();
  }
  return fail(404, "Route inconnue");
}

/* ---------- Lecture d'un bon ---------- */

export function giftStatus(card, at = now()) {
  if (card.status === "paid" && card.valid_until < at) return "expired";
  if (card.status === "paid") return "valid";
  return card.status; // redeemed | cancelled | pending
}

function cardForPdf(env, card, photographer, portfolio) {
  const urls = giftPageUrls(env, photographer, card.code);
  return {
    studioName: displayName(photographer),
    studioEmail: photographer.email || "",
    studioPhone: portfolio?.phone || "",
    code: card.code,
    pageUrl: urls.page,
    typedUrl: urls.typed,
    amountCents: card.amount_cents,
    hideValue: Boolean(card.hide_value),
    offerTitle: card.offer_title,
    durationMin: card.duration_min,
    tierLabel: card.tier_label,
    tierPhotos: card.tier_photos,
    fromName: card.from_name,
    toName: card.to_name,
    message: card.message,
    validUntil: card.valid_until,
    terms: card.terms,
  };
}

export async function portfolioOf(env, photographerId) {
  return env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographerId).first();
}

// Ce que voit la personne qui a reçu le bon. `origin` : adresse du Worker
// telle que la page l'appelle (polices et images du modèle).
async function voucherOut(env, card, origin = "") {
  const photographer = await photographerById(env, card.photographer_id);
  const portfolio = await portfolioOf(env, card.photographer_id);
  const urls = giftPageUrls(env, photographer, card.code);
  let bookingUrl = "";
  if (portfolio?.published && portfolio.handle) {
    const p = portfolioUrls(env, photographer, portfolio.handle);
    bookingUrl = p.studio || p.site;
  }
  // Réserver en ligne avec le bon : page de réservation (ou section du
  // mini-site) avec ?cadeau=… (?bon= sert au retour d'un achat) ; seulement si le studio prend des réservations.
  const entry = hasFeature(env, photographer, "booking") ? bookingEntryUrl(env, photographer, portfolio) : "";
  const booked = await bookingOfCard(env, card);
  return {
    // Langue de la page d'achat ; sinon la page suit le navigateur.
    lang: ["fr", "en", "nl"].includes(card.lang) ? card.lang : "",
    bookWithCardUrl: entry && giftStatus(card) === "valid" && !booked ? withParam(entry, "cadeau", card.code) : "",
    booked: booked ? { startsAt: booked.starts_at, offerTitle: booked.offer_title } : null,
    studioName: displayName(photographer),
    studioEmail: photographer.email || "",
    studioPhone: portfolio?.phone || "",
    siteUrl: bookingUrl,
    code: formatGiftCode(card.code),
    status: giftStatus(card),
    // Valeur masquée : la page ne la reçoit pas du tout.
    amountCents: card.hide_value ? null : card.amount_cents,
    offerTitle: card.offer_title,
    description: card.offer_description,
    durationMin: card.duration_min,
    tierLabel: card.tier_label,
    tierPhotos: card.tier_photos,
    included: card.included,
    hasImage: Boolean(card.image_id),
    fromName: card.from_name,
    toName: card.to_name,
    message: card.message,
    validUntil: card.valid_until,
    redeemedAt: card.redeemed_at,
    terms: card.terms,
    pageUrl: urls.page,
    typedUrl: urls.typed,
    qr: (() => { const m = qrMatrix(urls.page); return { size: m.length, path: qrSvgPath(m) }; })(),
    design: designOfCard(env, card, photographer, portfolio, origin),
  };
}

// Le bon dans son modèle, en SVG (même rendu que le PDF), ou null.
function designOfCard(env, card, photographer, portfolio, origin) {
  const doc = parseDesign(card.design_json);
  if (!doc) return null;
  const pdfCard = cardForPdf(env, card, photographer, portfolio);
  const m = qrMatrix(pdfCard.pageUrl);
  const base = String(origin || "").replace(/\/$/, "");
  const svg = renderDesignSvg(doc, giftValues(pdfCard), {
    fontUrl: (key) => `${base}/api/giftfonts/${key}.ttf`,
    imageUrl: (imageId) => `${base}/api/gift/${card.code}/design-image/${imageId}`,
    qr: { size: m.length, path: qrSvgPath(m) },
  });
  return { orientation: doc.orientation, svg };
}

export async function ipHashOf(request, env) {
  return hashIp(request.headers.get("CF-Connecting-IP") || "", env.TOKEN_SECRET);
}

// GET /api/gift/:code[/pdf|/image] — le code fait office de clé : un code
// inconnu compte comme un essai raté, et trop d'essais bloquent un moment.
export async function handleGiftPublic(request, env, path, { studioId = "" } = {}) {
  if (request.method !== "GET") return fail(405, "Méthode non autorisée");
  const parts = path.split("/").filter(Boolean); // api, gift, code, …
  const code = normalizeGiftCode(decodeURIComponent(parts[2] || ""));
  const ipHash = await ipHashOf(request, env);
  const failures = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM auth_log WHERE event = 'gift_code_failed' AND ip_hash = ? AND ts > ?"
  ).bind(ipHash, now() - FAILED_WINDOW_SECONDS).first();
  if ((failures?.n || 0) >= MAX_FAILED_CODES) return fail(429, "Trop de codes essayés. Réessayez dans un quart d'heure.");

  const card = code.length === 8
    ? await env.DB.prepare("SELECT * FROM gift_cards WHERE code = ? AND status != 'pending'").bind(code).first()
    : null;
  // Sous l'adresse d'un studio, seuls ses propres bons existent.
  if (!card || (studioId && card.photographer_id !== studioId)) {
    await env.DB.prepare("INSERT INTO auth_log (email_hash, event, ip_hash, ts) VALUES ('', 'gift_code_failed', ?, ?)").bind(ipHash, now()).run();
    return fail(404, "Ce code ne correspond à aucun bon cadeau. Vérifiez-le sur votre bon.");
  }
  if (parts.length === 3) {
    // Ouverture par la personne qui a reçu le bon (QR code, lien du PDF) :
    // comptée, et la première prévient le photographe. Pas l'aperçu du
    // photographe (?apercu=1) ni le lien de l'acheteur (?de=acheteur).
    const params = new URL(request.url).searchParams;
    if (params.get("apercu") !== "1" && params.get("de") !== "acheteur") await recordOpening(env, card);
    return json({ voucher: await voucherOut(env, card, new URL(request.url).origin) }, { headers: { "cache-control": "private, no-store" } });
  }
  if (parts[3] === "pdf" && parts.length === 4) return pdfResponse(env, card);
  // Images du modèle de ce bon (et seulement celles-là).
  if (parts[3] === "design-image" && parts[4] && parts.length === 5) {
    const imageId = decodeURIComponent(parts[4]);
    if (!designImageIds(parseDesign(card.design_json)).includes(imageId)) return fail(404, "Image introuvable");
    return serveDesignImage(env, card.photographer_id, imageId, "public, max-age=86400");
  }
  if (parts[3] === "image" && parts.length === 4) {
    if (!card.image_id) return fail(404, "Image introuvable");
    return serveOfferImage(env, card.photographer_id, card.image_id, "private, max-age=3600");
  }
  return fail(404, "Route inconnue");
}

function cardDesign(env, card) {
  return { design: parseDesign(card.design_json), loadImage: designImageLoader(env, card.photographer_id) };
}

async function pdfResponse(env, card) {
  const photographer = await photographerById(env, card.photographer_id);
  const portfolio = await portfolioOf(env, card.photographer_id);
  const bytes = await buildGiftCardPdf(cardForPdf(env, card, photographer, portfolio), cardDesign(env, card));
  return new Response(bytes, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="bon-cadeau-${formatGiftCode(card.code)}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}

/* ---------- Bon ouvert, bon utilisé pour réserver ---------- */

async function recordOpening(env, card) {
  const ts = now();
  const first = await env.DB.prepare(
    "UPDATE gift_cards SET first_opened_at = ?, last_opened_at = ?, open_count = open_count + 1 WHERE id = ? AND first_opened_at IS NULL"
  ).bind(ts, ts, card.id).run();
  if (!first.meta?.changes) {
    await env.DB.prepare("UPDATE gift_cards SET last_opened_at = ?, open_count = open_count + 1 WHERE id = ?").bind(ts, card.id).run();
    return;
  }
  // Première ouverture d'un bon encore à utiliser : le photographe est prévenu.
  if (giftStatus(card, ts) !== "valid" || card.booking_id) return;
  try {
    const photographer = await photographerById(env, card.photographer_id);
    if (!photographer?.email) return;
    const portfolio = await portfolioOf(env, card.photographer_id);
    await sendGiftCardOpened(env, {
      to: photographer.email, lang: photographer.ui_language,
      code: formatGiftCode(card.code), amount: formatEuros(card.amount_cents), offerTitle: card.offer_title,
      toName: card.to_name, fromName: card.from_name, validUntil: formatGiftDate(card.valid_until),
      canBookOnline: Boolean(hasFeature(env, photographer, "booking") && bookingEntryUrl(env, photographer, portfolio)),
      adminUrl: env.ADMIN_URL ? `${String(env.ADMIN_URL).replace(/\/$/, "")}/#/bons-cadeaux` : "",
    });
  } catch (err) {
    console.error("Bon cadeau ouvert : e-mail au photographe impossible :", err);
  }
}

// Séance active (confirmée ou en cours de réservation) réservée avec ce bon.
export async function bookingOfCard(env, card) {
  if (!card?.booking_id) return null;
  return env.DB.prepare("SELECT id, starts_at, offer_title, status FROM bookings WHERE id = ? AND status IN ('pending', 'confirmed')")
    .bind(card.booking_id).first();
}

// Un bon qu'on peut utiliser pour réserver chez ce photographe, ou l'erreur
// à montrer (code inconnu, déjà utilisé, expiré, séance déjà réservée).
export async function giftForBooking(env, photographerId, code) {
  const normalized = normalizeGiftCode(code);
  const card = normalized.length === 8
    ? await env.DB.prepare("SELECT * FROM gift_cards WHERE code = ? AND photographer_id = ? AND status != 'pending'").bind(normalized, photographerId).first()
    : null;
  if (!card) return { error: "Ce bon cadeau est introuvable chez ce studio. Vérifiez le code." };
  const status = giftStatus(card);
  if (status === "redeemed") return { error: "Ce bon cadeau a déjà été utilisé." };
  if (status === "cancelled") return { error: "Ce bon cadeau a été annulé." };
  if (status === "expired") return { error: `Ce bon cadeau a expiré le ${formatGiftDate(card.valid_until)}.` };
  const booked = await bookingOfCard(env, card);
  if (booked) {
    return { error: `Une séance est déjà réservée avec ce bon (${formatGiftDate(booked.starts_at)}). Pour la déplacer, contactez le studio.` };
  }
  return { card };
}

// Ce que la page de réservation montre du bon.
export function giftForBookingOut(card) {
  return {
    code: formatGiftCode(card.code), amountCents: card.hide_value ? null : card.amount_cents, offerId: card.offer_id || "", offerTitle: card.offer_title || "",
    tierLabel: card.tier_label || "", tierPhotos: card.tier_photos ?? null, toName: card.to_name || "", fromName: card.from_name || "",
    recipientEmail: card.recipient_email || "", validUntil: card.valid_until,
  };
}

// Ligne « bon cadeau » des e-mails de réservation.
export function giftNoteFor(card, lang = "fr") {
  if (!card) return "";
  const value = card.hide_value ? "" : ` (${moneyOf(card.amount_cents, lang)})`;
  const from = card.from_name ? pick(lang, `, offert par ${card.from_name}`, `, from ${card.from_name}`, `, van ${card.from_name}`) : "";
  return `${formatGiftCode(card.code)}${value}${from}`;
}

// Montant dans la langue du client : « 180,00 € », « €180.00 », « € 180,00 ».
export function moneyOf(cents, lang) {
  const n = (Number(cents) || 0) / 100;
  if (lang === "en") return "€" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (lang === "nl") return "€ " + n.toLocaleString("nl-BE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return formatEuros(cents);
}

// Relie le bon à la séance, une seule fois : renvoie faux si une autre
// réservation vient de l'utiliser.
export async function linkGiftToBooking(env, card, bookingId, holderEmail) {
  const ts = now();
  const holder = String(holderEmail || "").toLowerCase();
  const result = await env.DB.prepare(
    `UPDATE gift_cards SET booking_id = ?, booked_at = ?, holder_email = ?
      WHERE id = ? AND status = 'paid' AND valid_until >= ?
        AND (booking_id = '' OR booking_id NOT IN (SELECT id FROM bookings WHERE status IN ('pending', 'confirmed') AND id != ?))`
  ).bind(bookingId, ts, holder && holder !== String(card.recipient_email || "").toLowerCase() ? holder : "", card.id, ts, bookingId).run();
  return Boolean(result.meta?.changes);
}

// Séance annulée : le bon redevient utilisable.
export async function releaseGiftForBooking(env, booking) {
  if (!booking?.gift_card_id) return;
  await env.DB.prepare("UPDATE gift_cards SET booking_id = '', booked_at = NULL WHERE id = ? AND booking_id = ?")
    .bind(booking.gift_card_id, booking.id).run();
}

// Passe quotidienne : un bon dont la séance est passée est marqué utilisé.
export async function redeemGiftCardsAfterSessions(env, at = now()) {
  const result = await env.DB.prepare(
    `UPDATE gift_cards SET status = 'redeemed', redeemed_at = ?,
            redeemed_note = 'Séance du ' || (SELECT strftime('%d/%m/%Y', b.starts_at, 'unixepoch') FROM bookings b WHERE b.id = gift_cards.booking_id)
      WHERE status = 'paid' AND booking_id != ''
        AND EXISTS (SELECT 1 FROM bookings b WHERE b.id = gift_cards.booking_id AND b.status = 'confirmed' AND b.starts_at + b.duration_min * 60 < ?)`
  ).bind(at, at).run();
  return result.meta?.changes || 0;
}

/* ---------- Achat depuis le mini-site : /api/giftcard/:handle[/…] ---------- */

export async function handleGiftShop(request, env, path) {
  const parts = path.split("/").filter(Boolean); // api, giftcard, handle, …
  const handle = decodeURIComponent(parts[2] || "");
  const row = handle ? await publishedPortfolioByHandle(env, handle) : null;
  if (!row) return fail(404, "Portfolio introuvable");
  const photographer = await photographerById(env, row.photographer_id);
  const settings = await settingsOf(env, row.photographer_id);
  const open = Boolean(photographer && hasFeature(env, photographer, "booking") && settings.enabled && stripeReady(photographer));

  if (parts.length === 3 && request.method === "GET") {
    if (!open) return json({ enabled: false });
    return json({
      enabled: true,
      studioName: displayName(row),
      minCents: settings.minCents,
      validityMonths: settings.validityMonths,
      terms: settings.terms,
      // L'acheteur peut choisir de ne pas indiquer le montant sur le bon.
      valueChoice: settings.valueDisplay === "buyer",
      // Ouvrir une cagnotte depuis le mini-site (pools.js).
      pools: true,
      defaultDeadline: defaultDeadlineDay(),
      offers: (await offersOf(env, photographer.id)).map(({ imageId, ...o }) => ({ ...o, hasImage: Boolean(imageId) })),
    });
  }
  if (!open) return fail(404, "Les bons cadeaux ne sont pas proposés par ce studio.");
  if (parts[3] === "buy" && parts.length === 4 && request.method === "POST") return buy(request, env, photographer, settings);
  // Un client ouvre une cagnotte pour une séance (pools.js).
  if (parts[3] === "pool" && parts.length === 4 && request.method === "POST") return openPoolFromSite(request, env, photographer);
  if (parts[3] === "order" && parts[4] && parts.length === 5 && request.method === "GET") {
    const url = new URL(request.url);
    return orderStatus(env, photographer, decodeURIComponent(parts[4]), url.searchParams.get("session_id") || "");
  }
  return fail(404, "Route inconnue");
}

// Champs communs à l'achat en ligne et au bon émis par le photographe.
export async function readGiftFields(env, photographerId, body, { minCents }) {
  const fromName = cleanLine(body.fromName, 80);
  const toName = cleanLine(body.toName, 80);
  const message = cleanText(body.message, 400);
  if (!fromName) return { error: "Indiquez de la part de qui est le bon" };
  if (!toName) return { error: "Indiquez à qui le bon est offert" };
  const amountCents = body.amountCents !== undefined ? Math.round(Number(body.amountCents)) : parseEuros(body.amount);
  if (!Number.isFinite(amountCents) || amountCents <= 0) return { error: "Indiquez la valeur du bon" };
  if (amountCents < minCents) return { error: `La valeur d'un bon cadeau est d'au moins ${formatEuros(minCents)}` };
  if (amountCents > MAX_AMOUNT_CENTS) return { error: `La valeur d'un bon cadeau est de ${formatEuros(MAX_AMOUNT_CENTS)} au plus` };

  // Séance offerte : une formule du photographe, et son forfait s'il en a
  // plusieurs ; sans formule, le bon vaut pour la séance de son choix.
  let offer = null;
  let tier = null;
  if (body.offerId) {
    offer = (await offersOf(env, photographerId)).find((o) => o.id === String(body.offerId));
    if (!offer) return { error: "Cette séance n'est plus proposée" };
    if (offer.tiers.length) {
      const index = Number(body.tier);
      tier = Number.isInteger(index) ? offer.tiers[index] : null;
      if (!tier) return { error: "Choisissez le forfait offert" };
    }
  }
  return {
    fields: {
      fromName, toName, message, amountCents,
      offerId: offer?.id || "",
      offerTitle: offer?.title || "",
      offerDescription: offer?.description || "",
      durationMin: offer?.durationMin || null,
      tierLabel: tier?.label || "",
      tierPhotos: tier?.photos || null,
      included: offer?.included || "",
      imageId: offer?.imageId || "",
    },
  };
}

// Crée la ligne du bon ; le code est unique sur toute la plateforme.
export async function insertCard(env, photographerId, f, extra) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newId("gft");
    const code = newGiftCode();
    try {
      await env.DB.prepare(
        `INSERT INTO gift_cards (id, photographer_id, code, status, source, amount_cents, fee_cents, offer_id, offer_title, offer_description,
           duration_min, tier_label, tier_photos, included, image_id, from_name, to_name, message, buyer_email, recipient_email,
           terms, valid_until, paid_at, ip_hash, design_json, hide_value, lang, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id, photographerId, code, extra.status, extra.source, f.amountCents, extra.feeCents || 0, f.offerId, f.offerTitle, f.offerDescription,
        f.durationMin, f.tierLabel, f.tierPhotos, f.included, f.imageId, f.fromName, f.toName, f.message, extra.buyerEmail || "", extra.recipientEmail || "",
        extra.terms || "", extra.validUntil, extra.paidAt || null, extra.ipHash || "", extra.designJson || "", extra.hideValue ? 1 : 0,
        ["fr", "en", "nl"].includes(extra.lang) ? extra.lang : "", now()
      ).run();
      return { id, code };
    } catch (err) {
      if (!/UNIQUE/i.test(String(err && err.message))) throw err;
    }
  }
  throw new Error("Impossible d'attribuer un code de bon cadeau");
}

export function returnUrl(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString().replace(encodeURIComponent("{CHECKOUT_SESSION_ID}"), "{CHECKOUT_SESSION_ID}");
}

async function buy(request, env, photographer, settings) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  if (cleanLine(body.website, 200)) return fail(400, "Requête invalide"); // piège à robots
  const email = cleanLine(body.email, 200).toLowerCase();
  const recipientEmail = cleanLine(body.recipientEmail, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return fail(400, "Indiquez votre adresse e-mail : le bon vous y sera envoyé");
  if (recipientEmail && !EMAIL_RE.test(recipientEmail)) return fail(400, "Adresse e-mail du bénéficiaire invalide");
  const base = String(body.returnUrl || "");
  if (!/^https?:\/\//.test(base)) return fail(400, "Adresse de retour invalide");
  const { fields, error } = await readGiftFields(env, photographer.id, body, { minCents: Math.max(settings.minCents, MIN_AMOUNT_CENTS) });
  if (error) return fail(400, error);

  const ts = now();
  const ipHash = await ipHashOf(request, env);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_cards WHERE ip_hash = ? AND created_at > ?").bind(ipHash, ts - 3600).first();
  if ((recent?.n || 0) >= PURCHASES_PER_VISITOR_PER_HOUR) return fail(429, "Trop d'achats tentés. Réessayez un peu plus tard.");

  const feeCents = paymentFeeCents(env, photographer, fields.amountCents);
  const { id } = await insertCard(env, photographer.id, fields, {
    status: "pending", source: "online", feeCents, buyerEmail: email, recipientEmail, terms: settings.terms,
    validUntil: validUntil(ts, settings.validityMonths), ipHash, designJson: await designSnapshot(env, photographer.id),
    hideValue: settings.valueDisplay === "hide" || (settings.valueDisplay === "buyer" && body.hideValue === true),
    // Langue de la page d'achat : e-mails de l'acheteur et du bénéficiaire.
    lang: body.lang,
  });
  let session;
  try {
    session = await createCheckoutSession(env, photographer.stripe_account_id, {
      label: `Bon cadeau — ${fields.offerTitle || "séance photo"} — pour ${fields.toName}`,
      unitAmountCents: fields.amountCents,
      quantity: 1,
      successUrl: returnUrl(base, { bon: id, session_id: "{CHECKOUT_SESSION_ID}" }),
      cancelUrl: returnUrl(base, { bon: id, annule: "1" }) + "#offrir",
      metadata: { kind: "giftcard", gift_id: id, photographer_id: photographer.id },
      applicationFeeCents: feeCents,
      expiresAt: ts + CHECKOUT_SECONDS,
      customerEmail: email,
    });
  } catch (err) {
    await env.DB.prepare("DELETE FROM gift_cards WHERE id = ? AND status = 'pending'").bind(id).run();
    if (err && err.stripeNotConfigured) return fail(503, "Le paiement en ligne n'est pas encore disponible.");
    console.error("Bon cadeau : création de la session Stripe impossible :", err);
    return fail(502, "Le paiement n'a pas pu être préparé. Réessayez dans un instant.");
  }
  await env.DB.prepare("UPDATE gift_cards SET stripe_session_id = ? WHERE id = ?").bind(session.id, id).run();
  return json({ giftId: id, url: session.url }, { status: 201 });
}

// Retour de Stripe : sans attendre le webhook, on relit la session. Le code
// n'est montré qu'avec la session de paiement qui l'a réglé.
async function orderStatus(env, photographer, id, sessionId) {
  let card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first();
  if (!card) return fail(404, "Bon cadeau introuvable");
  const own = Boolean(sessionId) && sessionId === card.stripe_session_id;
  if (card.status === "pending" && own) {
    try {
      await markGiftCardPaid(env, await retrieveCheckoutSession(env, sessionId));
      card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ?").bind(id).first();
    } catch (err) {
      console.error("Bon cadeau : relecture de la session Stripe impossible :", err);
    }
  }
  if (!own || card.status === "pending") return json({ status: card.status === "pending" ? "pending" : "unknown" });
  const urls = giftPageUrls(env, photographer, card.code);
  return json({
    status: giftStatus(card),
    code: formatGiftCode(card.code),
    toName: card.to_name,
    email: card.buyer_email,
    recipientEmail: card.recipient_email,
    pageUrl: urls.page,
  });
}

/* ---------- Paiement confirmé (webhook Stripe ou retour du client) ---------- */

export async function markGiftCardPaid(env, session) {
  if (!session || session.payment_status !== "paid" || session.metadata?.kind !== "giftcard") return;
  const card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ? AND stripe_session_id = ?")
    .bind(session.metadata.gift_id || "", session.id)
    .first();
  if (!card || card.status !== "pending") return;
  const ts = now();
  const settings = await settingsOf(env, card.photographer_id);
  const result = await env.DB.prepare(
    "UPDATE gift_cards SET status = 'paid', paid_at = ?, valid_until = ?, stripe_payment_intent_id = ? WHERE id = ? AND status = 'pending'"
  ).bind(ts, validUntil(ts, settings.validityMonths), session.payment_intent || "", card.id).run();
  if (!result.meta?.changes) return;
  await deliverCard(env, card.id, { notifyPhotographer: true });
}

// Envoie le bon (PDF joint) à l'acheteur, au bénéficiaire s'il a une
// adresse, et prévient le photographe d'une vente en ligne.
export async function deliverCard(env, id, { notifyPhotographer = false } = {}) {
  const card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ?").bind(id).first();
  const photographer = await photographerById(env, card.photographer_id);
  const portfolio = await portfolioOf(env, card.photographer_id);
  const pdf = cardForPdf(env, card, photographer, portfolio);
  const bytes = await buildGiftCardPdf(pdf, cardDesign(env, card));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const attachment = { filename: `bon-cadeau-${formatGiftCode(card.code)}.pdf`, content: btoa(binary) };
  const params = {
    studioName: pdf.studioName,
    studioEmail: pdf.studioEmail,
    studioPhone: pdf.studioPhone,
    code: formatGiftCode(card.code),
    pageUrl: pdf.pageUrl,
    typedUrl: pdf.typedUrl,
    amount: formatEuros(card.amount_cents),
    offerTitle: card.offer_title,
    duration: durationText(card.duration_min),
    tierPhotos: card.tier_photos,
    tierLabel: card.tier_label,
    fromName: card.from_name,
    toName: card.to_name,
    message: card.message,
    validUntil: formatGiftDate(card.valid_until),
    buyerEmail: card.buyer_email,
    adminUrl: env.ADMIN_URL ? `${String(env.ADMIN_URL).replace(/\/$/, "")}/#/bons-cadeaux` : "",
  };
  await linkClientRecords(env, card);
  // Langue : celle de la page d'achat, sinon la fiche de chacun.
  const known = ["fr", "en", "nl"].includes(card.lang) ? card.lang : "";
  const buyerLang = known || (card.buyer_email ? await languageForClient(env, card.photographer_id, card.buyer_email, "fr") : "fr");
  const recipientLang = known || (card.recipient_email ? await languageForClient(env, card.photographer_id, card.recipient_email, buyerLang) : buyerLang);
  const inLang = (lang) => ({
    ...params, lang,
    amount: moneyOf(card.amount_cents, lang),
    validUntil: formatGiftDate(card.valid_until, lang),
    canBookOnline: Boolean(hasFeature(env, photographer, "booking") && bookingEntryUrl(env, photographer, portfolio)),
  });
  // Le lien de l'acheteur ne compte pas comme une ouverture par le bénéficiaire.
  // Valeur masquée : rappelée à l'acheteur, absente pour le bénéficiaire.
  if (card.buyer_email) {
    const p = inLang(buyerLang);
    const amount = card.hide_value ? `${p.amount} ${pick(buyerLang, "(n'apparaît pas sur le bon)", "(not shown on the card)", "(staat niet op de bon)")}` : p.amount;
    await sendGiftCardToBuyer(env, { ...p, amount, pageUrl: withParam(params.pageUrl, "de", "acheteur"), to: card.buyer_email, replyTo: photographer.email, attachment });
  }
  if (card.recipient_email) {
    const p = inLang(recipientLang);
    await sendGiftCardToRecipient(env, { ...p, amount: card.hide_value ? "" : p.amount, to: card.recipient_email, replyTo: photographer.email, attachment });
  }
  if (notifyPhotographer) await sendGiftCardSoldNotice(env, { ...params, to: photographer.email, replyTo: card.buyer_email });
}

// Acheteur et bénéficiaire ont leur fiche client (le bon y apparaît).
async function linkClientRecords(env, card) {
  if (!card) return;
  if (card.buyer_email) await ensureClientRecord(env, card.photographer_id, { email: card.buyer_email, name: card.from_name });
  if (card.recipient_email) await ensureClientRecord(env, card.photographer_id, { email: card.recipient_email, name: card.to_name });
}

// Achats jamais payés : effacés après deux jours (passe quotidienne).
export async function purgeAbandonedGiftCards(env) {
  const result = await env.DB.prepare("DELETE FROM gift_cards WHERE status = 'pending' AND created_at < ?").bind(now() - 2 * 86400).run();
  return result.meta?.changes || 0;
}

/* ---------- Photographe : /api/admin/giftcards[/…] ---------- */

function cardAdminOut(env, photographer, c) {
  return {
    id: c.id,
    code: formatGiftCode(c.code),
    status: giftStatus(c),
    source: c.source,
    amountCents: c.amount_cents,
    feeCents: c.fee_cents,
    offerTitle: c.offer_title,
    tierLabel: c.tier_label,
    tierPhotos: c.tier_photos,
    durationMin: c.duration_min,
    fromName: c.from_name,
    toName: c.to_name,
    message: c.message,
    buyerEmail: c.buyer_email,
    recipientEmail: c.recipient_email,
    validUntil: c.valid_until,
    paidAt: c.paid_at,
    redeemedAt: c.redeemed_at,
    redeemedNote: c.redeemed_note || "",
    cancelledAt: c.cancelled_at,
    createdAt: c.created_at,
    designed: Boolean(c.design_json),
    hideValue: Boolean(c.hide_value),
    // Aperçu du photographe : ne compte pas comme une ouverture du bon.
    pageUrl: withParam(giftPageUrls(env, photographer, c.code).page, "apercu", "1"),
    offerId: c.offer_id || "",
    holderEmail: c.holder_email || "",
    firstOpenedAt: c.first_opened_at ?? null,
    lastOpenedAt: c.last_opened_at ?? null,
    openCount: c.open_count || 0,
    // Séance réservée avec le bon (encore active).
    booking: c.booking_starts_at ? {
      id: c.booking_id, startsAt: c.booking_starts_at, offerTitle: c.booking_offer_title, clientName: c.booking_client_name,
    } : null,
  };
}

async function giftsForAdmin(env, photographer) {
  const settings = await settingsOf(env, photographer.id);
  const { results } = await env.DB.prepare(
    `SELECT g.*, b.starts_at AS booking_starts_at, b.offer_title AS booking_offer_title, b.client_name AS booking_client_name
       FROM gift_cards g LEFT JOIN bookings b ON b.id = g.booking_id AND g.booking_id != '' AND b.status IN ('pending', 'confirmed')
      WHERE g.photographer_id = ? AND g.status != 'pending' ORDER BY g.created_at DESC LIMIT 500`
  ).bind(photographer.id).all();
  const cards = (results || []).map((c) => cardAdminOut(env, photographer, c));
  const portfolio = await portfolioOf(env, photographer.id);
  let shopUrl = "";
  if (portfolio?.handle) {
    const p = portfolioUrls(env, photographer, portfolio.handle);
    shopUrl = (p.studio || p.site) + "#offrir";
  }
  const sum = (list) => list.reduce((n, c) => n + c.amountCents, 0);
  return {
    enabled: hasFeature(env, photographer, "booking"),
    stripeReady: stripeReady(photographer),
    portfolio: { handle: portfolio?.handle || "", published: Boolean(portfolio?.published), shopUrl },
    settings,
    offers: (await offersOf(env, photographer.id)).map(({ imageId, ...o }) => o),
    designs: await designsOf(env, photographer.id),
    cards,
    // Cagnottes de séance (pools.js) et date de fin proposée.
    pools: await poolsForAdmin(env, photographer),
    defaultDeadline: defaultDeadlineDay(),
    totals: {
      sold: cards.filter((c) => c.status !== "cancelled").length,
      soldCents: sum(cards.filter((c) => c.status !== "cancelled")),
      openCount: cards.filter((c) => c.status === "valid").length,
      openCents: sum(cards.filter((c) => c.status === "valid")),
      redeemed: cards.filter((c) => c.status === "redeemed").length,
    },
  };
}

export async function handleGiftAdmin(request, env, photographer, parts) {
  const method = request.method;
  if (!parts.length && method === "GET") return json(await giftsForAdmin(env, photographer));
  const id = parts[0] && !["settings", "manual", "designs", "pools"].includes(parts[0]) ? decodeURIComponent(parts[0]) : "";
  if (id && parts[1] === "pdf" && parts.length === 2 && method === "GET") {
    const card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ? AND photographer_id = ? AND status != 'pending'").bind(id, photographer.id).first();
    if (!card) return fail(404, "Bon cadeau introuvable");
    return pdfResponse(env, card);
  }
  if (!hasFeature(env, photographer, "booking")) return featureRefusal("booking");
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};
  const ts = now();
  if (parts[0] === "designs") return handleDesigns(request, env, photographer, parts, body);
  if (parts[0] === "pools") return handlePoolAdmin(request, env, photographer, parts, body);

  if (parts[0] === "settings" && parts.length === 1 && method === "POST") {
    const current = await settingsOf(env, photographer.id);
    const minCents = body.min !== undefined ? parseEuros(body.min) : body.minCents !== undefined ? Math.round(Number(body.minCents)) : current.minCents;
    const months = body.validityMonths !== undefined ? Math.round(Number(body.validityMonths)) : current.validityMonths;
    if (!Number.isFinite(minCents) || minCents < MIN_AMOUNT_CENTS || minCents > MAX_AMOUNT_CENTS) {
      return fail(400, `Valeur minimum entre ${formatEuros(MIN_AMOUNT_CENTS)} et ${formatEuros(MAX_AMOUNT_CENTS)}`);
    }
    if (!(months >= 1 && months <= 36)) return fail(400, "Validité de 1 à 36 mois");
    const enabled = body.enabled === undefined ? current.enabled : Boolean(body.enabled);
    const terms = body.terms === undefined ? current.terms : cleanText(body.terms, 300);
    const valueDisplay = VALUE_DISPLAYS.includes(body.valueDisplay) ? body.valueDisplay : current.valueDisplay;
    await env.DB.prepare(
      `INSERT INTO gift_settings (photographer_id, enabled, min_cents, validity_months, terms, value_display, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(photographer_id) DO UPDATE SET enabled = excluded.enabled, min_cents = excluded.min_cents,
         validity_months = excluded.validity_months, terms = excluded.terms, value_display = excluded.value_display, updated_at = excluded.updated_at`
    ).bind(photographer.id, enabled ? 1 : 0, minCents, months, terms, valueDisplay, ts).run();
    return json(await giftsForAdmin(env, photographer));
  }

  // Bon émis à la main (vendu au studio, offert…) : déjà réglé, sans frais.
  if (parts[0] === "manual" && parts.length === 1 && method === "POST") {
    const settings = await settingsOf(env, photographer.id);
    const email = cleanLine(body.email, 200).toLowerCase();
    if (email && !EMAIL_RE.test(email)) return fail(400, "Adresse e-mail invalide");
    const { fields, error } = await readGiftFields(env, photographer.id, body, { minCents: 100 });
    if (error) return fail(400, error);
    const months = body.validityMonths ? Math.round(Number(body.validityMonths)) : settings.validityMonths;
    if (!(months >= 1 && months <= 36)) return fail(400, "Validité de 1 à 36 mois");
    const { id: cardId } = await insertCard(env, photographer.id, fields, {
      status: "paid", source: "manual", buyerEmail: email, terms: settings.terms, validUntil: validUntil(ts, months), paidAt: ts,
      // Modèle choisi ; « » : présentation classique ; absent : modèle par défaut.
      designJson: await designSnapshot(env, photographer.id, body.designId === undefined ? undefined : String(body.designId || "")),
      // Case « Afficher la valeur sur le bon » ; sans réponse : le réglage.
      hideValue: body.showValue === undefined ? settings.valueDisplay === "hide" : body.showValue === false,
      lang: body.lang,
    });
    if (email) await deliverCard(env, cardId);
    else await linkClientRecords(env, await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ?").bind(cardId).first());
    return json({ ...(await giftsForAdmin(env, photographer)), createdId: cardId }, { status: 201 });
  }

  if (id && parts.length === 2 && method === "POST") {
    const card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ? AND photographer_id = ? AND status != 'pending'").bind(id, photographer.id).first();
    if (!card) return fail(404, "Bon cadeau introuvable");
    // Utilisé à la séance (ou annuler ce marquage, en cas d'erreur).
    if (parts[1] === "redeem") {
      if (body.undo) {
        if (card.status !== "redeemed") return fail(409, "Ce bon n'est pas marqué comme utilisé");
        await env.DB.prepare("UPDATE gift_cards SET status = 'paid', redeemed_at = NULL, redeemed_note = '' WHERE id = ?").bind(id).run();
      } else {
        if (card.status !== "paid") return fail(409, card.status === "redeemed" ? "Ce bon est déjà utilisé" : "Ce bon est annulé");
        await env.DB.prepare("UPDATE gift_cards SET status = 'redeemed', redeemed_at = ?, redeemed_note = ? WHERE id = ?")
          .bind(ts, cleanLine(body.note, 200), id).run();
      }
      return json(await giftsForAdmin(env, photographer));
    }
    // Annulé (remboursé depuis Stripe par le photographe, ou erreur de saisie).
    if (parts[1] === "cancel") {
      if (card.status === "cancelled") return fail(409, "Ce bon est déjà annulé");
      await env.DB.prepare("UPDATE gift_cards SET status = 'cancelled', cancelled_at = ? WHERE id = ?").bind(ts, id).run();
      return json(await giftsForAdmin(env, photographer));
    }
    // « Le client a réservé telle date » : la séance est créée (créneau
    // privé à cette date, ou créneau déjà ouvert), reliée au bon, et le
    // client reçoit sa confirmation comme s'il avait réservé en ligne.
    if (parts[1] === "book") {
      const usable = await giftForBooking(env, photographer.id, card.code);
      if (usable.error) return fail(409, usable.error);
      const offerId = card.offer_id || String(body.offerId || "");
      let slotId = String(body.slotId || "");
      if (!slotId) {
        if (!offerId) return fail(400, "Choisissez la séance réservée");
        const opened = await openPrivateSlotAt(env, photographer, offerId, body.date, body.time);
        if (opened.error) return opened.error;
        slotId = opened.slotId;
      }
      const result = await createManualBooking(env, photographer, slotId, {
        name: body.name ?? card.to_name,
        email: body.email ?? (card.holder_email || card.recipient_email),
        phone: body.phone,
        message: body.message,
        tier: body.tier,
        notify: body.notify,
      }, { gift: usable.card });
      if (result.error) return result.error;
      return json({ ...(await giftsForAdmin(env, photographer)), booked: result.id });
    }
    // Mettre un bon dans un autre modèle (« » : présentation classique),
    // et le renvoyer si demandé.
    // Afficher ou non la valeur sur ce bon (body.showValue).
    if (parts[1] === "design") {
      if (body.designId !== undefined) {
        const designJson = await designSnapshot(env, photographer.id, String(body.designId || ""));
        if (body.designId && !designJson) return fail(404, "Modèle introuvable");
        await env.DB.prepare("UPDATE gift_cards SET design_json = ? WHERE id = ?").bind(designJson, id).run();
      }
      if (typeof body.showValue === "boolean") {
        await env.DB.prepare("UPDATE gift_cards SET hide_value = ? WHERE id = ?").bind(body.showValue ? 0 : 1, id).run();
      }
      if (body.resend === true && (card.buyer_email || card.recipient_email)) await deliverCard(env, id);
      return json(await giftsForAdmin(env, photographer));
    }
    if (parts[1] === "resend") {
      if (!card.buyer_email && !card.recipient_email) return fail(400, "Aucune adresse e-mail sur ce bon");
      await deliverCard(env, id);
      return json({ ok: true });
    }
  }
  return fail(404, "Route inconnue");
}
