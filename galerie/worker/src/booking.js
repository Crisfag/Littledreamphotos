// Réservation en ligne : le photographe propose des formules de séance
// (durée, prix, acompte, lieu) et ouvre des créneaux, un par un ou en série
// pour les mini-séances ; ses clients réservent depuis son mini-site et
// règlent l'acompte par Stripe, directement sur le compte du photographe
// (comme la boutique de tirages). Le créneau est bloqué le temps du
// paiement, puis confirmé par le webhook Stripe (ou au retour du client).
//
//   Public (mini-site)  /api/booking/:handle                    formules et créneaux libres
//                       /api/booking/:handle/book                réserver (→ paiement Stripe)
//                       /api/booking/:handle/reservation/:id     état d'une réservation (retour de Stripe)
//                       /api/booking/:handle/release/:id         paiement abandonné : libère le créneau
//                       /api/booking/:handle/image/:id           image d'illustration d'une formule
//   Photographe         /api/admin/booking[/offers|/slots|/bookings|/templates|/images…]
//
// Une formule peut porter une image d'illustration (réduite en WebP par le
// serveur d'administration, comme les photos du portfolio), un texte
// « compris dans votre forfait » et un conseil vestimentaire, repris dans
// les e-mails. Ses réglages peuvent être enregistrés comme « prestation »
// pour la recréer d'un clic la fois suivante (booking_templates).

import { json, fail } from "./http.js";
import { randomBytes, b64url, hashIp } from "./auth.js";
import { hasFeature, featureRefusal } from "./subscription.js";
import { automationOffSql, recordConsent, languageForClient } from "./mailing.js";
import { pick } from "./i18n.js";
import {
  bookingPortfolioByHandle, bookingPageUrls, bookingEntryUrl, suggestHandle, normalizeHandle, normalizeWebsite,
  cleanLine, cleanText, normalizePhone, displayName, portfolioUrls,
} from "./portfolio.js";
import { createCheckoutSession, retrieveCheckoutSession } from "./stripe.js";
import { paymentFeeCents } from "./fees.js";
// QR code du lien de la page de réservation (même générateur que les bons
// cadeaux ; import circulaire sans risque : appelé seulement à la demande).
import {
  qrMatrix, qrSvgPath, giftForBooking, giftForBookingOut, giftNoteFor, linkGiftToBooking, releaseGiftForBooking,
} from "./giftcards.js";
import {
  sendBookingConfirmation,
  sendBookingPhotographerNotice,
  sendBookingCancelled,
  sendBookingReminder,
  sendBookingConflict,
  sendPrivateSlotInvite,
  sendBookingPrep,
  prepItems,
} from "./notify.js";
import { ensureClientRecord } from "./clients.js";
import { ensureBookingDrafts, bookingInvoicesOf } from "./clientinvoices.js";
import { createContractForBooking, remindContract, contractTemplatesOf, termsOf, CONTRACT_REMIND_EVERY } from "./contracts.js";
import { handleCatalogAdmin, catalogsForAdmin, catalogIdList, ownedCatalogIds, catalogToken, catalogUrl, readPicks } from "./catalogs.js";

export const BOOKING_TIME_ZONE = "Europe/Brussels";
// Le paiement de l'acompte dispose de 30 minutes (minimum imposé par Stripe
// pour l'expiration d'une session) ; le créneau reste bloqué un peu plus
// longtemps, pour qu'un paiement validé à la dernière seconde le trouve libre.
const CHECKOUT_SECONDS = 30 * 60 + 30;
const HOLD_SECONDS = 32 * 60;
// Un créneau trop proche n'est plus proposé : le photographe doit avoir le
// temps de voir passer la réservation.
const MIN_NOTICE_SECONDS = 12 * 3600;
// Créneaux proposés au plus loin, et nombre de créneaux créés d'un coup.
const MAX_AHEAD_SECONDS = 400 * 86400;
const MAX_SLOTS_PER_REQUEST = 1500;
// Période ouverte d'un coup (« tous les samedis jusqu'à l'été ») : six mois au plus.
export const MAX_RANGE_DAYS = 186;
const BOOKINGS_PER_VISITOR_PER_HOUR = 6;
// Séances passées gardées dans l'onglet (suivi jusqu'à la galerie).
const FOLLOW_UP_DAYS = 180;
export const MAX_OFFER_IMAGE_BYTES = 1536 * 1024;
const MAX_OFFER_IMAGES = 60;
const MAX_TEMPLATES = 40;
const IMAGE_ID_RE = /^bki_[A-Za-z0-9_-]{8,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(9))}`;
}

/* ---------- Heure de Bruxelles ---------- */

// Décalage (en minutes) de l'heure de Bruxelles par rapport à UTC à un
// instant donné : +60 en hiver, +120 en été.
function zoneOffsetMinutes(utcMs, timeZone = BOOKING_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60000);
}

// Jours d'une période, filtrés par jour de la semaine (1 = lundi … 7 =
// dimanche) : « du 1er au 31 décembre, les samedis » → ["2026-12-05", …].
// Liste vide si la période est invalide ou dépasse MAX_RANGE_DAYS.
export function datesBetween(from, until, weekdays) {
  const parse = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
    if (!m) return null;
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Date(t).toISOString().slice(0, 10) === m[0] ? t : null;
  };
  const start = parse(from);
  const end = until ? parse(until) : start;
  if (start === null || end === null || end < start) return [];
  if ((end - start) / 86400000 >= MAX_RANGE_DAYS) return [];
  const allowed = new Set((Array.isArray(weekdays) && weekdays.length ? weekdays : [1, 2, 3, 4, 5, 6, 7]).map(Number));
  const out = [];
  for (let t = start; t <= end; t += 86400000) {
    const day = new Date(t).getUTCDay() || 7;
    if (allowed.has(day)) out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// « 2026-12-06 » + « 10:20 » (heure de Bruxelles) → epoch secondes. null si
// la date ou l'heure sont invalides.
export function localToEpoch(date, time, timeZone = BOOKING_TIME_ZONE) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ""));
  const t = /^(\d{1,2}):(\d{2})$/.exec(String(time || ""));
  if (!d || !t) return null;
  const [y, m, day, h, min] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (m < 1 || m > 12 || day < 1 || day > 31 || h > 23 || min > 59) return null;
  const guess = Date.UTC(y, m - 1, day, h, min);
  const check = new Date(guess);
  if (check.getUTCDate() !== day || check.getUTCMonth() !== m - 1) return null; // 31 février…
  // Deux passes : le décalage peut changer entre l'heure « naïve » et l'heure
  // réelle (nuits de changement d'heure).
  let utc = guess - zoneOffsetMinutes(guess, timeZone) * 60000;
  utc = guess - zoneOffsetMinutes(utc, timeZone) * 60000;
  return Math.floor(utc / 1000);
}

// « 10:00 » → « 16:00 » toutes les 20 min, chaque séance durant `duration`
// minutes : 10:00, 10:20, … jusqu'à la dernière qui se termine à 16:00 au
// plus tard. La pause éventuelle entre deux séances est comprise dans le pas.
export function seriesTimes(from, to, every, duration) {
  const toMinutes = (v) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
    return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const start = toMinutes(from);
  const end = toMinutes(to);
  const step = Math.round(Number(every));
  const length = Math.round(Number(duration)) || 0;
  if (start === null || end === null || !(step >= 5) || end <= start) return [];
  const times = [];
  for (let t = start; t + Math.max(length, 1) <= end && times.length <= MAX_SLOTS_PER_REQUEST; t += step) {
    times.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  }
  return times;
}

// « samedi 6 décembre 2026 à 10 h 20 » (heure de Bruxelles), dans la
// langue du client : « Saturday 6 December 2026 at 10:20 »,
// « zaterdag 6 december 2026 om 10:20 ».
export function formatSlot(ts, lang = "fr") {
  const date = new Date(ts * 1000);
  const locale = pick(lang, "fr-BE", "en-GB", "nl-BE");
  const day = date.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: BOOKING_TIME_ZONE });
  const time = date.toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: BOOKING_TIME_ZONE });
  return pick(lang, `${day} à ${time.replace(":", " h ")}`, `${day} at ${time}`, `${day} om ${time}`);
}

// Langue des e-mails d'une réservation : celle choisie sur la page de
// réservation, sinon celle de la fiche du client (ou de sa dernière galerie).
export async function bookingLang(env, booking) {
  if (["fr", "en", "nl"].includes(booking?.lang)) return booking.lang;
  return languageForClient(env, booking.photographer_id, booking.client_email, "fr");
}

// Invitation de calendrier (.ics) jointe aux e-mails de confirmation.
export function buildIcs({ uid, startsAt, durationMin, title, location, description, cancelled = false }) {
  const stamp = (ts) => new Date(ts * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  // RFC 5545 : virgules, points-virgules et retours à la ligne échappés.
  const text = (v) => String(v || "").replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Holypixx//Reservation//FR",
    "CALSCALE:GREGORIAN",
    `METHOD:${cancelled ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT",
    `UID:${uid}@holypixx.com`,
    `DTSTAMP:${stamp(now())}`,
    `DTSTART:${stamp(startsAt)}`,
    `DTEND:${stamp(startsAt + durationMin * 60)}`,
    `SUMMARY:${text(title)}`,
    location ? `LOCATION:${text(location)}` : "",
    description ? `DESCRIPTION:${text(description)}` : "",
    cancelled ? "STATUS:CANCELLED" : "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].filter((line, i, all) => line !== "" || i === all.length - 1).join("\r\n");
}

/* ---------- Lecture ---------- */

function stripeReady(photographer) {
  return Boolean(photographer?.stripe_account_id && photographer?.stripe_charges_enabled);
}

// Les paiements abandonnés libèrent leur créneau : on les marque expirés
// avant toute lecture ou réservation.
async function expireHolds(env, photographerId) {
  await env.DB.prepare("UPDATE bookings SET status = 'expired' WHERE photographer_id = ? AND status = 'pending' AND hold_until < ?")
    .bind(photographerId, now())
    .run();
}

// Tarifs d'une formule selon le nombre de photos (« 5 photos : 90 € ») :
// JSON en base, liste vide pour une formule à prix unique.
export const MAX_TIERS = 6;
export function parseTiers(raw) {
  if (!raw) return [];
  try {
    const list = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(list) ? list.filter((t) => t && Number.isInteger(t.photos) && Number.isInteger(t.priceCents)) : [];
  } catch {
    return [];
  }
}

// Valide les tarifs saisis par le photographe ; triés du moins cher au
// plus cher (puis par nombre de photos).
export function readTiers(value) {
  if (value === undefined || value === null || value === "") return { tiers: [] };
  if (!Array.isArray(value)) return { error: "Tarifs illisibles" };
  if (value.length > MAX_TIERS) return { error: `${MAX_TIERS} tarifs au maximum par formule` };
  const tiers = [];
  for (const raw of value) {
    const photos = Math.round(Number(raw && raw.photos));
    const priceCents = Math.round(Number(raw && raw.priceCents));
    const label = cleanLine(raw && raw.label, 40);
    if (!(photos >= 1 && photos <= 999)) return { error: "Indiquez le nombre de photos de chaque tarif (1 à 999)" };
    if (!(priceCents >= 100 && priceCents <= 1000000)) return { error: "Indiquez le prix de chaque tarif (au moins 1 €)" };
    if (tiers.some((t) => t.photos === photos && t.label === label)) return { error: `Deux tarifs identiques pour ${photos} photos` };
    tiers.push({ label, photos, priceCents });
  }
  tiers.sort((a, b) => a.priceCents - b.priceCents || a.photos - b.photos);
  return { tiers };
}

function offerOut(o) {
  return {
    id: o.id,
    title: o.title,
    description: o.description,
    durationMin: o.duration_min,
    priceCents: o.price_cents,
    depositCents: o.deposit_cents,
    tiers: parseTiers(o.tiers),
    location: o.location,
    included: o.included || "",
    dressCode: o.dress_code || "",
    prep: o.prep || "",
    contractTemplateId: o.contract_template_id || "",
    catalogIds: catalogIdList(o.catalog_ids),
    imageId: o.image_id || "",
    active: Boolean(o.active),
  };
}

/* ---------- Images d'illustration ---------- */

function imageKey(photographerId, imageId) {
  return `booking/${photographerId}/${imageId}.webp`;
}

function isWebp(bytes) {
  return bytes.length > 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
}

// Un bon cadeau garde l'image de la séance offerte, même si la formule
// change ou disparaît ensuite.
async function imageInUse(env, photographerId, imageId) {
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM booking_offers WHERE photographer_id = ?1 AND image_id = ?2)
          + (SELECT COUNT(*) FROM booking_templates WHERE photographer_id = ?1 AND image_id = ?2)
          + (SELECT COUNT(*) FROM gift_cards WHERE photographer_id = ?1 AND image_id = ?2 AND status != 'cancelled') AS n`
  ).bind(photographerId, imageId).first();
  return (row?.n || 0) > 0;
}

// Une image que plus aucune formule ni prestation n'utilise est effacée.
async function releaseImage(env, photographerId, imageId) {
  if (!imageId || !IMAGE_ID_RE.test(imageId)) return;
  if (await imageInUse(env, photographerId, imageId)) return;
  await env.TILES.delete(imageKey(photographerId, imageId));
}

async function imageExists(env, photographerId, imageId) {
  if (!IMAGE_ID_RE.test(imageId)) return false;
  return Boolean(await env.TILES.head(imageKey(photographerId, imageId)));
}

// PUT /api/admin/booking/images — corps : l'image WebP. Les images envoyées
// mais jamais enregistrées (formulaire abandonné) sont effacées au bout d'un
// jour, à l'envoi suivant.
async function addImage(request, env, photographer) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_OFFER_IMAGE_BYTES) return fail(413, "Image trop lourde");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) return fail(400, "Image vide");
  if (bytes.length > MAX_OFFER_IMAGE_BYTES) return fail(413, "Image trop lourde");
  if (!isWebp(bytes)) return fail(400, "Format d'image inattendu");

  const prefix = `booking/${photographer.id}/`;
  const listed = await env.TILES.list({ prefix, include: ["customMetadata"] });
  let kept = 0;
  for (const object of listed.objects || []) {
    const id = object.key.slice(prefix.length).replace(/\.webp$/, "");
    const uploaded = Number(object.customMetadata?.uploaded || 0);
    if (uploaded && uploaded < now() - 86400 && !(await imageInUse(env, photographer.id, id))) {
      await env.TILES.delete(object.key);
    } else {
      kept++;
    }
  }
  if (kept >= MAX_OFFER_IMAGES) return fail(409, `${MAX_OFFER_IMAGES} images au plus pour vos formules`);

  const id = newId("bki");
  await env.TILES.put(imageKey(photographer.id, id), bytes, {
    httpMetadata: { contentType: "image/webp" },
    customMetadata: { uploaded: String(now()) },
  });
  return json({ imageId: id, bytes: bytes.length }, { status: 201 });
}

async function serveImage(env, photographerId, imageId, cacheControl) {
  if (!IMAGE_ID_RE.test(imageId)) return fail(404, "Image introuvable");
  const object = await env.TILES.get(imageKey(photographerId, imageId));
  if (!object) return fail(404, "Image introuvable");
  return new Response(object.body, { headers: { "content-type": "image/webp", "cache-control": cacheControl } });
}

// Image d'une formule, servie aussi sur la page d'un bon cadeau (giftcards.js).
export const serveOfferImage = serveImage;

// Fichiers R2 des réservations, effacés avec le compte (privacy.js).
// Avec les images des modèles de bons cadeaux (giftdesign/…).
export async function deleteBookingFiles(env, photographerId) {
  let count = 0;
  for (const prefix of [`booking/${photographerId}/`, `giftdesign/${photographerId}/`]) count += await deletePrefix(env, prefix);
  return count;
}

async function deletePrefix(env, prefix) {
  let cursor;
  let count = 0;
  do {
    const listed = await env.TILES.list({ prefix, cursor });
    for (const object of listed.objects || []) {
      await env.TILES.delete(object.key);
      count++;
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return count;
}

/* ---------- Prestations enregistrées ---------- */

const TEMPLATE_FIELDS = ["title", "description", "included", "dressCode", "prep", "contractTemplateId", "durationMin", "priceCents", "depositCents", "tiers", "location"];

function templateOut(t) {
  let data = {};
  try { data = JSON.parse(t.data) || {}; } catch { data = {}; }
  const out = { id: t.id, imageId: t.image_id || "", updatedAt: t.updated_at };
  for (const key of TEMPLATE_FIELDS) out[key] = data[key] ?? (key === "tiers" ? [] : key.endsWith("Cents") || key === "durationMin" ? 0 : "");
  out.title = t.title;
  out.tiers = parseTiers(out.tiers);
  return out;
}

// Une prestation par nom (sans tenir compte des majuscules) : enregistrer à
// nouveau « Mini-séance de Noël » met à jour la précédente.
async function saveTemplate(env, photographerId, offer) {
  const data = {
    title: offer.title,
    description: offer.description,
    included: offer.included,
    dressCode: offer.dressCode,
    prep: offer.prep,
    contractTemplateId: offer.contractTemplateId,
    durationMin: offer.durationMin,
    priceCents: offer.priceCents,
    depositCents: offer.depositCents,
    tiers: parseTiers(offer.tiers),
    location: offer.location,
  };
  const ts = now();
  const existing = await env.DB.prepare("SELECT * FROM booking_templates WHERE photographer_id = ? AND lower(title) = lower(?)")
    .bind(photographerId, offer.title)
    .first();
  if (existing) {
    await env.DB.prepare("UPDATE booking_templates SET title = ?, data = ?, image_id = ?, updated_at = ? WHERE id = ?")
      .bind(offer.title, JSON.stringify(data), offer.imageId, ts, existing.id)
      .run();
    if (existing.image_id !== offer.imageId) await releaseImage(env, photographerId, existing.image_id);
    return null;
  }
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM booking_templates WHERE photographer_id = ?").bind(photographerId).first();
  if ((count?.n || 0) >= MAX_TEMPLATES) return `${MAX_TEMPLATES} prestations enregistrées au maximum : supprimez-en une pour enregistrer celle-ci`;
  await env.DB.prepare(
    "INSERT INTO booking_templates (id, photographer_id, title, data, image_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(newId("bkt"), photographerId, offer.title, JSON.stringify(data), offer.imageId, ts, ts).run();
  return null;
}

async function photographerById(env, id) {
  return env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(id).first();
}

// Formules actives et créneaux encore libres d'un photographe, pour son
// mini-site. Une formule avec acompte n'est proposée que si son compte
// Stripe peut encaisser.
async function publicOffers(env, photographer) {
  await expireHolds(env, photographer.id);
  const { results: offers } = await env.DB.prepare(
    "SELECT * FROM booking_offers WHERE photographer_id = ? AND active = 1 ORDER BY position ASC, created_at ASC"
  ).bind(photographer.id).all();
  const usable = (offers || []).filter((o) => o.deposit_cents === 0 || stripeReady(photographer));
  if (!usable.length) return [];
  const ts = now();
  const { results: slots } = await env.DB.prepare(
    `SELECT s.id, s.offer_id, s.starts_at FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
      WHERE s.photographer_id = ? AND s.starts_at > ? AND s.starts_at < ? AND s.private_token = ''
        AND NOT EXISTS (${OVERLAP_SQL})
      ORDER BY s.starts_at ASC`
  ).bind(photographer.id, ts + MIN_NOTICE_SECONDS, ts + MAX_AHEAD_SECONDS).all();
  return usable
    .map((o) => ({
      ...offerOut(o),
      slots: (slots || []).filter((s) => s.offer_id === o.id).map((s) => ({ id: s.id, startsAt: s.starts_at })),
    }))
    .filter((o) => o.slots.length);
}

// Créneau privé ouvert par son lien secret (?creneau=…) : la formule (même
// retirée du mini-site) et ce seul créneau, avec le nom et l'e-mail du
// client invité pour pré-remplir le formulaire.
export const PRIVATE_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

async function privateSlotFor(env, photographer, token) {
  const gone = { error: "Ce lien de réservation n'est plus valable : le créneau a été retiré ou n'est plus réservé pour vous." };
  if (!PRIVATE_TOKEN_RE.test(token)) return gone;
  await expireHolds(env, photographer.id);
  const row = await env.DB.prepare(
    `SELECT s.id AS slot_id, s.starts_at, s.private_name, s.private_email, o.*,
            (SELECT b.id FROM bookings b WHERE b.slot_id = s.id AND b.status IN ('pending', 'confirmed') LIMIT 1) AS booking_id
       FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
      WHERE s.photographer_id = ? AND s.private_token = ?`
  ).bind(photographer.id, token).first();
  if (!row) return gone;
  if (row.booking_id) return { error: "Ce créneau est déjà réservé. Si c'est vous, vous avez reçu la confirmation par e-mail." };
  if (await clashingBooking(env, photographer.id, row.starts_at, row.duration_min)) return { error: "Ce créneau n'est plus disponible : une autre séance a été réservée à cette heure. Contactez le studio pour en trouver un autre." };
  if (row.starts_at <= now() + MIN_NOTICE_SECONDS) return { error: "Ce créneau est trop proche pour être réservé en ligne. Contactez directement le studio." };
  if (row.deposit_cents > 0 && !stripeReady(photographer)) return { error: "Le paiement en ligne de ce studio n'est pas disponible pour le moment. Contactez directement le studio." };
  return {
    offer: { ...offerOut(row), slots: [{ id: row.slot_id, startsAt: row.starts_at }] },
    clientName: row.private_name || "",
    clientEmail: row.private_email || "",
  };
}

/* ---------- Public : /api/booking/:handle[/…] ---------- */

// Un créneau n'est plus libre dès qu'une séance réservée (ou en cours de
// paiement) le chevauche, quelle que soit sa formule : un même horaire peut
// être ouvert pour plusieurs séances, la première réservée l'emporte.
// (s = le créneau, o = sa formule.)
// Les rendez-vous du Planning qui ont une heure et une durée (une séance
// réservée ailleurs, un rendez-vous perso) occupent aussi l'agenda.
const OVERLAP_SQL = `SELECT 1 FROM bookings b
  WHERE b.photographer_id = s.photographer_id AND b.status IN ('pending', 'confirmed')
    AND b.starts_at < s.starts_at + o.duration_min * 60 AND s.starts_at < b.starts_at + b.duration_min * 60
  UNION ALL SELECT 1 FROM planning_items pi
  WHERE pi.photographer_id = s.photographer_id AND pi.duration_min > 0 AND pi.starts_at IS NOT NULL
    AND pi.starts_at < s.starts_at + o.duration_min * 60 AND s.starts_at < pi.starts_at + pi.duration_min * 60`;

// Ce qui occupe déjà [startsAt, startsAt + durationMin) : une séance
// réservée, ou un rendez-vous du Planning. null si l'heure est libre.
async function clashAt(env, photographerId, startsAt, durationMin) {
  const end = startsAt + durationMin * 60;
  const booking = await env.DB.prepare(
    `SELECT id, offer_title AS title FROM bookings WHERE photographer_id = ? AND status IN ('pending', 'confirmed')
       AND starts_at < ? AND ? < starts_at + duration_min * 60 LIMIT 1`
  ).bind(photographerId, end, startsAt).first();
  if (booking) return { kind: "booking", title: booking.title };
  const item = await env.DB.prepare(
    `SELECT id, title FROM planning_items WHERE photographer_id = ? AND duration_min > 0 AND starts_at IS NOT NULL
       AND starts_at < ? AND ? < starts_at + duration_min * 60 LIMIT 1`
  ).bind(photographerId, end, startsAt).first();
  return item ? { kind: "item", title: item.title } : null;
}

const clashingBooking = clashAt;

// Message pour le photographe quand l'heure est déjà prise.
function clashMessage(clash) {
  return clash.kind === "item"
    ? `Votre rendez-vous « ${clash.title} » occupe déjà cette heure-là dans le Planning.`
    : "Une séance est déjà réservée à cette heure-là.";
}

export async function handleBookingPublic(request, env, path) {
  const parts = path.split("/").filter(Boolean); // api, booking, handle, …
  const handle = decodeURIComponent(parts[2] || "");
  const row = handle ? await bookingPortfolioByHandle(env, handle) : null;
  if (!row) return fail(404, "Portfolio introuvable");
  const photographer = await photographerById(env, row.photographer_id);
  if (!photographer || !hasFeature(env, photographer, "booking")) return fail(404, "Réservation indisponible");
  // Deux portes d'entrée : la section « Réserver » du mini-site publié, et
  // la page de réservation seule (?page=1, reserver.html), chacune ouvrable
  // séparément par le photographe.
  const onSite = Boolean(row.published) && row.booking_on_site !== 0;
  const onPage = Boolean(row.booking_page);
  const fromPage = new URL(request.url).searchParams.get("page") === "1";
  if (!onSite && !onPage) return fail(404, "Réservation indisponible");

  if (parts.length === 3 && request.method === "GET") {
    if (fromPage ? !onPage : !onSite) return fail(404, "Réservation indisponible");
    const out = { studioName: displayName(row), offers: await publicOffers(env, photographer) };
    if (fromPage) {
      // La page seule présente le studio : nom, ville, contact, retour vers son site.
      const urls = portfolioUrls(env, photographer, row.handle);
      out.studio = {
        name: displayName(row),
        city: row.city || "",
        phone: row.phone || "",
        website: row.website || "",
        instagram: row.instagram || "",
        miniSite: row.published ? urls.studio || urls.site : "",
      };
    }
    // Réserver avec un bon cadeau (?cadeau=… depuis la page du bon).
    const giftCode = new URL(request.url).searchParams.get("cadeau");
    if (giftCode) {
      const gift = await giftForBooking(env, photographer.id, giftCode);
      if (gift.error) out.giftError = gift.error;
      else out.gift = giftForBookingOut(gift.card);
    }
    const token = new URL(request.url).searchParams.get("creneau");
    if (token) {
      const priv = await privateSlotFor(env, photographer, token);
      if (priv.error) out.privateError = priv.error;
      else out.private = priv;
    }
    return json(out);
  }
  if (parts[3] === "book" && parts.length === 4 && request.method === "POST") {
    return book(request, env, row, photographer);
  }
  if (parts[3] === "reservation" && parts[4] && parts.length === 5 && request.method === "GET") {
    const url = new URL(request.url);
    return reservationStatus(env, photographer, decodeURIComponent(parts[4]), url.searchParams.get("session_id") || "");
  }
  // Image d'une formule proposée : servie seulement si une formule active l'utilise.
  if (parts[3] === "image" && parts[4] && parts.length === 5 && request.method === "GET") {
    const imageId = decodeURIComponent(parts[4]);
    const used = await env.DB.prepare("SELECT id FROM booking_offers WHERE photographer_id = ? AND image_id = ? AND active = 1 LIMIT 1")
      .bind(photographer.id, imageId)
      .first();
    if (!used) return fail(404, "Image introuvable");
    return serveImage(env, photographer.id, imageId, "public, max-age=86400");
  }
  if (parts[3] === "release" && parts[4] && parts.length === 5 && request.method === "POST") {
    await env.DB.prepare("UPDATE bookings SET status = 'expired' WHERE id = ? AND photographer_id = ? AND status = 'pending'")
      .bind(decodeURIComponent(parts[4]), photographer.id)
      .run();
    return json({ ok: true });
  }
  return fail(404, "Route inconnue");
}

// Adresse de retour fournie par la page du mini-site, à laquelle on ajoute
// l'identifiant de la réservation (et celui de la session Stripe).
function returnUrl(base, params) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  // {CHECKOUT_SESSION_ID} est remplacé par Stripe : il ne doit pas être encodé.
  return url.toString().replace(encodeURIComponent("{CHECKOUT_SESSION_ID}"), "{CHECKOUT_SESSION_ID}");
}

// Tarif d'une formule correspondant à un bon cadeau (même nombre de photos,
// même nom) ; -1 si le bon ne précise pas de tarif ou ne correspond à aucun.
export function tierIndexForCard(tiers, card) {
  if (!card || !tiers.length || (card.tier_photos == null && !card.tier_label)) return -1;
  let index = tiers.findIndex((t) => t.photos === card.tier_photos && (t.label || "") === (card.tier_label || ""));
  if (index < 0 && card.tier_photos != null) index = tiers.findIndex((t) => t.photos === card.tier_photos);
  return index;
}

// Un bon lié à une formule ne réserve que cette formule.
function giftOfferError(card, offerId) {
  if (card.offer_id && card.offer_id !== offerId) {
    return `Ce bon cadeau est valable pour la séance « ${card.offer_title} » : choisissez un créneau de cette séance.`;
  }
  return "";
}

async function book(request, env, row, photographer) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  // Champ piège des robots (comme le formulaire de contact).
  if (cleanLine(body.website, 200)) return fail(400, "Requête invalide");

  const name = cleanLine(body.name, 100);
  const email = cleanLine(body.email, 200).toLowerCase();
  const phone = normalizePhone(body.phone);
  const message = cleanText(body.message, 2000);
  if (!name) return fail(400, "Indiquez votre nom");
  if (!EMAIL_RE.test(email)) return fail(400, "Adresse e-mail invalide");
  if (phone.error) return fail(400, phone.error);
  const base = String(body.returnUrl || "");
  if (!/^https?:\/\//.test(base)) return fail(400, "Adresse de retour invalide");

  const ts = now();
  const ipHash = await hashIp(request.headers.get("CF-Connecting-IP") || "", env.TOKEN_SECRET);
  // Garde-fou contre le blocage de créneaux en masse : seules comptent les
  // réservations qui tiennent encore un créneau (en cours ou confirmées).
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM bookings WHERE ip_hash = ? AND created_at > ? AND status IN ('pending', 'confirmed')"
  ).bind(ipHash, ts - 3600).first();
  if ((recent?.n || 0) >= BOOKINGS_PER_VISITOR_PER_HOUR) return fail(429, "Trop de réservations tentées. Réessayez un peu plus tard.");

  const slot = await env.DB.prepare(
    `SELECT s.*, o.title, o.duration_min, o.price_cents, o.deposit_cents, o.tiers, o.location, o.included, o.dress_code, o.active
       FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
      WHERE s.id = ? AND s.photographer_id = ?`
  ).bind(String(body.slotId || ""), photographer.id).first();
  // Créneau privé : seulement avec son lien (la formule peut alors être
  // retirée du mini-site) ; sinon, la formule doit être proposée.
  const privateOk = Boolean(slot && slot.private_token) && String(body.privateToken || "") === slot.private_token;
  if (!slot || (slot.private_token ? !privateOk : !slot.active)) return fail(404, "Ce créneau n'existe plus");
  if (slot.starts_at <= ts + MIN_NOTICE_SECONDS) return fail(409, "Ce créneau est trop proche pour être réservé en ligne. Contactez directement le studio.");

  // Réservé avec un bon cadeau : la séance est déjà offerte, sans acompte.
  let gift = null;
  if (body.giftCode) {
    const found = await giftForBooking(env, photographer.id, body.giftCode);
    if (found.error) return fail(409, found.error);
    gift = found.card;
    const offerError = giftOfferError(gift, slot.offer_id);
    if (offerError) return fail(409, offerError);
  }
  if (!gift && slot.deposit_cents > 0 && !stripeReady(photographer)) return fail(409, "Le paiement en ligne de ce studio n'est pas disponible pour le moment.");

  // Formule à plusieurs tarifs : le client choisit le sien (une page plus
  // ancienne qui n'envoie pas de choix réserve le premier, le moins cher).
  // Un bon cadeau pour un tarif précis réserve ce tarif.
  const tiers = parseTiers(slot.tiers);
  let priceCents = slot.price_cents;
  let photos = null;
  let tierLabel = "";
  if (tiers.length) {
    const giftTier = tierIndexForCard(tiers, gift);
    const index = giftTier >= 0 ? giftTier : body.tier === undefined || body.tier === null || body.tier === "" ? 0 : Number(body.tier);
    const tier = Number.isInteger(index) ? tiers[index] : null;
    if (!tier) return fail(400, "Choisissez votre formule");
    priceCents = tier.priceCents;
    photos = tier.photos;
    tierLabel = tier.label || "";
  }

  await expireHolds(env, photographer.id);
  if (await clashingBooking(env, photographer.id, slot.starts_at, slot.duration_min)) {
    return fail(409, "Ce créneau vient d'être réservé. Choisissez-en un autre.");
  }
  const id = newId("bkg");
  const depositCents = gift ? 0 : slot.deposit_cents;
  const withDeposit = depositCents > 0;
  const feeCents = withDeposit ? paymentFeeCents(env, photographer, depositCents) : 0;
  try {
    await env.DB.prepare(
      `INSERT INTO bookings (id, photographer_id, slot_id, offer_id, offer_title, location, starts_at, duration_min,
         price_cents, deposit_cents, fee_cents, photos, tier_label, included, dress_code, client_name, client_email, client_phone, message, status, hold_until,
         ip_hash, gift_card_id, lang, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, photographer.id, slot.id, slot.offer_id, slot.title, slot.location, slot.starts_at, slot.duration_min,
      priceCents, depositCents, feeCents, photos, tierLabel, slot.included || "", slot.dress_code || "", name, email, phone.phone, message,
      withDeposit ? "pending" : "confirmed", withDeposit ? ts + HOLD_SECONDS : null, ipHash, gift ? gift.id : "",
      ["fr", "en", "nl"].includes(body.lang) ? body.lang : "", ts
    ).run();
    // Case « recevoir les offres du studio » cochée en réservant.
    if (body.marketingConsent === true) await recordConsent(env, photographer.id, email, { source: "booking", name }).catch(() => {});
  } catch (err) {
    // Index unique : quelqu'un d'autre vient de prendre ce créneau.
    if (/UNIQUE/i.test(String(err && err.message))) return fail(409, "Ce créneau vient d'être réservé. Choisissez-en un autre.");
    throw err;
  }

  // Le bon est relié à la séance une seule fois (deux onglets ouverts…).
  if (gift && !(await linkGiftToBooking(env, gift, id, email))) {
    await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(id).run();
    return fail(409, "Une séance vient d'être réservée avec ce bon cadeau. Pour la déplacer, contactez le studio.");
  }

  if (!withDeposit) {
    const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
    await notifyConfirmed(env, row, photographer, booking);
    return json({ bookingId: id, status: "confirmed", gift: Boolean(gift) }, { status: 201 });
  }

  let session;
  try {
    session = await createCheckoutSession(env, photographer.stripe_account_id, {
      label: `Acompte — ${slot.title}${photos ? ` (${photos} photos)` : ""} — ${formatSlot(slot.starts_at)}`,
      unitAmountCents: slot.deposit_cents,
      quantity: 1,
      successUrl: returnUrl(base, { reservation: id, session_id: "{CHECKOUT_SESSION_ID}" }),
      cancelUrl: returnUrl(base, { reservation: id, annule: "1" }),
      metadata: { kind: "booking", booking_id: id, photographer_id: photographer.id },
      applicationFeeCents: feeCents,
      expiresAt: ts + CHECKOUT_SECONDS,
      customerEmail: email,
    });
  } catch (err) {
    await env.DB.prepare("UPDATE bookings SET status = 'expired' WHERE id = ?").bind(id).run();
    if (err && err.stripeNotConfigured) return fail(503, "Le paiement en ligne n'est pas encore disponible.");
    console.error("Réservation : création de la session Stripe impossible :", err);
    return fail(502, "Le paiement n'a pas pu être préparé. Réessayez dans un instant.");
  }
  await env.DB.prepare("UPDATE bookings SET stripe_session_id = ? WHERE id = ?").bind(session.id, id).run();
  return json({ bookingId: id, status: "pending", url: session.url }, { status: 201 });
}

function reservationOut(b) {
  return {
    id: b.id,
    status: b.status,
    offerTitle: b.offer_title,
    startsAt: b.starts_at,
    durationMin: b.duration_min,
    location: b.location,
    depositCents: b.deposit_cents,
    priceCents: b.price_cents,
    photos: b.photos ?? null,
    tierLabel: b.tier_label || "",
    included: b.included || "",
    dressCode: b.dress_code || "",
    gift: Boolean(b.gift_card_id),
  };
}

// Retour de Stripe : sans attendre le webhook, on relit la session de
// paiement (les deux chemins sont idempotents).
async function reservationStatus(env, photographer, id, sessionId) {
  let booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first();
  if (!booking) return fail(404, "Réservation introuvable");
  if (booking.status === "pending" && sessionId && sessionId === booking.stripe_session_id) {
    try {
      const session = await retrieveCheckoutSession(env, sessionId);
      await markBookingPaid(env, session);
      booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
    } catch (err) {
      console.error("Réservation : relecture de la session Stripe impossible :", err);
    }
  }
  return json({ reservation: reservationOut(booking) });
}

/* ---------- Paiement confirmé (webhook Stripe ou retour du client) ---------- */

export async function markBookingPaid(env, session) {
  if (!session || session.payment_status !== "paid" || session.metadata?.kind !== "booking") return;
  const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND stripe_session_id = ?")
    .bind(session.metadata.booking_id || "", session.id)
    .first();
  if (!booking || !["pending", "expired"].includes(booking.status)) return;
  const ts = now();
  let changes = 0;
  try {
    const result = await env.DB.prepare(
      `UPDATE bookings SET status = 'confirmed', paid_at = ?, hold_until = NULL, stripe_payment_intent_id = ?
        WHERE id = ? AND status IN ('pending', 'expired')`
    ).bind(ts, session.payment_intent || "", booking.id).run();
    changes = result.meta?.changes || 0;
  } catch (err) {
    if (!/UNIQUE/i.test(String(err && err.message))) throw err;
    // Payé après l'expiration du blocage, et le créneau a été repris
    // entre-temps : le photographe est prévenu pour rembourser l'acompte.
    await env.DB.prepare("UPDATE bookings SET status = 'conflict', paid_at = ?, stripe_payment_intent_id = ? WHERE id = ?")
      .bind(ts, session.payment_intent || "", booking.id)
      .run();
    const photographer = await photographerById(env, booking.photographer_id);
    await sendBookingConflict(env, { to: photographer?.email, ...emailParams(env, null, photographer, booking) });
    return;
  }
  if (!changes) return;
  const confirmed = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(booking.id).first();
  const photographer = await photographerById(env, booking.photographer_id);
  const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(booking.photographer_id).first();
  await notifyConfirmed(env, portfolio, photographer, confirmed);
}

// Ligne « bon cadeau » des e-mails d'une séance réservée avec un bon.
async function giftNoteOf(env, booking, lang = "fr") {
  if (!booking?.gift_card_id) return "";
  const card = await env.DB.prepare("SELECT * FROM gift_cards WHERE id = ?").bind(booking.gift_card_id).first();
  return giftNoteFor(card, lang);
}

// `lang` : langue du client (e-mails au client) ; le photographe reçoit le
// français.
function emailParams(env, portfolio, photographer, booking, giftNote = "", lang = "fr") {
  const studioName = displayName(photographer || {});
  return {
    lang,
    giftNote,
    studioName,
    studioEmail: photographer?.email || "",
    studioPhone: portfolio?.phone || "",
    clientName: booking.client_name,
    clientEmail: booking.client_email,
    clientPhone: booking.client_phone,
    message: booking.message,
    offerTitle: booking.offer_title,
    when: formatSlot(booking.starts_at, lang),
    durationMin: booking.duration_min,
    location: booking.location,
    depositCents: booking.deposit_cents,
    priceCents: booking.price_cents,
    photos: booking.photos ?? null,
    tierLabel: booking.tier_label || "",
    included: booking.included || "",
    dressCode: booking.dress_code || "",
    adminUrl: env.ADMIN_URL ? `${String(env.ADMIN_URL).replace(/\/$/, "")}/#/reservations` : "",
  };
}

function icsAttachment(booking, studioName, cancelled = false, lang = "fr") {
  const ics = buildIcs({
    uid: booking.id,
    startsAt: booking.starts_at,
    durationMin: booking.duration_min,
    title: `${booking.offer_title} — ${studioName}`,
    location: booking.location,
    description: cancelled ? pick(lang, "Séance annulée.", "Session cancelled.", "Shoot geannuleerd.") : `${pick(lang, "Réservation", "Booking", "Boeking")} ${booking.id}`,
    cancelled,
  });
  const bytes = new TextEncoder().encode(ics);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return { filename: pick(lang, "seance.ics", "session.ics", "shoot.ics"), content: btoa(binary) };
}

async function notifyConfirmed(env, portfolio, photographer, booking) {
  await ensureClientRecord(env, booking.photographer_id, { email: booking.client_email, name: booking.client_name, phone: booking.client_phone });
  const lang = await bookingLang(env, booking);
  const params = emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking, lang), lang);
  await sendBookingConfirmation(env, { ...params, to: booking.client_email, replyTo: photographer?.email, attachment: icsAttachment(booking, params.studioName, false, lang) });
  const forStudio = emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking));
  await sendBookingPhotographerNotice(env, { ...forStudio, to: photographer?.email, replyTo: booking.client_email, attachment: icsAttachment(booking, booking.client_name) });
}

/* ---------- Rappel la veille (déclencheur planifié) ---------- */

export async function runBookingReminders(env) {
  const ts = now();
  const { results } = await env.DB.prepare(
    `SELECT * FROM bookings WHERE status = 'confirmed' AND reminded_at IS NULL AND starts_at > ? AND starts_at < ? AND client_email != ''
       AND NOT ${automationOffSql("booking_reminder", "bookings.photographer_id")} LIMIT 50`
  ).bind(ts + 20 * 3600, ts + 48 * 3600).all();
  let sent = 0;
  for (const booking of results || []) {
    // Marqué d'abord : un e-mail en double vaut moins bien qu'un rappel manqué.
    const claim = await env.DB.prepare("UPDATE bookings SET reminded_at = ? WHERE id = ? AND reminded_at IS NULL").bind(ts, booking.id).run();
    if (!claim.meta?.changes) continue;
    const photographer = await photographerById(env, booking.photographer_id);
    const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(booking.photographer_id).first();
    const lang = await bookingLang(env, booking);
    await sendBookingReminder(env, { ...emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking, lang), lang), to: booking.client_email, replyTo: photographer?.email });
    sent++;
  }
  return sent;
}

/* ---------- Photographe : page de réservation seule ---------- */

// Où les clients réservent, et de quoi partager la page (lien, bouton,
// agenda intégré à un autre site).
function bookingPageOut(env, photographer, portfolio) {
  const handle = portfolio?.handle || suggestHandle(photographer);
  const urls = bookingPageUrls(env, photographer, handle);
  const url = urls.studio || urls.site;
  const site = (env.PUBLIC_SITE_ORIGIN || "https://www.holypixx.com").replace(/\/+$/, "");
  return {
    enabled: Boolean(portfolio?.booking_page),
    onSite: portfolio ? portfolio.booking_on_site !== 0 : true,
    miniSitePublished: Boolean(portfolio?.published),
    hasAddress: Boolean(portfolio),
    handle,
    url,
    embedUrl: urls.site ? `${urls.site}&integre=1` : "",
    scriptUrl: `${site}/reserver-integre.js`,
    website: portfolio?.website || "",
    phone: portfolio?.phone || "",
    qr: url ? (() => { const m = qrMatrix(url); return { size: m.length, path: qrSvgPath(m) }; })() : null,
  };
}

// Identifiant proposé d'office (nom du studio) : s'il est déjà pris par un
// autre studio, on lui ajoute un numéro (« studio-lumiere-2 »…).
async function freeHandle(env, photographer) {
  const base = suggestHandle(photographer) || "studio";
  for (let i = 1; i <= 20; i++) {
    const candidate = i === 1 ? base : `${base.slice(0, 26)}-${i}`;
    const taken = await env.DB.prepare(
      `SELECT 1 AS x FROM portfolios WHERE handle = ? AND photographer_id != ?
       UNION SELECT 1 FROM photographers WHERE subdomain = ? AND id != ?`
    ).bind(candidate, photographer.id, candidate, photographer.id).first();
    if (!taken) return candidate;
  }
  return `${base.slice(0, 20)}-${b64url(randomBytes(3)).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

// POST /api/admin/booking/page { enabled, onSite, handle?, website?, phone? }
async function saveBookingPage(env, photographer, body) {
  const enabled = body.enabled === true;
  const onSite = body.onSite !== false;
  const row = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first();
  const website = body.website === undefined ? null : normalizeWebsite(body.website);
  if (website && website.error) return fail(400, website.error);
  const phone = body.phone === undefined ? null : normalizePhone(body.phone);
  if (phone && phone.error) return fail(400, phone.error);
  // Rien à fermer : pas encore d'adresse, pas de page.
  if (!row && !enabled) return json(await bookingForAdmin(env, photographer));

  // L'adresse se choisit tant que le mini-site n'est pas publié ; ensuite,
  // elle se change dans l'onglet Portfolio (elle est partagée).
  let handle = row?.handle || "";
  if (body.handle !== undefined && !row?.published) {
    const wanted = normalizeHandle(body.handle);
    if (wanted.error) return fail(400, wanted.error.replace("Adresse du portfolio", "Adresse de la page"));
    const taken = await env.DB.prepare(
      `SELECT 1 AS x FROM portfolios WHERE handle = ? AND photographer_id != ?
       UNION SELECT 1 FROM photographers WHERE subdomain = ? AND id != ?`
    ).bind(wanted.handle, photographer.id, wanted.handle, photographer.id).first();
    if (taken) return fail(409, "Cette adresse est déjà prise par un autre studio");
    handle = wanted.handle;
  }
  if (!handle) handle = await freeHandle(env, photographer);
  if (!handle) return fail(400, "Choisissez l'adresse de votre page de réservation");

  try {
    if (!row) {
      await env.DB.prepare(
        `INSERT INTO portfolios (photographer_id, handle, published, website, phone, updated_at, booking_page, booking_on_site)
         VALUES (?, ?, 0, ?, ?, ?, ?, ?)`
      ).bind(photographer.id, handle, website ? website.website : "", phone ? phone.phone : "", now(), enabled ? 1 : 0, onSite ? 1 : 0).run();
    } else {
      await env.DB.prepare(
        `UPDATE portfolios SET handle = ?, booking_page = ?, booking_on_site = ?,
           website = COALESCE(?, website), phone = COALESCE(?, phone), updated_at = ?
         WHERE photographer_id = ?`
      ).bind(handle, enabled ? 1 : 0, onSite ? 1 : 0, website ? website.website : null, phone ? phone.phone : null, now(), photographer.id).run();
    }
  } catch {
    return fail(409, "Cette adresse est déjà prise par un autre studio");
  }
  return json(await bookingForAdmin(env, photographer));
}

/* ---------- Photographe : créneaux privés ---------- */

function privateToken() {
  return b64url(randomBytes(18));
}

// Lien qui n'affiche que ce créneau : sur la page de réservation seule si
// elle est ouverte, sinon sur le mini-site (adresse du studio si la formule
// le permet, sinon holypixx.com/…?s=…).
export function privateSlotUrl(env, photographer, portfolio, token) {
  const entry = token ? bookingEntryUrl(env, photographer, portfolio) : "";
  if (!entry) return "";
  const url = new URL(entry);
  url.searchParams.set("creneau", token);
  return url.toString();
}

async function freeSlotOf(env, photographer, slotId) {
  await expireHolds(env, photographer.id);
  const slot = await env.DB.prepare(
    `SELECT s.*, (SELECT b.id FROM bookings b WHERE b.slot_id = s.id AND b.status IN ('pending', 'confirmed') LIMIT 1) AS booking_id
       FROM booking_slots s WHERE s.id = ? AND s.photographer_id = ?`
  ).bind(slotId, photographer.id).first();
  if (!slot) return { error: fail(404, "Créneau introuvable") };
  if (slot.booking_id) return { error: fail(409, "Ce créneau est déjà réservé") };
  if (slot.starts_at <= now()) return { error: fail(409, "Ce créneau est déjà passé") };
  return slot;
}

async function inviteToPrivateSlot(env, photographer, slotId, body) {
  const name = cleanLine(body.name, 100);
  const email = cleanLine(body.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return fail(400, "Adresse e-mail du client invalide");
  const slot = await freeSlotOf(env, photographer, slotId);
  if (slot.error) return slot.error;
  const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first();
  if (!bookingEntryUrl(env, photographer, portfolio)) {
    return fail(409, "Ouvrez d'abord votre page de réservation (ou publiez votre mini-site) : c'est là que votre client réserve.");
  }
  const token = slot.private_token || privateToken();
  await env.DB.prepare("UPDATE booking_slots SET private_token = ?, private_name = ?, private_email = ? WHERE id = ?")
    .bind(token, name, email, slot.id).run();
  const offer = await env.DB.prepare("SELECT * FROM booking_offers WHERE id = ?").bind(slot.offer_id).first();
  if (body.send !== false) {
    const lang = await languageForClient(env, photographer.id, email, "fr");
    await sendPrivateSlotInvite(env, {
      lang,
      to: email,
      replyTo: photographer.email,
      clientName: name,
      studioName: displayName(photographer),
      studioEmail: photographer.email || "",
      studioPhone: portfolio.phone || "",
      offerTitle: offer?.title || "",
      when: formatSlot(slot.starts_at, lang),
      durationMin: offer?.duration_min || 0,
      location: offer?.location || "",
      priceCents: offer?.price_cents || 0,
      depositCents: offer?.deposit_cents || 0,
      hasTiers: parseTiers(offer?.tiers).length > 0,
      // La page s'ouvre dans la langue du client (?lang=…).
      url: lang === "fr" ? privateSlotUrl(env, photographer, portfolio, token) : (() => {
        const u = new URL(privateSlotUrl(env, photographer, portfolio, token));
        u.searchParams.set("lang", lang);
        return u.toString();
      })(),
    });
  }
  return json({ ...(await bookingForAdmin(env, photographer)), invited: email });
}

/* ---------- Photographe : réserver un créneau pour un client ---------- */

async function bookForClient(env, photographer, slotId, body) {
  const result = await createManualBooking(env, photographer, slotId, body);
  if (result.error) return result.error;
  return json({ ...(await bookingForAdmin(env, photographer)), booked: result.id });
}

// Séance réservée par le photographe sur un créneau (avec un bon cadeau
// éventuel) : { id } ou { error: Response }.
export async function createManualBooking(env, photographer, slotId, body, { gift = null } = {}) {
  if (!body || typeof body !== "object") return { error: fail(400, "Requête invalide") };
  const out = await manualBookingCore(env, photographer, slotId, body, gift);
  return out instanceof Response ? { error: out } : out;
}

// opts (séance déjà réservée, ajoutée à la main) :
//   direct : e-mail facultatif, date passée acceptée ;
//   durationMin : durée propre à cette séance ;
//   depositCents : acompte déjà reçu (noté réglé).
async function manualBookingCore(env, photographer, slotId, body, gift, opts = {}) {
  const name = cleanLine(body.name, 100);
  const email = cleanLine(body.email, 200).toLowerCase();
  const phone = normalizePhone(body.phone);
  const message = cleanText(body.message, 2000);
  if (!name) return fail(400, "Indiquez le nom du client");
  if (!(opts.direct && !email) && !EMAIL_RE.test(email)) return fail(400, "Adresse e-mail du client invalide");
  if (phone.error) return fail(400, phone.error);

  const ts = now();
  const slot = await env.DB.prepare(
    `SELECT s.*, o.title, o.duration_min, o.price_cents, o.tiers, o.location, o.included, o.dress_code
       FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
      WHERE s.id = ? AND s.photographer_id = ?`
  ).bind(slotId, photographer.id).first();
  if (!slot) return fail(404, "Créneau introuvable");
  if (slot.starts_at <= ts && !opts.direct) return fail(409, "Ce créneau est déjà passé");
  if (opts.durationMin) slot.duration_min = opts.durationMin;
  if (gift) {
    const offerError = giftOfferError(gift, slot.offer_id);
    if (offerError) return fail(409, offerError);
  }

  const tiers = parseTiers(slot.tiers);
  let priceCents = slot.price_cents;
  let photos = null;
  let tierLabel = "";
  if (tiers.length) {
    const giftTier = tierIndexForCard(tiers, gift);
    const index = giftTier >= 0 ? giftTier : body.tier === undefined || body.tier === null || body.tier === "" ? 0 : Number(body.tier);
    const tier = Number.isInteger(index) ? tiers[index] : null;
    if (!tier) return fail(400, "Choisissez le tarif");
    priceCents = tier.priceCents;
    photos = tier.photos;
    tierLabel = tier.label || "";
  }

  await expireHolds(env, photographer.id);
  const clash = await clashAt(env, photographer.id, slot.starts_at, slot.duration_min);
  if (clash) return fail(409, clashMessage(clash));
  const id = newId("bkg");
  const depositCents = Math.max(0, Math.min(Math.round(Number(opts.depositCents) || 0), priceCents || 1000000));
  try {
    await env.DB.prepare(
      `INSERT INTO bookings (id, photographer_id, slot_id, offer_id, offer_title, location, starts_at, duration_min,
         price_cents, deposit_cents, fee_cents, photos, tier_label, included, dress_code, client_name, client_email, client_phone, message, status,
         gift_card_id, paid_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
    ).bind(
      id, photographer.id, slot.id, slot.offer_id, slot.title, slot.location, slot.starts_at, slot.duration_min,
      priceCents, depositCents, photos, tierLabel, slot.included || "", slot.dress_code || "", name, email, phone.phone, message, gift ? gift.id : "",
      depositCents > 0 ? ts : null, ts
    ).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) return fail(409, "Ce créneau vient d'être réservé. Choisissez-en un autre.");
    throw err;
  }

  if (gift && !(await linkGiftToBooking(env, gift, id, email))) {
    await env.DB.prepare("DELETE FROM bookings WHERE id = ?").bind(id).run();
    return fail(409, "Une séance est déjà réservée avec ce bon cadeau.");
  }

  if (email) await ensureClientRecord(env, photographer.id, { email, name, phone: phone.phone });
  // Le client reçoit la même confirmation (avec l'invitation d'agenda) que
  // s'il avait réservé lui-même ; le photographe, lui, sait déjà. Pas pour
  // une séance déjà passée, ni sans e-mail.
  if (body.notify !== false && email && slot.starts_at > ts) {
    const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
    const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first();
    const lang = await bookingLang(env, booking);
    const params = emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking, lang), lang);
    await sendBookingConfirmation(env, { ...params, to: email, replyTo: photographer.email, attachment: icsAttachment(booking, params.studioName, false, lang) });
  }
  return { id };
}

// Séance à une date choisie par le photographe (bon cadeau « réservé le… ») :
// un créneau privé est ouvert pour l'occasion, puis réservé.
export async function openPrivateSlotAt(env, photographer, offerId, date, time) {
  const offer = await env.DB.prepare("SELECT * FROM booking_offers WHERE id = ? AND photographer_id = ?").bind(offerId, photographer.id).first();
  if (!offer) return { error: fail(404, "Formule introuvable") };
  const at = localToEpoch(String(date || ""), String(time || ""));
  if (at === null) return { error: fail(400, "Date ou heure invalide") };
  const ts = now();
  if (at <= ts) return { error: fail(409, "Cette date est déjà passée") };
  if (at > ts + MAX_AHEAD_SECONDS) return { error: fail(400, "Une séance se réserve au plus un an à l'avance") };
  await expireHolds(env, photographer.id);
  const clash = await clashAt(env, photographer.id, at, offer.duration_min);
  if (clash) return { error: fail(409, clashMessage(clash)) };
  const existing = await env.DB.prepare("SELECT id FROM booking_slots WHERE offer_id = ? AND starts_at = ?").bind(offer.id, at).first();
  if (existing) return { slotId: existing.id };
  const slotId = newId("bks");
  await env.DB.prepare("INSERT INTO booking_slots (id, photographer_id, offer_id, starts_at, created_at, private_token) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(slotId, photographer.id, offer.id, at, ts, privateToken()).run();
  return { slotId };
}

/* ---------- Photographe : séance déjà réservée (ailleurs, par téléphone…) ---------- */

// Une prestation à n'importe quelle date et heure, sans créneau ouvert
// d'avance : un créneau privé est créé pour l'occasion, puis réservé.
// E-mail facultatif, date passée acceptée (pour garder l'historique),
// durée propre à la séance, acompte déjà reçu. L'heure prise disparaît de
// la réservation en ligne.
const MAX_PAST_SECONDS = 400 * 86400;

async function bookDirect(env, photographer, body) {
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  const offer = await env.DB.prepare("SELECT * FROM booking_offers WHERE id = ? AND photographer_id = ?").bind(String(body.offerId || ""), photographer.id).first();
  if (!offer) return fail(404, "Choisissez la prestation");
  const at = localToEpoch(String(body.date || ""), String(body.time || ""));
  if (at === null) return fail(400, "Date ou heure invalide");
  const ts = now();
  if (at > ts + MAX_AHEAD_SECONDS) return fail(400, "Une séance se réserve au plus un an à l'avance");
  if (at < ts - MAX_PAST_SECONDS) return fail(400, "Cette date est trop ancienne");
  let durationMin = offer.duration_min;
  if (body.durationMin !== undefined && body.durationMin !== null && body.durationMin !== "") {
    durationMin = Math.round(Number(body.durationMin));
    if (!Number.isFinite(durationMin) || durationMin < 5 || durationMin > 24 * 60) return fail(400, "Durée invalide (de 5 minutes à 24 heures)");
  }
  const depositCents = Math.round(Number(body.depositCents) || 0);
  if (depositCents < 0 || depositCents > 1000000) return fail(400, "Acompte invalide");
  await expireHolds(env, photographer.id);
  const clash = await clashAt(env, photographer.id, at, durationMin);
  if (clash) return fail(409, clashMessage(clash));
  const slotId = newId("bks");
  await env.DB.prepare("INSERT INTO booking_slots (id, photographer_id, offer_id, starts_at, created_at, private_token) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(slotId, photographer.id, offer.id, at, ts, privateToken()).run();
  const out = await manualBookingCore(env, photographer, slotId, body, null, { direct: true, durationMin, depositCents });
  if (out instanceof Response) {
    await env.DB.prepare("DELETE FROM booking_slots WHERE id = ? AND NOT EXISTS (SELECT 1 FROM bookings WHERE slot_id = ?)").bind(slotId, slotId).run();
    return out;
  }
  return json({ ...(await bookingForAdmin(env, photographer)), booked: out.id });
}

/* ---------- Photographe : /api/admin/booking[/…] ---------- */

async function contractTemplateOk(env, photographerId, id) {
  if (!id) return true;
  return Boolean(await env.DB.prepare("SELECT id FROM contract_templates WHERE id = ? AND photographer_id = ?").bind(id, photographerId).first());
}

function readOffer(body) {
  const title = cleanLine(body.title, 80);
  const durationMin = Math.round(Number(body.durationMin));
  let priceCents = Math.round(Number(body.priceCents) || 0);
  const depositCents = Math.round(Number(body.depositCents) || 0);
  const { tiers, error: tierError } = readTiers(body.tiers);
  if (!title) return { error: "Donnez un nom à la formule" };
  if (!(durationMin >= 5 && durationMin <= 720)) return { error: "Durée invalide (5 minutes à 12 heures)" };
  if (tierError) return { error: tierError };
  // Plusieurs tarifs : le prix de la formule est le plus bas (« à partir de »).
  if (tiers.length) priceCents = tiers[0].priceCents;
  if (priceCents < 0 || priceCents > 1000000) return { error: "Prix invalide" };
  if (depositCents < 0 || depositCents > 1000000) return { error: "Acompte invalide" };
  if (depositCents > 0 && depositCents < 100) return { error: "L'acompte en ligne est d'au moins 1 €" };
  if (priceCents && depositCents > priceCents) {
    return { error: tiers.length ? "L'acompte ne peut pas dépasser le tarif le moins cher" : "L'acompte ne peut pas dépasser le prix de la séance" };
  }
  const imageId = String(body.imageId || "");
  if (imageId && !IMAGE_ID_RE.test(imageId)) return { error: "Image introuvable" };
  return {
    offer: {
      title,
      description: cleanText(body.description, 1000),
      included: cleanText(body.included, 1000),
      dressCode: cleanText(body.dressCode, 1000),
      prep: cleanText(body.prep, 3000),
      contractTemplateId: /^ctt_[A-Za-z0-9_-]{6,20}$/.test(String(body.contractTemplateId || "")) ? String(body.contractTemplateId) : "",
      catalogIds: catalogIdList(body.catalogIds),
      imageId,
      durationMin,
      priceCents,
      depositCents,
      tiers: tiers.length ? JSON.stringify(tiers) : "",
      location: cleanLine(body.location, 160),
      active: body.active === undefined ? 1 : (body.active ? 1 : 0),
    },
  };
}

// Liste récapitulative proposée pour une séance : celle de la formule, à
// défaut le conseil vestimentaire copié à la réservation.
export function defaultPrep(offerPrep, dressCode) {
  const prep = String(offerPrep || "").trim();
  if (prep) return prep;
  return String(dressCode || "").trim();
}

// Suivi d'une séance, de la réservation à la livraison : contrat, liste
// récapitulative, galerie (associée, envoyée, livraison ouverte).
function followUpOut(b, { contract, gallery, choices, offer, catalogLink }) {
  const remindAt = contract && ["sent", "viewed"].includes(contract.status)
    ? Math.max(b.contract_reminded_at || 0, contract.sent_at || 0) + CONTRACT_REMIND_EVERY
    : null;
  return {
    contract: contract
      ? {
          id: contract.id, number: contract.number, status: contract.status, totalCents: contract.total_cents, depositCents: contract.deposit_cents,
          sentAt: contract.sent_at, viewedAt: contract.viewed_at, signedAt: contract.signed_at, paidAt: contract.paid_at,
        }
      : null,
    contractRemindedAt: b.contract_reminded_at || null,
    contractRemindAt: remindAt,
    prep: defaultPrep(offer?.prep, b.dress_code),
    offerPrep: Boolean(offer && String(offer.prep || "").trim()),
    prepSentAt: b.prep_sent_at || null,
    catalogIds: catalogIdList(b.catalog_ids),
    offerCatalogIds: catalogIdList(offer?.catalog_ids),
    catalogPicks: readPicks(b.catalog_picks),
    catalogNote: b.catalog_note || "",
    catalogPickedAt: b.catalog_picked_at || null,
    // Page du client (pour la lui renvoyer, ou voir ce qu'il voit).
    catalogUrl: b.catalog_token && catalogLink ? catalogLink(b.catalog_token) : "",
    galleryAuto: Boolean(b.gallery_auto_at),
    gallery: gallery
      ? {
          slug: gallery.slug, title: gallery.title, photoCount: gallery.photo_count || 0, createdAt: gallery.created_at,
          inviteSentAt: gallery.invite_sent_at || null, deliveryOpen: Boolean(gallery.delivery_open), deliveryOpenedAt: gallery.delivery_opened_at || null, hdDownloadedAt: gallery.hd_downloaded_at || null,
        }
      : null,
    // Galeries du même client, à associer d'un clic (la plus récente d'abord).
    galleryChoices: gallery ? [] : choices.map((g) => ({ slug: g.slug, title: g.title, createdAt: g.created_at })),
  };
}

function bookingAdminOut(b, extra) {
  return {
    ...reservationOut(b),
    ...(extra && b.status === "confirmed" ? { followUp: followUpOut(b, extra) } : {}),
    slotId: b.slot_id,
    offerId: b.offer_id,
    feeCents: b.fee_cents,
    clientName: b.client_name,
    clientEmail: b.client_email,
    clientPhone: b.client_phone,
    message: b.message,
    paidAt: b.paid_at,
    cancelledAt: b.cancelled_at,
    createdAt: b.created_at,
  };
}

async function bookingForAdmin(env, photographer) {
  await expireHolds(env, photographer.id);
  // Facture de base de chaque séance réservée (brouillon, jamais envoyé seul).
  await ensureBookingDrafts(env, photographer).catch((err) => console.error("Brouillons de facture des séances :", err));
  const invoicesByBooking = await bookingInvoicesOf(env, photographer.id).catch(() => new Map());
  const ts = now();
  const [{ results: offers }, { results: slots }, { results: bookings }, portfolio, { results: templates }, { results: contractRows }, { results: galleryRows }] = await Promise.all([
    env.DB.prepare("SELECT * FROM booking_offers WHERE photographer_id = ? ORDER BY position ASC, created_at ASC").bind(photographer.id).all(),
    env.DB.prepare(
      `SELECT s.id, s.offer_id, s.starts_at, s.private_token, s.private_name, s.private_email,
              (SELECT b.id FROM bookings b WHERE b.slot_id = s.id AND b.status IN ('pending', 'confirmed') LIMIT 1) AS booking_id,
              EXISTS (${OVERLAP_SQL}) AS busy
         FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
        WHERE s.photographer_id = ? AND s.starts_at > ? ORDER BY s.starts_at ASC LIMIT 4000`
    ).bind(photographer.id, ts - 86400).all(),
    // Six mois en arrière : une séance passée reste à suivre jusqu'à la
    // livraison des photos. Les plus récentes d'abord, remises dans l'ordre.
    env.DB.prepare(
      `SELECT * FROM bookings WHERE photographer_id = ? AND status IN ('pending', 'confirmed', 'cancelled', 'conflict') AND starts_at > ?
        ORDER BY starts_at DESC LIMIT 400`
    ).bind(photographer.id, ts - FOLLOW_UP_DAYS * 86400).all(),
    env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first(),
    env.DB.prepare("SELECT * FROM booking_templates WHERE photographer_id = ? ORDER BY lower(title) ASC").bind(photographer.id).all(),
    env.DB.prepare(
      `SELECT c.id, c.number, c.status, c.total_cents, c.deposit_cents, c.sent_at, c.viewed_at, c.signed_at, c.paid_at
         FROM contracts c WHERE c.photographer_id = ?
          AND c.id IN (SELECT contract_id FROM bookings WHERE photographer_id = ? AND contract_id != '' AND starts_at > ?)`
    ).bind(photographer.id, photographer.id, ts - FOLLOW_UP_DAYS * 86400).all(),
    env.DB.prepare(
      `SELECT g.id, g.slug, g.title, lower(g.client_email) AS email, g.created_at, g.invite_sent_at, g.delivery_open, g.delivery_opened_at, g.hd_downloaded_at,
              (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = g.id) AS photo_count
         FROM galleries g
        WHERE g.photographer_id = ? AND g.kind = 'client'
          AND (g.id IN (SELECT gallery_id FROM bookings WHERE photographer_id = ? AND gallery_id != '' AND starts_at > ?)
               OR (g.client_email != '' AND lower(g.client_email) IN (SELECT lower(client_email) FROM bookings WHERE photographer_id = ? AND status = 'confirmed' AND starts_at > ?)))
        ORDER BY g.created_at DESC LIMIT 600`
    ).bind(photographer.id, photographer.id, ts - FOLLOW_UP_DAYS * 86400, photographer.id, ts - FOLLOW_UP_DAYS * 86400).all(),
  ]);
  const contractsById = new Map((contractRows || []).map((c) => [c.id, c]));
  const galleriesById = new Map((galleryRows || []).map((g) => [g.id, g]));
  const offersById = new Map((offers || []).map((o) => [o.id, o]));
  const followUpOf = (b) => {
    const gallery = b.gallery_id ? galleriesById.get(b.gallery_id) || null : null;
    const email = String(b.client_email || "").toLowerCase();
    return {
      contract: b.contract_id ? contractsById.get(b.contract_id) || null : null,
      gallery,
      choices: gallery ? [] : (galleryRows || []).filter((g) => g.email === email).slice(0, 8),
      offer: offersById.get(b.offer_id) || null,
      catalogLink: (token) => catalogUrl(env, token),
    };
  };
  return {
    enabled: hasFeature(env, photographer, "booking"),
    stripeReady: stripeReady(photographer),
    portfolio: {
      handle: portfolio?.handle || "",
      published: Boolean(portfolio?.published),
      // Page publique : l'adresse du studio quand il en a une, sinon le site.
      url: portfolio?.handle ? (() => { const u = portfolioUrls(env, photographer, portfolio.handle); return (u.studio || u.site) + "#reserver"; })() : "",
    },
    page: bookingPageOut(env, photographer, portfolio),
    offers: (offers || []).map(offerOut),
    templates: (templates || []).map(templateOut),
    slots: (slots || []).map((s) => ({
      id: s.id, offerId: s.offer_id, startsAt: s.starts_at, bookingId: s.booking_id || "",
      // Libre, mais une séance d'une autre formule est réservée à cette heure.
      busy: !s.booking_id && Boolean(s.busy),
      private: Boolean(s.private_token),
      privateName: s.private_name || "",
      privateEmail: s.private_email || "",
      privateUrl: s.private_token ? privateSlotUrl(env, photographer, portfolio, s.private_token) : "",
    })),
    bookings: (bookings || []).reverse().map((b) => ({ ...bookingAdminOut(b, followUpOf(b)), invoice: invoicesByBooking.get(b.id) || null })),
    contractsEnabled: hasFeature(env, photographer, "contracts"),
    // Modèles de contrat : choix du contrat envoyé, et celui de chaque formule.
    contractTemplates: (await contractTemplatesOf(env, photographer.id)).map((t) => ({ id: t.id, name: t.name, depositPercent: t.depositPercent, terms: t.terms })),
    // Conditions par défaut du studio (contrat sans modèle), retouchables à l'envoi.
    contractTerms: hasFeature(env, photographer, "contracts") ? await termsOf(env, photographer.id) : "",
    // Catalogues (robes, accessoires, décors…) joints aux infos de séance.
    catalogs: await catalogsForAdmin(env, photographer.id),
    autoSessionGallery: photographer.auto_session_gallery === 1,
  };
}

export async function handleBookingAdmin(request, env, photographer, parts) {
  // parts : ce qui suit /api/admin/booking
  const method = request.method;
  if (!parts.length && method === "GET") return json(await bookingForAdmin(env, photographer));
  if (parts[0] === "images" && parts[1] && parts.length === 2 && method === "GET") {
    return serveImage(env, photographer.id, decodeURIComponent(parts[1]), "private, max-age=300");
  }
  if (!hasFeature(env, photographer, "booking")) return featureRefusal("booking");
  if (parts[0] === "images" && parts.length === 1 && method === "PUT") return addImage(request, env, photographer);
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};
  const ts = now();

  // Réglages du suivi : galerie créée d'office une fois la séance passée.
  if (parts[0] === "settings" && parts.length === 1 && method === "POST") {
    if (typeof body.autoSessionGallery === "boolean") {
      await env.DB.prepare("UPDATE photographers SET auto_session_gallery = ? WHERE id = ?").bind(body.autoSessionGallery ? 1 : 0, photographer.id).run();
      photographer = { ...photographer, auto_session_gallery: body.autoSessionGallery ? 1 : 0 };
    }
    return json(await bookingForAdmin(env, photographer));
  }

  // Catalogues (robes, accessoires, décors…) : catalogs.js.
  if (parts[0] === "catalogs" || parts[0] === "catalog-images") {
    return handleCatalogAdmin(request, env, photographer, parts, body, async (extra, status = 200) =>
      json({ ...(await bookingForAdmin(env, photographer)), ...extra }, { status }));
  }

  // Prestations enregistrées : seule la suppression passe par ici ; elles
  // s'enregistrent avec la formule (case « Sauvegarder le réglage »).
  if (parts[0] === "templates" && parts[1] && parts.length === 2 && method === "DELETE") {
    const template = await env.DB.prepare("SELECT * FROM booking_templates WHERE id = ? AND photographer_id = ?")
      .bind(decodeURIComponent(parts[1]), photographer.id)
      .first();
    if (!template) return fail(404, "Prestation introuvable");
    await env.DB.prepare("DELETE FROM booking_templates WHERE id = ?").bind(template.id).run();
    await releaseImage(env, photographer.id, template.image_id);
    return json(await bookingForAdmin(env, photographer));
  }

  // Formules de séance.
  if (parts[0] === "offers" && parts.length === 1 && method === "POST") {
    const { offer, error } = readOffer(body);
    if (error) return fail(400, error);
    if (!(await contractTemplateOk(env, photographer.id, offer.contractTemplateId))) return fail(400, "Modèle de contrat introuvable");
    if (offer.imageId && !(await imageExists(env, photographer.id, offer.imageId))) return fail(400, "Image introuvable : envoyez-la à nouveau");
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM booking_offers WHERE photographer_id = ?").bind(photographer.id).first();
    if ((count?.n || 0) >= 30) return fail(409, "30 formules au maximum");
    const id = newId("bko");
    await env.DB.prepare(
      `INSERT INTO booking_offers (id, photographer_id, title, description, duration_min, price_cents, deposit_cents, tiers, location, included, dress_code, prep, contract_template_id, catalog_ids, image_id, active, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, photographer.id, offer.title, offer.description, offer.durationMin, offer.priceCents, offer.depositCents, offer.tiers, offer.location,
      offer.included, offer.dressCode, offer.prep, offer.contractTemplateId, (await ownedCatalogIds(env, photographer.id, offer.catalogIds)).join(","),
      offer.imageId, offer.active, count?.n || 0, ts).run();
    const templateError = body.saveTemplate ? await saveTemplate(env, photographer.id, offer) : null;
    return json({ ...(await bookingForAdmin(env, photographer)), createdOfferId: id, templateError }, { status: 201 });
  }
  if (parts[0] === "offers" && parts[1] && parts.length === 2) {
    const id = decodeURIComponent(parts[1]);
    const existing = await env.DB.prepare("SELECT * FROM booking_offers WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first();
    if (!existing) return fail(404, "Formule introuvable");
    if (method === "POST") {
      const { offer, error } = readOffer({ ...offerOut(existing), ...body });
      if (error) return fail(400, error);
      if (!(await contractTemplateOk(env, photographer.id, offer.contractTemplateId))) return fail(400, "Modèle de contrat introuvable");
      if (offer.imageId && offer.imageId !== existing.image_id && !(await imageExists(env, photographer.id, offer.imageId))) {
        return fail(400, "Image introuvable : envoyez-la à nouveau");
      }
      await env.DB.prepare(
        `UPDATE booking_offers SET title = ?, description = ?, duration_min = ?, price_cents = ?, deposit_cents = ?, tiers = ?, location = ?,
            included = ?, dress_code = ?, prep = ?, contract_template_id = ?, catalog_ids = ?, image_id = ?, active = ?
          WHERE id = ?`
      ).bind(offer.title, offer.description, offer.durationMin, offer.priceCents, offer.depositCents, offer.tiers, offer.location,
        offer.included, offer.dressCode, offer.prep, offer.contractTemplateId, (await ownedCatalogIds(env, photographer.id, offer.catalogIds)).join(","),
        offer.imageId, offer.active, id).run();
      const templateError = body.saveTemplate ? await saveTemplate(env, photographer.id, offer) : null;
      if (existing.image_id !== offer.imageId) await releaseImage(env, photographer.id, existing.image_id);
      return json({ ...(await bookingForAdmin(env, photographer)), templateError });
    }
    if (method === "DELETE") {
      await expireHolds(env, photographer.id);
      const active = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM bookings WHERE offer_id = ? AND status IN ('pending', 'confirmed') AND starts_at > ?"
      ).bind(id, ts).first();
      if (active?.n) return fail(409, "Des séances à venir sont réservées sur cette formule : annulez-les d'abord, ou désactivez simplement la formule.");
      await env.DB.prepare("DELETE FROM booking_offers WHERE id = ?").bind(id).run();
      await releaseImage(env, photographer.id, existing.image_id);
      return json(await bookingForAdmin(env, photographer));
    }
  }

  // Créneaux : une date et une ou plusieurs heures, ou une série.
  // Réservation faite par le photographe pour un client (habitué, demande
  // reçue par téléphone…) : le créneau est pris tout de suite, sans acompte
  // en ligne (réglé à part, ou plus tard par facture).
  if (parts[0] === "slots" && parts[1] && parts[2] === "book" && parts.length === 3 && method === "POST") {
    return bookForClient(env, photographer, decodeURIComponent(parts[1]), body);
  }
  // Séance déjà réservée ailleurs : à n'importe quelle heure, sans créneau.
  if (parts[0] === "bookings" && parts[1] === "direct" && parts.length === 2 && method === "POST") {
    return bookDirect(env, photographer, body);
  }
  // Compléter le client d'une séance (e-mail ajouté plus tard…).
  if (parts[0] === "bookings" && parts[1] && parts[2] === "client" && parts.length === 3 && method === "POST") {
    const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND photographer_id = ?").bind(decodeURIComponent(parts[1]), photographer.id).first();
    if (!booking) return fail(404, "Réservation introuvable");
    const name = body.name === undefined ? booking.client_name : cleanLine(body.name, 100);
    const email = body.email === undefined ? booking.client_email : cleanLine(body.email, 200).toLowerCase();
    const phone = body.phone === undefined ? { phone: booking.client_phone } : normalizePhone(body.phone);
    if (!name) return fail(400, "Indiquez le nom du client");
    if (email && !EMAIL_RE.test(email)) return fail(400, "Adresse e-mail du client invalide");
    if (phone.error) return fail(400, phone.error);
    await env.DB.prepare("UPDATE bookings SET client_name = ?, client_email = ?, client_phone = ? WHERE id = ?").bind(name, email, phone.phone, booking.id).run();
    if (email) await ensureClientRecord(env, photographer.id, { email, name, phone: phone.phone });
    return json(await bookingForAdmin(env, photographer));
  }
  // Ouvrir des créneaux : une ou plusieurs formules ; une date, une liste
  // de dates, ou une période (« date » → « until ») filtrée par jour de la
  // semaine ; des horaires précis, ou une plage découpée en série.
  if (parts[0] === "slots" && parts.length === 1 && method === "POST") {
    const ids = [...new Set((Array.isArray(body.offerIds) ? body.offerIds : [body.offerId]).map((v) => String(v || "")).filter(Boolean))].slice(0, 30);
    if (!ids.length) return fail(400, "Choisissez au moins une formule");
    const { results: offerRows } = await env.DB.prepare(
      `SELECT * FROM booking_offers WHERE photographer_id = ? AND id IN (${ids.map(() => "?").join(",")})`
    ).bind(photographer.id, ...ids).all();
    if (!offerRows || offerRows.length !== ids.length) return fail(404, "Formule introuvable");
    let dates;
    if (Array.isArray(body.dates)) {
      dates = body.dates.map((d) => String(d || "")).filter(Boolean).slice(0, MAX_RANGE_DAYS);
    } else if (body.until) {
      dates = datesBetween(body.date, body.until, body.weekdays);
      if (!dates.length) return fail(400, `Période invalide, ou aucun jour choisi (${MAX_RANGE_DAYS} jours au plus d'un coup)`);
    } else {
      dates = body.date ? [String(body.date)] : [];
    }
    if (!dates.length) return fail(400, "Choisissez une date");

    const makePrivate = body.private === true;
    const inserts = [];
    let requested = 0;
    for (const offer of offerRows) {
      const times = body.from
        ? seriesTimes(body.from, body.to, body.every || offer.duration_min, offer.duration_min)
        : (Array.isArray(body.times) ? body.times : [body.time]).map((t) => String(t || "")).filter(Boolean);
      if (!times.length) return fail(400, body.from ? `Aucune séance « ${offer.title} » ne tient dans cette plage horaire` : "Indiquez une heure");
      const starts = [];
      for (const date of dates) {
        for (const time of times) {
          const at = localToEpoch(date, time);
          if (at === null) return fail(400, `Date ou heure invalide (${date} ${time})`);
          if (at <= ts) continue; // période qui commence aujourd'hui : les heures passées sont sautées
          if (at > ts + MAX_AHEAD_SECONDS) return fail(400, "Les créneaux s'ouvrent au plus un an à l'avance");
          starts.push(at);
        }
      }
      requested += starts.length;
      if (requested > MAX_SLOTS_PER_REQUEST) return fail(400, `${MAX_SLOTS_PER_REQUEST} créneaux au maximum à la fois : choisissez une période plus courte`);
      // Les horaires déjà ouverts pour cette formule ne sont pas recréés.
      const { results: existing } = await env.DB.prepare("SELECT starts_at FROM booking_slots WHERE offer_id = ?").bind(offer.id).all();
      const taken = new Set((existing || []).map((s) => s.starts_at));
      for (const at of new Set(starts)) {
        if (taken.has(at)) continue;
        // Créneau privé : chacun son lien secret.
        inserts.push(env.DB.prepare("INSERT INTO booking_slots (id, photographer_id, offer_id, starts_at, created_at, private_token) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(newId("bks"), photographer.id, offer.id, at, ts, makePrivate ? privateToken() : ""));
      }
    }
    if (!requested) return fail(400, "Ce créneau est déjà passé");
    for (let i = 0; i < inserts.length; i += 100) await env.DB.batch(inserts.slice(i, i + 100));
    return json({ ...(await bookingForAdmin(env, photographer)), created: inserts.length, skipped: requested - inserts.length }, { status: 201 });
  }
  // Retirer plusieurs créneaux libres d'un coup (une journée entière…).
  if (parts[0] === "slots" && parts[1] === "remove" && parts.length === 2 && method === "POST") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map((v) => String(v || "")).filter(Boolean).slice(0, 500);
    if (!ids.length) return fail(400, "Aucun créneau choisi");
    await expireHolds(env, photographer.id);
    const marks = ids.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `DELETE FROM booking_slots WHERE photographer_id = ? AND id IN (${marks})
         AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = booking_slots.id AND b.status IN ('pending', 'confirmed'))`
    ).bind(photographer.id, ...ids).run();
    return json({ ...(await bookingForAdmin(env, photographer)), removed: result.meta?.changes || 0 });
  }
  if (parts[0] === "page" && parts.length === 1 && method === "POST") {
    return saveBookingPage(env, photographer, body);
  }
  // Rendre un créneau libre privé (lien secret) ou de nouveau public.
  if (parts[0] === "slots" && parts[1] && parts[2] === "private" && parts.length === 3 && method === "POST") {
    const slot = await freeSlotOf(env, photographer, decodeURIComponent(parts[1]));
    if (slot.error) return slot.error;
    if (body.private === false) {
      await env.DB.prepare("UPDATE booking_slots SET private_token = '', private_name = '', private_email = '' WHERE id = ?").bind(slot.id).run();
    } else if (!slot.private_token || body.renew === true) {
      // Nouveau lien : l'ancien ne fonctionne plus.
      await env.DB.prepare("UPDATE booking_slots SET private_token = ? WHERE id = ?").bind(privateToken(), slot.id).run();
    }
    return json(await bookingForAdmin(env, photographer));
  }
  // Envoyer le lien d'un créneau privé à un client (fiche ou saisie).
  if (parts[0] === "slots" && parts[1] && parts[2] === "invite" && parts.length === 3 && method === "POST") {
    return inviteToPrivateSlot(env, photographer, decodeURIComponent(parts[1]), body);
  }
  if (parts[0] === "slots" && parts[1] && parts.length === 2 && method === "DELETE") {
    const id = decodeURIComponent(parts[1]);
    await expireHolds(env, photographer.id);
    const busy = await env.DB.prepare("SELECT id FROM bookings WHERE slot_id = ? AND status IN ('pending', 'confirmed')").bind(id).first();
    if (busy) return fail(409, "Ce créneau est réservé : annulez d'abord la réservation.");
    const result = await env.DB.prepare("DELETE FROM booking_slots WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).run();
    if (!result.meta?.changes) return fail(404, "Créneau introuvable");
    return json(await bookingForAdmin(env, photographer));
  }

  // Suivi de la séance : contrat, relance, liste récapitulative, galerie.
  if (parts[0] === "bookings" && parts[1] && parts.length >= 3 && ["contract", "prep", "gallery"].includes(parts[2]) && method === "POST") {
    const id = decodeURIComponent(parts[1]);
    const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first();
    if (!booking) return fail(404, "Réservation introuvable");
    if (booking.status !== "confirmed") return fail(409, "Cette réservation n'est plus active");
    if (parts[2] !== "gallery" && !booking.client_email) return fail(409, "Ajoutez d'abord l'e-mail du client à cette séance.");

    if (parts[2] === "contract" && parts.length === 3) {
      const created = await createContractForBooking(env, photographer, booking.id, body);
      if (created instanceof Response) return created;
      return json({ ...(await bookingForAdmin(env, photographer)), contractId: created.id, contractSent: created.sent });
    }
    if (parts[2] === "contract" && parts[3] === "remind" && parts.length === 4) {
      if (!booking.contract_id) return fail(409, "Aucun contrat envoyé pour cette séance");
      const reminded = await remindContract(env, photographer, booking.contract_id, booking.contract_reminded_at);
      if (reminded.error) return reminded.error;
      await env.DB.prepare("UPDATE bookings SET contract_reminded_at = ? WHERE id = ?").bind(ts, booking.id).run();
      return json(await bookingForAdmin(env, photographer));
    }
    if (parts[2] === "prep" && parts.length === 3) {
      const prep = cleanText(body.prep, 3000);
      const note = cleanText(body.note, 2000);
      // Catalogues joints (robes, accessoires…) : un lien où le client coche ses choix.
      const catalogIds = body.catalogIds === undefined ? catalogIdList(booking.catalog_ids) : await ownedCatalogIds(env, photographer.id, body.catalogIds);
      if (!prepItems(prep).length && !catalogIds.length) return fail(400, "La liste est vide : ajoutez au moins un point (une ligne par point), ou joignez un catalogue");
      const token = catalogIds.length ? booking.catalog_token || catalogToken() : booking.catalog_token;
      let catalogs = [];
      if (catalogIds.length) {
        const { results } = await env.DB.prepare(
          `SELECT id, title FROM booking_catalogs WHERE photographer_id = ? AND id IN (${catalogIds.map(() => "?").join(",")})`
        ).bind(photographer.id, ...catalogIds).all();
        catalogs = catalogIds.map((id) => (results || []).find((r) => r.id === id)).filter(Boolean).map((r) => r.title);
      }
      const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first();
      const lang = await bookingLang(env, booking);
      await sendBookingPrep(env, {
        ...emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking, lang), lang),
        prep, note, to: booking.client_email, replyTo: photographer.email,
        catalogs, catalogUrl: catalogIds.length ? catalogUrl(env, token) + (lang && lang !== "fr" ? `&lang=${lang}` : "") : "",
      });
      await env.DB.prepare("UPDATE bookings SET prep_sent_at = ?, catalog_ids = ?, catalog_token = ? WHERE id = ?")
        .bind(ts, catalogIds.join(","), token || "", booking.id).run();
      // « Garder cette liste pour la formule » : les prochaines séances la reprennent.
      if (body.saveToOffer === true) {
        await env.DB.prepare("UPDATE booking_offers SET prep = ? WHERE id = ? AND photographer_id = ?").bind(prep, booking.offer_id, photographer.id).run();
      }
      return json(await bookingForAdmin(env, photographer));
    }
    if (parts[2] === "gallery" && parts.length === 3) {
      const slug = String(body.slug || "");
      let galleryId = "";
      if (slug) {
        const gallery = await env.DB.prepare("SELECT id FROM galleries WHERE slug = ? AND photographer_id = ? AND kind = 'client'").bind(slug, photographer.id).first();
        if (!gallery) return fail(404, "Galerie introuvable");
        galleryId = gallery.id;
      }
      await env.DB.prepare("UPDATE bookings SET gallery_id = ? WHERE id = ?").bind(galleryId, booking.id).run();
      return json(await bookingForAdmin(env, photographer));
    }
  }

  // Annulation par le photographe : le créneau redevient libre, le client
  // est prévenu. L'acompte se rembourse depuis Stripe (paiements).
  if (parts[0] === "bookings" && parts[1] && parts[2] === "cancel" && parts.length === 3 && method === "POST") {
    const id = decodeURIComponent(parts[1]);
    const booking = await env.DB.prepare("SELECT * FROM bookings WHERE id = ? AND photographer_id = ?").bind(id, photographer.id).first();
    if (!booking) return fail(404, "Réservation introuvable");
    if (!["confirmed", "pending", "conflict"].includes(booking.status)) return fail(409, "Cette réservation n'est plus active");
    await env.DB.prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ?").bind(ts, id).run();
    // Séance réservée avec un bon cadeau : le bon redevient utilisable.
    await releaseGiftForBooking(env, booking);
    if (booking.status !== "pending" && booking.client_email && booking.starts_at > ts && body.notify !== false) {
      const portfolio = await env.DB.prepare("SELECT * FROM portfolios WHERE photographer_id = ?").bind(photographer.id).first();
      const lang = await bookingLang(env, booking);
      const params = emailParams(env, portfolio, photographer, booking, await giftNoteOf(env, booking, lang), lang);
      await sendBookingCancelled(env, {
        ...params,
        to: booking.client_email,
        replyTo: photographer.email,
        note: cleanText(body.message, 1000),
        attachment: icsAttachment(booking, params.studioName, true, lang),
      });
    }
    return json(await bookingForAdmin(env, photographer));
  }

  return fail(404, "Route inconnue");
}
