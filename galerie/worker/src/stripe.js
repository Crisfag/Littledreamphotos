// Client HTTP minimal vers l'API Stripe — pas le SDK officiel (pensé pour
// Node, pas pour l'environnement Workers), seulement les quelques appels
// dont ce projet a besoin : comptes Connect (Express), liens d'onboarding,
// et vérification de signature de webhook. Tout en WebCrypto/fetch natifs.

const API_BASE = "https://api.stripe.com/v1";
// Épinglée : une nouvelle version de l'API Stripe ne doit jamais changer le
// comportement de ce code sous nos pieds sans qu'on le décide explicitement.
const API_VERSION = "2024-06-20";

// Stripe attend un corps `application/x-www-form-urlencoded`, avec les
// objets imbriqués à plat façon `capabilities[card_payments][requested]`,
// et les tableaux indexés façon `line_items[0][quantity]`.
function flatten(params, prefix, out) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        const indexed = `${name}[${i}]`;
        if (item && typeof item === "object") flatten(item, indexed, out);
        else out.push(`${encodeURIComponent(indexed)}=${encodeURIComponent(String(item))}`);
      });
    } else if (value && typeof value === "object") {
      flatten(value, name, out);
    } else {
      out.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
    }
  }
  return out;
}

// Toutes les requêtes se font sur le compte PLATEFORME (jamais d'en-tête
// Stripe-Account) : les comptes connectés des photographes sont toujours
// désignés par leur identifiant dans le corps de la requête (`account`,
// `transfer_data.destination`, …), jamais par une charge agissant
// directement sur leur compte — voir `createCheckoutSession`.
async function stripeRequest(env, method, path, params, { idempotencyKey = "" } = {}) {
  if (!env.STRIPE_SECRET_KEY) {
    const err = new Error("STRIPE_SECRET_KEY n'est pas configurée");
    err.stripeNotConfigured = true;
    throw err;
  }
  const body = params ? flatten(params, "", []).join("&") : undefined;
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
      "Stripe-Version": API_VERSION,
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error?.message || `Stripe a refusé la requête (HTTP ${response.status})`);
    err.stripeStatus = response.status;
    err.stripeCode = data?.error?.code;
    throw err;
  }
  return data;
}

// Compte « Express » : Stripe héberge lui-même toute la vérification
// d'identité et la saisie du RIB — on ne voit jamais ces informations.
// Pays proposés au photographe (celui de son activité et de son compte
// bancaire). Stripe exige le pays à la création d'un compte Express et ne
// permet plus de le changer ensuite : on le demande avant d'ouvrir Stripe.
export const CONNECT_COUNTRIES = ["BE", "FR", "LU", "NL", "DE", "CH", "ES", "IT", "PT", "AT", "IE"];

export function createConnectAccount(env, photographer, country = "BE") {
  return stripeRequest(env, "POST", "/accounts", {
    type: "express",
    country: CONNECT_COUNTRIES.includes(country) ? country : "BE",
    email: photographer.email,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
  });
}

// Lien à usage unique (quelques minutes) vers le formulaire Stripe hébergé.
// `refreshUrl` est rouvert par Stripe si le lien a expiré avant d'être
// utilisé ; `returnUrl` une fois l'étape terminée (pas forcément complète :
// il faut relire le compte pour savoir si les paiements sont vraiment actifs).
export function createAccountLink(env, accountId, { returnUrl, refreshUrl }) {
  return stripeRequest(env, "POST", "/account_links", {
    account: accountId,
    return_url: returnUrl,
    refresh_url: refreshUrl,
    type: "account_onboarding",
  });
}

// Supprime un compte Express de la plateforme (seulement un compte jamais
// activé : ouvert dans le mauvais pays et abandonné en cours d'inscription).
export function deleteConnectAccount(env, accountId) {
  return stripeRequest(env, "DELETE", `/accounts/${encodeURIComponent(accountId)}`);
}

export function retrieveAccount(env, accountId) {
  return stripeRequest(env, "GET", `/accounts/${encodeURIComponent(accountId)}`);
}

// Page de paiement hébergée par Stripe, pour UNE fois (mode "payment", pas
// un abonnement). Depuis septembre 2026, Stripe n'autorise plus les charges
// directes (Stripe-Account) sur les comptes Connect Express des nouvelles
// plateformes — voir Santé → Indicateurs dans le Dashboard Stripe. On passe
// donc par une CHARGE DE DESTINATION : la session est créée sur LA
// PLATEFORME (pas d'en-tête Stripe-Account ici), et `transfer_data.destination`
// dit à Stripe de transférer automatiquement le montant au photographe une
// fois le paiement encaissé — toujours 100 %, sans `application_fee_amount`
// (aucune commission de plateforme). C'est la plateforme qui règle les frais
// Stripe, comme l'exige ce nouveau mode. On ne précise pas
// `payment_method_types` : une session Checkout propose déjà, sans qu'on ait
// à le demander, tout ce qui est activé sur le compte plateforme pour cette
// devise (carte, portefeuilles comme Apple Pay, etc.).
//
// `applicationFeeCents` : frais de paiement retenus sur la vente pour couvrir
// les frais Stripe que paie la plateforme (voir fees.js). Le reste du
// montant part au photographe.
//
// `expiresAt` (facultatif, epoch secondes, 30 min à 24 h) : la session ne
// peut plus être payée après — sert aux réservations, dont le créneau
// n'est bloqué qu'un temps. `customerEmail` pré-remplit l'e-mail du payeur.
//
// `lineItems` (facultatif) : plusieurs lignes [{ name, unitAmountCents,
// quantity }] au lieu de label/unitAmountCents/quantity (suppléments et
// options payantes sur une même page de paiement).
export function createCheckoutSession(env, connectedAccountId, { label, unitAmountCents, quantity, lineItems, successUrl, cancelUrl, metadata, applicationFeeCents = 0, expiresAt, customerEmail, locale }) {
  const items = lineItems && lineItems.length ? lineItems : [{ name: label, unitAmountCents, quantity }];
  return stripeRequest(env, "POST", "/checkout/sessions", {
    mode: "payment",
    line_items: items.map((item) => ({
      price_data: {
        currency: "eur",
        unit_amount: item.unitAmountCents,
        product_data: { name: item.name },
      },
      quantity: item.quantity,
    })),
    payment_intent_data: {
      transfer_data: { destination: connectedAccountId },
      ...(applicationFeeCents > 0 ? { application_fee_amount: applicationFeeCents } : {}),
    },
    // "Managed Payments" (activé par défaut sur les comptes Stripe récents)
    // est incompatible avec transfer_data ci-dessus — Stripe refuse la
    // requête tant qu'on ne le désactive pas explicitement pour cette
    // session, qui doit rester gérée "à l'ancienne" (Connect classique).
    managed_payments: { enabled: false },
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata,
    ...(expiresAt ? { expires_at: expiresAt } : {}),
    ...(customerEmail ? { customer_email: customerEmail } : {}),
    // Page de paiement dans la langue de la galerie (sinon celle du navigateur).
    ...(locale ? { locale } : {}),
  });
}

// Ferme une page de paiement encore ouverte : elle ne peut plus être
// payée. Stripe refuse si elle vient d'être payée (ou a déjà expiré).
export function expireCheckoutSession(env, sessionId) {
  return stripeRequest(env, "POST", `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`);
}

// Commande d'une famille (module scolaire) : plusieurs articles, charge de
// destination vers le photographe comme pour les tirages, adresse de
// livraison demandée par Stripe seulement pour un envoi à domicile.
export function createSchoolCheckout(env, connectedAccountId, { lineItems, email, collectShipping, successUrl, cancelUrl, metadata, applicationFeeCents = 0, locale }) {
  return stripeRequest(env, "POST", "/checkout/sessions", {
    mode: "payment",
    line_items: lineItems.map((item) => ({
      price_data: { currency: "eur", unit_amount: item.unitAmountCents, product_data: { name: item.name } },
      quantity: item.quantity,
    })),
    ...(email ? { customer_email: email } : {}),
    ...(collectShipping ? { shipping_address_collection: { allowed_countries: ["BE", "FR", "LU", "NL", "DE"] } } : {}),
    payment_intent_data: {
      transfer_data: { destination: connectedAccountId },
      ...(applicationFeeCents > 0 ? { application_fee_amount: applicationFeeCents } : {}),
      metadata,
    },
    managed_payments: { enabled: false },
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata,
    // Langue de la page de paiement : celle de l'espace famille.
    ...(locale ? { locale } : {}),
  });
}

// Abonnement Holypixx du photographe (formule mensuelle), payé à la
// PLATEFORME : pas de transfert, pas de compte connecté. Le prix est créé à
// la volée (price_data + recurring). La formule voyage dans les métadonnées
// de la session et de l'abonnement, relues par le webhook.
export function createSubscriptionCheckout(env, { photographerId, email, customerId, planKey, label, unitAmountCents, interval = "month", trialDays = 0, couponId = "", successUrl, cancelUrl, locale }) {
  // Essai et coupon voyagent dans les métadonnées de la session : le
  // webhook s'en sert pour marquer l'essai consommé et la place Fondateurs.
  const flags = { trial: trialDays > 0 ? "1" : "0", founder: couponId ? "1" : "0" };
  return stripeRequest(env, "POST", "/checkout/sessions", {
    mode: "subscription",
    line_items: [{
      price_data: {
        currency: "eur",
        unit_amount: unitAmountCents,
        recurring: { interval: interval === "year" ? "year" : "month" },
        product_data: { name: label },
      },
      quantity: 1,
    }],
    client_reference_id: photographerId,
    ...(customerId ? { customer: customerId } : { customer_email: email }),
    metadata: { photographer_id: photographerId, plan: planKey, ...flags },
    subscription_data: {
      metadata: { photographer_id: photographerId, plan: planKey },
      ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
    },
    // Stripe refuse de combiner un coupon imposé et la saisie d'un code promo.
    ...(couponId ? { discounts: [{ coupon: couponId }] } : { allow_promotion_codes: true }),
    success_url: successUrl,
    cancel_url: cancelUrl,
    ...(locale ? { locale } : {}),
  });
}

// Coupon à identifiant fixe (offre Fondateurs), créé au premier usage. Un
// coupon déjà existant n'est pas une erreur ; ses conditions ne changent
// plus une fois créé (Stripe ne permet de modifier que son nom).
export async function ensureCoupon(env, coupon) {
  try {
    await stripeRequest(env, "POST", "/coupons", coupon);
  } catch (err) {
    if (err.stripeCode !== "resource_already_exists") throw err;
  }
}

// Crédit sur le solde d'un client de la plateforme (parrainage) : Stripe le
// déduit tout seul de ses prochaines factures d'abonnement. La clé
// d'idempotence empêche de créditer deux fois la même récompense.
export function creditCustomerBalance(env, customerId, { amountCents, description, idempotencyKey }) {
  return stripeRequest(env, "POST", `/customers/${encodeURIComponent(customerId)}/balance_transactions`, {
    amount: -Math.abs(Math.round(amountCents)),
    currency: "eur",
    description,
  }, { idempotencyKey });
}

// Portail client Stripe : changer de carte, de formule, télécharger ses
// factures, résilier. Nécessite d'avoir enregistré une fois la
// configuration du portail dans le tableau de bord Stripe.
export function createBillingPortalSession(env, { customerId, returnUrl }) {
  return stripeRequest(env, "POST", "/billing_portal/sessions", { customer: customerId, return_url: returnUrl });
}

// Relit une session — utilisée pour vérifier son statut si jamais le webhook
// tardait, jamais comme seule source de vérité (voir schema.sql). Vit sur la
// plateforme (charge de destination, voir plus haut), donc sans Stripe-Account.
export function retrieveCheckoutSession(env, sessionId, { expandSubscription = false } = {}) {
  const expand = expandSubscription ? "?expand%5B%5D=subscription" : "";
  return stripeRequest(env, "GET", `/checkout/sessions/${encodeURIComponent(sessionId)}${expand}`);
}

// Abonnements Holypixx d'un photographe, retrouvés par la métadonnée posée à
// la création (voir createSubscriptionCheckout) : sert à rattraper un webhook
// manqué. L'index de recherche de Stripe peut avoir une minute de retard.
export async function searchPhotographerSubscriptions(env, photographerId) {
  const query = encodeURIComponent(`metadata['photographer_id']:'${String(photographerId).replace(/'/g, "")}'`);
  const result = await stripeRequest(env, "GET", `/subscriptions/search?query=${query}&limit=10`);
  return result?.data || [];
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Vérifie l'en-tête Stripe-Signature d'un webhook : décompose `t=…,v1=…`,
// recalcule le HMAC-SHA256 attendu sur `${t}.${payload}` (le corps brut, tel
// que reçu — jamais reparsé puis réencodé, ce qui changerait la signature),
// compare à temps constant, et rejette un évènement trop ancien (rejeu).
export async function verifyStripeSignature(payload, header, secret, toleranceSeconds = 300) {
  if (!header || !secret) return false;
  // Stripe peut envoyer plusieurs signatures v1 (secret renouvelé, ancien
  // encore valide quelques heures) : une seule qui correspond suffit.
  let timestamp = NaN;
  const signatures = [];
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=");
    if (k === "t") timestamp = Number(v);
    else if (k === "v1" && v) signatures.push(v);
  }
  if (!Number.isFinite(timestamp) || !signatures.length) return false;
  if (Math.abs(Date.now() / 1000 - timestamp) > toleranceSeconds) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const expected = toHex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`))
  );

  return signatures.some((signature) => {
    if (expected.length !== signature.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    return diff === 0;
  });
}
