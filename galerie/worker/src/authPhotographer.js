// Comptes photographes : inscription, connexion, session.
//
// Jetons signés avec AUTH_SECRET — une clé distincte de TOKEN_SECRET (sessions
// client d'une galerie) : même en cas d'erreur de câblage, un jeton de session
// client ne peut jamais être rejoué comme jeton d'administration, et
// inversement, puisque les deux sont signés avec des clés différentes.

import { recordReferral } from "./referral.js";
import { json, fail } from "./http.js";
import { TERMS_VERSION } from "./privacy.js";
import { feeRuleForAdmin } from "./fees.js";
import { schoolEnabled, schoolLaunched } from "./subscription.js";
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  hashValue,
  hashToken,
  randomBytes,
  b64url,
} from "./auth.js";
import { sendPasswordResetEmail } from "./notify.js";
import { uiLanguageOf, photographerMailLanguage } from "./i18n.js";
import { confirmEmailChange } from "./account.js";
import { signupAttribution } from "./funnel.js";

// Outil utilisé au long cours (CLI, admin locale) plutôt qu'une session web
// ponctuelle : durée de vie longue, à l'image d'un jeton d'API.
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 jours
const MAX_FAILED_LOGINS = 10;
const FAILED_WINDOW_SECONDS = 15 * 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TTL_SECONDS = 30 * 60; // 30 minutes
const RESET_COOLDOWN_SECONDS = 2 * 60; // au plus un e-mail toutes les 2 min

function now() {
  return Math.floor(Date.now() / 1000);
}

function newId() {
  return `pho_${b64url(randomBytes(9))}`;
}

function newResetId() {
  return `rst_${b64url(randomBytes(9))}`;
}

async function logAuth(env, { emailHash, event, ipHash }) {
  await env.DB.prepare(
    `INSERT INTO auth_log (email_hash, event, ip_hash, ts) VALUES (?, ?, ?, ?)`
  )
    .bind(emailHash, event, ipHash || "", now())
    .run();
}

async function tooManyFailures(env, emailHash) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM auth_log
     WHERE email_hash = ? AND event = 'login_failed' AND ts > ?`
  )
    .bind(emailHash, now() - FAILED_WINDOW_SECONDS)
    .first();
  return (row?.n || 0) >= MAX_FAILED_LOGINS;
}

// Toute ouverture de session (inscription, connexion, nouveau mot de passe)
// est notée : la propriétaire repère ainsi les comptes inactifs.
async function issueSession(env, photographer) {
  await env.DB.prepare("UPDATE photographers SET last_login_at = ? WHERE id = ?").bind(now(), photographer.id).run();
  return signToken(env.AUTH_SECRET, {
    typ: "photographer",
    sub: photographer.id,
    exp: now() + SESSION_TTL_SECONDS,
  });
}

function profileOf(photographer, env) {
  return {
    id: photographer.id,
    email: photographer.email,
    firstName: photographer.first_name || "",
    lastName: photographer.last_name || "",
    studioName: photographer.studio_name || "",
    // Langue de l'espace photographe ('fr', 'en' ou 'nl', voir i18n.js).
    uiLanguage: uiLanguageOf(photographer.ui_language),
    stripeConnected: Boolean(photographer.stripe_account_id),
    stripeChargesEnabled: Boolean(photographer.stripe_charges_enabled),
    billingCompanyName: photographer.billing_company_name || "",
    billingAddress: photographer.billing_address || "",
    billingVatNumber: photographer.billing_vat_number || "",
    billingIban: photographer.billing_iban || "",
    // Suppléments réglés sans carte (offlinepay.js).
    offlineCash: Boolean(photographer.offline_cash),
    offlineCashAddress: photographer.offline_cash_address || "",
    offlineTransfer: Boolean(photographer.offline_transfer),
    defaultLayout: photographer.default_layout || "grille",
    proofSize: ["reduced", "small"].includes(photographer.proof_size) ? photographer.proof_size : "standard",
    consentInGallery: photographer.consent_in_gallery !== 0,
    digest: photographer.digest_opt_out !== 1,
    defaultTheme: photographer.default_theme || "classique",
    remindersEnabled: photographer.reminders_enabled !== 0,
    unpaidRemindersEnabled: photographer.unpaid_reminders_enabled !== 0,
    subdomain: photographer.subdomain || "",
    studioDomain: env?.STUDIO_DOMAIN || "",
    // Donne droit à l'onglet Admin (toutes galeries/comptes confondus, voir
    // owner.js) côté interface — purement indicatif ici : chaque route
    // /api/owner/* revérifie elle-même l'e-mail côté serveur, jamais sur la
    // seule foi de ce champ renvoyé au client.
    isOwner: Boolean(env?.OWNER_EMAIL) && photographer.email === env.OWNER_EMAIL,
    // Frais de paiement retenus sur chaque vente en ligne (voir fees.js).
    paymentFee: env ? feeRuleForAdmin(env, photographer) : null,
    // Onglet « Écoles & clubs » : formule qui l'inclut, module ouvert à tous
    // (présentation des formules), ou propriétaire (pour le préparer).
    schoolTab: Boolean(env) && (schoolEnabled(env, photographer) || schoolLaunched(env)),
  };
}

async function signup(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const studioName = String(body.studioName || "").slice(0, 120);
  const firstName = String(body.firstName || "").slice(0, 80);
  const lastName = String(body.lastName || "").slice(0, 80);

  if (!EMAIL_RE.test(email)) return fail(400, "Adresse e-mail invalide");
  if (password.length < 10) return fail(400, "Mot de passe trop court (10 caractères minimum)");

  const existing = await env.DB.prepare("SELECT id FROM photographers WHERE email = ?")
    .bind(email)
    .first();
  if (existing) return fail(409, "Un compte existe déjà avec cette adresse e-mail");

  const { hash, salt } = await hashPassword(password);
  const id = newId();
  const attribution = signupAttribution(body);

  await env.DB.prepare(
    `INSERT INTO photographers (id, email, password_hash, password_salt, studio_name, first_name, last_name, created_at, terms_accepted_at, terms_version, ui_language,
       signup_page, signup_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    // Acceptation des conditions et de la politique de confidentialité :
    // exigée par l'écran d'inscription (admin-server), horodatée ici avec la
    // version des textes acceptés.
    .bind(id, email, hash, salt, studioName, firstName, lastName, now(),
      body.acceptTerms === true ? now() : null, body.acceptTerms === true ? TERMS_VERSION : "",
      // Langue de l'espace photographe, choisie à l'inscription (page /en/).
      uiLanguageOf(body.language),
      // Page du site et source d'arrivée (parcours d'inscription, funnel.js).
      attribution.page, attribution.source)
    .run();

  // Lien de parrainage : un code inconnu est ignoré, l'inscription aboutit.
  if (body.referralCode) await recordReferral(env, id, body.referralCode).catch(() => false);

  const photographer = { id, email, studio_name: studioName, first_name: firstName, last_name: lastName, ui_language: uiLanguageOf(body.language) };
  const token = await issueSession(env, photographer);
  return json(
    { token, expiresIn: SESSION_TTL_SECONDS, photographer: profileOf(photographer, env) },
    { status: 201 }
  );
}

async function login(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ipHash = await hashValue(ip, env.AUTH_SECRET);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const emailHash = await hashValue(email, env.AUTH_SECRET);

  if (await tooManyFailures(env, emailHash)) {
    return fail(429, "Trop de tentatives. Réessayez dans quelques minutes.");
  }

  const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE email = ?")
    .bind(email)
    .first();

  // Même message d'erreur si le compte n'existe pas ou si le mot de passe est
  // faux : inutile de confirmer à un inconnu qu'un compte existe.
  const ok = photographer
    ? await verifyPassword(password, photographer.password_hash, photographer.password_salt)
    : false;

  if (!ok) {
    await logAuth(env, { emailHash, event: "login_failed", ipHash });
    return fail(401, "E-mail ou mot de passe incorrect");
  }

  await logAuth(env, { emailHash, event: "login", ipHash });
  const token = await issueSession(env, photographer);
  return json({ token, expiresIn: SESSION_TTL_SECONDS, photographer: profileOf(photographer, env) });
}

// Utilisé par admin.js pour vérifier une requête et en extraire le
// photographe appelant — c'est la base du cloisonnement des données.
export async function authenticatePhotographer(request, env) {
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const payload = await verifyToken(env.AUTH_SECRET, token);
  if (!payload || payload.typ !== "photographer" || !payload.sub) return null;
  return payload.sub;
}

async function me(request, env) {
  const photographerId = await authenticatePhotographer(request, env);
  if (!photographerId) return fail(401, "Session invalide");
  const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?")
    .bind(photographerId)
    .first();
  if (!photographer) return fail(401, "Session invalide");
  return json({ photographer: profileOf(photographer, env) });
}

// Comme pour le mot de passe d'une galerie : jamais de confirmation ou
// d'infirmation de l'existence d'un compte à qui n'a pas déjà les moyens de
// se connecter. Toujours la même réponse, que l'e-mail corresponde à un
// compte ou non, et qu'un e-mail soit réellement reparti ou non (cooldown,
// Resend non configuré…).
async function forgotPassword(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }
  const email = String(body.email || "").trim().toLowerCase();
  const reply = json({ ok: true, message: "Si un compte existe avec cette adresse, un lien vient d'être envoyé." });
  if (!EMAIL_RE.test(email)) return reply;

  const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE email = ?")
    .bind(email)
    .first();
  if (!photographer) return reply;

  ctx.waitUntil(
    (async () => {
      const recent = await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM password_resets WHERE photographer_id = ? AND created_at > ?`
      )
        .bind(photographer.id, now() - RESET_COOLDOWN_SECONDS)
        .first();
      if ((recent?.n || 0) > 0) return;

      const token = b64url(randomBytes(24));
      const tokenHash = await hashToken(token, env.AUTH_SECRET);
      await env.DB.prepare(
        `INSERT INTO password_resets (id, photographer_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
        .bind(newResetId(), photographer.id, tokenHash, now() + RESET_TTL_SECONDS, now())
        .run();

      const adminUrl = env.ADMIN_URL || "";
      const resetUrl = adminUrl ? `${adminUrl.replace(/\/$/, "")}/?reset=${token}` : "";
      await sendPasswordResetEmail(env, {
        lang: photographerMailLanguage(photographer.ui_language),
        to: photographer.email,
        studioName: photographer.studio_name,
        resetUrl,
        ts: now(),
      });
    })()
  );

  return reply;
}

async function resetPassword(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }
  const token = String(body.token || "");
  const password = String(body.password || "");
  if (!token) return fail(400, "Lien invalide ou expiré");
  if (password.length < 10) return fail(400, "Mot de passe trop court (10 caractères minimum)");

  const tokenHash = await hashToken(token, env.AUTH_SECRET);
  const reset = await env.DB.prepare(
    `SELECT pr.id AS reset_id, pr.expires_at, pr.used_at, p.*
     FROM password_resets pr JOIN photographers p ON p.id = pr.photographer_id
     WHERE pr.token_hash = ?`
  )
    .bind(tokenHash)
    .first();

  if (!reset || reset.used_at != null || reset.expires_at < now()) {
    return fail(400, "Lien invalide ou expiré");
  }

  const { hash, salt } = await hashPassword(password);
  await env.DB.prepare("UPDATE photographers SET password_hash = ?, password_salt = ? WHERE id = ?")
    .bind(hash, salt, reset.id)
    .run();
  await env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?")
    .bind(now(), reset.reset_id)
    .run();

  // `reset` porte déjà toutes les colonnes de la ligne photographe (jointure
  // `p.*`) : pas besoin d'un objet à part, et ça reste correct sans y penser
  // à chaque nouvelle colonne ajoutée à la table.
  const sessionToken = await issueSession(env, reset);
  return json({ token: sessionToken, expiresIn: SESSION_TTL_SECONDS, photographer: profileOf(reset, env) });
}

export async function handleAuth(request, env, ctx, path) {
  const parts = path.split("/").filter(Boolean); // api, auth, action
  const action = parts[2];
  if (action === "signup" && request.method === "POST") return signup(request, env);
  if (action === "login" && request.method === "POST") return login(request, env);
  if (action === "me" && request.method === "GET") return me(request, env);
  if (action === "forgot-password" && request.method === "POST") return forgotPassword(request, env, ctx);
  if (action === "reset-password" && request.method === "POST") return resetPassword(request, env);
  if (action === "confirm-email" && request.method === "POST") return confirmEmailChange(request, env);
  return fail(404, "Route inconnue");
}
