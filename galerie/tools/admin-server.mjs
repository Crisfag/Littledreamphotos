#!/usr/bin/env node
// Interface d'administration — équivalent web de prepare.mjs / detect.mjs.
//
//   node admin-server.mjs
//   → http://127.0.0.1:4000
//
// Tourne sur un vrai processus Node (traitement des photos avec sharp, que
// Cloudflare Workers ne sait pas exécuter). En local, elle n'écoute que sur
// la boucle 127.0.0.1 — seule votre machine peut la joindre. Hébergée,
// plusieurs photographes peuvent l'utiliser : chacun se connecte avec son
// propre compte, dans le navigateur ; le jeton de session voyage dans un
// cookie httpOnly que le JavaScript de la page ne voit jamais, et chaque
// requête n'agit qu'au nom du compte qui l'a envoyée.
//
// Réutilise exactement le code de prepare.mjs (lib/pipeline.mjs, lib/client.mjs)
// : une galerie créée depuis le navigateur ou depuis la ligne de commande
// produit des tuiles identiques.

import zlib from "node:zlib";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { dirname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { processPhoto, DEFAULTS } from "./lib/pipeline.mjs";
import { takenAtFromExif } from "./lib/exif.mjs";
import { headerMap, readPressMeta } from "./lib/pressmeta.mjs";
import { matchDeliveredFile } from "./lib/hdmatch.mjs";
import { renderTicketSheet } from "./lib/standtickets.mjs";
import { COUPON_LANGS, renderCoupon, renderPacketSheet, composeA4, formatDeadline, COUPON_MM, LAB_MM } from "./lib/coupons.mjs";
import { PdfImageWriter, A4_LANDSCAPE_PT } from "./lib/pdf.mjs";
import { ZipWriter } from "./lib/zip.mjs";
import { PREVIEW_COLS, PREVIEW_ROWS } from "./lib/tiles.mjs";
import { WorkerClient } from "./lib/client.mjs";
import { createDemoGallery, demoPhotoFiles } from "./lib/demo.mjs";
import { identify, isMatch, MATCH_MIN_SNR, MATCH_MIN_BITS } from "./lib/forensic.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(ROOT, "admin");
// 127.0.0.1 par défaut : c'est ce qui rend l'usage local sûr sans rien
// configurer. Une fois hébergée derrière un vrai reverse proxy (Fly.io,
// Railway…), GALERIE_ADMIN_HOST=0.0.0.0 rend le service joignable — la
// protection vient alors des comptes/sessions, plus de la boucle locale.
const HOST = process.env.GALERIE_ADMIN_HOST || "127.0.0.1";
// PORT : beaucoup d'hébergeurs (Render, Railway…) imposent leur propre port
// via cette variable plutôt que de laisser le service choisir.
const PORT = Number(process.env.GALERIE_ADMIN_PORT || process.env.PORT || 4000);
const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;
// Photos définitives à livrer : pleine définition, donc plus lourdes.
const MAX_DELIVERY_BYTES = 80 * 1024 * 1024;

// CRC-32 d'un fichier livré, exigé par le ZIP que le Worker fabrique au fil
// de l'eau sans relire les fichiers (voir worker/src/delivery.js).
let crcTable = null;
function crc32(buffer) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buffer) >>> 0;
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const MAX_MUSIC_BYTES = 15 * 1024 * 1024;
// Photos du portfolio : réduites ici avant l'envoi (vitrine, pas originaux).
const MAX_PORTFOLIO_UPLOAD_BYTES = 40 * 1024 * 1024;
const PORTFOLIO_MAX_SIDE = 2000;
// Images d'illustration des formules de réservation : plus petites encore.
const OFFER_IMAGE_MAX_SIDE = 1600;
const SESSION_COOKIE = "galerie_session";
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // aligné sur la durée du jeton côté Worker

// Le navigateur peut envoyer plusieurs photos en parallèle (voir
// UPLOAD_CONCURRENCY dans admin.js), mais le traitement d'une photo (sharp)
// est gourmand en mémoire. Sur un petit conteneur hébergé, en traiter
// plusieurs à la fois peut faire planter le processus (constaté : échecs
// 502 sous Render, offre gratuite). On sérialise donc le traitement lui-même
// ici, indépendamment du nombre de requêtes reçues en même temps — 1 par
// défaut, à monter avec GALERIE_PROCESS_CONCURRENCY si l'hébergement le permet.
const PROCESS_CONCURRENCY = Math.max(1, Number(process.env.GALERIE_PROCESS_CONCURRENCY) || 1);
let activeProcessing = 0;
const processingQueue = [];

function withProcessingSlot(fn) {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeProcessing++;
      fn().then(resolve, reject).finally(() => {
        activeProcessing--;
        const next = processingQueue.shift();
        if (next) next();
      });
    };
    if (activeProcessing < PROCESS_CONCURRENCY) run();
    else processingQueue.push(run);
  });
}

// Envois de photos : le fichier reçu est copié plusieurs fois en mémoire
// (lecture, formulaire, traitement, fichier d'impression). Lire trois envois
// à la fois en attendant leur tour suffisait à dépasser les 512 Mo d'une
// petite instance (constaté : arrêts « out of memory » sous Render, offre
// Starter). Un envoi n'est donc lu qu'à son tour : les suivants attendent,
// non lus, que le précédent soit traité et envoyé au Worker.
let activeUploads = 0;
const uploadQueue = [];
function acquireUploadSlot() {
  return new Promise((resolve) => {
    const release = () => {
      activeUploads--;
      const next = uploadQueue.shift();
      if (next) next();
    };
    const run = () => {
      activeUploads++;
      resolve(release);
    };
    if (activeUploads < PROCESS_CONCURRENCY) run();
    else uploadQueue.push(run);
  });
}

const config = {
  api: process.env.GALERIE_API || "",
  forensicKey: process.env.GALERIE_FORENSIC_KEY || "",
  brand: process.env.GALERIE_BRAND || "",
  // URL publique de web/galerie.html, pour reconstituer le lien complet à
  // donner au client. Sans elle, l'interface affiche seulement « ?g=slug ».
  site: (process.env.GALERIE_SITE || "").replace(/\/$/, ""),
  // Domaine des sous-domaines de studio (julie.<domaine>) — doit valoir la
  // même chose que STUDIO_DOMAIN côté Worker.
  studioDomain: (process.env.GALERIE_STUDIO_DOMAIN || "holypixx.com").trim(),
};

const ENV_NAMES = { api: "GALERIE_API", forensicKey: "GALERIE_FORENSIC_KEY" };
const missing = Object.keys(ENV_NAMES).filter((k) => !config[k]);
if (missing.length) {
  console.error(`Configuration manquante : ${missing.map((k) => ENV_NAMES[k]).join(", ")}`);
  console.error(
    "\nCes variables d'environnement sont requises (voir README.md « Installation ») :\n" +
    "  export GALERIE_API=https://galerie-protegee.votre-sous-domaine.workers.dev\n" +
    "  export GALERIE_FORENSIC_KEY=…\n" +
    "\nChaque photographe se connecte ensuite depuis le navigateur avec son\n" +
    "propre compte (créé une fois avec « node signup.mjs »).\n"
  );
  process.exit(1);
}

/* ---------- Utilitaires ---------- */

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}

function slugify(text) {
  return text
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // retire les accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 55);
}

// Lisible au téléphone : pas de 0/O/1/l/I, groupé par quatre.
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function generatePassword() {
  const bytes = randomBytes(16);
  let out = "";
  for (let i = 0; i < 16; i++) {
    out += PASSWORD_ALPHABET[bytes[i] % PASSWORD_ALPHABET.length];
    if (i % 4 === 3 && i !== 15) out += "-";
  }
  return out;
}

// Slug demandé, ou dérivé du titre ; en cas de collision, on suffixe -2, -3…
async function uniqueSlug(client, requested, title) {
  const base = slugify(requested || title || "galerie") || "galerie";
  const padded = base.length < 2 ? `${base}xx` : base;
  const { galleries } = await client.listGalleries();
  const taken = new Set(galleries.map((g) => g.slug));
  if (!taken.has(padded)) return padded;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${padded}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error("Impossible de générer un identifiant unique");
}

function nodeRequestToWebRequest(req, body) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  return new Request(`http://${HOST}${req.url}`, { method: req.method, headers, body });
}

async function readBody(req, limit = MAX_UPLOAD_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("Fichier trop volumineux"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const STATIC_TYPES = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", svg: "image/svg+xml",
  // Installation sur l'écran d'accueil : manifeste et icônes.
  png: "image/png", webmanifest: "application/manifest+json",
};

async function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "/index.html" : pathname;
  const full = normalize(join(PUBLIC_DIR, rel));
  // Comparaison de préfixe avec limite de séparateur : "/admin" ne doit pas
  // matcher un répertoire voisin comme "/admin-secrets". Ceinture et
  // bretelles — decodeURIComponent(pathname) ne peut de toute façon pas
  // produire de « .. » ici, la normalisation de l'URL les a déjà retirés.
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + sep)) {
    return json(res, 403, { error: "Interdit" });
  }
  try {
    const info = await stat(full);
    if (!info.isFile()) throw new Error("not a file");
    // Le navigateur revalide à chaque ouverture (304 si rien n'a changé) :
    // après une mise à jour, l'admin affiche aussitôt la nouvelle version.
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const headers = { "content-type": STATIC_TYPES[full.split(".").pop()] || "application/octet-stream", "cache-control": "no-cache", etag };
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    res.writeHead(200, headers);
    res.end(await readFile(full));
  } catch {
    json(res, 404, { error: "Introuvable" });
  }
}

/* ---------- Sessions ---------- */
// Le jeton renvoyé par le Worker EST la session : signé par le Worker,
// vérifié par le Worker à chaque appel. Ce serveur n'a besoin d'aucun état
// à lui — juste de le transporter dans un cookie que le JavaScript de la
// page ne peut pas lire (HttpOnly), pour qu'une faille XSS dans l'interface
// ne suffise pas à voler la session.

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key) out[key] = decodeURIComponent(part.slice(eq + 1).trim());
  }
  return out;
}

function isSecureRequest(req) {
  return req.headers["x-forwarded-proto"] === "https" || process.env.GALERIE_ADMIN_FORCE_SECURE_COOKIES === "1";
}

function setSessionCookie(req, res, token, maxAgeSeconds) {
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(req)) attrs.push("Secure");
  res.setHeader("set-cookie", attrs.join("; "));
}

function clearSessionCookie(req, res) {
  const attrs = [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isSecureRequest(req)) attrs.push("Secure");
  res.setHeader("set-cookie", attrs.join("; "));
}

// Renvoie un WorkerClient authentifié au nom du visiteur, ou répond 401 et
// renvoie null. Toutes les routes protégées démarrent par cet appel.
async function requireSession(req, res) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) {
    json(res, 401, { error: "Non connecté" });
    return null;
  }
  return new WorkerClient({ api: config.api, token });
}

/* ---------- Traduction des erreurs du Worker ---------- */

function relayError(res, err, fallback) {
  const status = err && err.status && err.status >= 400 && err.status < 600 ? err.status : 502;
  let message = fallback;
  try {
    const parsed = JSON.parse(err.detail || "{}");
    if (parsed.error) message = parsed.error;
  } catch {
    /* le Worker ne répond pas toujours en JSON (ex. délai réseau) */
  }
  json(res, status, { error: message });
}

/* ---------- Authentification ---------- */

async function handleAuth(req, res, parts) {
  if (parts.length === 2 && parts[1] === "login" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    const email = String(body.email || "").trim();
    const password = String(body.password || "");
    if (!email || !password) return json(res, 400, { error: "E-mail et mot de passe requis" });

    let loginRes;
    try {
      loginRes = await fetch(`${config.api}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
    const data = await loginRes.json().catch(() => ({}));
    if (!loginRes.ok) return json(res, loginRes.status, { error: data.error || "Connexion refusée" });

    setSessionCookie(req, res, data.token, Math.min(data.expiresIn || SESSION_MAX_AGE, SESSION_MAX_AGE));
    return json(res, 200, { photographer: data.photographer });
  }

  if (parts.length === 2 && parts[1] === "signup" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    const email = String(body.email || "").trim();
    const password = String(body.password || "");
    const studioName = String(body.studioName || "").trim();
    const firstName = String(body.firstName || "").trim();
    const lastName = String(body.lastName || "").trim();
    if (!email || !password) return json(res, 400, { error: "E-mail et mot de passe requis" });
    // Consentement explicite aux conditions et à la politique de
    // confidentialité, horodaté par le Worker (voir worker/src/privacy.js).
    if (body.acceptTerms !== true) return json(res, 400, { error: "Merci d'accepter les conditions d'utilisation et la politique de confidentialité" });

    let signupRes;
    try {
      signupRes = await fetch(`${config.api}/api/auth/signup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, studioName, firstName, lastName, acceptTerms: true, referralCode: String(body.referralCode || "").slice(0, 20),
          language: ["en", "nl"].includes(body.language) ? body.language : "fr",
          // Page du site et source d'arrivée (parcours d'inscription), relues par le Worker.
          signupPage: String(body.signupPage || "").slice(0, 40), signupSource: String(body.signupSource || "").slice(0, 40) }),
      });
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
    const data = await signupRes.json().catch(() => ({}));
    if (!signupRes.ok) return json(res, signupRes.status, { error: data.error || "Inscription refusée" });

    // Connexion automatique : pas de raison de faire retaper les mêmes
    // identifiants juste après les avoir choisis.
    setSessionCookie(req, res, data.token, Math.min(data.expiresIn || SESSION_MAX_AGE, SESSION_MAX_AGE));
    // Galerie de démonstration : créée tout de suite (le tableau de bord
    // l'ouvre), ses photos arrivent ensuite en arrière-plan.
    const demo = await startDemo(new WorkerClient({ api: config.api, token: data.token }), data.photographer);
    return json(res, 201, { photographer: data.photographer, demoSlug: demo ? demo.slug : "" });
  }

  if (parts.length === 2 && parts[1] === "forgot-password" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    const email = String(body.email || "").trim();

    let forgotRes;
    try {
      forgotRes = await fetch(`${config.api}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
    const data = await forgotRes.json().catch(() => ({}));
    return json(res, forgotRes.status, data);
  }

  if (parts.length === 2 && parts[1] === "reset-password" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    const token = String(body.token || "");
    const password = String(body.password || "");
    if (!token || !password) return json(res, 400, { error: "Lien et mot de passe requis" });

    let resetRes;
    try {
      resetRes = await fetch(`${config.api}/api/auth/reset-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
    const data = await resetRes.json().catch(() => ({}));
    if (!resetRes.ok) return json(res, resetRes.status, { error: data.error || "Réinitialisation refusée" });

    setSessionCookie(req, res, data.token, Math.min(data.expiresIn || SESSION_MAX_AGE, SESSION_MAX_AGE));
    return json(res, 200, { photographer: data.photographer });
  }

  // POST /local/auth/confirm-email — confirme un changement d'adresse e-mail
  // demandé depuis l'écran Paramètres. Public comme reset-password : le lien
  // envoyé par e-mail en tient lieu, aucune session requise (peut être ouvert
  // depuis un autre appareil que celui où le changement a été demandé).
  if (parts.length === 2 && parts[1] === "confirm-email" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    const token = String(body.token || "");
    if (!token) return json(res, 400, { error: "Lien invalide ou expiré" });

    let confirmRes;
    try {
      confirmRes = await fetch(`${config.api}/api/auth/confirm-email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
    const data = await confirmRes.json().catch(() => ({}));
    if (!confirmRes.ok) return json(res, confirmRes.status, { error: data.error || "Confirmation refusée" });
    return json(res, 200, data);
  }

  if (parts.length === 2 && parts[1] === "logout" && req.method === "POST") {
    clearSessionCookie(req, res);
    return json(res, 200, { ok: true });
  }

  if (parts.length === 2 && parts[1] === "me" && req.method === "GET") {
    const client = await requireSession(req, res);
    if (!client) return;
    try {
      const { photographer } = await client.me();
      return json(res, 200, { photographer });
    } catch (err) {
      clearSessionCookie(req, res);
      return relayError(res, err, "Session invalide");
    }
  }

  return json(res, 404, { error: "Route inconnue" });
}

/* ---------- Routes protégées ---------- */

async function handleApi(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // local, galleries, …

  if (parts.length === 1 && parts[0] === "config" && req.method === "GET") {
    return json(res, 200, {
      site: config.site, api: config.api, studioDomain: config.studioDomain,
      previewCols: PREVIEW_COLS, previewRows: PREVIEW_ROWS,
    });
  }

  if (parts[0] === "auth") return handleAuth(req, res, parts);

  // GET /local/referral/<code> — le studio qui parraine, pour l'écran
  // d'inscription (public : on n'a pas encore de compte).
  if (parts.length === 2 && parts[0] === "referral" && req.method === "GET") {
    try {
      const r = await fetch(`${config.api}/api/public/referral/${encodeURIComponent(parts[1])}`);
      return json(res, r.status, await r.json().catch(() => ({})));
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }

  // POST /local/funnel — écran d'inscription ouvert (parcours d'inscription,
  // public : on n'a pas encore de compte). Compteur anonyme côté Worker ;
  // le navigateur est transmis pour que les robots y soient écartés.
  if (parts.length === 1 && parts[0] === "funnel" && req.method === "POST") {
    try {
      const body = (await readBody(req, 2000)).toString();
      await fetch(`${config.api}/api/public/funnel`, {
        method: "POST",
        headers: { "content-type": "text/plain", "user-agent": String(req.headers["user-agent"] || "") },
        body,
      });
    } catch { /* mesure perdue, sans conséquence */ }
    return json(res, 200, { ok: true });
  }

  // Tout ce qui suit agit au nom d'un compte : session obligatoire.
  const client = await requireSession(req, res);
  if (!client) return;

  // Boutique de tirages : /local/shop… et /local/print-orders… relayés tels
  // quels vers /api/admin/… (le Worker valide, cloisonne et répond).
  if ((parts[0] === "shop" || parts[0] === "print-orders") && ["GET", "POST", "PUT", "DELETE"].includes(req.method)) {
    let body;
    if (req.method === "POST" || req.method === "PUT") {
      body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    }
    try {
      const result = await client.shopRequest(req.method, parts.map((p) => encodeURIComponent(decodeURIComponent(p))).join("/"), body);
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "La boutique n'a pas pu traiter la demande");
    }
  }

  // POST /local/galleries/:slug/shop — ouvre ou ferme la boutique d'une galerie.
  if (parts[0] === "galleries" && parts.length === 3 && parts[2] === "shop" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setGalleryShop(decodeURIComponent(parts[1]), body.enabled === true);
      return json(res, 200, { ok: true, enabled: body.enabled === true });
    } catch (err) {
      return relayError(res, err, "Impossible de modifier la boutique de cette galerie");
    }
  }

  // GET /local/tiles/:photoId/:level/:col/:row — relais vers le Worker.
  if (parts[0] === "tiles" && parts.length === 5 && req.method === "GET") {
    try {
      const upstream = await client.getTileResponse(parts[1], Number(parts[2]), Number(parts[3]), Number(parts[4]));
      if (!upstream.ok) return json(res, upstream.status, { error: "Tuile introuvable" });
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "private, max-age=300" });
      return res.end(buffer);
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }

  // GET /local/invoices/:id — relais vers le Worker, PDF de la facture.
  if (parts[0] === "invoices" && parts.length === 2 && req.method === "GET") {
    try {
      const upstream = await client.getInvoiceResponse(parts[1]);
      if (!upstream.ok) return json(res, upstream.status, { error: "Facture introuvable" });
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": upstream.headers.get("content-disposition") || "attachment",
      });
      return res.end(buffer);
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }

  // POST /local/detect — identifie l'origine d'une photo suspecte (retrouvée
  // ailleurs sur internet) en comparant son empreinte invisible à celles de
  // VOS galeries. Même moteur que detect.mjs, accessible depuis le tableau de
  // bord — sans savoir à l'avance de quelle galerie elle pourrait venir.
  if (parts.length === 1 && parts[0] === "detect" && req.method === "POST") {
    if (!config.forensicKey) return json(res, 503, { error: "Clé forensique non configurée sur ce serveur" });

    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) return json(res, 413, { error: "Fichier trop volumineux" });

    let form;
    try {
      const body = await readBody(req);
      form = await nodeRequestToWebRequest(req, body).formData();
    } catch (err) {
      return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
    }
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });

    try {
      const { prints } = await client.forensicPrints();
      if (!prints.length) return json(res, 200, { status: "no-prints" });

      const byId = new Map(prints.map((p) => [Number(p.forensic_id), p]));
      const candidates = [...byId.keys()];
      const input = Buffer.from(await file.arrayBuffer());

      // Une capture d'écran est presque toujours redimensionnée : on essaie
      // la taille reçue telle quelle, et la largeur de livraison standard
      // (1600 px) — les deux cas couverts par detect.mjs en ligne de commande.
      const best = await withProcessingSlot(async () => {
        let found = null;
        for (const width of [0, 1600]) {
          const pipeline = sharp(input).removeAlpha().toColourspace("srgb");
          const { data, info } = await (width ? pipeline.resize({ width }) : pipeline)
            .raw()
            .toBuffer({ resolveWithObject: true });
          const result = identify(
            { data, width: info.width, height: info.height, channels: info.channels },
            config.forensicKey,
            candidates
          );
          if (result && (!found || result.snr > found.snr)) found = result;
        }
        return found;
      });

      if (!best) return json(res, 200, { status: "too-small" });

      if (isMatch(best)) {
        const origin = byId.get(best.id);
        return json(res, 200, {
          status: "match",
          gallery: { slug: origin.slug, title: origin.title, clientName: origin.client_name || "" },
          photo: { id: origin.photo_id, position: origin.position },
          snr: best.snr,
          matchingBits: best.matchingBits,
        });
      }

      return json(res, 200, {
        status: "no-match",
        snr: best.snr,
        matchingBits: best.matchingBits,
        thresholds: { snr: MATCH_MIN_SNR, bits: MATCH_MIN_BITS },
      });
    } catch (err) {
      console.error("Échec de la détection :", err);
      return relayError(res, err, "Échec de l'analyse de l'image");
    }
  }

  // POST /local/stripe/connect — crée (au besoin) le compte Stripe Connect du
  // photographe et renvoie un lien d'onboarding hébergé par Stripe. Les URL
  // de retour pointent vers ce même tableau de bord, jamais ailleurs.
  if (parts.length === 2 && parts[0] === "stripe" && parts[1] === "connect" && req.method === "POST") {
    const base = `${isSecureRequest(req) ? "https" : "http"}://${req.headers.host}`;
    try {
      const body = JSON.parse((await readBody(req, 2000)).toString("utf8") || "{}");
      const country = /^[A-Z]{2}$/.test(String(body.country || "")) ? body.country : "";
      const result = await client.connectStripe(`${base}/#/facturation?stripe=retour`, `${base}/#/facturation?stripe=repriser`, country);
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de démarrer la connexion à Stripe");
    }
  }

  // /local/portfolio… — mini-site portfolio (voir worker/src/portfolio.js).
  // POST /local/school/groups/:id/photos (multipart, une photo par requête)
  // — photo d'un groupe scolaire : même traitement qu'une galerie (tuiles,
  // filigrane, empreinte) dans la galerie protégée du groupe, plus l'heure de
  // prise de vue (EXIF) qui sert à regrouper les photos par enfant. Le
  // fichier d'impression est toujours gardé (commandes des familles).
  if (parts[0] === "school" && parts[1] === "groups" && parts[3] === "photos" && parts.length === 4 && req.method === "POST") {
    const groupId = decodeURIComponent(parts[2]);
    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) return json(res, 413, { error: "Fichier trop volumineux" });
    const release = await acquireUploadSlot();
    try {
    let form;
    try {
      form = await nodeRequestToWebRequest(req, await readBody(req)).formData();
    } catch (err) {
      return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
    }
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
    try {
      const { slug } = await client.request("POST", `/api/admin/school/groups/${encodeURIComponent(groupId)}/gallery`, {});
      const galleryInfo = await client.getGallery(slug);
      const input = Buffer.from(await file.arrayBuffer());
      const meta = await sharp(input).metadata();
      const takenAt = takenAtFromExif(meta.exif);
      const watermarkText = galleryInfo.gallery.watermark_text || (await brandFor(client));
      const position = formPosition(form, galleryInfo.photos.length);
      const proofMax = await proofMaxFor(client);
      const { photo } = await withProcessingSlot(async () => {
        const result = await processPhoto(input, { galleryId: galleryInfo.gallery.id, forensicKey: config.forensicKey, watermarkText, position, lang: galleryLang(galleryInfo), maxWidth: proofMax });
        await client.addPhoto(slug, { ...result.photo, takenAt, sourceName: String(file.name || "").slice(0, 200) });
        for (const tile of result.tiles) await client.putTile(result.photo.id, tile.level, tile.col, tile.row, tile.buffer);
        return result;
      });
      const printMaster = await withProcessingSlot(() => makePrintMaster(input));
      await client.putOriginal(photo.id, printMaster);
      return json(res, 201, { photo: { ...photo, takenAt }, name: file.name || "" });
    } catch (err) {
      console.error(`Échec du traitement de ${file.name || "?"} (groupe scolaire) :`, err);
      return relayError(res, err, `Échec du traitement de ${file.name || "cette photo"}`);
    }
    } finally {
      release();
    }
  }

  // GET /local/school/years/:id/coupons?format=pdf|lab[&group=…] — fiches
  // parents, prêtes à imprimer : PDF A4 (4 par feuille, groupe par groupe,
  // feuille-paquet en tête de chaque groupe) ou ZIP d'images 10×15 pour le
  // labo. Écrit au fil de l'eau : une grande école ne tient pas en mémoire.
  if (parts[0] === "school" && parts[1] === "years" && parts[3] === "coupons" && parts.length === 4 && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const format = url.searchParams.get("format") === "lab" ? "lab" : "pdf";
    const groupId = url.searchParams.get("group") || "";
    const lang = COUPON_LANGS.includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "fr";
    let data;
    try {
      data = await client.request("POST", `/api/admin/school/years/${encodeURIComponent(decodeURIComponent(parts[2]))}/coupons`, groupId ? { groupId } : {});
    } catch (err) {
      return relayError(res, err, "Les fiches n'ont pas pu être préparées");
    }
    const groups = data.groups.filter((g) => g.children.length);
    if (!groups.length) return json(res, 400, { error: "Aucun enfant à qui remettre une fiche : importez et regroupez d'abord les photos." });
    const deadline = formatDeadline(data.year.orderDeadline, lang);
    const base = { school: data.school, kind: data.kind, deadline, studioName: data.studioName, familyUrl: data.familyUrl, lang };
    const portraitOf = async (child) => (child.portraitPhotoId ? client.getOriginal(child.portraitPhotoId).catch(() => null) : null);
    const safe = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "groupe";
    const stem = `fiches-${safe(data.school.name)}-${data.year.label}${groupId && groups[0] ? "-" + safe(groups[0].name) : ""}`;
    try {
      if (format === "lab") {
        res.writeHead(200, { "content-type": "application/zip", "content-disposition": `attachment; filename="${stem}-10x15.zip"`, "cache-control": "no-store" });
        const zip = new ZipWriter((chunk) => res.write(chunk));
        for (const [gi, group] of groups.entries()) {
          for (const child of group.children) {
            const jpeg = await withProcessingSlot(async () => renderCoupon({
              ...base, group, child, widthMm: LAB_MM.width, heightMm: LAB_MM.height, dpi: 300, portrait: await portraitOf(child),
            }));
            const name = `${String(gi + 1).padStart(2, "0")}_${safe(group.name)}/${safe(group.name)}_${String(child.number).padStart(3, "0")}${child.firstName ? "_" + safe(child.firstName) : ""}.jpg`;
            zip.addFile(name, jpeg);
          }
        }
        zip.end();
        return res.end();
      }
      const DPI = 200;
      const pages = groups.reduce((n, g) => n + 1 + Math.ceil(g.children.length / 4), 0);
      res.writeHead(200, { "content-type": "application/pdf", "content-disposition": `attachment; filename="${stem}.pdf"`, "cache-control": "no-store" });
      const pdf = new PdfImageWriter((chunk) => res.write(chunk), pages, A4_LANDSCAPE_PT);
      for (const group of groups) {
        await pdf.addPage(await withProcessingSlot(() => renderPacketSheet({ dpi: DPI, school: data.school, kind: data.kind, year: data.year, group, children: group.children, studioName: data.studioName, lang })));
        for (let i = 0; i < group.children.length; i += 4) {
          const sheet = [];
          for (const child of group.children.slice(i, i + 4)) {
            sheet.push(await withProcessingSlot(async () => renderCoupon({
              ...base, group, child, widthMm: COUPON_MM.width, heightMm: COUPON_MM.height, dpi: DPI, portrait: await portraitOf(child),
            })));
          }
          await pdf.addPage(await withProcessingSlot(() => composeA4(sheet, DPI)));
        }
      }
      pdf.end();
      return res.end();
    } catch (err) {
      console.error("Échec de la génération des fiches :", err);
      if (!res.headersSent) return relayError(res, err, "Les fiches n'ont pas pu être générées");
      return res.destroy(err);
    }
  }

  // GET /local/school/years/:id/production[?group=…|?batch=…] — fichier de
  // production des commandes payées : un ZIP rangé comme on distribue.
  //   01_P2/007_Lea/2x_Pochette_Classique_ab12cd.jpg  (livraison à l'école)
  //   A_domicile/Dupont_Marie_sco123/1x_Tirage_20x30_ab12cd.jpg + adresse.txt
  //   recapitulatif.csv  (une ligne par article, pour le labo ou la compta)
  //   distribution.csv   (par groupe et par enfant, à cocher à la remise)
  // Le fichier d'impression de chaque photo n'est téléchargé qu'une fois.
  if (parts[0] === "school" && parts[1] === "years" && parts[3] === "production" && parts.length === 4 && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const groupId = url.searchParams.get("group") || "";
    const batchId = url.searchParams.get("batch") || "";
    let data;
    try {
      data = await client.request("POST", `/api/admin/school/years/${encodeURIComponent(decodeURIComponent(parts[2]))}/production`, {
        ...(groupId ? { groupId } : {}), ...(batchId ? { batchId } : {}),
      });
    } catch (err) {
      return relayError(res, err, "Le fichier de production n'a pas pu être préparé");
    }
    if (!data.lines.length) return json(res, 400, { error: batchId ? "Ce lot est vide." : "Aucune commande payée pour l'instant." });
    const safe = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
    const csvCell = (v) => {
      // Une cellule saisie par une famille ne doit jamais devenir une formule.
      const t = String(v ?? "").replace(/^([=+\-@\t\r])/, "'$1");
      return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const csv = (rows) => Buffer.from("\ufeff" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n", "utf8");
    const euros = (cents) => (cents / 100).toFixed(2).replace(".", ",");
    const addressText = (a) => (a ? [a.line1, a.line2, `${a.postal_code || ""} ${a.city || ""}`.trim(), a.country].filter(Boolean).join(", ") : "");
    const groupIndex = new Map();
    for (const l of data.lines) if (!groupIndex.has(l.groupId)) groupIndex.set(l.groupId, groupIndex.size + 1);
    const childDir = (l) => `${String(l.childNumber).padStart(3, "0")}${l.childFirstName ? "_" + safe(l.childFirstName) : ""}`;
    const dirOf = (l) => l.delivery === "home"
      ? `A_domicile/${safe(l.shippingName) || "commande"}_${l.orderId.slice(-6)}`
      : `${String(groupIndex.get(l.groupId)).padStart(2, "0")}_${safe(l.groupName)}/${childDir(l)}`;
    const stem = `production-${safe(data.school.name)}-${data.year.label}${data.batch ? "-lot" + data.batch.number : ""}${groupId ? "-" + safe(data.lines[0].groupName) : ""}`;
    try {
      res.writeHead(200, { "content-type": "application/zip", "content-disposition": `attachment; filename="${stem}.zip"`, "cache-control": "no-store" });
      const zip = new ZipWriter((chunk) => res.write(chunk));
      const cache = new Map();
      const used = new Set();
      const homeOrders = new Map();
      for (const l of data.lines) {
        const dir = dirOf(l);
        let name = `${dir}/${l.quantity}x_${safe(l.name)}_${l.photoId.slice(-6)}.jpg`;
        for (let n = 2; used.has(name); n++) name = `${dir}/${l.quantity}x_${safe(l.name)}_${l.photoId.slice(-6)}_${n}.jpg`;
        used.add(name);
        if (!cache.has(l.photoId)) cache.set(l.photoId, await client.getOriginal(l.photoId).catch(() => null));
        const original = cache.get(l.photoId);
        if (original) zip.addFile(name, original);
        if (l.delivery === "home" && !homeOrders.has(dir)) homeOrders.set(dir, l);
      }
      for (const [dir, l] of homeOrders) {
        const a = l.shippingAddress || {};
        const lines = [l.shippingName, a.line1, a.line2, `${a.postal_code || ""} ${a.city || ""}`.trim(), a.country, "", `Enfant : ${l.childFirstName || "n° " + l.childNumber} (${l.groupName})`, `Commande ${l.orderId}`];
        zip.addFile(`${dir}/adresse.txt`, Buffer.from(lines.filter((x) => x !== undefined && x !== null).join("\r\n") + "\r\n", "utf8"));
      }
      zip.addFile("recapitulatif.csv", csv([
        ["Groupe", "N°", "Prénom", "Article", "Contenu", "Quantité", "Prix unitaire (€)", "Livraison", "Nom (domicile)", "Adresse (domicile)", "Commande", "E-mail", "Photo", "Dossier"],
        ...data.lines.map((l) => [
          l.groupName, l.childNumber, l.childFirstName, l.name, l.description, l.quantity, euros(l.priceCents),
          l.delivery === "home" ? "À domicile" : "École", l.shippingName, addressText(l.shippingAddress), l.orderId, l.email, l.photoId, dirOf(l),
        ]),
      ]));
      const perChild = new Map();
      for (const l of data.lines) {
        const key = `${l.groupId}|${l.childId}`;
        if (!perChild.has(key)) perChild.set(key, { l, items: [] });
        perChild.get(key).items.push(`${l.quantity}× ${l.name}${l.delivery === "home" ? " (à domicile)" : ""}`);
      }
      zip.addFile("distribution.csv", csv([
        ["Groupe", "N°", "Prénom", "Articles", "Remis"],
        ...[...perChild.values()].map(({ l, items }) => [l.groupName, l.childNumber, l.childFirstName, items.join(" + "), ""]),
      ]));
      zip.end();
      return res.end();
    } catch (err) {
      console.error("Échec du fichier de production :", err);
      if (!res.headersSent) return relayError(res, err, "Le fichier de production n'a pas pu être généré");
      return res.destroy(err);
    }
  }

  // GET /local/school/years/:id/share/statement?lang= — relevé PDF de la
  // part de l'établissement, relayé tel quel.
  if (parts[0] === "school" && parts[1] === "years" && parts[3] === "share" && parts[4] === "statement" && parts.length === 5 && req.method === "GET") {
    try {
      const asked = new URLSearchParams(url.search || "").get("lang");
      const lang = ["fr", "en", "nl"].includes(asked) ? asked : "fr";
      const upstream = await client.rawGet(`/api/admin/school/years/${encodeURIComponent(parts[2])}/share/statement?lang=${lang}`);
      if (!upstream.ok) return json(res, upstream.status, { error: "Relevé indisponible" });
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": upstream.headers.get("content-disposition") || "attachment",
        "cache-control": "no-store",
      });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }

  // /local/school/… — module photo de groupe (établissements, années,
  // groupes) : simple relais JSON vers /api/admin/school/….
  if (parts[0] === "school" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/school" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      const status = req.method === "POST" && /\/(schools|years|groups)$/.test(path) ? 201 : 200;
      return json(res, status, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Le module scolaire n'a pas pu répondre");
    }
  }

  // /local/contracts/… — devis et contrats : relais JSON vers
  // /api/admin/contracts/…, sauf le PDF signé, relayé tel quel.
  if (parts[0] === "contracts" && parts.length === 3 && parts[2] === "pdf" && req.method === "GET") {
    try {
      const upstream = await client.rawGet(`/api/admin/contracts/${encodeURIComponent(parts[1])}/pdf`);
      if (!upstream.ok) return json(res, upstream.status, { error: "Contrat introuvable" });
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": upstream.headers.get("content-disposition") || "attachment",
        "cache-control": "no-store",
      });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }
  if (parts[0] === "contracts" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/contracts" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les devis et contrats n'ont pas pu répondre");
    }
  }

  // /local/client-invoices/… — factures libres : relais JSON vers
  // /api/admin/client-invoices/…, sauf le PDF, relayé tel quel.
  if (parts[0] === "client-invoices" && parts.length === 3 && parts[2] === "pdf" && req.method === "GET") {
    try {
      const upstream = await client.rawGet(`/api/admin/client-invoices/${encodeURIComponent(parts[1])}/pdf`);
      if (!upstream.ok) return json(res, upstream.status, { error: "Facture introuvable" });
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": upstream.headers.get("content-disposition") || "attachment",
        "cache-control": "no-store",
      });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }
  if (parts[0] === "client-invoices" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/client-invoices" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, req.method === "POST" && parts.length === 1 ? 201 : 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les factures n'ont pas pu répondre");
    }
  }

  // GET /local/giftfonts/:fichier.ttf — polices des modèles de bons cadeaux
  // (publiques côté Worker), pour l'éditeur.
  if (parts[0] === "giftfonts" && parts.length === 2 && req.method === "GET" && /^[a-z]+-(regular|bold|italic)\.ttf$/.test(parts[1])) {
    try {
      const upstream = await fetch(`${config.api.replace(/\/$/, "")}/api/giftfonts/${parts[1]}`);
      if (!upstream.ok) return json(res, upstream.status, { error: "Police introuvable" });
      res.writeHead(200, { "content-type": "font/ttf", "cache-control": "public, max-age=86400" });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }

  // Modèles de bons cadeaux : images (POST multipart : redressée, réduite à
  // 2400 px en JPEG, ou à 1200 px en PNG si elle a de la transparence (logo) ;
  // GET : relecture) et aperçu PDF de la mise en page.
  if (parts[0] === "giftcards" && parts[1] === "designs" && parts[2] === "images") {
    try {
      if (parts.length === 3 && req.method === "POST") {
        const contentLength = Number(req.headers["content-length"] || 0);
        if (contentLength > MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024) return json(res, 413, { error: "Image trop lourde (40 Mo maximum)" });
        let form;
        try {
          form = await nodeRequestToWebRequest(req, await readBody(req, MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024)).formData();
        } catch (err) {
          return json(res, err.status || 400, { error: err.status ? err.message : "Formulaire illisible" });
        }
        const file = form.get("file");
        if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
        let output;
        try {
          const input = Buffer.from(await file.arrayBuffer());
          const meta = await sharp(input, { failOn: "error" }).metadata();
          // PNG (transparence) plus petit : plus lourd à intégrer au PDF.
          const side = meta.hasAlpha ? 1200 : 2400;
          const pipeline = sharp(input, { failOn: "error" }).rotate()
            .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
            .toColourspace("srgb");
          output = await withProcessingSlot(() => (meta.hasAlpha ? pipeline.png({ compressionLevel: 9 }) : pipeline.jpeg({ quality: 86, mozjpeg: true })).toBuffer());
        } catch {
          return json(res, 400, { error: "Image illisible (JPEG, PNG ou WebP attendu)" });
        }
        return json(res, 201, await client.request("PUT", "/api/admin/giftcards/designs/images", output, true));
      }
      if (parts.length === 4 && req.method === "GET") {
        const upstream = await client.rawGet("/api/admin/giftcards/designs/images/" + encodeURIComponent(decodeURIComponent(parts[3])));
        if (!upstream.ok) return json(res, upstream.status, { error: "Image introuvable" });
        res.writeHead(200, { "content-type": upstream.headers.get("content-type") || "image/jpeg", "cache-control": "private, max-age=3600" });
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
    } catch (err) {
      return relayError(res, err, "L'image n'a pas pu être enregistrée");
    }
  }
  if (parts[0] === "giftcards" && parts[1] === "designs" && parts[2] === "preview" && parts.length === 3 && req.method === "POST") {
    try {
      const raw = (await readBody(req)).toString("utf8") || "{}";
      const upstream = await client.rawPost("/api/admin/giftcards/designs/preview", raw, "application/json");
      const type = upstream.headers.get("content-type") || "";
      if (!upstream.ok || !type.includes("pdf")) {
        res.writeHead(upstream.status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
      res.writeHead(200, { "content-type": "application/pdf", "content-disposition": 'inline; filename="apercu-bon-cadeau.pdf"', "cache-control": "no-store" });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return relayError(res, err, "L'aperçu n'a pas pu être préparé");
    }
  }

  // /local/giftcards/… — bons cadeaux : relais JSON vers
  // /api/admin/giftcards/…, sauf le PDF d'un bon, relayé tel quel.
  if (parts[0] === "giftcards" && parts.length === 3 && parts[2] === "pdf" && req.method === "GET") {
    try {
      const upstream = await client.rawGet(`/api/admin/giftcards/${encodeURIComponent(parts[1])}/pdf`);
      if (!upstream.ok) return json(res, upstream.status, { error: "Bon cadeau introuvable" });
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": upstream.headers.get("content-disposition") || "attachment",
        "cache-control": "no-store",
      });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return json(res, 502, { error: "Worker injoignable" });
    }
  }
  if (parts[0] === "giftcards" && ["GET", "POST"].includes(req.method)) {
    const path = "/api/admin/giftcards" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, path.endsWith("/manual") ? 201 : 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les bons cadeaux n'ont pas pu répondre");
    }
  }

  // POST /local/booking/images (multipart) : image d'illustration d'une
  // formule, redressée, réduite à 1600 px et convertie en WebP sans ses
  // métadonnées, comme les photos du portfolio. GET : relecture pour l'aperçu.
  // Même chose pour les photos des catalogues (robes, accessoires…) :
  // /local/booking/catalog-images.
  if (parts[0] === "booking" && (parts[1] === "images" || parts[1] === "catalog-images")) {
    try {
      if (parts.length === 2 && req.method === "POST") {
        const contentLength = Number(req.headers["content-length"] || 0);
        if (contentLength > MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024) return json(res, 413, { error: "Image trop lourde (40 Mo maximum)" });
        let form;
        try {
          form = await nodeRequestToWebRequest(req, await readBody(req, MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024)).formData();
        } catch (err) {
          return json(res, err.status || 400, { error: err.status ? err.message : "Formulaire illisible" });
        }
        const file = form.get("file");
        if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
        let output;
        try {
          const input = Buffer.from(await file.arrayBuffer());
          output = await withProcessingSlot(() => sharp(input, { failOn: "error" })
            .rotate()
            .resize({ width: OFFER_IMAGE_MAX_SIDE, height: OFFER_IMAGE_MAX_SIDE, fit: "inside", withoutEnlargement: true })
            .toColourspace("srgb")
            .webp({ quality: 82 })
            .toBuffer());
        } catch {
          return json(res, 400, { error: "Image illisible (JPEG, PNG ou WebP attendu)" });
        }
        return json(res, 201, await client.request("PUT", "/api/admin/booking/" + parts[1], output, true));
      }
      if (parts.length === 3 && req.method === "GET") {
        const upstream = await client.rawGet("/api/admin/booking/" + parts[1] + "/" + encodeURIComponent(decodeURIComponent(parts[2])));
        if (!upstream.ok) return json(res, upstream.status, { error: "Image introuvable" });
        res.writeHead(200, { "content-type": "image/webp", "cache-control": "private, max-age=300" });
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
    } catch (err) {
      return relayError(res, err, "L'image n'a pas pu être enregistrée");
    }
  }

  // /local/stands/… — stand photo (vente sur place, voir worker/src/stands.js).
  //   GET  /local/stands/:id/tickets.html — planche de tickets à imprimer ;
  //   POST /local/stands/:id/tickets/:n/photos (multipart, une photo) —
  //     photo d'une famille : épreuve protégée dans la galerie du ticket
  //     (créée au besoin), et le fichier HD gardé pour la livraison des photos
  //     choisies et les tirages ;
  //   le reste : simple relais JSON vers /api/admin/stands/….
  if (parts[0] === "stands" && parts.length === 3 && parts[2] === "tickets.html" && req.method === "GET") {
    try {
      const detail = await client.request("GET", `/api/admin/stands/${encodeURIComponent(parts[1])}`);
      const url = new URL(req.url, "http://x");
      const from = Number(url.searchParams.get("from")) || 1;
      const to = Number(url.searchParams.get("to")) || Infinity;
      const tickets = detail.tickets.filter((t) => t.number >= from && t.number <= to);
      const html = await renderTicketSheet({ stand: detail.stand, tickets, studioName: detail.studioName, uiLang: url.searchParams.get("ui") || "fr" });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(html);
    } catch (err) {
      return relayError(res, err, "Les tickets n'ont pas pu être préparés");
    }
  }
  if (parts[0] === "stands" && parts[2] === "tickets" && parts[4] === "photos" && parts.length === 5 && req.method === "POST") {
    const standPath = `/api/admin/stands/${encodeURIComponent(parts[1])}/tickets/${encodeURIComponent(parts[3])}`;
    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) return json(res, 413, { error: "Fichier trop volumineux" });
    const release = await acquireUploadSlot();
    try {
      let form;
      try {
        form = await nodeRequestToWebRequest(req, await readBody(req)).formData();
      } catch (err) {
        return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
      }
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
      try {
        const { slug } = await client.request("POST", `${standPath}/gallery`, {});
        const galleryInfo = await client.getGallery(slug);
        const input = Buffer.from(await file.arrayBuffer());
        const meta = await sharp(input).metadata();
        const takenAt = takenAtFromExif(meta.exif);
        const watermarkText = galleryInfo.gallery.watermark_text || (await brandFor(client));
        const position = formPosition(form, galleryInfo.photos.length);
        const proofMax = await proofMaxFor(client);
        const name = String(file.name || "photo.jpg").slice(0, 200);
        const { photo } = await withProcessingSlot(async () => {
          const result = await processPhoto(input, { galleryId: galleryInfo.gallery.id, forensicKey: config.forensicKey, watermarkText, position, lang: galleryLang(galleryInfo), maxWidth: proofMax });
          await client.addPhoto(slug, { ...result.photo, takenAt, sourceName: name });
          for (const tile of result.tiles) await client.putTile(result.photo.id, tile.level, tile.col, tile.row, tile.buffer);
          return result;
        });
        // Fichier HD : celui des tirages et de la livraison (seules les
        // photos choisies par la famille lui sont remises).
        const master = await withProcessingSlot(() => makePrintMaster(input));
        await client.putOriginal(photo.id, master);
        const base = `/api/admin/galleries/${encodeURIComponent(slug)}/delivery/files`;
        const crc = crc32(master).toString(16).padStart(8, "0");
        const delivered = await client.request("PUT", `${base}?name=${encodeURIComponent(name.replace(/\.[^.]+$/, "") + ".jpg")}&crc=${crc}`, master, true);
        await client.request("POST", `${base}/${encodeURIComponent(delivered.file.id)}/link`, {
          photoId: photo.id, width: photo.width, height: photo.height, cols: photo.cols, rows: photo.rows,
          previewWidth: photo.previewWidth, previewHeight: photo.previewHeight,
        });
        return json(res, 201, { photo: { ...photo, takenAt }, name, slug });
      } catch (err) {
        console.error(`Échec du traitement de ${file.name || "?"} (stand photo) :`, err);
        return relayError(res, err, `Échec du traitement de ${file.name || "cette photo"}`);
      }
    } finally {
      release();
    }
  }
  if (parts[0] === "stands" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/stands" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Le stand photo n'a pas pu répondre");
    }
  }

  // /local/booking/… — réservation en ligne (formules, créneaux,
  // réservations) : simple relais JSON vers /api/admin/booking/….
  if (parts[0] === "booking" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/booking" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les réservations n'ont pas pu répondre");
    }
  }

  // /local/assistant/listen et /speak — la voix de Lumi : l'audio enregistré
  // part au Worker (Whisper), la réponse lue revient en MP3 (MeloTTS).
  if (parts[0] === "assistant" && parts.length === 2 && ["listen", "speak"].includes(parts[1]) && req.method === "POST") {
    try {
      const listening = parts[1] === "listen";
      const body = await readBody(req, listening ? 3.5 * 1024 * 1024 : 20000);
      const upstream = await client.rawPost(`/api/admin/assistant/${parts[1]}`, body,
        listening ? String(req.headers["content-type"] || "application/octet-stream") : "application/json");
      const type = upstream.headers.get("content-type") || "application/json";
      res.writeHead(upstream.status, { "content-type": type, "cache-control": "no-store" });
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      return relayError(res, err, "La voix de Lumi n'a pas pu répondre");
    }
  }

  // /local/assistant — Lumi, l'assistante (questions sur Holypixx) : relais
  // JSON vers /api/admin/assistant. La conversation reste dans le navigateur.
  if (parts[0] === "assistant" && parts.length === 1 && ["GET", "POST"].includes(req.method)) {
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 80000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, "/api/admin/assistant", body));
    } catch (err) {
      return relayError(res, err, "Lumi n'a pas pu répondre");
    }
  }

  // /local/jarvis — Jarvis, l'assistant personnel (lectures et actions
  // confirmées) : relais JSON vers /api/admin/jarvis. La conversation reste
  // dans le navigateur et revient entière à chaque question.
  if (parts[0] === "jarvis" && parts.length === 1 && ["GET", "POST"].includes(req.method)) {
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 600000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, "/api/admin/jarvis", body));
    } catch (err) {
      return relayError(res, err, "Jarvis n'a pas pu répondre");
    }
  }

  // /local/feedback… — suggestions envoyées au propriétaire de la plateforme
  // (les siennes, envoi, réponses lues) : relais JSON vers /api/admin/feedback….
  if (parts[0] === "feedback" && ["GET", "POST"].includes(req.method)) {
    const path = "/api/admin/feedback" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 20000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les suggestions n'ont pas pu répondre");
    }
  }

  // /local/owner/feedback… — toutes les suggestions, statut et réponse
  // (propriétaire seulement, revérifié par le Worker).
  if (parts[0] === "owner" && parts[1] === "feedback" && parts.length <= 3 && ["GET", "POST"].includes(req.method)) {
    const path = "/api/owner/feedback" + (parts[2] ? "/" + encodeURIComponent(parts[2]) : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 20000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les suggestions n'ont pas pu répondre");
    }
  }

  // /local/owner/changelog… — nouveautés de la plateforme (propriétaire).
  if (parts[0] === "owner" && parts[1] === "changelog" && parts.length <= 3 && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/owner/changelog" + (parts[2] ? "/" + encodeURIComponent(parts[2]) : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 40000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les nouveautés n'ont pas pu répondre");
    }
  }

  // /local/owner/digest[/preview|test|send] — récap des nouveautés par e-mail (propriétaire).
  if (parts[0] === "owner" && parts[1] === "digest" && parts.length <= 3 && ["GET", "POST"].includes(req.method) &&
      (parts.length === 2 || ["preview", "test", "send"].includes(parts[2]))) {
    const path = "/api/owner/digest" + (parts[2] ? "/" + parts[2] : "") + (req.method === "GET" ? new URL(req.url, "http://x").search : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 10000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Le récap des nouveautés n'a pas pu répondre");
    }
  }

  // /local/clients… — fiches clients et dates à relancer : relais JSON vers
  // /api/admin/clients…, en gardant la requête (?email=…).
  if (parts[0] === "clients" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/clients" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "") + url.search;
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les fiches clients n'ont pas pu répondre");
    }
  }

  // /local/mailing[/…] — relances, campagnes, contacts, adresse d'envoi :
  // relais JSON vers /api/admin/mailing…
  if (parts[0] === "mailing" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/mailing" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "") + url.search;
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 200000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Les relances n'ont pas pu répondre");
    }
  }

  // /local/press[/…] — salle de presse (événements, destinataires, licences).
  if (parts[0] === "press" && parts[parts.length - 1] === "journal.csv" && req.method === "GET") {
    const path = "/api/admin/press/" + parts.slice(1).map(encodeURIComponent).join("/");
    try {
      const response = await client.rawGet(path);
      if (!response.ok) return json(res, response.status, { error: "Journal indisponible" });
      res.writeHead(200, {
        "content-type": response.headers.get("content-type") || "text/csv; charset=utf-8",
        "content-disposition": response.headers.get("content-disposition") || 'attachment; filename="journal.csv"',
        "cache-control": "no-store",
      });
      return res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      return relayError(res, err, "Journal indisponible");
    }
  }
  if (parts[0] === "press" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/press" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "") + url.search;
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req, 200000)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "La salle de presse n'a pas pu répondre");
    }
  }

  // /local/planning[/…] — planning du photographe (séances, rappels, tâches).
  if (parts[0] === "planning" && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/planning" + (parts.length > 1 ? "/" + parts.slice(1).map(encodeURIComponent).join("/") : "");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Le planning n'a pas pu répondre");
    }
  }

  if (parts[0] === "portfolio") {
    const base = "/api/admin/portfolio";
    try {
      if (parts.length === 1 && req.method === "GET") return json(res, 200, await client.request("GET", base));
      if (parts.length === 1 && req.method === "PUT") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("PUT", base, body));
      }
      if (parts.length === 2 && parts[1] === "order" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("POST", `${base}/order`, { ids: body.ids }));
      }
      // PUT /local/portfolio/site — mise en page du mini-site (éditeur).
      if (parts.length === 2 && parts[1] === "site" && req.method === "PUT") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("PUT", `${base}/site`, { site: body.site }));
      }
      // POST /local/portfolio/photos (multipart, une photo par requête) :
      // redressée selon l'EXIF, réduite à 2000 px, convertie en WebP. sharp
      // ne recopie aucune métadonnée (EXIF, GPS, appareil) sans le lui demander.
      if (parts.length === 2 && parts[1] === "photos" && req.method === "POST") {
        const contentLength = Number(req.headers["content-length"] || 0);
        if (contentLength > MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024) return json(res, 413, { error: "Photo trop lourde (40 Mo maximum)" });
        let form;
        try {
          form = await nodeRequestToWebRequest(req, await readBody(req, MAX_PORTFOLIO_UPLOAD_BYTES + 64 * 1024)).formData();
        } catch (err) {
          return json(res, err.status || 400, { error: err.status ? err.message : "Formulaire illisible" });
        }
        const file = form.get("file");
        if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
        let output;
        try {
          const input = Buffer.from(await file.arrayBuffer());
          output = await withProcessingSlot(() => sharp(input, { failOn: "error" })
            .rotate()
            .resize({ width: PORTFOLIO_MAX_SIDE, height: PORTFOLIO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
            .toColourspace("srgb")
            .webp({ quality: 84 })
            .toBuffer({ resolveWithObject: true }));
        } catch {
          return json(res, 400, { error: "Image illisible (JPEG, PNG ou WebP attendu)" });
        }
        const query = `width=${output.info.width}&height=${output.info.height}`;
        return json(res, 201, await client.request("PUT", `${base}/photos?${query}`, output.data, true));
      }
      if (parts.length === 3 && parts[1] === "photos" && req.method === "GET") {
        const upstream = await client.getPortfolioPhotoResponse(decodeURIComponent(parts[2]));
        if (!upstream.ok) return json(res, upstream.status, { error: "Photo introuvable" });
        res.writeHead(200, { "content-type": "image/webp", "cache-control": "private, max-age=300" });
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
      if (parts.length === 3 && (parts[1] === "photos" || parts[1] === "messages") && req.method === "DELETE") {
        return json(res, 200, await client.request("DELETE", `${base}/${parts[1]}/${encodeURIComponent(decodeURIComponent(parts[2]))}`));
      }
    } catch (err) {
      return relayError(res, err, "Le portfolio n'a pas pu être mis à jour");
    }
  }

  // GET /local/sales — tableau de bord des ventes (12 derniers mois).
  if (parts[0] === "sales" && parts.length === 1 && req.method === "GET") {
    try {
      return json(res, 200, await client.request("GET", "/api/admin/sales"));
    } catch (err) {
      return relayError(res, err, "Les ventes n'ont pas pu être chargées");
    }
  }

  // GET /local/insights?period=12m — statistiques des séances (types,
  // forfaits, suppléments, panier), voir worker/src/insights.js.
  if (parts[0] === "insights" && parts.length === 1 && req.method === "GET") {
    try {
      const period = new URL(req.url, "http://localhost").searchParams.get("period") || "12m";
      return json(res, 200, await client.request("GET", `/api/admin/insights?period=${encodeURIComponent(period)}`));
    } catch (err) {
      return relayError(res, err, "Les statistiques n'ont pas pu être chargées");
    }
  }

  // /local/subscription — abonnement Holypixx du photographe. Les adresses
  // de retour de Stripe pointent vers ce même tableau de bord.
  if (parts[0] === "subscription") {
    const back = `${isSecureRequest(req) ? "https" : "http"}://${req.headers.host}/#/abonnement`;
    try {
      if (parts.length === 1 && req.method === "GET") return json(res, 200, await client.request("GET", "/api/admin/subscription"));
      // Parrainage : lien, carte de fidélité, filleuls.
      if (parts.length === 2 && parts[1] === "referral" && req.method === "GET") return json(res, 200, await client.request("GET", "/api/admin/subscription/referral"));
      if (parts.length === 2 && (parts[1] === "checkout" || parts[1] === "portal") && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("POST", `/api/admin/subscription/${parts[1]}`, { plan: body.plan, interval: body.interval, returnUrl: back }));
      }
      // Formule Scolaire : sans abonnement, activée ou désactivée d'un clic.
      if (parts.length === 2 && parts[1] === "scolaire" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("POST", "/api/admin/subscription/scolaire", { on: body.on === true }));
      }
      // Retour de Stripe : relit la session de paiement sans attendre le webhook.
      if (parts.length === 2 && parts[1] === "sync" && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("POST", "/api/admin/subscription/sync", { sessionId: String(body.sessionId || "") }));
      }
    } catch (err) {
      return relayError(res, err, "L'abonnement n'a pas pu être traité");
    }
  }

  // POST /local/stripe/refresh — relit l'état réel du compte côté Stripe
  // (utile juste après l'onboarding : le webhook peut arriver après le retour).
  if (parts.length === 2 && parts[0] === "stripe" && parts[1] === "refresh" && req.method === "POST") {
    try {
      const result = await client.refreshStripeStatus();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de relire le statut Stripe");
    }
  }

  // POST /local/billing — coordonnées de facturation (raison sociale, adresse, TVA).
  if (parts.length === 1 && parts[0] === "billing" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setBillingProfile({
        companyName: body.companyName, address: body.address, vatNumber: body.vatNumber,
      });
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le profil de facturation");
    }
  }

  // GET /local/invoices — toutes les factures du compte, toutes galeries confondues.
  if (parts.length === 1 && parts[0] === "invoices" && req.method === "GET") {
    try {
      const result = await client.listInvoices();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de lire les factures");
    }
  }

  // /local/intro-texts[/:id[/used]] — textes d'accompagnement enregistrés.
  if (parts[0] === "intro-texts" && parts.length >= 1 && parts.length <= 3 && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = "/api/admin/" + parts.map(encodeURIComponent).join("/");
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le texte");
    }
  }

  // /local/options[/:id] — catalogue des options payantes (Paramètres).
  if (parts[0] === "options" && (parts.length === 1 || parts.length === 2) && ["GET", "POST", "DELETE"].includes(req.method)) {
    const path = `/api/admin/options${parts[1] ? "/" + encodeURIComponent(parts[1]) : ""}`;
    try {
      const body = req.method === "POST" ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : undefined;
      return json(res, 200, await client.request(req.method, path, body));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer l'option");
    }
  }

  // POST /local/account/unpaid-reminders — relance des suppléments impayés.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "unpaid-reminders" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", "/api/admin/account/unpaid-reminders", { enabled: body.enabled === true }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le réglage des relances");
    }
  }

  // GET /local/supplements — suppléments dus, toutes galeries (Facturation).
  if (parts.length === 1 && parts[0] === "supplements" && req.method === "GET") {
    try {
      return json(res, 200, await client.request("GET", "/api/admin/supplements"));
    } catch (err) {
      return relayError(res, err, "Impossible de lire les suppléments dus");
    }
  }

  // GET /local/stats — compteurs globaux du compte (galeries, ventes, suppléments).
  if (parts.length === 1 && parts[0] === "stats" && req.method === "GET") {
    try {
      const result = await client.stats();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de lire les compteurs");
    }
  }

  // POST /local/account — nom du studio.
  // POST /local/demo — (re)crée la galerie de démonstration (une à la fois).
  if (parts.length === 1 && parts[0] === "demo" && req.method === "POST") {
    const photographer = await profileFor(client);
    const demo = await startDemo(client, photographer);
    if (!demo) return json(res, 409, { error: "Vous avez déjà une galerie de démonstration" });
    return json(res, 201, { slug: demo.slug });
  }

  if (parts.length === 1 && parts[0] === "account" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setStudioName(String(body.studioName || ""));
      profileCache.delete(client.token);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le nom du studio");
    }
  }

  // POST /local/account/name — prénom/nom de la personne derrière le compte.
  // GET /local/account/export — toutes les données du compte (RGPD), en fichier.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "export" && req.method === "GET") {
    try {
      const data = await client.request("GET", "/api/admin/account/export");
      const day = new Date().toISOString().slice(0, 10);
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="holypixx-mes-donnees-${day}.json"`,
        "cache-control": "no-store",
      });
      return res.end(JSON.stringify(data, null, 2));
    } catch (err) {
      return relayError(res, err, "Impossible d'exporter vos données");
    }
  }

  // POST /local/account/delete — suppression définitive du compte, puis
  // fin de la session dans ce navigateur.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "delete" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      const result = await client.request("POST", "/api/admin/account/delete", body);
      clearSessionCookie(req, res);
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de supprimer le compte");
    }
  }

  // POST /local/account/language — langue de l'espace photographe.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "language" && req.method === "POST") {
    const body = JSON.parse((await readBody(req, 10000)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", "/api/admin/account/language", { language: body.language }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la langue");
    }
  }

  if (parts.length === 2 && parts[0] === "account" && parts[1] === "name" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setName(String(body.firstName || ""), String(body.lastName || ""));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le nom");
    }
  }

  // POST /local/account/password — mot de passe de connexion, en session.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "password" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.changePassword(String(body.currentPassword || ""), String(body.newPassword || ""));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible de changer le mot de passe");
    }
  }

  // POST /local/account/email — demande de changement d'adresse (confirmation par lien envoyé sur la nouvelle adresse).
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "email" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.requestEmailChange(String(body.newEmail || ""), String(body.password || ""));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible de démarrer le changement d'adresse");
    }
  }

  // POST /local/account/defaults — mise en page proposée par défaut aux futures galeries.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "defaults" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      // Mise en page et style : seuls ceux envoyés changent.
      const defaults = {};
      if (body.defaultLayout !== undefined) defaults.defaultLayout = String(body.defaultLayout || "grille");
      if (body.defaultTheme !== undefined) defaults.defaultTheme = String(body.defaultTheme || "");
      if (body.proofSize !== undefined) defaults.proofSize = String(body.proofSize || "");
      if (body.consentInGallery !== undefined) defaults.consentInGallery = body.consentInGallery === true;
      if (body.digest !== undefined) defaults.digest = body.digest === true;
      await client.request("POST", "/api/admin/account/defaults", defaults);
      // La taille des épreuves est lue dans le profil gardé en cache.
      profileCache.delete(client.token);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la présentation par défaut");
    }
  }

  // POST /local/account/subdomain — adresse du studio (julie.holypixx.com).
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "subdomain" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      const result = await client.setSubdomain(String(body.subdomain || ""));
      profileCache.delete(client.token);
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le sous-domaine");
    }
  }

  // POST /local/account/reminders — relances automatiques actives ou non.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "reminders" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setReminders(body.enabled === true);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le réglage des relances");
    }
  }

  // POST /local/account/offline-payments — suppléments réglés en espèces
  // (adresse) ou par virement.
  if (parts.length === 2 && parts[0] === "account" && parts[1] === "offline-payments" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", "/api/admin/account/offline-payments", {
        cash: body.cash === true, cashAddress: String(body.cashAddress || ""), transfer: body.transfer === true,
      }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer les moyens de paiement");
    }
  }

  // POST /local/owner/reminders/run — lance la passe de relances tout de
  // suite (propriétaire seulement, revérifié par le Worker).
  if (parts.length === 3 && parts[0] === "owner" && parts[1] === "reminders" && parts[2] === "run" && req.method === "POST") {
    try {
      const result = await client.ownerRunReminders();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de lancer les relances");
    }
  }

  // GET /local/owner/photographers, GET /local/owner/stats — page Admin,
  // réservée à la propriétaire (voir worker/src/owner.js : le Worker
  // revérifie lui-même l'identité, un 403 est relayé tel quel ici).
  if (parts.length === 2 && parts[0] === "owner" && parts[1] === "photographers" && req.method === "GET") {
    try {
      const result = await client.ownerPhotographers();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de lire la liste des photographes");
    }
  }
  if (parts.length === 2 && parts[0] === "owner" && parts[1] === "stats" && req.method === "GET") {
    try {
      const result = await client.ownerStats();
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible de lire les compteurs plateforme");
    }
  }

  // GET /local/owner/funnel?days=30 — parcours d'inscription, revérifié par le Worker.
  if (parts.length === 2 && parts[0] === "owner" && parts[1] === "funnel" && req.method === "GET") {
    try {
      const days = new URL(req.url, "http://localhost").searchParams.get("days") || "30";
      return json(res, 200, await client.request("GET", `/api/owner/funnel?days=${encodeURIComponent(days)}`));
    } catch (err) {
      return relayError(res, err, "Impossible de lire le parcours d'inscription");
    }
  }

  // /local/owner/waitlist — liste d'attente « Holypixx in English » (lecture,
  // retrait d'une adresse), revérifiée par le Worker.
  if (parts.length === 2 && parts[0] === "owner" && parts[1] === "waitlist" && (req.method === "GET" || req.method === "DELETE")) {
    try {
      let payload;
      if (req.method === "DELETE") payload = JSON.parse((await readBody(req, 10000)).toString() || "{}");
      return json(res, 200, await client.request(req.method, "/api/owner/waitlist", payload));
    } catch (err) {
      return relayError(res, err, "Impossible de lire la liste d'attente");
    }
  }

  // /local/owner/newsletter — abonnés à la newsletter (lecture, retrait).
  if (parts.length === 2 && parts[0] === "owner" && parts[1] === "newsletter" && (req.method === "GET" || req.method === "DELETE")) {
    try {
      let payload;
      if (req.method === "DELETE") payload = JSON.parse((await readBody(req, 10000)).toString() || "{}");
      return json(res, 200, await client.request(req.method, "/api/owner/newsletter", payload));
    } catch (err) {
      return relayError(res, err, "Impossible de lire la newsletter");
    }
  }

  // POST /local/newsletter — inscription à la newsletter depuis l'espace
  // photographe (bandeau néerlandais des sections encore en français).
  if (parts.length === 1 && parts[0] === "newsletter" && req.method === "POST") {
    try {
      const body = JSON.parse((await readBody(req, 10000)).toString() || "{}");
      return json(res, 200, await client.request("POST", "/api/public/newsletter", {
        email: body.email, lang: body.lang, consent: body.consent === true, source: "admin",
      }));
    } catch (err) {
      return relayError(res, err, "Inscription impossible");
    }
  }

  // GET /local/music-library — bibliothèque musicale commune.
  if (parts.length === 1 && parts[0] === "music-library" && req.method === "GET") {
    try {
      return json(res, 200, await client.request("GET", "/api/admin/music-library"));
    } catch (err) {
      return relayError(res, err, "Impossible de lire la bibliothèque musicale");
    }
  }

  // /local/owner/music — ajout (formulaire : fichier MP3 + titre, artiste,
  // ambiance, crédit, durée) et retrait de morceaux, propriétaire seulement
  // (revérifié par le Worker).
  if (parts[0] === "owner" && parts[1] === "music") {
    if (parts.length === 2 && req.method === "POST") {
      const contentLength = Number(req.headers["content-length"] || 0);
      if (contentLength > MAX_MUSIC_BYTES + 64 * 1024) return json(res, 413, { error: "Fichier trop volumineux (15 Mo maximum)" });
      let form;
      try {
        form = await nodeRequestToWebRequest(req, await readBody(req)).formData();
      } catch (err) {
        return json(res, err.status || 400, { error: err.status ? err.message : "Formulaire illisible" });
      }
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
      const name = String(file.name || "");
      if (!/\.mp3$/i.test(name) && !/^audio\/(mpeg|mp3)$/i.test(file.type || "")) return json(res, 400, { error: "Seul le format MP3 est accepté" });
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!buffer.length) return json(res, 400, { error: "Fichier vide" });
      if (buffer.length > MAX_MUSIC_BYTES) return json(res, 413, { error: "Fichier trop volumineux (15 Mo maximum)" });
      const query = new URLSearchParams();
      for (const field of ["title", "artist", "mood", "credit", "duration"]) query.set(field, String(form.get(field) || ""));
      try {
        return json(res, 201, await client.request("PUT", `/api/owner/music?${query}`, buffer, true));
      } catch (err) {
        return relayError(res, err, "Impossible d'ajouter ce morceau");
      }
    }
    if (parts.length === 3 && req.method === "DELETE") {
      try {
        return json(res, 200, await client.request("DELETE", `/api/owner/music/${encodeURIComponent(decodeURIComponent(parts[2]))}`));
      } catch (err) {
        return relayError(res, err, "Impossible de retirer ce morceau");
      }
    }
  }

  if (parts[0] !== "galleries") return json(res, 404, { error: "Route inconnue" });

  // GET/POST /local/galleries
  if (parts.length === 1) {
    if (req.method === "GET") {
      const { galleries } = await client.listGalleries();
      return json(res, 200, { galleries });
    }
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
      const title = String(body.title || "").trim();
      if (!title) return json(res, 400, { error: "Le titre est requis" });

      const slug = await uniqueSlug(client, body.slug, title);
      const password = String(body.password || "").trim() || generatePassword();
      if (password.length < 8) return json(res, 400, { error: "Mot de passe trop court (8 caractères minimum)" });

      const expiresAt = body.expires
        ? Math.floor(new Date(`${body.expires}T23:59:59`).getTime() / 1000)
        : null;
      if (body.expires && !Number.isFinite(expiresAt)) {
        return json(res, 400, { error: "Date d'expiration illisible" });
      }

      const brand = await brandFor(client);
      const watermarkText = [brand, String(body.clientName || "").trim()].filter(Boolean).join("  ·  ");
      // Les adresses de galerie sont uniques sur toute la plateforme : un
      // titre courant (« Mariage Julie et Thomas ») peut déjà servir chez un
      // autre photographe. Sans adresse choisie, on ajoute un petit suffixe.
      let finalSlug = slug;
      for (let attempt = 0; ; attempt++) {
        try {
          const created = await client.createGallery({
            slug: finalSlug, title, clientName: body.clientName || "", clientEmail: body.clientEmail || "",
            password, watermarkText, expiresAt,
            includedPhotos: body.includedPhotos, extraPhotoPrice: body.extraPhotoPrice,
            theme: body.theme ? String(body.theme) : undefined,
            sessionType: body.sessionType ? String(body.sessionType).slice(0, 20) : undefined,
            language: ["en", "nl"].includes(body.language) ? body.language : undefined,
          });
          return json(res, 201, { id: created.id, slug: finalSlug, password, link: await linkFor(client, finalSlug) });
        } catch (err) {
          if (err.status === 409 && /slug/i.test(String(err.message)) && !String(body.slug || "").trim() && attempt < 4) {
            finalSlug = `${slug.slice(0, 54)}-${randomBytes(3).toString("hex").slice(0, 4)}`;
            continue;
          }
          return relayError(res, err, "Impossible de créer la galerie");
        }
      }
    }
    return json(res, 405, { error: "Méthode non autorisée" });
  }

  const slug = decodeURIComponent(parts[1]);

  // GET/DELETE /local/galleries/:slug
  if (parts.length === 2) {
    if (req.method === "GET") {
      try {
        const [detail, logResult] = await Promise.all([
          client.getGallery(slug),
          client.galleryLog(slug, 100).catch(() => ({ log: [] })),
        ]);
        // Démo en préparation : l'interface suit l'arrivée des photos.
        const demoExpected = detail.gallery && detail.gallery.demo ? (await demoPhotoFiles()).length : 0;
        return json(res, 200, { ...detail, log: logResult.log, link: await linkFor(client, slug), demoExpected });
      } catch (err) {
        return relayError(res, err, "Galerie introuvable");
      }
    }
    if (req.method === "DELETE") {
      try {
        await client.deleteGallery(slug);
        return json(res, 200, { ok: true });
      } catch (err) {
        return relayError(res, err, "Impossible de supprimer la galerie");
      }
    }
    return json(res, 405, { error: "Méthode non autorisée" });
  }

  // POST /local/galleries/:slug/password — nouveau mot de passe généré côté
  // serveur, jamais choisi par le navigateur (même logique qu'à la création).
  if (parts.length === 3 && parts[2] === "password" && req.method === "POST") {
    const newPassword = generatePassword();
    try {
      await client.regeneratePassword(slug, newPassword);
      return json(res, 200, { password: newPassword, link: await linkFor(client, slug) });
    } catch (err) {
      return relayError(res, err, "Impossible de générer un nouveau mot de passe");
    }
  }

  // POST /local/galleries/:slug/send — lien et mot de passe envoyés au client
  // par e-mail. Soit le photographe redonne le mot de passe actuel (vérifié
  // par le Worker), soit un nouveau est créé ici (jamais par le navigateur),
  // et remplace l'ancien au moment de l'envoi.
  if (parts.length === 3 && parts[2] === "send" && req.method === "POST") {
    let body;
    try {
      body = JSON.parse((await readBody(req, 8000)).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Requête invalide" });
    }
    // Le nouveau mot de passe n'est enregistré par le Worker qu'au moment
    // de l'envoi : rien ne change si l'envoi est refusé (galerie vide…).
    const fresh = body.newPassword === true ? generatePassword() : "";
    try {
      const sent = await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/send`, {
        password: fresh ? "" : String(body.password || "").trim(), newPassword: fresh || undefined,
        email: String(body.email || ""), note: String(body.note || "").slice(0, 2000),
      });
      return json(res, 200, { ...sent, password: fresh || undefined });
    } catch (err) {
      return relayError(res, err, "La galerie n'a pas pu être envoyée");
    }
  }

  // POST /local/galleries/:slug/session-type — type de séance (statistiques).
  if (parts.length === 3 && parts[2] === "session-type" && req.method === "POST") {
    try {
      const body = JSON.parse((await readBody(req, 2000)).toString("utf8") || "{}");
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/session-type`, { sessionType: String(body.sessionType || "") }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le type de séance");
    }
  }

  // POST /local/galleries/:slug/preview — aperçu de la page client : clé
  // courte (10 min) ajoutée au lien du client, après le « # » pour qu'elle
  // ne parte jamais vers un serveur ni dans un en-tête Referer.
  if (parts.length === 3 && parts[2] === "preview" && req.method === "POST") {
    try {
      const { key } = await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/preview`, {});
      return json(res, 200, { key, url: `${await linkFor(client, slug)}#apercu=${encodeURIComponent(key)}` });
    } catch (err) {
      return relayError(res, err, "Impossible d'ouvrir l'aperçu");
    }
  }

  // POST /local/galleries/:slug/background/color
  if (parts.length === 4 && parts[2] === "background" && parts[3] === "color" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setBackgroundColor(slug, String(body.color || ""));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la couleur");
    }
  }

  // POST /local/galleries/:slug/background/image — image d'ambiance
  // importée par le photographe (jamais une photo de la galerie elle-même,
  // pour ne rien exposer avant que le client se soit identifié). Simple
  // redimensionnement, sans filigrane ni empreinte : ce n'est pas une
  // livraison, juste un décor.
  if (parts.length === 4 && parts[2] === "background" && parts[3] === "image" && req.method === "POST") {
    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) return json(res, 413, { error: "Fichier trop volumineux" });

    let form;
    try {
      const body = await readBody(req);
      form = await nodeRequestToWebRequest(req, body).formData();
    } catch (err) {
      return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
    }
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });

    try {
      const input = Buffer.from(await file.arrayBuffer());
      const resized = await withProcessingSlot(() =>
        sharp(input)
          .rotate()
          .resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer()
      );
      await client.setBackgroundImage(slug, resized);
      return json(res, 200, { ok: true });
    } catch (err) {
      console.error("Échec du traitement de l'image d'arrière-plan :", err);
      return relayError(res, err, "Échec du traitement de l'image");
    }
  }

  // POST /local/galleries/:slug/music — musique d'ambiance (MP3). Un décor,
  // pas une livraison : aucun traitement, le fichier est stocké tel quel.
  if (parts.length === 3 && parts[2] === "music" && req.method === "POST") {
    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_MUSIC_BYTES) return json(res, 413, { error: "Fichier trop volumineux (15 Mo maximum)" });

    let form;
    try {
      const body = await readBody(req);
      form = await nodeRequestToWebRequest(req, body).formData();
    } catch (err) {
      return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
    }
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });

    const name = String(file.name || "musique.mp3");
    const looksLikeMp3 = /\.mp3$/i.test(name) || /^audio\/(mpeg|mp3)$/i.test(file.type || "");
    if (!looksLikeMp3) return json(res, 400, { error: "Seul le format MP3 est accepté" });

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length === 0) return json(res, 400, { error: "Fichier vide" });
    if (buffer.length > MAX_MUSIC_BYTES) return json(res, 413, { error: "Fichier trop volumineux (15 Mo maximum)" });

    try {
      const result = await client.setMusic(slug, buffer, name);
      return json(res, 200, result);
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la musique");
    }
  }

  // POST /local/galleries/:slug/promo[/send] — promotion sur les tirages.
  if (parts[2] === "promo" && req.method === "POST" && (parts.length === 3 || (parts.length === 4 && parts[3] === "send"))) {
    const body = parts.length === 3 ? JSON.parse((await readBody(req)).toString("utf8") || "{}") : {};
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/promo${parts.length === 4 ? "/send" : ""}`, body));
    } catch (err) {
      return relayError(res, err, "La promotion n'a pas pu être enregistrée");
    }
  }

  // /local/galleries/:slug/delivery… — livraison des photos définitives.
  // L'envoi d'un fichier arrive brut (corps = le fichier, ?name=…) : on en
  // calcule le CRC-32 ici puis on le transmet au Worker.
  if (parts[2] === "delivery") {
    const base = `/api/admin/galleries/${encodeURIComponent(slug)}/delivery`;
    try {
      if (parts.length === 3 && req.method === "GET") return json(res, 200, await client.request("GET", base));
      if (parts.length === 3 && req.method === "POST") {
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        return json(res, 200, await client.request("POST", base, body));
      }
      if (parts.length === 4 && parts[3] === "files" && req.method === "POST") {
        const contentLength = Number(req.headers["content-length"] || 0);
        if (contentLength > MAX_DELIVERY_BYTES) return json(res, 413, { error: "Fichier trop volumineux (80 Mo maximum)" });
        const name = new URL(req.url, "http://x").searchParams.get("name") || "photo.jpg";
        let buffer;
        try {
          buffer = await readBody(req, MAX_DELIVERY_BYTES);
        } catch (err) {
          return json(res, err.status || 400, { error: err.status ? "Fichier trop volumineux (80 Mo maximum)" : "Fichier illisible" });
        }
        if (!buffer.length) return json(res, 400, { error: "Fichier vide" });
        const crc = crc32(buffer).toString(16).padStart(8, "0");
        const result = await client.request("PUT", `${base}/files?name=${encodeURIComponent(name)}&crc=${crc}`, buffer, true);
        // La HD retouchée remplace son épreuve dans la galerie et la boutique
        // (aperçus refaits, fichier d'impression) — au mieux : un échec ici
        // ne remet jamais en cause la livraison elle-même.
        let linked = null;
        try {
          linked = await linkDeliveredHd(client, slug, { fileId: result.file.id, name: result.file.name, buffer });
        } catch (err) {
          console.error(`HD ${name} non reliée à son épreuve :`, err.message || err);
        }
        return json(res, 201, { ...result, linked });
      }
      // POST …/delivery/files/:id/link { photoId? } — relier après coup une HD
      // déjà déposée : à la photo choisie, sinon d'après le nom ou l'heure de
      // prise de vue ; { photoId: "" } défait le lien.
      if (parts.length === 6 && parts[3] === "files" && parts[5] === "link" && req.method === "POST") {
        const fileId = decodeURIComponent(parts[4]);
        const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        if (body.photoId === "") {
          await client.request("POST", `${base}/files/${encodeURIComponent(fileId)}/link`, { photoId: "" });
          return json(res, 200, { linked: null });
        }
        const delivery = await client.request("GET", base);
        const file = delivery.files.find((f) => f.id === fileId);
        if (!file) return json(res, 404, { error: "Fichier introuvable" });
        const upstream = await client.rawGet(`${base}/files/${encodeURIComponent(fileId)}`);
        if (!upstream.ok) return json(res, upstream.status, { error: "Fichier introuvable" });
        const buffer = Buffer.from(await upstream.arrayBuffer());
        const linked = await linkDeliveredHd(client, slug, { fileId, name: file.name, buffer, photoId: typeof body.photoId === "string" ? body.photoId : undefined });
        return json(res, 200, { linked });
      }
      if (parts.length === 5 && parts[3] === "files" && req.method === "DELETE") {
        return json(res, 200, await client.request("DELETE", `${base}/files/${encodeURIComponent(decodeURIComponent(parts[4]))}`));
      }
    } catch (err) {
      return relayError(res, err, "La livraison n'a pas pu traiter la demande");
    }
  }

  // POST /local/galleries/:slug/music-choice — bibliothèque, lien Spotify &
  // co, ou aucune musique (le Worker valide le lien et le morceau).
  if (parts.length === 3 && parts[2] === "music-choice" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/music-choice`, body));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer ce choix de musique");
    }
  }

  // DELETE /local/galleries/:slug/music
  if (parts.length === 3 && parts[2] === "music" && req.method === "DELETE") {
    try {
      await client.deleteMusic(slug);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible de retirer la musique");
    }
  }

  // DELETE /local/galleries/:slug/background — retour à la couleur par défaut
  if (parts.length === 3 && parts[2] === "background" && req.method === "DELETE") {
    try {
      await client.resetBackground(slug);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible de réinitialiser l'arrière-plan");
    }
  }

  // POST /local/galleries/:slug/layout — mise en page proposée au client
  if (parts.length === 3 && parts[2] === "layout" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setLayout(slug, String(body.layout || ""));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la mise en page");
    }
  }

  // POST /local/galleries/:slug/presentation — style, polices, texte
  // d'accompagnement, photo de couverture, vidéo d'en-tête.
  if (parts.length === 3 && parts[2] === "presentation" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const allowed = ["theme", "titleFont", "bodyFont", "intro", "coverPhotoId", "headerVideo", "language"];
    const fields = {};
    for (const key of allowed) if (body[key] !== undefined) fields[key] = body[key];
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/presentation`, fields));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer la présentation");
    }
  }

  // POST /local/galleries/:slug/expiry — prolonger (ou retirer) la date
  // d'expiration, prévenir le client.
  if (parts.length === 3 && parts[2] === "expiry" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/expiry`, {
        expiresAt: body.expiresAt ?? null, notify: body.notify === true, note: typeof body.note === "string" ? body.note : "",
      }));
    } catch (err) {
      return relayError(res, err, "Impossible de modifier l'expiration");
    }
  }

  // POST /local/galleries/:slug/quota — forfait et prix du supplément
  if (parts.length === 3 && parts[2] === "quota" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      await client.setQuota(slug, body.includedPhotos, body.extraPhotoPrice);
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer le forfait");
    }
  }

  // POST /local/galleries/:slug/payments/:id/(received|cancel) — supplément
  // réglé en espèces ou par virement : reçu, ou demande annulée.
  if (parts.length === 5 && parts[2] === "payments" && ["received", "cancel"].includes(parts[4]) && req.method === "POST") {
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/payments/${encodeURIComponent(parts[3])}/${parts[4]}`, {}));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer ce paiement");
    }
  }

  // POST /local/galleries/:slug/supplement/remind — relancer le client.
  if (parts.length === 4 && parts[2] === "supplement" && parts[3] === "remind" && req.method === "POST") {
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/supplement/remind`, {}));
    } catch (err) {
      return relayError(res, err, "Impossible d'envoyer la relance");
    }
  }

  // POST /local/galleries/:slug/options — options proposées ou non ici.
  if (parts.length === 3 && parts[2] === "options" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/options`, { enabled: body.enabled === true }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer ce réglage");
    }
  }

  // POST /local/galleries/:slug/supplement/settle — supplément réglé hors
  // galerie (virement sur le compte du studio, espèces).
  if (parts.length === 4 && parts[2] === "supplement" && parts[3] === "settle" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    try {
      return json(res, 200, await client.request("POST", `/api/admin/galleries/${encodeURIComponent(slug)}/supplement/settle`, {
        method: String(body.method || ""),
        ...(Number.isFinite(body.amountCents) ? { amountCents: body.amountCents } : {}),
      }));
    } catch (err) {
      return relayError(res, err, "Impossible d'enregistrer ce règlement");
    }
  }

  // POST /local/galleries/:slug/photos  (une photo par requête, multipart)
  if (parts.length === 3 && parts[2] === "photos" && req.method === "POST") {
    let galleryInfo;
    try {
      galleryInfo = await client.getGallery(slug);
    } catch (err) {
      return relayError(res, err, "Galerie introuvable");
    }

    const contentLength = Number(req.headers["content-length"] || 0);
    if (contentLength > MAX_UPLOAD_BYTES) return json(res, 413, { error: "Fichier trop volumineux" });

    const release = await acquireUploadSlot();
    try {
    let form;
    try {
      const body = await readBody(req);
      form = await nodeRequestToWebRequest(req, body).formData();
    } catch (err) {
      return json(res, err.status || 400, { error: err.status ? err.message : "Fichier illisible" });
    }

    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function") return json(res, 400, { error: "Aucun fichier reçu" });
    const position = formPosition(form, galleryInfo.photos.length);
    const watermarkText = galleryInfo.gallery.watermark_text || (await brandFor(client));

    try {
      const input = Buffer.from(await file.arrayBuffer());
      // Heure de prise de vue : sert à retrouver l'épreuve d'une HD livrée
      // renommée à l'export (voir lib/hdmatch.mjs).
      const takenAt = await sharp(input).metadata().then((m) => takenAtFromExif(m.exif)).catch(() => null);
      const proofMax = await proofMaxFor(client);
      const { photo, tiles, stats } = await withProcessingSlot(() =>
        processPhoto(input, {
          galleryId: galleryInfo.gallery.id,
          forensicKey: config.forensicKey,
          watermarkText,
          lang: galleryLang(galleryInfo),
          maxWidth: Number(form.get("maxWidth")) || proofMax,
          quality: Number(form.get("quality")) || DEFAULTS.quality,
          opacity: Number(form.get("opacity")) || DEFAULTS.opacity,
          position,
        })
      );

      // Nom du fichier d'origine : sert à retrouver la sélection du client
      // dans Lightroom (« Copier pour Lightroom » dans l'admin).
      await client.addPhoto(slug, { ...photo, takenAt, sourceName: String(file.name || "").slice(0, 200) });
      for (const tile of tiles) {
        await client.putTile(photo.id, tile.level, tile.col, tile.row, tile.buffer);
      }
      // Pas de fichier d'impression à partir de l'épreuve importée : la
      // boutique de tirages n'imprime que les photos HD livrées (le fichier
      // du labo est tiré de la HD quand elle est reliée à sa photo, voir
      // linkDelivered plus bas).
      // Salle de presse : l'original HD est gardé tel quel (crédit, licence et
      // refus de l'IA y sont écrits au téléchargement, pour chaque
      // destinataire), avec les légendes déjà saisies dans le fichier et la
      // carte de son en-tête (voir lib/pressmeta.mjs et worker/src/press.js).
      if (galleryInfo.gallery.kind === "press") {
        const base = `/api/admin/press/${encodeURIComponent(slug)}/photos/${encodeURIComponent(photo.id)}`;
        const name = String(file.name || `${photo.id}.jpg`).slice(0, 200);
        await client.request("PUT", `${base}/hd?name=${encodeURIComponent(name)}`, input, true);
        const layout = headerMap(input);
        await client.request("POST", `${base}/meta`, { ...readPressMeta(input), layout, fullCrc: layout ? undefined : zlib.crc32(input) >>> 0 });
      }

      return json(res, 201, { photo, blocks: stats.blocks, name: file.name || "" });
    } catch (err) {
      console.error(`Échec du traitement de ${file.name || "?"} :`, err);
      return relayError(res, err, `Échec du traitement de ${file.name || "cette photo"}`);
    }
    } finally {
      release();
    }
  }

  // DELETE /local/galleries/:slug/photos/:photoId
  if (parts.length === 4 && parts[2] === "photos" && req.method === "DELETE") {
    try {
      await client.deletePhoto(slug, decodeURIComponent(parts[3]));
      return json(res, 200, { ok: true });
    } catch (err) {
      return relayError(res, err, "Impossible de supprimer la photo");
    }
  }

  return json(res, 404, { error: "Route inconnue" });
}

// Profil du compte connecté (nom du studio, sous-domaine), mis en cache par
// jeton pour ne pas rappeler /me à chaque photo ou à chaque lien. Invalidé
// dès que le compte modifie l'un de ces réglages.
const profileCache = new Map(); // jeton -> photographer
async function profileFor(client) {
  if (profileCache.has(client.token)) return profileCache.get(client.token);
  try {
    const { photographer } = await client.me();
    profileCache.set(client.token, photographer);
    return photographer;
  } catch {
    return null;
  }
}

// Fichier d'impression : orientation corrigée, sRGB, au plus 7200 px de
// côté (≈ 60 × 90 cm à 200 ppp, de quoi couvrir tous les formats proposés),
// JPEG de haute qualité. Les métadonnées (GPS, appareil…) sont retirées.
const PRINT_MASTER_MAX = 7200;
// Position envoyée avec une photo ; 0 est valable (première photo, renvoyée
// après un échec), seule une valeur absente ou illisible prend la suite.
function formPosition(form, fallback) {
  const raw = form.get("position");
  return raw !== null && raw !== "" && Number.isInteger(Number(raw)) ? Number(raw) : fallback;
}

// Une HD livrée remplace son épreuve : aperçus filigranés refaits à partir
// de la retouche (même identifiant de photo, donc même empreinte, sélection
// et commentaires gardés), puis fichier d'impression = la HD. Renvoie
// { photoId, number, by } ou null si aucune épreuve ne correspond sûrement.
async function linkDeliveredHd(client, slug, { fileId, name, buffer, photoId }) {
  const info = await client.getGallery(slug);
  let photo;
  let by = "manual";
  if (photoId !== undefined) {
    photo = info.photos.find((p) => p.id === photoId);
    if (!photo) throw Object.assign(new Error("Photo introuvable"), { status: 404 });
  } else {
    const takenAt = await sharp(buffer).metadata().then((m) => takenAtFromExif(m.exif)).catch(() => null);
    const match = matchDeliveredFile({ name, takenAt }, info.photos, { fileId });
    if (!match) return null;
    photo = match.photo;
    by = match.by;
  }
  const watermarkText = info.gallery.watermark_text || (await brandFor(client));
  const proofMax = await proofMaxFor(client);
  const base = `/api/admin/galleries/${encodeURIComponent(slug)}/delivery/files/${encodeURIComponent(fileId)}/link`;
  await withProcessingSlot(async () => {
    const { photo: proof, tiles } = await processPhoto(buffer, {
      galleryId: info.gallery.id, forensicKey: config.forensicKey, watermarkText, position: photo.position, photoId: photo.id,
      lang: galleryLang(info), maxWidth: proofMax,
    });
    // Dimensions d'abord (les tuiles sont vérifiées contre la grille de la
    // photo), puis les tuiles retouchées, puis le fichier d'impression.
    await client.request("POST", base, {
      photoId: photo.id, width: proof.width, height: proof.height, cols: proof.cols, rows: proof.rows,
      previewWidth: proof.previewWidth, previewHeight: proof.previewHeight,
    });
    for (const tile of tiles) await client.putTile(photo.id, tile.level, tile.col, tile.row, tile.buffer);
    await client.putOriginal(photo.id, await makePrintMaster(buffer));
  });
  return { photoId: photo.id, number: info.photos.indexOf(photo) + 1, by };
}

async function makePrintMaster(input) {
  return sharp(input)
    .rotate()
    .resize({ width: PRINT_MASTER_MAX, height: PRINT_MASTER_MAX, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    // Sans optimisation du codage : avec elle, tout le fichier codé reste en
    // mémoire avant l'écriture (≈ 560 Mo au pic pour 45 Mpx, contre ≈ 175 Mo
    // sans) — de quoi faire tomber une instance de 512 Mo. Même qualité, fichier
    // ≈ 5 % plus lourd.
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", optimiseCoding: false })
    .toBuffer();
}

// Lance la galerie de démonstration d'un compte (voir lib/demo.mjs) ; null
// si elle existe déjà ou n'a pas pu être créée — jamais une erreur.
async function startDemo(client, photographer) {
  try {
    const demo = await createDemoGallery(client, {
      api: config.api, forensicKey: config.forensicKey,
      studioName: (photographer && photographer.studioName) || config.brand,
      language: photographer && ["en", "nl"].includes(photographer.uiLanguage) ? photographer.uiLanguage : "fr",
      slot: withProcessingSlot,
    });
    if (demo) demo.done.catch((err) => console.error("Démo :", err));
    return demo;
  } catch (err) {
    console.error("Démo non créée :", err);
    return null;
  }
}

// Marque par défaut du filigrane : celle du studio du compte connecté, avec
// GALERIE_BRAND comme filet de secours (utile en développement local).
// Taille des épreuves (côté le plus long), réglée dans Paramètres :
// standard 1600 px, réduite 1200 px, petite 900 px. Plus l'épreuve est
// petite, moins une copie « nettoyée » par une IA vaut quelque chose.
const PROOF_SIZES = { standard: 1600, reduced: 1200, small: 900 };
async function proofMaxFor(client) {
  const photographer = await profileFor(client);
  return PROOF_SIZES[photographer && photographer.proofSize] || DEFAULTS.maxWidth;
}

// Langue de la galerie (celle que voit le client) : celle de la mention
// légale du filigrane.
function galleryLang(info) {
  const lang = info && info.gallery && info.gallery.presentation && info.gallery.presentation.language;
  return ["fr", "en", "nl"].includes(lang) ? lang : "fr";
}

async function brandFor(client) {
  const photographer = await profileFor(client);
  return (photographer && photographer.studioName) || config.brand;
}

// Lien à transmettre au client : l'adresse du studio si un sous-domaine est
// réglé (julie.holypixx.com/?g=…), sinon le site principal (GALERIE_SITE),
// sinon un lien relatif.
async function linkFor(client, slug) {
  const photographer = await profileFor(client);
  if (photographer && photographer.subdomain && config.studioDomain) {
    return `https://${photographer.subdomain}.${config.studioDomain}/?g=${encodeURIComponent(slug)}`;
  }
  return config.site ? `${config.site}?g=${encodeURIComponent(slug)}` : `?g=${encodeURIComponent(slug)}`;
}

/* ---------- Serveur ---------- */

const server = createServer(async (req, res) => {
  // « //chemin » se lirait comme une adresse sans protocole (et ferait
  // planter le serveur) : les barres de tête sont ramenées à une seule.
  const url = new URL(String(req.url || "/").replace(/^\/+/, "/"), `http://${HOST}`);
  try {
    if (url.pathname.startsWith("/local/")) {
      await handleApi(req, res, { pathname: url.pathname.slice("/local".length) || "/", search: url.search });
    } else {
      await serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error("Erreur non gérée :", err);
    json(res, 500, { error: "Erreur interne" });
  }
});

// Délais adaptés à un hébergement derrière un proxy (Render) et à de gros
// fichiers envoyés depuis une connexion lente :
// - keepAliveTimeout plus long que celui du proxy, sinon Node ferme une
//   connexion que le proxy réutilise au même instant (502) ;
// - headersTimeout au-delà de keepAliveTimeout, comme Node l'exige ;
// - requestTimeout de 30 min : par défaut, Node coupe en 408 toute requête
//   reçue en plus de 5 min, ce qui arrive vite avec deux photos de 25 Mo
//   envoyées en même temps sur une petite connexion montante.
server.keepAliveTimeout = 120_000;
server.headersTimeout = 125_000;
server.requestTimeout = 30 * 60_000;

server.listen(PORT, HOST, () => {
  console.log(`Interface d'administration sur http://${HOST}:${PORT}`);
  console.log(`Worker : ${config.api}`);
  if (!config.site) {
    console.log(`GALERIE_SITE n'est pas défini : les liens client seront relatifs (« ?g=… »).`);
  }
});
