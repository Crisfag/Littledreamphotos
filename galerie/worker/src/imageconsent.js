// Droit à l'image : l'autorisation, donnée par le client, que le studio
// utilise des photos de sa séance pour présenter son travail (réseaux
// sociaux, site et portfolio, supports imprimés, concours, publicité
// payante, presse).
//
// Trois portes, une seule règle :
//  - cases à cocher en signant le contrat (contrat.html) ;
//  - carte « Partager vos photos ? » dans la galerie, modifiable jusqu'au bout ;
//  - accord noté par le studio (papier, e-mail), ou retrait à la demande.
//
// Ce que la loi demande (RGPD art. 6, 7 ; Belgique : CDE art. XI.174 ;
// France : C. civ. art. 9, et art. 372-1 pour les enfants) : un accord
// libre (jamais une condition de la séance, aucune case précochée),
// spécifique (usage par usage), éclairé (le texte dit quoi, où, comment
// retirer), aussi facile à retirer qu'à donner, et dont on garde la preuve.
// D'où : une ligne par décision, avec le texte exact montré au client ; la
// plus récente fait foi.

import { json, fail } from "./http.js";
import { randomBytes, b64url } from "./auth.js";
import { cleanLine, cleanText } from "./portfolio.js";
import { pick } from "./i18n.js";

export const CONSENT_SCOPES = ["social", "website", "print", "contest", "ads", "press"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId() {
  return `icn_${b64url(randomBytes(9))}`;
}

// ["social", "nimporte", "website"] → ["social", "website"] (ordre fixe).
export function readScopes(value) {
  const list = Array.isArray(value) ? value.map(String) : String(value || "").split(",");
  return CONSENT_SCOPES.filter((s) => list.includes(s));
}

export function scopeLabel(scope, lang = "fr") {
  return {
    social: pick(lang, "réseaux sociaux du studio", "the studio's social media", "sociale media van de studio"),
    website: pick(lang, "site web et portfolio", "website and portfolio", "website en portfolio"),
    print: pick(lang, "supports imprimés (salons, expositions, cartes)", "printed materials (fairs, exhibitions, cards)", "drukwerk (beurzen, tentoonstellingen, kaartjes)"),
    contest: pick(lang, "concours et publications photo", "photo contests and publications", "fotowedstrijden en publicaties"),
    ads: pick(lang, "publicités payantes (annonces sponsorisées)", "paid advertising (sponsored ads)", "betaalde advertenties (gesponsorde berichten)"),
    press: pick(lang, "presse et médias (articles, interviews)", "press and media (articles, interviews)", "pers en media (artikels, interviews)"),
  }[scope] || scope;
}

// Le texte exact proposé au client, gardé avec sa décision comme preuve.
export function consentStatement(lang, studioName, scopes, minors) {
  const studio = studioName || pick(lang, "le studio", "the studio", "de studio");
  if (!scopes.length) {
    return pick(lang,
      `Je n'autorise pas ${studio} à publier des photos de ma séance.`,
      `I do not allow ${studio} to publish photos from my session.`,
      `Ik geef ${studio} geen toestemming om foto's van mijn shoot te publiceren.`);
  }
  const uses = scopes.map((s) => scopeLabel(s, lang)).join(", ");
  return pick(lang,
    `J'autorise ${studio} à utiliser des photos de ma séance pour présenter son travail : ${uses}. Sans mon nom ni le lieu. Cet accord est facultatif, gratuit, et je peux le retirer à tout moment ; les photos sont alors retirées de ses publications.`,
    `I allow ${studio} to use photos from my session to showcase their work: ${uses}. Without my name or the location. This consent is optional, free of charge, and I can withdraw it at any time; the photos are then removed from their publications.`,
    `Ik geef ${studio} toestemming om foto's van mijn shoot te gebruiken om zijn werk te tonen: ${uses}. Zonder mijn naam of de plaats. Deze toestemming is vrijblijvend, gratis, en ik kan ze op elk moment intrekken; de foto's worden dan uit de publicaties gehaald.`) +
    (minors ? " " + pick(lang,
      "S'il y a des enfants sur les photos, je donne cet accord en tant que parent, avec l'accord de l'autre parent.",
      "If there are children in the photos, I give this consent as a parent, with the other parent's agreement.",
      "Als er kinderen op de foto's staan, geef ik deze toestemming als ouder, met het akkoord van de andere ouder.") : "");
}

// Une décision lue depuis la base, pour l'espace photographe et la galerie.
export function consentOut(row, lang = "fr") {
  if (!row) return null;
  const scopes = readScopes(row.scopes);
  return {
    id: row.id,
    scopes,
    labels: scopes.map((s) => scopeLabel(s, lang)),
    granted: scopes.length > 0,
    minors: Boolean(row.minors),
    source: row.source,
    contractId: row.contract_id || "",
    galleryId: row.gallery_id || "",
    statement: row.statement || "",
    note: row.note || "",
    createdAt: row.created_at,
  };
}

/**
 * Enregistre une décision (accord, refus ou retrait). `scopes` vide = pas
 * d'autorisation. Un accord pour un usage exige la mention « enfants » :
 * c'est à l'appelant de l'avoir vérifiée (requireMinors).
 */
export async function recordImageConsent(env, d) {
  const scopes = readScopes(d.scopes);
  const email = String(d.clientEmail || "").trim().toLowerCase();
  const row = {
    id: newId(),
    photographer_id: d.photographerId,
    client_email: EMAIL_RE.test(email) ? email : "",
    client_name: cleanLine(d.clientName, 120),
    gallery_id: d.galleryId || "",
    contract_id: d.contractId || "",
    source: ["contract", "gallery", "studio"].includes(d.source) ? d.source : "studio",
    scopes: scopes.join(","),
    minors: scopes.length && d.minors ? 1 : 0,
    statement: cleanText(d.statement || consentStatement(d.lang || "fr", d.studioName, scopes, d.minors), 2000),
    note: cleanText(d.note, 500),
    lang: ["fr", "en", "nl"].includes(d.lang) ? d.lang : "fr",
    ip_hash: d.ipHash || "",
    created_at: now(),
  };
  await env.DB.prepare(
    `INSERT INTO image_consents (id, photographer_id, client_email, client_name, gallery_id, contract_id, source, scopes, minors, statement, note, lang, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(row.id, row.photographer_id, row.client_email, row.client_name, row.gallery_id, row.contract_id, row.source, row.scopes,
    row.minors, row.statement, row.note, row.lang, row.ip_hash, row.created_at).run();
  return row;
}

// Lit et vérifie le choix envoyé par le client (contrat ou galerie).
export function readClientChoice(body, lang) {
  const scopes = readScopes(body && body.scopes);
  if (scopes.length && body.minors !== true) {
    return { error: pick(lang,
      "Cochez la mention sur les enfants pour donner votre accord (ou ne cochez aucun usage).",
      "Tick the line about children to give your consent (or tick no use at all).",
      "Vink de regel over kinderen aan om je toestemming te geven (of vink geen enkel gebruik aan).") };
  }
  return { scopes, minors: scopes.length > 0 };
}

// Décision en vigueur pour un client (par e-mail), sinon pour une galerie
// sans e-mail.
export async function currentConsent(env, photographerId, { email = "", galleryId = "" } = {}) {
  const mail = String(email || "").trim().toLowerCase();
  if (EMAIL_RE.test(mail)) {
    return env.DB.prepare("SELECT * FROM image_consents WHERE photographer_id = ? AND client_email = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
      .bind(photographerId, mail).first();
  }
  if (!galleryId) return null;
  return env.DB.prepare("SELECT * FROM image_consents WHERE photographer_id = ? AND gallery_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .bind(photographerId, galleryId).first();
}

export async function consentHistory(env, photographerId, email) {
  const mail = String(email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(mail)) return [];
  const { results } = await env.DB.prepare(
    "SELECT * FROM image_consents WHERE photographer_id = ? AND client_email = ? ORDER BY created_at DESC, rowid DESC LIMIT 30"
  ).bind(photographerId, mail).all();
  return results || [];
}

// Décision en vigueur de chaque client du studio : e-mail → ligne.
export async function consentsByEmail(env, photographerId) {
  const { results } = await env.DB.prepare(
    `SELECT c.* FROM image_consents c
      WHERE c.photographer_id = ? AND c.client_email != ''
        AND c.created_at = (SELECT MAX(x.created_at) FROM image_consents x WHERE x.photographer_id = c.photographer_id AND x.client_email = c.client_email)
      ORDER BY c.created_at DESC, c.rowid DESC`
  ).bind(photographerId).all();
  const map = new Map();
  for (const row of results || []) if (!map.has(row.client_email)) map.set(row.client_email, row);
  return map;
}

/* ---------- Espace photographe ---------- */

// POST /api/admin/clients/image-consent { email, name, scopes, minors, note }
// Accord noté par le studio (papier, e-mail), ou retrait (scopes vide).
export async function recordStudioConsent(env, photographer, body) {
  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return fail(400, "Adresse e-mail du client invalide");
  const scopes = readScopes(body.scopes);
  const note = cleanText(body.note, 500);
  if (scopes.length && !note) return fail(400, "Précisez d'où vient l'accord (ex. formulaire papier signé le 12 mars)");
  const row = await recordImageConsent(env, {
    photographerId: photographer.id, clientEmail: email, clientName: body.name, source: "studio",
    scopes, minors: body.minors === true, note, studioName: photographer.studio_name,
    statement: scopes.length ? "" : "Retrait de l'autorisation de diffusion, noté par le studio.",
  });
  return json({ ok: true, consent: consentOut(row) });
}
