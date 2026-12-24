// Cagnottes de séance : un bon cadeau que les proches remplissent à
// plusieurs. Le photographe en ouvre une (onglet Bons cadeaux), ou un client
// depuis le mini-site (« Ouvrir une cagnotte ») : pour qui, quelle séance,
// un objectif (le prix de la séance par défaut), une date de fin, un mot.
//
// La cagnotte a sa page publique (lien et QR code à partager) : la jauge,
// les mots des proches, et « Participer » (montant libre, 10 € au moins),
// payé par Stripe directement sur le compte du photographe, comme un bon
// cadeau. L'organisateur reçoit un lien privé pour suivre et clôturer.
//
// À la clôture (date de fin, organisateur ou photographe), le total devient
// un bon cadeau (source « pool ») au nom de la personne gâtée : elle réserve
// avec son code comme avec n'importe quel bon, et le montant est déduit de
// la facture de la séance (clientinvoices.js) ; le reste se règle comme
// d'habitude. En mode surprise, le bon part à l'organisateur seulement.
//
//   Public      /api/pool/:token                 page de la cagnotte (+ ?k= : organisateur)
//               /api/pool/:token/give            participer (→ paiement Stripe)
//               /api/pool/:token/order/:id       retour de Stripe
//               /api/pool/:token/close?k=        clôture par l'organisateur
//               /api/pool/:token/image           image de la séance
//   Mini-site   /api/giftcard/:handle/pool       ouvrir une cagnotte (giftcards.js)
//   Photographe /api/admin/giftcards/pools[/:id/close|/:id/cancel|/:id]

import { json, fail } from "./http.js";
import { randomBytes, b64url } from "./auth.js";
import { cleanLine, cleanText, displayName } from "./portfolio.js";
import { localToEpoch, serveOfferImage, BOOKING_TIME_ZONE } from "./booking.js";
import { createCheckoutSession, retrieveCheckoutSession } from "./stripe.js";
import { paymentFeeCents } from "./fees.js";
import { ensureClientRecord } from "./clients.js";
import { pick } from "./i18n.js";
import { sendPoolOpened, sendPoolReceipt, sendPoolContribution, sendPoolStudio } from "./notify.js";
import {
  stripeReady, photographerById, settingsOf, readGiftFields, insertCard, deliverCard, designSnapshot, validUntil,
  formatGiftCode, formatGiftDate, ipHashOf, returnUrl, moneyOf, parseEuros, giftPageUrls,
} from "./giftcards.js";
import { hasFeature } from "./subscription.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_CONTRIBUTION_CENTS = 1000;
const MAX_CONTRIBUTION_CENTS = 500000;
const MAX_GOAL_CENTS = 1000000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 366;
const CHECKOUT_SECONDS = 30 * 60 + 30;
const OPENED_PER_VISITOR_PER_HOUR = 4;
const GIVES_PER_VISITOR_PER_HOUR = 10;
const MAX_OPEN_POOLS = 200;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId(prefix) {
  return `${prefix}_${b64url(randomBytes(9))}`;
}

function langOf(value) {
  return ["fr", "en", "nl"].includes(value) ? value : "";
}

// Adresses de la page : sur l'adresse du studio quand il en a une.
export function poolUrls(env, photographer, pool) {
  const base = giftPageUrls(env, photographer, "x").page.replace(/\/bon-cadeau\?c=x$/, "");
  const page = `${base}/cagnotte?t=${encodeURIComponent(pool.token)}`;
  return { page, manage: `${page}&k=${encodeURIComponent(pool.manage_token)}` };
}

function adminUrl(env) {
  return env.ADMIN_URL ? `${String(env.ADMIN_URL).replace(/\/$/, "")}/#/bons-cadeaux` : "";
}

async function totalsOf(env, poolId) {
  const row = await env.DB.prepare(
    "SELECT COALESCE(SUM(amount_cents), 0) AS raised, COALESCE(SUM(fee_cents), 0) AS fees, COUNT(*) AS n FROM gift_pool_contributions WHERE pool_id = ? AND status = 'paid'"
  ).bind(poolId).first();
  return { raisedCents: row?.raised || 0, feeCents: row?.fees || 0, count: row?.n || 0 };
}

async function contributionsOf(env, poolId) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM gift_pool_contributions WHERE pool_id = ? AND status = 'paid' ORDER BY paid_at DESC"
  ).bind(poolId).all();
  return results || [];
}

function offerOf(pool) {
  try {
    return JSON.parse(pool.offer_json || "{}") || {};
  } catch {
    return {};
  }
}

// Paramètres communs des e-mails d'une cagnotte.
async function mailParams(env, photographer, pool, lang) {
  const totals = await totalsOf(env, pool.id);
  const offer = offerOf(pool);
  const urls = poolUrls(env, photographer, pool);
  return {
    lang,
    studioName: displayName(photographer),
    forName: pool.for_name,
    offerTitle: offer.offerTitle || "",
    raised: moneyOf(totals.raisedCents, lang),
    goal: pool.goal_cents ? moneyOf(pool.goal_cents, lang) : "",
    count: totals.count,
    pageUrl: urls.page,
    manageUrl: urls.manage,
    deadline: formatGiftDate(pool.deadline, lang),
    organizerName: pool.organizer_name,
    organizerEmail: pool.organizer_email,
  };
}

/* ---------- Ouvrir une cagnotte ---------- */

// Champs d'une cagnotte (photographe ou client). Renvoie { values } ou { error }.
async function readPoolFields(env, photographerId, body, { needOrganizerEmail }) {
  const forName = cleanLine(body.forName, 80);
  const forEmail = cleanLine(body.forEmail, 200).toLowerCase();
  const organizerName = cleanLine(body.organizerName, 80);
  const organizerEmail = cleanLine(body.organizerEmail, 200).toLowerCase();
  if (!forName) return { error: "Indiquez pour qui est la cagnotte" };
  if (forEmail && !EMAIL_RE.test(forEmail)) return { error: "Adresse e-mail de la personne gâtée invalide" };
  if (needOrganizerEmail && !EMAIL_RE.test(organizerEmail)) return { error: "Indiquez votre adresse e-mail : le lien de la cagnotte vous y sera envoyé" };
  if (organizerEmail && !EMAIL_RE.test(organizerEmail)) return { error: "Adresse e-mail de l'organisateur invalide" };
  const { fields, error } = await readGiftFields(env, photographerId, { fromName: organizerName || "-", toName: forName, amountCents: 1, offerId: body.offerId, tier: body.tier }, { minCents: 0 });
  if (error) return { error };
  // Objectif : celui donné, sinon le prix de la séance (son forfait).
  let goalCents = body.goal === undefined || body.goal === "" || body.goal === null ? null : parseEuros(body.goal);
  if (goalCents === null) {
    const { results } = await env.DB.prepare("SELECT price_cents, tiers FROM booking_offers WHERE id = ? AND photographer_id = ?").bind(fields.offerId || "", photographerId).all();
    const offer = (results || [])[0];
    if (offer) {
      let tiers = [];
      try { tiers = JSON.parse(offer.tiers || "[]"); } catch { tiers = []; }
      const tier = Array.isArray(tiers) && Number.isInteger(Number(body.tier)) ? tiers[Number(body.tier)] : null;
      goalCents = (tier && Number(tier.priceCents)) || offer.price_cents || 0;
    } else {
      goalCents = 0;
    }
  }
  if (!Number.isFinite(goalCents) || goalCents < 0 || goalCents > MAX_GOAL_CENTS) return { error: "Objectif invalide" };
  const ts = now();
  let deadline = ts + DEFAULT_DAYS * 86400;
  if (body.deadline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.deadline))) return { error: "Date de fin invalide" };
    deadline = localToEpoch(String(body.deadline), "23:59");
    if (!(deadline > ts)) return { error: "La date de fin doit être dans le futur" };
    if (deadline > ts + MAX_DAYS * 86400) return { error: "Une cagnotte dure un an au plus" };
  }
  const { fromName, toName, message, amountCents, ...offer } = fields;
  return {
    values: {
      forName, forEmail, organizerName, organizerEmail, goalCents, deadline,
      message: cleanText(body.message, 400),
      surprise: body.surprise === true,
      offer,
      lang: langOf(body.lang),
    },
  };
}

async function insertPool(env, photographerId, v, { source, ipHash = "" }) {
  const id = newId("pool");
  const ts = now();
  const token = b64url(randomBytes(12));
  const manageToken = b64url(randomBytes(18));
  await env.DB.prepare(
    `INSERT INTO gift_pools (id, photographer_id, token, manage_token, status, source, for_name, for_email, organizer_name, organizer_email,
       message, offer_json, goal_cents, surprise, deadline, lang, ip_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, photographerId, token, manageToken, source, v.forName, v.forEmail, v.organizerName, v.organizerEmail,
    v.message, JSON.stringify(v.offer), v.goalCents, v.surprise ? 1 : 0, v.deadline, v.lang, ipHash, ts, ts).run();
  return env.DB.prepare("SELECT * FROM gift_pools WHERE id = ?").bind(id).first();
}

async function openPoolCount(env, photographerId) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_pools WHERE photographer_id = ? AND status = 'open'").bind(photographerId).first();
  return row?.n || 0;
}

// Une cagnotte ouverte prévient l'organisateur (liens) ; ouverte par un
// client, elle prévient aussi le photographe.
async function announcePool(env, photographer, pool, { notifyStudio }) {
  if (pool.organizer_email) {
    const lang = pool.lang || "fr";
    await sendPoolOpened(env, { ...(await mailParams(env, photographer, pool, lang)), to: pool.organizer_email, replyTo: photographer.email });
    await ensureClientRecord(env, photographer.id, { email: pool.organizer_email, name: pool.organizer_name });
  }
  if (pool.for_email) await ensureClientRecord(env, photographer.id, { email: pool.for_email, name: pool.for_name });
  if (notifyStudio) {
    await sendPoolStudio(env, { ...(await mailParams(env, photographer, pool, photographer.ui_language)), to: photographer.email, replyTo: pool.organizer_email || undefined, adminUrl: adminUrl(env) });
  }
}

// POST /api/giftcard/:handle/pool — un client ouvre une cagnotte depuis le mini-site.
export async function openPoolFromSite(request, env, photographer) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  if (cleanLine(body.website, 200)) return fail(400, "Requête invalide"); // piège à robots
  const ipHash = await ipHashOf(request, env);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_pools WHERE ip_hash = ? AND created_at > ?").bind(ipHash, now() - 3600).first();
  if ((recent?.n || 0) >= OPENED_PER_VISITOR_PER_HOUR) return fail(429, "Trop de cagnottes ouvertes. Réessayez un peu plus tard.");
  if ((await openPoolCount(env, photographer.id)) >= MAX_OPEN_POOLS) return fail(409, "Ce studio n'accepte plus de nouvelle cagnotte pour le moment.");
  const { values, error } = await readPoolFields(env, photographer.id, body, { needOrganizerEmail: true });
  if (error) return fail(400, error);
  if (!values.organizerName) return fail(400, "Indiquez votre nom");
  const pool = await insertPool(env, photographer.id, values, { source: "client", ipHash });
  await announcePool(env, photographer, pool, { notifyStudio: true });
  const urls = poolUrls(env, photographer, pool);
  return json({ id: pool.id, pageUrl: urls.page, manageUrl: urls.manage }, { status: 201 });
}

/* ---------- Page publique ---------- */

async function poolByToken(env, token) {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  return env.DB.prepare("SELECT * FROM gift_pools WHERE token = ?").bind(token).first();
}

function isOpen(pool, at = now()) {
  return pool.status === "open" && pool.deadline > at;
}

async function publicOut(env, photographer, pool, { manage }) {
  const totals = await totalsOf(env, pool.id);
  const offer = offerOf(pool);
  const contributions = await contributionsOf(env, pool.id);
  const card = pool.gift_card_id ? await env.DB.prepare("SELECT code FROM gift_cards WHERE id = ?").bind(pool.gift_card_id).first() : null;
  return {
    status: isOpen(pool) ? "open" : pool.status === "cancelled" ? "cancelled" : "closed",
    studioName: displayName(photographer),
    canGive: isOpen(pool) && stripeReady(photographer) && hasFeature(env, photographer, "booking"),
    forName: pool.for_name,
    organizerName: pool.organizer_name,
    message: pool.message,
    offerTitle: offer.offerTitle || "",
    tierLabel: offer.tierLabel || "",
    tierPhotos: offer.tierPhotos || null,
    durationMin: offer.durationMin || null,
    hasImage: Boolean(offer.imageId),
    goalCents: pool.goal_cents,
    raisedCents: totals.raisedCents,
    count: totals.count,
    deadline: pool.deadline,
    minCents: MIN_CONTRIBUTION_CENTS,
    lang: pool.lang || "fr",
    contributions: contributions.map((c) => ({ name: c.name, message: c.message, amountCents: c.hide_amount ? null : c.amount_cents, paidAt: c.paid_at })),
    ...(manage ? { manage: true, surprise: Boolean(pool.surprise), giftCode: card ? formatGiftCode(card.code) : "" } : {}),
  };
}

export async function handlePoolPublic(request, env, path, { studioId = "" } = {}) {
  const parts = path.split("/").filter(Boolean); // api, pool, token, …
  const pool = await poolByToken(env, decodeURIComponent(parts[2] || ""));
  if (!pool || (studioId && pool.photographer_id !== studioId)) return fail(404, "Cette cagnotte n'existe pas. Vérifiez le lien reçu.");
  const photographer = await photographerById(env, pool.photographer_id);
  if (!photographer) return fail(404, "Cette cagnotte n'existe pas. Vérifiez le lien reçu.");
  const url = new URL(request.url);
  const manage = url.searchParams.get("k") === pool.manage_token;

  if (parts.length === 3 && request.method === "GET") return json(await publicOut(env, photographer, pool, { manage }));
  if (parts.length === 4 && parts[3] === "image" && request.method === "GET") {
    const offer = offerOf(pool);
    if (!offer.imageId) return fail(404, "Image introuvable");
    return serveOfferImage(env, pool.photographer_id, offer.imageId, "public, max-age=3600");
  }
  if (parts.length === 4 && parts[3] === "give" && request.method === "POST") return give(request, env, photographer, pool);
  if (parts.length === 5 && parts[3] === "order" && request.method === "GET") {
    return orderStatus(env, pool, decodeURIComponent(parts[4]), url.searchParams.get("session_id") || "");
  }
  if (parts.length === 4 && parts[3] === "close" && request.method === "POST") {
    if (!manage) return fail(403, "Lien de gestion invalide");
    if (pool.status !== "open") return fail(409, "Cette cagnotte est déjà clôturée");
    await closePool(env, pool);
    return json(await publicOut(env, photographer, await env.DB.prepare("SELECT * FROM gift_pools WHERE id = ?").bind(pool.id).first(), { manage: true }));
  }
  return fail(404, "Route inconnue");
}

async function give(request, env, photographer, pool) {
  if (!isOpen(pool)) return fail(409, "Cette cagnotte est clôturée");
  if (!stripeReady(photographer) || !hasFeature(env, photographer, "booking")) return fail(409, "Le paiement en ligne de ce studio n'est pas disponible pour le moment.");
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Requête invalide");
  if (cleanLine(body.website, 200)) return fail(400, "Requête invalide");
  const name = cleanLine(body.name, 80);
  const email = cleanLine(body.email, 200).toLowerCase();
  if (!name) return fail(400, "Indiquez votre nom");
  if (!EMAIL_RE.test(email)) return fail(400, "Indiquez votre adresse e-mail : votre reçu vous y sera envoyé");
  const amountCents = parseEuros(body.amount);
  if (!Number.isFinite(amountCents) || amountCents < MIN_CONTRIBUTION_CENTS) return fail(400, `Une participation est d'au moins ${moneyOf(MIN_CONTRIBUTION_CENTS, "fr")}`);
  if (amountCents > MAX_CONTRIBUTION_CENTS) return fail(400, `Une participation est de ${moneyOf(MAX_CONTRIBUTION_CENTS, "fr")} au plus`);
  const base = String(body.returnUrl || "");
  if (!/^https?:\/\//.test(base)) return fail(400, "Adresse de retour invalide");
  const ts = now();
  const ipHash = await ipHashOf(request, env);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_pool_contributions WHERE ip_hash = ? AND created_at > ?").bind(ipHash, ts - 3600).first();
  if ((recent?.n || 0) >= GIVES_PER_VISITOR_PER_HOUR) return fail(429, "Trop de participations tentées. Réessayez un peu plus tard.");

  const id = newId("pgc");
  const feeCents = paymentFeeCents(env, photographer, amountCents);
  await env.DB.prepare(
    `INSERT INTO gift_pool_contributions (id, pool_id, photographer_id, name, email, message, amount_cents, fee_cents, hide_amount, status, lang, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
  ).bind(id, pool.id, pool.photographer_id, name, email, cleanText(body.message, 300), amountCents, feeCents, body.hideAmount === true ? 1 : 0, langOf(body.lang), ipHash, ts).run();
  const offer = offerOf(pool);
  let session;
  try {
    session = await createCheckoutSession(env, photographer.stripe_account_id, {
      label: `Cagnotte — ${offer.offerTitle || "séance photo"} — pour ${pool.for_name}`,
      unitAmountCents: amountCents,
      quantity: 1,
      successUrl: returnUrl(base, { don: id, session_id: "{CHECKOUT_SESSION_ID}" }),
      cancelUrl: returnUrl(base, { don: id, annule: "1" }),
      metadata: { kind: "giftpool", contribution_id: id, pool_id: pool.id, photographer_id: photographer.id },
      applicationFeeCents: feeCents,
      expiresAt: ts + CHECKOUT_SECONDS,
      customerEmail: email,
    });
  } catch (err) {
    await env.DB.prepare("DELETE FROM gift_pool_contributions WHERE id = ? AND status = 'pending'").bind(id).run();
    if (err && err.stripeNotConfigured) return fail(503, "Le paiement en ligne n'est pas encore disponible.");
    console.error("Cagnotte : création de la session Stripe impossible :", err);
    return fail(502, "Le paiement n'a pas pu être préparé. Réessayez dans un instant.");
  }
  await env.DB.prepare("UPDATE gift_pool_contributions SET stripe_session_id = ? WHERE id = ?").bind(session.id, id).run();
  return json({ contributionId: id, url: session.url }, { status: 201 });
}

// Retour de Stripe : sans attendre le webhook, on relit la session.
async function orderStatus(env, pool, id, sessionId) {
  let row = await env.DB.prepare("SELECT * FROM gift_pool_contributions WHERE id = ? AND pool_id = ?").bind(id, pool.id).first();
  if (!row) return fail(404, "Participation introuvable");
  const own = Boolean(sessionId) && sessionId === row.stripe_session_id;
  if (row.status === "pending" && own) {
    try {
      await markPoolContributionPaid(env, await retrieveCheckoutSession(env, sessionId));
      row = await env.DB.prepare("SELECT * FROM gift_pool_contributions WHERE id = ?").bind(id).first();
    } catch (err) {
      console.error("Cagnotte : relecture de la session Stripe impossible :", err);
    }
  }
  if (!own) return json({ status: "unknown" });
  return json({ status: row.status, amountCents: row.amount_cents, name: row.name, email: row.email });
}

/* ---------- Participation payée (webhook Stripe ou retour du client) ---------- */

export async function markPoolContributionPaid(env, session) {
  if (!session || session.payment_status !== "paid" || session.metadata?.kind !== "giftpool") return;
  const row = await env.DB.prepare("SELECT * FROM gift_pool_contributions WHERE id = ? AND stripe_session_id = ?")
    .bind(session.metadata.contribution_id || "", session.id).first();
  if (!row || row.status !== "pending") return;
  const ts = now();
  const result = await env.DB.prepare(
    "UPDATE gift_pool_contributions SET status = 'paid', paid_at = ?, stripe_payment_intent_id = ? WHERE id = ? AND status = 'pending'"
  ).bind(ts, session.payment_intent || "", row.id).run();
  if (!result.meta?.changes) return;
  const pool = await env.DB.prepare("SELECT * FROM gift_pools WHERE id = ?").bind(row.pool_id).first();
  const photographer = await photographerById(env, row.photographer_id);
  if (!pool || !photographer) return;
  await ensureClientRecord(env, photographer.id, { email: row.email, name: row.name });

  // Payée juste après la clôture (paiement commencé avant) : ajoutée au bon.
  if (pool.status !== "open" && pool.gift_card_id) {
    await env.DB.prepare("UPDATE gift_cards SET amount_cents = amount_cents + ?, fee_cents = fee_cents + ? WHERE id = ? AND status = 'paid'")
      .bind(row.amount_cents, row.fee_cents, pool.gift_card_id).run();
  }

  const lang = row.lang || pool.lang || "fr";
  const params = await mailParams(env, photographer, pool, lang);
  await sendPoolReceipt(env, { ...params, name: row.name, amount: moneyOf(row.amount_cents, lang), to: row.email, replyTo: photographer.email });

  // L'organisateur suit les participations ; l'objectif atteint est annoncé une fois.
  const totals = await totalsOf(env, pool.id);
  let goalReached = false;
  if (pool.goal_cents && totals.raisedCents >= pool.goal_cents && !pool.goal_reached_at) {
    const claimed = await env.DB.prepare("UPDATE gift_pools SET goal_reached_at = ? WHERE id = ? AND goal_reached_at IS NULL").bind(ts, pool.id).run();
    goalReached = Boolean(claimed.meta?.changes);
  }
  if (pool.organizer_email && pool.organizer_email !== row.email && pool.status === "open") {
    const olang = pool.lang || "fr";
    await sendPoolContribution(env, { ...(await mailParams(env, photographer, pool, olang)), name: row.name, message: row.message, goalReached, to: pool.organizer_email, replyTo: photographer.email });
  } else if (goalReached && pool.organizer_email && pool.status === "open") {
    const olang = pool.lang || "fr";
    await sendPoolContribution(env, { ...(await mailParams(env, photographer, pool, olang)), name: row.name, message: "", goalReached, to: pool.organizer_email, replyTo: photographer.email });
  }
}

/* ---------- Clôture : le total devient un bon cadeau ---------- */

export async function closePool(env, pool) {
  const ts = now();
  const claimed = await env.DB.prepare("UPDATE gift_pools SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ? AND status = 'open'")
    .bind(ts, ts, pool.id).run();
  if (!claimed.meta?.changes) return null;
  const totals = await totalsOf(env, pool.id);
  const photographer = await photographerById(env, pool.photographer_id);
  if (!totals.raisedCents || !photographer) {
    // Rien de récolté : la cagnotte se ferme sans bon.
    await env.DB.prepare("UPDATE gift_pools SET status = 'cancelled' WHERE id = ?").bind(pool.id).run();
    return null;
  }
  const lang = pool.lang || "fr";
  // Prénoms dans l'ordre d'arrivée des participations.
  const { results: arrivals } = await env.DB.prepare(
    "SELECT name FROM gift_pool_contributions WHERE pool_id = ? AND status = 'paid' ORDER BY paid_at ASC, created_at ASC, rowid ASC"
  ).bind(pool.id).all();
  const names = [...new Set((arrivals || []).map((c) => c.name).filter(Boolean))];
  const thanks = names.length ? pick(lang, "Avec la participation de ", "With contributions from ", "Met bijdragen van ") + names.join(", ") + "." : "";
  const message = [pool.message, thanks].filter(Boolean).join("\n\n").slice(0, 400);
  const settings = await settingsOf(env, pool.photographer_id);
  const offer = offerOf(pool);
  const fields = {
    offerId: "", offerTitle: "", offerDescription: "", durationMin: null, tierLabel: "", tierPhotos: null, included: "", imageId: "",
    ...offer,
    fromName: pool.organizer_name || pick(lang, "Vos proches", "Your loved ones", "Je dierbaren"),
    toName: pool.for_name,
    message,
    amountCents: totals.raisedCents,
  };
  const { id: cardId, code } = await insertCard(env, pool.photographer_id, fields, {
    status: "paid", source: "pool", feeCents: totals.feeCents,
    buyerEmail: pool.organizer_email || "",
    // Surprise : le bon part à l'organisateur seulement, qui l'offre lui-même.
    recipientEmail: pool.surprise ? "" : pool.for_email,
    terms: settings.terms, validUntil: validUntil(ts, settings.validityMonths), paidAt: ts,
    designJson: await designSnapshot(env, pool.photographer_id), hideValue: false, lang: pool.lang,
  });
  await env.DB.prepare("UPDATE gift_pools SET gift_card_id = ? WHERE id = ?").bind(cardId, pool.id).run();
  if (pool.organizer_email || (!pool.surprise && pool.for_email)) await deliverCard(env, cardId);
  const params = await mailParams(env, photographer, pool, photographer.ui_language);
  await sendPoolStudio(env, { ...params, closed: true, code: formatGiftCode(code), to: photographer.email, replyTo: pool.organizer_email || undefined, adminUrl: adminUrl(env) });
  return cardId;
}

// Passe quotidienne : cagnottes arrivées à leur date de fin, participations
// jamais payées effacées après deux jours.
export async function runPoolMaintenance(env, at = now()) {
  const { results } = await env.DB.prepare("SELECT * FROM gift_pools WHERE status = 'open' AND deadline < ? LIMIT 100").bind(at).all();
  let closed = 0;
  for (const pool of results || []) {
    try {
      await closePool(env, pool);
      closed++;
    } catch (err) {
      console.error("Cagnotte : clôture impossible :", pool.id, err);
    }
  }
  await env.DB.prepare("DELETE FROM gift_pool_contributions WHERE status = 'pending' AND created_at < ?").bind(at - 2 * 86400).run();
  return closed;
}

/* ---------- Photographe : /api/admin/giftcards/pools[…] ---------- */

async function poolAdminOut(env, photographer, pool) {
  const totals = await totalsOf(env, pool.id);
  const offer = offerOf(pool);
  const card = pool.gift_card_id ? await env.DB.prepare("SELECT id, code, status, booking_id FROM gift_cards WHERE id = ?").bind(pool.gift_card_id).first() : null;
  const urls = poolUrls(env, photographer, pool);
  return {
    id: pool.id,
    status: pool.status === "open" && pool.deadline <= now() ? "closing" : pool.status,
    source: pool.source,
    forName: pool.for_name,
    forEmail: pool.for_email,
    organizerName: pool.organizer_name,
    organizerEmail: pool.organizer_email,
    message: pool.message,
    offerTitle: offer.offerTitle || "",
    tierLabel: offer.tierLabel || "",
    goalCents: pool.goal_cents,
    raisedCents: totals.raisedCents,
    count: totals.count,
    surprise: Boolean(pool.surprise),
    deadline: pool.deadline,
    createdAt: pool.created_at,
    closedAt: pool.closed_at,
    pageUrl: urls.page,
    giftCard: card ? { id: card.id, code: formatGiftCode(card.code), status: card.status, booked: Boolean(card.booking_id) } : null,
    contributions: (await contributionsOf(env, pool.id)).map((c) => ({ name: c.name, email: c.email, message: c.message, amountCents: c.amount_cents, paidAt: c.paid_at })),
  };
}

export async function poolsForAdmin(env, photographer) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM gift_pools WHERE photographer_id = ? AND (status = 'open' OR closed_at > ?) ORDER BY status = 'open' DESC, created_at DESC LIMIT 100"
  ).bind(photographer.id, now() - 400 * 86400).all();
  const out = [];
  for (const pool of results || []) out.push(await poolAdminOut(env, photographer, pool));
  return out;
}

export async function handlePoolAdmin(request, env, photographer, parts, body) {
  const method = request.method;
  if (parts.length === 1 && method === "GET") return json({ pools: await poolsForAdmin(env, photographer) });
  if (parts.length === 1 && method === "POST") {
    if ((await openPoolCount(env, photographer.id)) >= MAX_OPEN_POOLS) return fail(409, `${MAX_OPEN_POOLS} cagnottes ouvertes au plus`);
    const { values, error } = await readPoolFields(env, photographer.id, body, { needOrganizerEmail: false });
    if (error) return fail(400, error);
    const pool = await insertPool(env, photographer.id, values, { source: "studio" });
    await announcePool(env, photographer, pool, { notifyStudio: false });
    return json({ pools: await poolsForAdmin(env, photographer), createdId: pool.id }, { status: 201 });
  }
  const pool = parts[1] ? await env.DB.prepare("SELECT * FROM gift_pools WHERE id = ? AND photographer_id = ?").bind(decodeURIComponent(parts[1]), photographer.id).first() : null;
  if (!pool) return fail(404, "Cagnotte introuvable");
  if (parts.length === 3 && parts[2] === "close" && method === "POST") {
    if (pool.status !== "open") return fail(409, "Cette cagnotte est déjà clôturée");
    await closePool(env, pool);
    return json({ pools: await poolsForAdmin(env, photographer) });
  }
  if (parts.length === 3 && parts[2] === "cancel" && method === "POST") {
    if (pool.status !== "open") return fail(409, "Cette cagnotte est déjà clôturée");
    const totals = await totalsOf(env, pool.id);
    if (totals.count) return fail(409, "Des proches ont déjà participé : clôturez la cagnotte pour en faire un bon cadeau");
    await env.DB.prepare("UPDATE gift_pools SET status = 'cancelled', closed_at = ?, updated_at = ? WHERE id = ?").bind(now(), now(), pool.id).run();
    return json({ pools: await poolsForAdmin(env, photographer) });
  }
  // Modifier l'objectif, la date de fin, le mot ou le mode surprise.
  if (parts.length === 3 && parts[2] === "edit" && method === "POST") {
    if (pool.status !== "open") return fail(409, "Cette cagnotte est clôturée");
    const goalCents = body.goal === undefined ? pool.goal_cents : body.goal === "" ? 0 : parseEuros(body.goal);
    if (!Number.isFinite(goalCents) || goalCents < 0 || goalCents > MAX_GOAL_CENTS) return fail(400, "Objectif invalide");
    let deadline = pool.deadline;
    if (body.deadline) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.deadline))) return fail(400, "Date de fin invalide");
      deadline = localToEpoch(String(body.deadline), "23:59");
      if (!(deadline > now())) return fail(400, "La date de fin doit être dans le futur");
      if (deadline > now() + MAX_DAYS * 86400) return fail(400, "Une cagnotte dure un an au plus");
    }
    const message = body.message === undefined ? pool.message : cleanText(body.message, 400);
    const surprise = body.surprise === undefined ? pool.surprise : body.surprise ? 1 : 0;
    await env.DB.prepare("UPDATE gift_pools SET goal_cents = ?, deadline = ?, message = ?, surprise = ?, updated_at = ? WHERE id = ?")
      .bind(goalCents, deadline, message, surprise, now(), pool.id).run();
    return json({ pools: await poolsForAdmin(env, photographer) });
  }
  return fail(404, "Route inconnue");
}

// Date de fin proposée par défaut (formulaires) : dans 30 jours, à Bruxelles.
export function defaultDeadlineDay(at = now()) {
  return new Date((at + DEFAULT_DAYS * 86400) * 1000).toLocaleDateString("en-CA", { timeZone: BOOKING_TIME_ZONE });
}
