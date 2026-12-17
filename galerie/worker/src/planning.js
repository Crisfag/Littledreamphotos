// Planning du photographe : tout ce qui a une date ou une action à faire,
// au même endroit.
//
// - Agenda : séances réservées (confirmées) ou sous contrat (datées), dates à retenir des clients
//   (anniversaires, étapes d'un bébé…), temps forts du studio, rendez-vous
//   ajoutés à la main.
// - À faire : sélections reçues à retoucher, séances passées sans galerie,
//   clients à recontacter (le rappel d'une date est arrivé), tâches perso.
//
// Rien n'est recopié : tout est relu à chaque affichage depuis les tables
// d'origine (bookings, galleries, client_dates…). Seules les tâches perso
// (planning_items) et les tâches calculées marquées « faites »
// (planning_done) sont propres au planning. Les expirations de galerie n'y
// figurent pas, à dessein.

import { json, fail } from "./http.js";
import { randomBytes, b64url } from "./auth.js";
import { collect, dateOut, messageFor, bookingPageUrl, mailtoUrl, todayIn, addDays } from "./clients.js";
import { displayName } from "./portfolio.js";
import { formatGiftCode } from "./giftcards.js";
import { hasFeature } from "./subscription.js";
import { readPicks } from "./catalogs.js";
import { localToEpoch } from "./booking.js";

const HORIZON_DAYS = 120; // agenda : jusqu'à quatre mois devant
const PAST_BOOKING_DAYS = 30; // « créer la galerie » : séances du dernier mois
// Livraison HD ouverte sans téléchargement : tâche « relancer » après une semaine.
export const HD_NOT_DOWNLOADED_DAYS = 7;
const GIFT_EXPIRY_DAYS = 30; // bon cadeau pas encore utilisé : prévenir un mois avant la fin
const MAX_ITEMS = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_ZONE = "Europe/Brussels";

function now() {
  return Math.floor(Date.now() / 1000);
}

// Jour (AAAA-MM-JJ) d'un instant, à l'heure du studio.
function dayOf(ts) {
  return new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function clean(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/* ---------- Lecture ---------- */

export async function planningFor(env, photographer) {
  const today = todayIn();
  const horizon = addDays(today, HORIZON_DAYS);
  const ts = now();
  const [all, bookingUrl, bookingsRes, galleriesRes, itemsRes, doneRes, contractsRes, giftsRes, availability] = await Promise.all([
    collect(env, photographer.id),
    bookingPageUrl(env, photographer),
    env.DB.prepare(
      `SELECT b.id, b.offer_title, b.location, b.starts_at, b.duration_min, b.deposit_cents, b.paid_at, b.photos, b.tier_label,
              b.client_name, b.client_email, b.client_phone, b.message, b.gift_card_id, b.created_at,
              b.contract_id, b.prep_sent_at, b.catalog_ids, b.catalog_picks, b.catalog_picked_at, b.gallery_id, b.gallery_auto_at,
              c.status AS contract_status, c.signed_at AS contract_signed_at, c.deposit_cents AS contract_deposit_cents, c.paid_at AS contract_paid_at,
              g.slug AS gallery_slug, g.title AS gallery_title,
              (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = b.gallery_id) AS gallery_photos
         FROM bookings b
         LEFT JOIN contracts c ON c.id = b.contract_id AND b.contract_id != ''
         LEFT JOIN galleries g ON g.id = b.gallery_id AND b.gallery_id != ''
        WHERE b.photographer_id = ? AND b.status = 'confirmed' AND b.starts_at >= ? ORDER BY b.starts_at ASC`
    ).bind(photographer.id, ts - PAST_BOOKING_DAYS * 86400).all(),
    env.DB.prepare(
      `SELECT g.id, g.slug, g.title, g.client_name, g.client_email, g.created_at, g.selection_done_at, g.delivery_open,
              g.delivery_opened_at, g.delivery_notified_at, g.hd_downloaded_at, g.expires_at,
              (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = g.id AND p.selected = 1) AS selected_count
         FROM galleries g WHERE g.photographer_id = ? AND g.kind = 'client' AND g.demo = 0`
    ).bind(photographer.id).all(),
    env.DB.prepare("SELECT * FROM planning_items WHERE photographer_id = ? ORDER BY created_at ASC").bind(photographer.id).all(),
    env.DB.prepare("SELECT item_key FROM planning_done WHERE photographer_id = ?").bind(photographer.id).all(),
    // Devis et contrats datés (sélecteur de date) : envoyés, signés, réglés.
    env.DB.prepare(
      `SELECT id, number, title, status, client_name, client_email, session_day, session_time, deposit_cents, paid_at
         FROM contracts WHERE photographer_id = ? AND session_day != '' AND session_day >= ?
          AND status IN ('sent', 'viewed', 'signed', 'paid') ORDER BY session_day ASC`
    ).bind(photographer.id, addDays(today, -PAST_BOOKING_DAYS)).all(),
    // Bons cadeaux à utiliser, sans séance réservée : ouverts par la
    // personne qui les a reçus, ou bientôt expirés.
    env.DB.prepare(
      `SELECT g.id, g.code, g.amount_cents, g.offer_title, g.tier_label, g.tier_photos, g.from_name, g.to_name,
              g.recipient_email, g.holder_email, g.buyer_email, g.valid_until, g.first_opened_at, g.open_count
         FROM gift_cards g
        WHERE g.photographer_id = ? AND g.status = 'paid' AND g.valid_until >= ?
          AND (g.first_opened_at IS NOT NULL OR g.valid_until <= ?)
          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.id = g.booking_id AND b.status IN ('pending', 'confirmed'))`
    ).bind(photographer.id, ts, ts + GIFT_EXPIRY_DAYS * 86400).all(),
    availabilityFor(env, photographer.id, today, ts),
  ]);
  const studioName = displayName(photographer);
  const done = new Set((doneRes.results || []).map((r) => r.item_key));
  const galleries = galleriesRes.results || [];
  const events = [];
  const tasks = [];

  // Séances réservées à venir (confirmées : acompte réglé ou sans acompte),
  // avec où en est leur préparation : contrat, acompte, infos envoyées,
  // choix du catalogue.
  const contractsOn = hasFeature(env, photographer, "contracts");
  for (const b of bookingsRes.results || []) {
    if (b.starts_at < ts - 3600) continue; // passées : voir « créer la galerie »
    const flow = sessionFlow(b, contractsOn);
    events.push({
      id: `bkg:${b.id}`, type: "booking", date: dayOf(b.starts_at), startsAt: b.starts_at,
      title: b.offer_title, durationMin: b.duration_min, location: b.location,
      depositCents: b.deposit_cents, depositPaid: Boolean(b.paid_at), gift: Boolean(b.gift_card_id),
      tier: b.tier_label || (b.photos ? `${b.photos} photos` : ""),
      clientName: b.client_name, clientEmail: b.client_email, clientPhone: b.client_phone, message: b.message,
      bookingId: b.id, flow,
    });
    // Séance réservée pas encore préparée (contrat, infos) : à faire,
    // jusqu'à ce que tout soit parti (ou cochée).
    const key = `bkp:${b.id}`;
    if ((flow.contract === "todo" || !flow.infoSentAt) && !done.has(key)) {
      tasks.push({
        key, type: "prepare", since: dayOf(b.created_at || ts), at: b.created_at || ts, date: dayOf(b.starts_at), startsAt: b.starts_at,
        bookingId: b.id, title: b.offer_title, clientName: b.client_name, clientEmail: b.client_email,
        needContract: flow.contract === "todo", needInfo: !flow.infoSentAt,
      });
    }
  }

  // Galerie créée d'office après la séance : à personnaliser, photos à
  // déposer. Faite d'elle-même dès la première photo.
  for (const b of bookingsRes.results || []) {
    if (!b.gallery_auto_at || !b.gallery_slug || b.gallery_photos > 0) continue;
    const key = `gla:${b.id}`;
    if (done.has(key)) continue;
    tasks.push({
      key, type: "autogallery", since: dayOf(b.gallery_auto_at), at: b.gallery_auto_at,
      title: b.gallery_title || b.offer_title, slug: b.gallery_slug, sessionTitle: b.offer_title,
      clientName: b.client_name, clientEmail: b.client_email, sessionDay: dayOf(b.starts_at),
    });
  }

  // Dates à retenir des clients, et ce qu'elles demandent de faire.
  for (const c of all) {
    for (const d of c.dates) {
      const out = dateOut(d, today);
      if (!out.next || out.next.date > horizon) continue;
      const message = messageFor(d, out.next, c.name, studioName, bookingUrl);
      const base = {
        kind: d.kind, label: d.label, years: out.next.years, months: out.next.months,
        title: out.next.title, remindOn: out.next.remindOn, daysUntil: out.next.daysUntil,
        clientName: c.name || c.email, clientEmail: c.email, mailto: mailtoUrl(c.email, message),
      };
      events.push({ id: `cld:${d.id}`, type: "reminder", date: out.next.date, ...base });
      // Le jour du rappel est passé : écrire au client, jusqu'à la date.
      const key = `cld:${d.id}:${out.next.date}`;
      if (d.remind && out.next.remindOn <= today && !done.has(key)) {
        tasks.push({ key, type: "contact", date: out.next.date, since: out.next.remindOn, ...base });
      }
    }
  }
  // Temps forts du studio (séances de Noël…), à proposer à tous.
  for (const d of all.studio || []) {
    const out = dateOut(d, today);
    if (!out.next || out.next.date > horizon) continue;
    events.push({
      id: `cld:${d.id}`, type: "season", date: out.next.date, kind: d.kind, label: d.label,
      title: out.next.title, remindOn: out.next.remindOn, daysUntil: out.next.daysUntil,
    });
  }

  // Sélection reçue : à retoucher puis livrer. Faite d'elle-même quand la
  // livraison HD est ouverte, ou d'un clic.
  for (const g of galleries) {
    if (!g.selection_done_at || g.delivery_open) continue;
    const key = `sel:${g.id}`;
    if (done.has(key)) continue;
    tasks.push({
      key, type: "selection", since: dayOf(g.selection_done_at), at: g.selection_done_at,
      title: g.title, slug: g.slug, selectedCount: g.selected_count,
      clientName: g.client_name, clientEmail: g.client_email,
    });
  }

  // Photos HD livrées depuis une semaine, jamais téléchargées : relancer le
  // client. Faite d'elle-même au premier téléchargement, ou d'un clic.
  for (const g of galleries) {
    if (!g.delivery_open || g.hd_downloaded_at || !g.delivery_opened_at) continue;
    if (g.delivery_opened_at > ts - HD_NOT_DOWNLOADED_DAYS * 86400) continue;
    if (g.expires_at && g.expires_at < ts) continue;
    const key = `hdl:${g.id}`;
    if (done.has(key)) continue;
    tasks.push({
      key, type: "download", since: dayOf(g.delivery_opened_at), at: g.delivery_opened_at,
      title: g.title, slug: g.slug, clientName: g.client_name, clientEmail: g.client_email,
      notifiedAt: g.delivery_notified_at || null,
    });
  }

  // Séance passée (dernier mois) sans galerie créée depuis pour ce client.
  for (const b of bookingsRes.results || []) {
    if (b.starts_at > ts) continue;
    const key = `gal:${b.id}`;
    if (done.has(key)) continue;
    const email = String(b.client_email || "").toLowerCase();
    const hasGallery = galleries.some((g) => String(g.client_email || "").toLowerCase() === email && g.created_at >= b.starts_at - 86400);
    if (hasGallery) continue;
    tasks.push({
      key, type: "gallery", since: dayOf(b.starts_at), at: b.starts_at,
      title: b.offer_title, clientName: b.client_name, clientEmail: b.client_email,
    });
  }

  // Séances sous contrat : à l'agenda (un devis pas encore signé le dit),
  // et, une fois passées, « créer la galerie » comme pour une réservation.
  for (const k of contractsRes.results || []) {
    const signed = k.status === "signed" || k.status === "paid";
    if (k.session_day >= today) {
      events.push({
        id: `ctr:${k.id}`, type: "contract", date: k.session_day, time: k.session_time || "",
        title: k.title, number: k.number, signed, depositPaid: Boolean(k.paid_at), depositCents: k.deposit_cents,
        clientName: k.client_name, clientEmail: k.client_email,
      });
      continue;
    }
    if (!signed) continue;
    const key = `gal:${k.id}`;
    if (done.has(key)) continue;
    const email = String(k.client_email || "").toLowerCase();
    const startTs = Math.floor(Date.parse(`${k.session_day}T00:00:00Z`) / 1000);
    if (galleries.some((g) => String(g.client_email || "").toLowerCase() === email && g.created_at >= startTs - 86400)) continue;
    tasks.push({
      key, type: "gallery", since: k.session_day, at: startTs,
      title: k.title, clientName: k.client_name, clientEmail: k.client_email,
    });
  }

  // Bon cadeau ouvert par la personne qui l'a reçu, mais pas encore de
  // séance : la contacter ou noter la date réservée. Bientôt expiré : le
  // rappeler (même s'il n'a jamais été ouvert).
  for (const g of giftsRes.results || []) {
    const expiresSoon = g.valid_until <= ts + GIFT_EXPIRY_DAYS * 86400;
    const opened = g.first_opened_at !== null && g.first_opened_at !== undefined;
    const base = {
      type: "gift", giftId: g.id, code: formatGiftCode(g.code), amountCents: g.amount_cents,
      title: g.offer_title || "", tier: g.tier_label || (g.tier_photos ? `${g.tier_photos} photos` : ""),
      fromName: g.from_name, clientName: g.to_name || g.recipient_email || g.holder_email,
      clientEmail: g.holder_email || g.recipient_email || "", buyerEmail: g.buyer_email || "",
      validUntil: dayOf(g.valid_until), openCount: g.open_count || 0, expiresSoon,
    };
    if (opened && !done.has(`gft:${g.id}`)) {
      tasks.push({ ...base, key: `gft:${g.id}`, reason: "opened", since: dayOf(g.first_opened_at), at: g.first_opened_at });
    } else if (expiresSoon && !done.has(`gfx:${g.id}`)) {
      tasks.push({ ...base, key: `gfx:${g.id}`, reason: "expiring", since: dayOf(g.valid_until - GIFT_EXPIRY_DAYS * 86400) });
    }
  }

  // Tâches et rendez-vous ajoutés à la main.
  for (const item of itemsRes.results || []) {
    const out = {
      key: `itm:${item.id}`, id: item.id, type: "item", title: item.title,
      date: item.date || "", time: item.time || "", note: item.note || "",
      durationMin: item.duration_min || 0, blocks: Boolean(item.duration_min && item.starts_at),
      clientEmail: item.client_email || "", clientName: clientNameFor(all, item.client_email),
      done: Boolean(item.done_at), doneAt: item.done_at,
    };
    // Daté et pas encore passé : à l'agenda ; sinon (ou en retard) : à faire.
    if (out.date && out.date >= today && out.date <= horizon) events.push({ ...out, id: out.key });
    if (!out.done && (!out.date || out.date <= today)) tasks.push(out);
    if (out.done && out.doneAt > ts - 7 * 86400) tasks.push(out); // faites récemment : visibles une semaine
  }

  events.sort((a, b) => (a.date === b.date ? (a.startsAt || timeRank(a.time)) - (b.startsAt || timeRank(b.time)) : a.date < b.date ? -1 : 1));
  tasks.sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || String(a.since || a.date || "9").localeCompare(String(b.since || b.date || "9")));

  // Clients connus, pour rattacher une tâche à une fiche.
  const clients = all.map((c) => ({ email: c.email, name: c.name || "" })).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email)).slice(0, 1000);
  return { today, horizon, events, tasks, clients, counts: { todo: tasks.filter((t) => !t.done).length }, bookingUrl, availability };
}

// Préparation d'une séance réservée, pour sa case dans l'agenda :
//   contract : "off" (pas de contrats), "todo", "sent", "signed", "paid"
//   deposit  : "none", "paid" (à la réservation ou au contrat), "waiting"
export function sessionFlow(b, contractsOn) {
  let contract = "off";
  if (contractsOn) {
    const st = b.contract_id ? b.contract_status : "";
    if (!st || st === "draft" || st === "cancelled" || st === "declined") contract = "todo";
    else if (st === "sent" || st === "viewed") contract = "sent";
    else if (st === "signed" && b.contract_deposit_cents > 0 && !b.contract_paid_at) contract = "signed";
    else contract = "paid";
  }
  const depositDue = (b.deposit_cents > 0 && !b.gift_card_id) || (b.contract_deposit_cents > 0);
  const depositPaid = (b.deposit_cents > 0 && b.paid_at) || (b.contract_deposit_cents > 0 && b.contract_paid_at);
  const picks = readPicks(b.catalog_picks);
  return {
    contract,
    contractSignedAt: b.contract_signed_at || null,
    deposit: !depositDue ? "none" : depositPaid ? "paid" : "waiting",
    infoSentAt: b.prep_sent_at || null,
    catalog: Boolean(String(b.catalog_ids || "").trim()),
    catalogPicks: picks.length,
    catalogPickedAt: b.catalog_picked_at || null,
  };
}

// Disponibilités en ligne : les créneaux libres et publics des formules
// proposées, mois par mois sur les AVAILABILITY_MONTHS prochains mois (un
// mois vide se voit tout de suite). Un même horaire ouvert pour plusieurs
// formules compte une fois.
export const AVAILABILITY_MONTHS = 6;

export function monthsFrom(today, count) {
  const [y, m] = today.split("-").map(Number);
  const out = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

export function summarizeAvailability(startsList, offers, today) {
  const starts = [...new Set(startsList)].sort((a, b) => a - b);
  const counts = {};
  for (const at of starts) {
    const key = dayOf(at).slice(0, 7);
    counts[key] = (counts[key] || 0) + 1;
  }
  return {
    offers,
    free: starts.length,
    first: starts.length ? starts[0] : null,
    last: starts.length ? starts[starts.length - 1] : null,
    months: monthsFrom(today, AVAILABILITY_MONTHS).map((month) => ({ month, free: counts[month] || 0 })),
  };
}

async function availabilityFor(env, photographerId, today, ts) {
  const [offerRow, { results: slots }] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM booking_offers WHERE photographer_id = ? AND active = 1").bind(photographerId).first(),
    env.DB.prepare(
      `SELECT s.starts_at FROM booking_slots s JOIN booking_offers o ON o.id = s.offer_id
        WHERE s.photographer_id = ? AND s.starts_at > ? AND s.private_token = '' AND o.active = 1
          AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status IN ('pending', 'confirmed'))
        ORDER BY s.starts_at ASC LIMIT 5000`
    ).bind(photographerId, ts).all(),
  ]);
  return summarizeAvailability((slots || []).map((s) => s.starts_at), offerRow?.n || 0, today);
}

function timeRank(time) {
  return time ? Number(time.replace(":", "")) : 0;
}

function clientNameFor(all, email) {
  const key = String(email || "").toLowerCase();
  if (!key) return "";
  const c = all.find((x) => x.email === key);
  return c ? c.name || c.email : key;
}

/* ---------- Écriture ---------- */

// Heure de début (epoch) d'un rendez-vous daté et à l'heure, sinon null.
function itemStartsAt(date, time) {
  return date && time ? localToEpoch(date, time) : null;
}

function readItem(body, partial) {
  const out = {};
  if (!partial || body.title !== undefined) {
    out.title = clean(body.title, 160);
    if (!out.title) return { error: "Le libellé est requis" };
  }
  if (!partial || body.date !== undefined) {
    out.date = clean(body.date, 10);
    if (out.date && !DATE_RE.test(out.date)) return { error: "Date illisible" };
  }
  if (!partial || body.time !== undefined) {
    out.time = clean(body.time, 5);
    if (out.time && !TIME_RE.test(out.time)) return { error: "Heure illisible" };
  }
  if (!partial || body.note !== undefined) out.note = String(body.note ?? "").trim().slice(0, 1000);
  if (!partial || body.clientEmail !== undefined) {
    out.client_email = clean(body.clientEmail, 200).toLowerCase();
    if (out.client_email && !EMAIL_RE.test(out.client_email)) return { error: "Adresse e-mail invalide" };
  }
  // Durée (minutes) : avec une heure, le rendez-vous occupe l'agenda et ces
  // heures ne sont plus proposées à la réservation en ligne.
  if (!partial || body.durationMin !== undefined) {
    const d = body.durationMin === "" || body.durationMin === null || body.durationMin === undefined ? 0 : Math.round(Number(body.durationMin));
    if (!Number.isFinite(d) || d < 0 || d > 24 * 60) return { error: "Durée invalide (jusqu'à 24 heures)" };
    out.duration_min = d;
  }
  if (out.time && out.date === "") return { error: "Une heure demande une date" };
  return { item: out };
}

// /api/admin/planning[/…]
export async function handlePlanningAdmin(request, env, photographer, parts) {
  const method = request.method;
  if (parts.length === 0 && method === "GET") return json(await planningFor(env, photographer));

  const body = method === "POST" ? await request.json().catch(() => null) : null;

  // Tâches et rendez-vous perso.
  if (parts[0] === "items" && parts.length === 1 && method === "POST") {
    if (!body) return fail(400, "Requête invalide");
    const read = readItem(body, false);
    if (read.error) return fail(400, read.error);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM planning_items WHERE photographer_id = ?").bind(photographer.id).first();
    if ((count?.n || 0) >= MAX_ITEMS) return fail(400, `Au plus ${MAX_ITEMS} tâches : supprimez les anciennes`);
    const id = `pli_${b64url(randomBytes(9))}`;
    const it = read.item;
    await env.DB.prepare(
      `INSERT INTO planning_items (id, photographer_id, title, date, time, note, client_email, duration_min, starts_at, done_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
    ).bind(id, photographer.id, it.title, it.date, it.time, it.note, it.client_email, it.duration_min, itemStartsAt(it.date, it.time), now()).run();
    return json({ ok: true, id }, { status: 201 });
  }
  if (parts[0] === "items" && parts.length === 2) {
    const item = await env.DB.prepare("SELECT * FROM planning_items WHERE id = ? AND photographer_id = ?").bind(parts[1], photographer.id).first();
    if (!item) return fail(404, "Tâche introuvable");
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM planning_items WHERE id = ?").bind(item.id).run();
      return json({ ok: true });
    }
    if (method === "POST") {
      if (!body) return fail(400, "Requête invalide");
      const read = readItem({ date: item.date, ...body }, true);
      if (read.error) return fail(400, read.error);
      const fields = { ...read.item };
      if (fields.date !== undefined || fields.time !== undefined) {
        fields.starts_at = itemStartsAt(fields.date ?? item.date, fields.time ?? item.time);
      }
      if (body.done !== undefined) fields.done_at = body.done === true ? now() : null;
      const keys = Object.keys(fields);
      if (!keys.length) return json({ ok: true });
      await env.DB.prepare(`UPDATE planning_items SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
        .bind(...keys.map((k) => fields[k]), item.id).run();
      return json({ ok: true });
    }
  }

  // Tâche calculée (sélection, galerie, client à recontacter) : faite ou non.
  if (parts[0] === "done" && parts.length === 1 && method === "POST") {
    const key = clean(body?.key, 120);
    if (!/^(sel|gal|cld|gft|gfx|hdl|bkp|gla):[A-Za-z0-9_:-]+$/.test(key)) return fail(400, "Tâche inconnue");
    if (body.done === false) {
      await env.DB.prepare("DELETE FROM planning_done WHERE photographer_id = ? AND item_key = ?").bind(photographer.id, key).run();
    } else {
      await env.DB.prepare("INSERT OR IGNORE INTO planning_done (photographer_id, item_key, done_at) VALUES (?, ?, ?)")
        .bind(photographer.id, key, now()).run();
    }
    return json({ ok: true });
  }

  return fail(404, "Route inconnue");
}
