// Galerie de la séance, créée d'office une fois la séance passée : le soir
// même, le photographe trouve la galerie de son client prête (titre, nom,
// e-mail, photos comprises dans le tarif choisi), rattachée à la
// réservation. Il n'a plus qu'à la personnaliser et y déposer les photos.
//
// Réglage du studio (Réservations › Suivi des séances) :
// photographers.auto_session_gallery, désactivé par défaut (à activer). Une galerie déjà
// créée à la main pour ce client depuis la séance est rattachée au lieu
// d'en créer une seconde. Quota de galeries atteint : rien n'est créé, la
// tâche « créer la galerie » du Planning reste.

import { hashPassword, randomBytes, b64url } from "./auth.js";
import { galleryQuotaRefusal } from "./subscription.js";
import { THEMES } from "./presentation.js";
import { languageForClient } from "./mailing.js";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;
// Séance finie depuis une demi-heure ; au-delà de trois jours, plus rien
// d'automatique (séances anciennes, mise en service).
const AFTER_END_SECONDS = 30 * 60;
const LOOKBACK_SECONDS = 3 * 86400;
const BATCH = 40;

function now() {
  return Math.floor(Date.now() / 1000);
}

// « Famille Dupont » + 8 décembre 2026 → « famille-dupont-2026-12-08 ».
export function sessionGallerySlug(clientName, startsAt) {
  const day = new Date(startsAt * 1000).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
  const base = String(clientName || "seance")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40).replace(/-+$/, "") || "seance";
  return `${base}-${day}`;
}

async function freeSlug(env, wanted) {
  for (let i = 0; i < 6; i++) {
    const slug = i === 0 ? wanted : `${wanted.slice(0, 54)}-${b64url(randomBytes(3)).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
    if (!SLUG_RE.test(slug)) continue;
    const taken = await env.DB.prepare("SELECT id FROM galleries WHERE slug = ?").bind(slug).first();
    if (!taken) return slug;
  }
  return "";
}

// Une réservation : galerie rattachée (existante ou nouvelle). Renvoie
// "linked", "created" ou "skipped".
export async function galleryForSession(env, booking) {
  const ts = now();
  const mark = (galleryId) =>
    env.DB.prepare("UPDATE bookings SET gallery_id = ?, gallery_auto_at = ? WHERE id = ? AND gallery_id = ''").bind(galleryId, ts, booking.id).run();

  // Déjà créée à la main pour ce client depuis la séance (et pas rattachée
  // à une autre réservation) : on la rattache.
  const existing = await env.DB.prepare(
    `SELECT g.id FROM galleries g
      WHERE g.photographer_id = ? AND g.kind = 'client' AND g.demo = 0 AND lower(g.client_email) = lower(?)
        AND g.created_at >= ? AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.gallery_id = g.id)
      ORDER BY g.created_at DESC LIMIT 1`
  ).bind(booking.photographer_id, booking.client_email, booking.starts_at - 86400).first();
  if (existing) {
    await mark(existing.id);
    return "linked";
  }

  const owner = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?").bind(booking.photographer_id).first();
  if (!owner || (await galleryQuotaRefusal(env, owner))) {
    // Plus de place : on n'insiste pas (0 = essayé, rien créé).
    await env.DB.prepare("UPDATE bookings SET gallery_auto_at = 0 WHERE id = ?").bind(booking.id).run();
    return "skipped";
  }
  const slug = await freeSlug(env, sessionGallerySlug(booking.client_name, booking.starts_at));
  if (!slug) return "skipped";
  // Mot de passe provisoire : « Envoyer au client » en crée un nouveau.
  const { hash, salt } = await hashPassword(b64url(randomBytes(12)));
  const language = booking.lang || (await languageForClient(env, booking.photographer_id, booking.client_email, "fr"));
  const id = `gal_${b64url(randomBytes(9))}`;
  const title = `${booking.offer_title} — ${booking.client_name}`.slice(0, 120);
  await env.DB.prepare(
    `INSERT INTO galleries
       (id, photographer_id, slug, title, client_name, client_email, password_hash, password_salt, watermark_text, expires_at,
        included_photos, extra_photo_price_cents, layout, theme, language, demo, demo_password, session_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', NULL, ?, 0, ?, ?, ?, 0, NULL, '', ?)`
  ).bind(
    id, booking.photographer_id, slug, title, String(booking.client_name || "").slice(0, 120), booking.client_email,
    hash, salt, booking.photos ?? null, owner.default_layout || "grille",
    THEMES.includes(owner.default_theme) ? owner.default_theme : "",
    ["fr", "en", "nl"].includes(language) ? language : "fr", ts
  ).run();
  await mark(id);
  return "created";
}

export async function runSessionGalleries(env) {
  const ts = now();
  const { results } = await env.DB.prepare(
    `SELECT b.* FROM bookings b JOIN photographers p ON p.id = b.photographer_id
      WHERE b.status = 'confirmed' AND b.gallery_id = '' AND b.gallery_auto_at IS NULL AND p.auto_session_gallery = 1
        AND b.starts_at + b.duration_min * 60 <= ? AND b.starts_at > ?
      ORDER BY b.starts_at ASC LIMIT ${BATCH}`
  ).bind(ts - AFTER_END_SECONDS, ts - LOOKBACK_SECONDS).all();
  let created = 0;
  for (const booking of results || []) {
    try {
      if ((await galleryForSession(env, booking)) === "created") created++;
    } catch (err) {
      console.error("Galerie de séance : échec pour", booking.id, err && err.stack ? err.stack : err);
    }
  }
  return { checked: (results || []).length, created };
}
