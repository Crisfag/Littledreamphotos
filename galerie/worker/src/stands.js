// Stand photo : vente sur place (Saint-Nicolas en magasin, marché de Noël,
// salon, fête d'école…). Le photographe ne demande aucune coordonnée sur
// place : il remet un ticket numéroté par famille, photographie le ticket
// puis la famille. La famille scanne son ticket (QR) et laisse elle-même son
// e-mail ; elle retrouve ensuite ses photos dans une galerie privée.
//
// Un stand (stands) a ses tickets (stand_tickets) : un numéro, un code
// secret (8 caractères) imprimé avec le QR. Chaque ticket devient, à la
// première photo importée, une galerie client ordinaire
// (galleries.stand_ticket_id) : mêmes tuiles, filigrane, empreinte,
// sélection, suppléments payés en ligne et boutique de tirages. Le code du
// ticket est le mot de passe de la galerie.
//
// Photo imprimée sur place (print_on_site) : la famille repart avec un
// tirage ; la galerie lui propose d'autres photos. included_photos : photos
// numériques comprises dans le prix du ticket ; « payé sur place » ajoute
// les photos réglées au stand (paid_on_site_photos) au forfait de la galerie.
//
// Livraison : chaque photo importée garde son fichier HD (livraison et
// tirages). La famille ne télécharge que les photos qu'elle a choisies, et
// la livraison s'ouvre d'elle-même dès que sa sélection est validée et
// réglée (standAutoDeliver).

import { json, fail } from "./http.js";
import { hashPassword, randomBytes, b64url } from "./auth.js";
import { hasFeature, featureRefusal } from "./subscription.js";
import { LANGUAGES, languageOf } from "./i18n.js";
import { sendGalleryInvite, sendDeliveryReady } from "./notify.js";
import { galleryUrlFor } from "./reminders.js";
import { studioLinkFor } from "./studio.js";
import { ensureClientRecord } from "./clients.js";
import { recordConsent } from "./mailing.js";
import { supplementFor, eraseGallery } from "./admin.js";
import { shopState } from "./shop.js";
import { displayName } from "./portfolio.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const MAX_TICKETS_PER_STAND = 1000;
const MAX_NEW_TICKETS = 500;
const MAX_STANDS = 200;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(9))}`;
}

function clean(value, max) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function newCode() {
  const bytes = randomBytes(CODE_LENGTH);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

// « abcd-efgh », « ABCD EFGH » → « ABCDEFGH » ; vide si illisible.
export function normalizeStandCode(value) {
  const code = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === CODE_LENGTH && [...code].every((ch) => CODE_ALPHABET.includes(ch)) ? code : "";
}

export function formatStandCode(code) {
  return code ? `${code.slice(0, 4)}-${code.slice(4)}` : "";
}

function siteOrigin(env) {
  return String(env.PUBLIC_SITE_ORIGIN || "").replace(/\/+$/, "");
}

// Adresse imprimée dans le QR du ticket : la page famille.
export function ticketUrl(env, code) {
  const origin = siteOrigin(env);
  return origin ? `${origin}/stand?t=${code}` : "";
}

// Lien de la galerie d'un ticket, avec le code pour entrer sans le retaper.
function galleryLink(env, photographer, gallery, code) {
  const base = studioLinkFor(env, photographer, gallery.slug) || galleryUrlFor(env, gallery.slug);
  return base ? `${base}#acces=${code}` : "";
}

/* ---------- Lecture ---------- */

function readStand(body, partial) {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = clean(body.title, 100);
    if (!out.title) return { error: "Donnez un nom au stand (ex. Saint-Nicolas au Delhaize de Waterloo)" };
  }
  if (!partial || body.eventDate !== undefined) {
    out.event_date = clean(body.eventDate, 10);
    if (out.event_date && !DATE_RE.test(out.event_date)) return { error: "Date illisible" };
  }
  if (!partial || body.place !== undefined) out.place = clean(body.place, 120);
  if (!partial || body.printOnSite !== undefined) out.print_on_site = body.printOnSite === false ? 0 : 1;
  if (!partial || body.includedPhotos !== undefined) {
    const n = body.includedPhotos === "" || body.includedPhotos === undefined || body.includedPhotos === null ? 0 : Number(body.includedPhotos);
    if (!Number.isInteger(n) || n < 0 || n > 100) return { error: "Nombre de photos comprises invalide" };
    out.included_photos = n;
  }
  if (!partial || body.extraPhotoPriceCents !== undefined) {
    const c = Math.round(Number(body.extraPhotoPriceCents) || 0);
    if (c < 0 || c > 100000) return { error: "Prix par photo invalide" };
    out.extra_photo_price_cents = c;
  }
  if (!partial || body.language !== undefined) out.language = LANGUAGES.includes(body.language) ? body.language : "fr";
  if (!partial || body.expiresDays !== undefined) {
    const d = body.expiresDays === "" || body.expiresDays === undefined || body.expiresDays === null ? 30 : Number(body.expiresDays);
    if (!Number.isInteger(d) || d < 3 || d > 365) return { error: "Durée de la galerie : de 3 à 365 jours" };
    out.expires_days = d;
  }
  if (!partial || body.intro !== undefined) out.intro = String(body.intro ?? "").trim().slice(0, 1000);
  return { stand: out };
}

function standOut(s, counts = {}) {
  return {
    id: s.id,
    title: s.title,
    eventDate: s.event_date || "",
    place: s.place || "",
    printOnSite: Boolean(s.print_on_site),
    includedPhotos: s.included_photos,
    extraPhotoPriceCents: s.extra_photo_price_cents,
    language: s.language,
    expiresDays: s.expires_days,
    intro: s.intro || "",
    publishedAt: s.published_at || null,
    createdAt: s.created_at,
    tickets: counts.tickets || 0,
    registered: counts.registered || 0,
    withPhotos: counts.with_photos || 0,
  };
}

async function ownedStand(env, photographerId, id) {
  return env.DB.prepare("SELECT * FROM stands WHERE id = ? AND photographer_id = ?").bind(id, photographerId).first();
}

async function standCounts(env, standId) {
  return env.DB.prepare(
    `SELECT COUNT(*) AS tickets,
            SUM(CASE WHEN t.registered_at IS NOT NULL THEN 1 ELSE 0 END) AS registered,
            SUM(CASE WHEN EXISTS (SELECT 1 FROM photos p WHERE p.gallery_id = t.gallery_id) THEN 1 ELSE 0 END) AS with_photos
       FROM stand_tickets t WHERE t.stand_id = ?`
  ).bind(standId).first();
}

// Le stand et ses tickets, pour l'espace photographe.
async function standDetail(env, photographer, stand) {
  const { results } = await env.DB.prepare(
    `SELECT t.*, g.slug, g.selection_done_at, g.delivery_open, g.invite_sent_at, g.hd_downloaded_at,
            (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = t.gallery_id) AS photo_count,
            (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = t.gallery_id AND p.selected = 1) AS selected_count,
            (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM payments pay WHERE pay.gallery_id = t.gallery_id AND pay.status = 'paid' AND pay.kind = 'supplement') AS paid_online_cents
       FROM stand_tickets t LEFT JOIN galleries g ON g.id = t.gallery_id
      WHERE t.stand_id = ? ORDER BY t.number ASC`
  ).bind(stand.id).all();
  const tickets = (results || []).map((t) => ({
    id: t.id,
    number: t.number,
    code: formatStandCode(t.code),
    url: ticketUrl(env, t.code),
    clientName: t.client_name || "",
    clientEmail: t.client_email || "",
    registeredAt: t.registered_at || null,
    marketing: Boolean(t.marketing),
    paidOnSiteCents: t.paid_on_site_cents,
    paidOnSitePhotos: t.paid_on_site_photos,
    slug: t.slug || "",
    photoCount: t.photo_count || 0,
    selectedCount: t.selected_count || 0,
    selectionDoneAt: t.selection_done_at || null,
    paidOnlineCents: t.paid_online_cents || 0,
    deliveryOpen: Boolean(t.delivery_open),
    invitedAt: t.invite_sent_at || t.invited_at || null,
    downloadedAt: t.hd_downloaded_at || null,
  }));
  return {
    stand: standOut(stand, await standCounts(env, stand.id)),
    tickets,
    studioName: displayName(photographer),
    siteReady: Boolean(siteOrigin(env)),
  };
}

/* ---------- Tickets ---------- */

async function addTickets(env, stand, count) {
  const last = await env.DB.prepare("SELECT COALESCE(MAX(number), 0) AS n FROM stand_tickets WHERE stand_id = ?").bind(stand.id).first();
  const start = (last?.n || 0) + 1;
  if (start - 1 + count > MAX_TICKETS_PER_STAND) return `Au plus ${MAX_TICKETS_PER_STAND} tickets par stand`;
  const ts = now();
  const statements = [];
  for (let i = 0; i < count; i++) {
    statements.push(env.DB.prepare(
      "INSERT INTO stand_tickets (id, stand_id, photographer_id, number, code, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(newId("stt"), stand.id, stand.photographer_id, start + i, newCode(), ts));
  }
  // Par lots : D1 limite la taille d'un batch.
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));
  return "";
}

function randomSlug() {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(12);
  let out = "";
  for (let i = 0; i < 12; i++) out += alphabet[bytes[i] % alphabet.length];
  return `photos-${out}`;
}

function ticketTitle(stand, number) {
  return `${stand.title} · n° ${String(number).padStart(3, "0")}`;
}

// La galerie d'un ticket, créée au besoin (première photo importée).
export async function ensureTicketGallery(env, photographer, stand, ticket) {
  if (ticket.gallery_id) {
    const existing = await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(ticket.gallery_id).first();
    if (existing) return existing;
  }
  const { hash, salt } = await hashPassword(ticket.code);
  const id = newId("gal");
  let slug = randomSlug();
  if (await env.DB.prepare("SELECT 1 FROM galleries WHERE slug = ?").bind(slug).first()) slug = randomSlug();
  const ts = now();
  const settings = await env.DB.prepare("SELECT default_layout, default_theme FROM photographers WHERE id = ?").bind(photographer.id).first();
  await env.DB.prepare(
    `INSERT INTO galleries
       (id, photographer_id, slug, title, client_name, client_email, password_hash, password_salt, watermark_text, expires_at,
        included_photos, extra_photo_price_cents, layout, theme, language, intro, stand_ticket_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, photographer.id, slug, ticketTitle(stand, ticket.number),
    ticket.client_name || `Ticket n° ${String(ticket.number).padStart(3, "0")}`, ticket.client_email || "",
    hash, salt, ts + stand.expires_days * 86400,
    stand.included_photos + (ticket.paid_on_site_photos || 0), stand.extra_photo_price_cents,
    settings?.default_layout || "grille", settings?.default_theme || "", LANGUAGES.includes(ticket.lang) ? ticket.lang : stand.language,
    stand.intro || "", ticket.id, ts
  ).run();
  // Deux photos du même ticket envoyées en même temps : la première galerie
  // l'emporte, l'autre est retirée aussitôt (encore vide).
  const claim = await env.DB.prepare("UPDATE stand_tickets SET gallery_id = ? WHERE id = ? AND gallery_id = ''").bind(id, ticket.id).run();
  if (!claim.meta?.changes) {
    await env.DB.prepare("DELETE FROM galleries WHERE id = ?").bind(id).run();
    const winner = await env.DB.prepare("SELECT g.* FROM galleries g JOIN stand_tickets t ON t.gallery_id = g.id WHERE t.id = ?").bind(ticket.id).first();
    if (winner) return winner;
  }
  return env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(id).first();
}

// Envoie sa galerie à une famille inscrite (lien + code), une fois.
async function inviteTicket(env, photographer, stand, ticket, gallery) {
  if (!ticket.client_email || !gallery) return false;
  const photos = await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE gallery_id = ?").bind(gallery.id).first();
  if (!photos?.n) return false;
  const lang = languageOf(gallery.language);
  await sendGalleryInvite(env, {
    to: ticket.client_email,
    replyTo: photographer.email,
    studioName: photographer.studio_name || "",
    galleryTitle: gallery.title,
    clientName: ticket.client_name || "",
    galleryUrl: galleryLink(env, photographer, gallery, ticket.code),
    password: ticket.code,
    note: stand.print_on_site
      ? (lang === "en" ? "You left with your printed photo: here are all the others from the session. Choose the ones you'd like."
        : lang === "nl" ? "Je ging naar huis met je afgedrukte foto: hier zijn alle andere foto's van de shoot. Kies de foto's die je wilt."
        : "Vous êtes reparti avec votre photo imprimée : voici toutes les autres photos de la séance. Choisissez celles qui vous plaisent.")
      : "",
    expiresAt: gallery.expires_at,
    lang,
  });
  const ts = now();
  await env.DB.batch([
    env.DB.prepare("UPDATE galleries SET invite_sent_at = ?, client_email = CASE WHEN client_email = '' THEN ? ELSE client_email END WHERE id = ?").bind(ts, ticket.client_email, gallery.id),
    env.DB.prepare("UPDATE stand_tickets SET invited_at = ? WHERE id = ?").bind(ts, ticket.id),
  ]);
  return true;
}

/* ---------- Livraison automatique ---------- */

// Galerie d'un stand : la livraison s'ouvre dès que la sélection est
// validée et que rien ne reste à payer. La famille ne télécharge que les
// photos choisies (voir delivery.js). Sans conséquence ailleurs.
export async function standAutoDeliver(env, galleryId) {
  try {
    const gallery = await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(galleryId).first();
    if (!gallery || !gallery.stand_ticket_id || gallery.delivery_open || !gallery.selection_done_at) return false;
    const selected = await env.DB.prepare(
      "SELECT COUNT(*) AS n, SUM(CASE WHEN delivery_file_id != '' THEN 1 ELSE 0 END) AS files FROM photos WHERE gallery_id = ? AND selected = 1"
    ).bind(gallery.id).first();
    if (!selected?.n || !selected.files) return false;
    const paid = await env.DB.prepare(
      "SELECT COALESCE(SUM(extra_count), 0) AS n FROM payments WHERE gallery_id = ? AND status = 'paid' AND kind = 'supplement'"
    ).bind(gallery.id).first();
    const supplement = supplementFor(gallery.included_photos, gallery.extra_photo_price_cents, selected.n, paid?.n || 0);
    if (supplement.dueTotalCents > 0) return false;
    const ts = now();
    const claim = await env.DB.prepare("UPDATE galleries SET delivery_open = 1, delivery_opened_at = ? WHERE id = ? AND delivery_open = 0").bind(ts, gallery.id).run();
    if (!claim.meta?.changes) return false;
    if (gallery.client_email) {
      const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(gallery.photographer_id).first();
      await sendDeliveryReady(env, {
        lang: languageOf(gallery.language),
        to: gallery.client_email,
        studioName: photographer?.studio_name || "",
        galleryTitle: gallery.title,
        clientName: gallery.client_name,
        count: selected.files,
        galleryUrl: galleryUrlFor(env, gallery.slug),
        prints: Boolean(await shopState(env, { ...gallery, delivery_open: 1 })),
      });
      await env.DB.prepare("UPDATE galleries SET delivery_notified_at = ? WHERE id = ?").bind(ts, gallery.id).run();
    }
    return true;
  } catch (err) {
    console.error("Stand : livraison automatique impossible :", err && err.message);
    return false;
  }
}

/* ---------- Espace photographe : /api/admin/stands[/…] ---------- */

export async function handleStandsAdmin(request, env, photographer, parts) {
  const method = request.method;
  // Sans la formule : la liste vide et la présentation, le reste refusé.
  if (!hasFeature(env, photographer, "stand")) {
    if (parts.length === 0 && method === "GET") return json({ enabled: false, stands: [], siteReady: Boolean(siteOrigin(env)) });
    return featureRefusal("stand");
  }
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};

  if (parts.length === 0 && method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM stands WHERE photographer_id = ? ORDER BY created_at DESC LIMIT ?")
      .bind(photographer.id, MAX_STANDS).all();
    const stands = [];
    for (const s of results || []) stands.push(standOut(s, await standCounts(env, s.id)));
    return json({ enabled: true, stands, siteReady: Boolean(siteOrigin(env)) });
  }

  if (parts.length === 0 && method === "POST") {
    const read = readStand(body, false);
    if (read.error) return fail(400, read.error);
    const count = body.tickets === undefined || body.tickets === "" ? 50 : Number(body.tickets);
    if (!Number.isInteger(count) || count < 1 || count > MAX_NEW_TICKETS) return fail(400, `Nombre de tickets : de 1 à ${MAX_NEW_TICKETS}`);
    const existing = await env.DB.prepare("SELECT COUNT(*) AS n FROM stands WHERE photographer_id = ?").bind(photographer.id).first();
    if ((existing?.n || 0) >= MAX_STANDS) return fail(400, `Au plus ${MAX_STANDS} stands : supprimez les anciens`);
    const s = read.stand;
    const id = newId("std");
    await env.DB.prepare(
      `INSERT INTO stands (id, photographer_id, title, event_date, place, print_on_site, included_photos, extra_photo_price_cents, language, expires_days, intro, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, photographer.id, s.title, s.event_date, s.place, s.print_on_site, s.included_photos, s.extra_photo_price_cents, s.language, s.expires_days, s.intro, now()).run();
    const stand = await ownedStand(env, photographer.id, id);
    const error = await addTickets(env, stand, count);
    if (error) return fail(400, error);
    return json(await standDetail(env, photographer, stand), { status: 201 });
  }

  const stand = parts[0] ? await ownedStand(env, photographer.id, decodeURIComponent(parts[0])) : null;
  if (!stand) return fail(404, "Stand introuvable");

  if (parts.length === 1 && method === "GET") return json(await standDetail(env, photographer, stand));

  // Réglages ; repris par les galeries déjà créées (forfait, prix, intro).
  if (parts.length === 1 && method === "POST") {
    const read = readStand(body, true);
    if (read.error) return fail(400, read.error);
    const keys = Object.keys(read.stand);
    if (keys.length) {
      await env.DB.prepare(`UPDATE stands SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...keys.map((k) => read.stand[k]), stand.id).run();
    }
    const updated = await ownedStand(env, photographer.id, stand.id);
    await env.DB.prepare(
      `UPDATE galleries SET included_photos = ? + COALESCE((SELECT paid_on_site_photos FROM stand_tickets t WHERE t.id = galleries.stand_ticket_id), 0),
              extra_photo_price_cents = ?, intro = ?
        WHERE stand_ticket_id IN (SELECT id FROM stand_tickets WHERE stand_id = ?)`
    ).bind(updated.included_photos, updated.extra_photo_price_cents, updated.intro || "", stand.id).run();
    if (read.stand.title !== undefined) {
      const { results } = await env.DB.prepare("SELECT id, number, gallery_id FROM stand_tickets WHERE stand_id = ? AND gallery_id != ''").bind(stand.id).all();
      for (const t of results || []) {
        await env.DB.prepare("UPDATE galleries SET title = ? WHERE id = ?").bind(ticketTitle(updated, t.number), t.gallery_id).run();
      }
    }
    return json(await standDetail(env, photographer, updated));
  }

  if (parts.length === 1 && method === "DELETE") {
    const { results } = await env.DB.prepare("SELECT g.* FROM galleries g JOIN stand_tickets t ON t.gallery_id = g.id WHERE t.stand_id = ?").bind(stand.id).all();
    for (const g of results || []) await eraseGallery(env, g);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM stand_tickets WHERE stand_id = ?").bind(stand.id),
      env.DB.prepare("DELETE FROM stands WHERE id = ?").bind(stand.id),
    ]);
    return json({ ok: true });
  }

  // Tickets supplémentaires (le stand a eu du succès).
  if (parts[1] === "tickets" && parts.length === 2 && method === "POST") {
    const count = Number(body.count);
    if (!Number.isInteger(count) || count < 1 || count > MAX_NEW_TICKETS) return fail(400, `Nombre de tickets : de 1 à ${MAX_NEW_TICKETS}`);
    const error = await addTickets(env, stand, count);
    if (error) return fail(400, error);
    return json(await standDetail(env, photographer, stand));
  }

  const ticket = parts[1] === "tickets" && parts[2]
    ? await env.DB.prepare("SELECT * FROM stand_tickets WHERE stand_id = ? AND number = ?").bind(stand.id, Number(parts[2])).first()
    : null;

  // Galerie d'un ticket (import des photos, admin-server.mjs).
  if (parts[1] === "tickets" && parts[3] === "gallery" && parts.length === 4 && method === "POST") {
    if (!ticket) return fail(404, "Ticket introuvable");
    const gallery = await ensureTicketGallery(env, photographer, stand, ticket);
    return json({ slug: gallery.slug, galleryId: gallery.id, number: ticket.number });
  }

  // Ticket : payé sur place (photos comprises en plus), nom et e-mail notés
  // par le photographe.
  if (parts[1] === "tickets" && parts.length === 3 && method === "POST") {
    if (!ticket) return fail(404, "Ticket introuvable");
    const fields = {};
    if (body.paidOnSiteCents !== undefined) {
      const c = Math.round(Number(body.paidOnSiteCents) || 0);
      if (c < 0 || c > 1000000) return fail(400, "Montant invalide");
      fields.paid_on_site_cents = c;
    }
    if (body.paidOnSitePhotos !== undefined) {
      const n = Number(body.paidOnSitePhotos) || 0;
      if (!Number.isInteger(n) || n < 0 || n > 500) return fail(400, "Nombre de photos invalide");
      fields.paid_on_site_photos = n;
    }
    if (body.clientName !== undefined) fields.client_name = clean(body.clientName, 120);
    if (body.clientEmail !== undefined) {
      fields.client_email = clean(body.clientEmail, 200).toLowerCase();
      if (fields.client_email && !EMAIL_RE.test(fields.client_email)) return fail(400, "Adresse e-mail invalide");
    }
    const keys = Object.keys(fields);
    if (keys.length) {
      await env.DB.prepare(`UPDATE stand_tickets SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...keys.map((k) => fields[k]), ticket.id).run();
    }
    const t = await env.DB.prepare("SELECT * FROM stand_tickets WHERE id = ?").bind(ticket.id).first();
    if (t.gallery_id) {
      await env.DB.prepare(
        `UPDATE galleries SET included_photos = ?,
                client_name = CASE WHEN ? != '' THEN ? ELSE client_name END,
                client_email = CASE WHEN ? != '' THEN ? ELSE client_email END
          WHERE id = ?`
      ).bind(stand.included_photos + t.paid_on_site_photos, t.client_name, t.client_name, t.client_email, t.client_email, t.gallery_id).run();
      await standAutoDeliver(env, t.gallery_id);
    }
    if (t.client_email) await ensureClientRecord(env, photographer.id, { email: t.client_email, name: t.client_name });
    return json(await standDetail(env, photographer, stand));
  }

  // Envoyer les galeries : à chaque famille inscrite dont les photos sont
  // là, pas encore prévenue. Les familles qui s'inscriront ensuite
  // reçoivent la leur aussitôt.
  if (parts[1] === "send" && parts.length === 2 && method === "POST") {
    const ts = now();
    await env.DB.prepare("UPDATE stands SET published_at = COALESCE(published_at, ?) WHERE id = ?").bind(ts, stand.id).run();
    const { results } = await env.DB.prepare(
      `SELECT t.* FROM stand_tickets t JOIN galleries g ON g.id = t.gallery_id
        WHERE t.stand_id = ? AND t.client_email != '' AND t.invited_at IS NULL AND g.invite_sent_at IS NULL
          AND EXISTS (SELECT 1 FROM photos p WHERE p.gallery_id = g.id)`
    ).bind(stand.id).all();
    let sent = 0;
    for (const t of results || []) {
      const gallery = await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(t.gallery_id).first();
      if (await inviteTicket(env, photographer, stand, t, gallery)) sent++;
    }
    const detail = await standDetail(env, photographer, await ownedStand(env, photographer.id, stand.id));
    return json({ ...detail, sent });
  }

  return fail(404, "Route inconnue");
}

/* ---------- Famille : /api/stand/:code[/register] ---------- */

async function ticketByCode(env, code) {
  if (!code) return null;
  return env.DB.prepare(
    `SELECT t.*, s.title AS stand_title, s.event_date, s.place, s.print_on_site, s.included_photos, s.extra_photo_price_cents,
            s.language AS stand_language, s.published_at, s.intro, s.expires_days, s.status AS stand_status
       FROM stand_tickets t JOIN stands s ON s.id = t.stand_id WHERE t.code = ?`
  ).bind(code).first();
}

async function publicTicket(env, ticket) {
  const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(ticket.photographer_id).first();
  const gallery = ticket.gallery_id ? await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(ticket.gallery_id).first() : null;
  const photos = gallery ? (await env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE gallery_id = ?").bind(gallery.id).first())?.n || 0 : 0;
  const ready = Boolean(gallery && photos && ticket.published_at);
  return {
    studioName: photographer ? displayName(photographer) : "",
    standTitle: ticket.stand_title,
    eventDate: ticket.event_date || "",
    place: ticket.place || "",
    number: ticket.number,
    printOnSite: Boolean(ticket.print_on_site),
    includedPhotos: ticket.included_photos + (ticket.paid_on_site_photos || 0),
    extraPhotoPriceCents: ticket.extra_photo_price_cents,
    language: LANGUAGES.includes(ticket.lang) ? ticket.lang : ticket.stand_language,
    registered: Boolean(ticket.registered_at),
    clientName: ticket.registered_at ? ticket.client_name || "" : "",
    ready,
    galleryUrl: ready && ticket.registered_at && photographer ? galleryLink(env, photographer, gallery, ticket.code) : "",
  };
}

export async function handleStandPublic(request, env, path) {
  const parts = path.split("/").filter(Boolean); // api, stand, code, …
  const code = normalizeStandCode(decodeURIComponent(parts[2] || ""));
  const ticket = await ticketByCode(env, code);
  if (!ticket) return fail(404, "Ticket introuvable");

  if (parts.length === 3 && request.method === "GET") return json(await publicTicket(env, ticket));

  // La famille laisse son e-mail (et, si elle veut, son nom et son accord
  // pour recevoir des nouvelles du studio).
  if (parts.length === 4 && parts[3] === "register" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body) return fail(400, "Requête invalide");
    const email = clean(body.email, 200).toLowerCase();
    const name = clean(body.name, 120);
    const lang = LANGUAGES.includes(body.lang) ? body.lang : "";
    if (!EMAIL_RE.test(email)) return fail(400, "Adresse e-mail invalide");
    const ts = now();
    await env.DB.prepare(
      `UPDATE stand_tickets SET client_email = ?, client_name = CASE WHEN ? != '' THEN ? ELSE client_name END,
              lang = CASE WHEN ? != '' THEN ? ELSE lang END, marketing = ?, registered_at = COALESCE(registered_at, ?)
        WHERE id = ?`
    ).bind(email, name, name, lang, lang, body.marketing === true ? 1 : 0, ts, ticket.id).run();
    const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(ticket.photographer_id).first();
    await ensureClientRecord(env, ticket.photographer_id, { email, name });
    if (body.marketing === true) await recordConsent(env, ticket.photographer_id, email, { source: "stand", name, lang });
    const fresh = await ticketByCode(env, code);
    if (fresh.gallery_id) {
      await env.DB.prepare(
        `UPDATE galleries SET client_email = ?, client_name = CASE WHEN ? != '' THEN ? ELSE client_name END,
                language = CASE WHEN ? != '' THEN ? ELSE language END WHERE id = ?`
      ).bind(email, name, name, lang, lang, fresh.gallery_id).run();
      // Photos déjà publiées : la famille reçoit sa galerie tout de suite.
      if (fresh.published_at && !fresh.invited_at) {
        const gallery = await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(fresh.gallery_id).first();
        const stand = await env.DB.prepare("SELECT * FROM stands WHERE id = ?").bind(fresh.stand_id).first();
        await inviteTicket(env, photographer, stand, fresh, gallery);
      }
    }
    return json(await publicTicket(env, await ticketByCode(env, code)));
  }

  return fail(404, "Route inconnue");
}
