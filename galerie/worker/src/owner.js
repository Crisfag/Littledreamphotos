// Page propriétaire : vue d'ensemble de toute la plateforme, tous
// photographes confondus (comptes créés, activité, argent qui transite) —
// jamais accessible à un compte normal, même en connaissant les URLs.
//
// Chaque fonction ici revérifie elle-même l'identité de l'appelant
// (comparaison de son e-mail à OWNER_EMAIL, en relisant sa ligne en base)
// plutôt que de se fier au champ `isOwner` renvoyé au client par
// authPhotographer.js : ce champ n'est qu'un indicateur d'affichage, jamais
// une autorisation en soi.

import { waitlistForOwner, removeFromWaitlist } from "./waitlist.js";
import { newsletterForOwner, removeFromNewsletter } from "./newsletter.js";
import { funnelForOwner } from "./funnel.js";
import { feedbackForOwner, updateFeedbackAsOwner } from "./feedback.js";
import { handleChangelogOwner } from "./changelog.js";
import { handleDigestOwner } from "./digest.js";
import { json, fail } from "./http.js";
import { authenticatePhotographer } from "./authPhotographer.js";
import { supplementFor } from "./admin.js";
import { runReminders } from "./reminders.js";
import { runUnpaidReminders } from "./unpaidreminders.js";
import { handleOwnerMusic } from "./music.js";
import { runSalesReminders } from "./campaigns.js";
import { shopState } from "./shop.js";
import { runStoragePurge, storageUsage, storageQuotaFor } from "./storage.js";
import { PLANS, FOUNDERS_LIMIT, planFor, isOwner, isComped, monthlyRevenueCents } from "./subscription.js";

async function requireOwner(env, photographerId) {
  if (!env.OWNER_EMAIL) return null;
  const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?")
    .bind(photographerId)
    .first();
  if (!photographer || photographer.email !== env.OWNER_EMAIL) return null;
  return photographer;
}

// Tous les comptes de la plateforme, avec de quoi les identifier et jauger
// leur activité — jamais les mots de passe ni rien qui n'appartienne pas
// déjà à chaque photographe sur son propre profil.
async function listPhotographers(env, photographerId) {
  const owner = await requireOwner(env, photographerId);
  if (!owner) return fail(403, "Accès réservé");

  const { results } = await env.DB.prepare(
    `SELECT p.id, p.email, p.first_name, p.last_name, p.studio_name, p.created_at, p.last_login_at,
            p.stripe_charges_enabled, p.plan, p.plan_status, p.plan_interval, p.plan_renews_at,
            p.plan_cancel_at_period_end, p.plan_started_at, p.trial_used_at, p.founder_at,
            p.stripe_customer_id, p.stripe_account_id,
            (SELECT COUNT(*) FROM galleries g WHERE g.photographer_id = p.id AND g.demo = 0) AS galleries_count,
            (SELECT COUNT(*) FROM photos ph JOIN galleries g ON g.id = ph.gallery_id
             WHERE g.photographer_id = p.id AND g.demo = 0) AS photos_count,
            (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM payments pay JOIN galleries g ON g.id = pay.gallery_id
             WHERE g.photographer_id = p.id AND pay.status = 'paid') AS sales_cents,
            (SELECT MAX(g.created_at) FROM galleries g WHERE g.photographer_id = p.id AND g.demo = 0) AS last_gallery_at
     FROM photographers p ORDER BY p.created_at DESC`
  ).all();

  const photographers = [];
  for (const p of results) {
    const owner = isOwner(env, p);
    const effective = planFor(env, p);
    const usage = await storageUsage(env, p.id);
    photographers.push({
      id: p.id,
      email: p.email,
      firstName: p.first_name || "",
      lastName: p.last_name || "",
      studioName: p.studio_name || "",
      createdAt: p.created_at,
      lastLoginAt: p.last_login_at || null,
      lastGalleryAt: p.last_gallery_at || null,
      galleriesCount: p.galleries_count,
      photosCount: p.photos_count,
      salesCents: p.sales_cents || 0,
      stripeChargesEnabled: Boolean(p.stripe_charges_enabled),
      stripeConnected: Boolean(p.stripe_account_id),
      isOwner: owner,
      subscription: {
        // Formule souscrite (même si l'abonnement ne l'ouvre plus) et formule
        // effectivement accordée aujourd'hui.
        plan: PLANS[p.plan] ? p.plan : "free",
        planLabel: (PLANS[p.plan] || PLANS.free).label,
        effectivePlan: effective.key,
        status: p.plan_status || "",
        interval: p.plan_interval || "",
        startedAt: p.plan_started_at || null,
        renewsAt: p.plan_renews_at || null,
        cancelAtPeriodEnd: Boolean(p.plan_cancel_at_period_end),
        trialUsed: Boolean(p.trial_used_at),
        founder: Boolean(p.founder_at),
        comped: !owner && isComped(p),
        monthlyRevenueCents: owner ? 0 : monthlyRevenueCents(p),
        stripeCustomerId: p.stripe_customer_id || "",
      },
      storage: { usedBytes: usage.totalBytes, quotaBytes: storageQuotaFor(env, p) },
    });
  }

  // Vue d'ensemble des abonnements, en tête de la liste.
  const others = photographers.filter((p) => !p.isOwner);
  const summary = {
    accounts: others.length,
    paying: others.filter((p) => ["active", "past_due"].includes(p.subscription.status) && p.subscription.plan !== "free" && !p.subscription.comped).length,
    comped: others.filter((p) => p.subscription.comped).length,
    trialing: others.filter((p) => p.subscription.status === "trialing" && p.subscription.plan !== "free").length,
    pastDue: others.filter((p) => p.subscription.status === "past_due").length,
    cancelling: others.filter((p) => p.subscription.cancelAtPeriodEnd && p.subscription.effectivePlan !== "free").length,
    monthlyRevenueCents: others.reduce((n, p) => n + p.subscription.monthlyRevenueCents, 0),
    founders: others.filter((p) => p.subscription.founder).length,
    foundersLimit: FOUNDERS_LIMIT,
  };

  return json({ photographers, summary });
}

// Compteurs plateforme — même calcul que getStats (admin.js), mais sans
// filtrer par photographer_id : c'est tout l'intérêt de cette vue-ci.
async function platformStats(env, photographerId) {
  const owner = await requireOwner(env, photographerId);
  if (!owner) return fail(403, "Accès réservé");

  const photographersRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM photographers").first();
  // Galeries de démonstration exclues : elles ne disent rien de l'usage réel.
  const galleriesRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM galleries WHERE demo = 0").first();
  const photosRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM photos WHERE gallery_id IN (SELECT id FROM galleries WHERE demo = 0)"
  ).first();

  const salesRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS amount_cents,
            COALESCE(SUM(extra_count), 0) AS extra_count
     FROM payments WHERE status = 'paid'`
  ).first();

  // Suppléments encore dus, toutes galeries confondues : même calcul que
  // listGalleries/getStats (admin.js), recalculé plutôt que stocké — un
  // client peut toujours sélectionner plus de photos après un premier
  // paiement.
  const { results: galleries } = await env.DB.prepare(
    `SELECT g.included_photos, g.extra_photo_price_cents,
            (SELECT COUNT(*) FROM photos p WHERE p.gallery_id = g.id AND p.selected = 1) AS selected_count,
            (SELECT COALESCE(SUM(extra_count), 0) FROM payments
             WHERE payments.gallery_id = g.id AND payments.status = 'paid') AS paid_extra_count
     FROM galleries g WHERE g.demo = 0`
  ).all();

  let dueExtraCount = 0;
  let dueTotalCents = 0;
  for (const g of galleries) {
    const supplement = supplementFor(g.included_photos, g.extra_photo_price_cents, g.selected_count, g.paid_extra_count);
    dueExtraCount += supplement.dueExtraCount;
    dueTotalCents += supplement.dueTotalCents;
  }

  // Inscriptions par mois (12 derniers mois) — un simple décompte, assez
  // pour voir la croissance d'un coup d'œil sans construire un vrai système
  // de séries temporelles pour une seule page.
  const { results: signupRows } = await env.DB.prepare(
    `SELECT strftime('%Y-%m', created_at, 'unixepoch') AS month, COUNT(*) AS n
     FROM photographers GROUP BY month ORDER BY month DESC LIMIT 12`
  ).all();

  return json({
    photographersCount: photographersRow?.n || 0,
    galleriesCount: galleriesRow?.n || 0,
    photosCount: photosRow?.n || 0,
    salesCount: salesRow?.n || 0,
    salesAmountCents: salesRow?.amount_cents || 0,
    extrasPaidCount: salesRow?.extra_count || 0,
    extrasDueCount: dueExtraCount,
    extrasDueAmountCents: dueTotalCents,
    signupsByMonth: signupRows.map((r) => ({ month: r.month, count: r.n })),
    stripe: stripeConfigStatus(env),
  });
}

// État de la configuration Stripe du Worker, pour vérifier d'un coup d'œil
// le passage en mode réel : jamais la moindre partie d'une clé, seulement
// son mode (déduit de son préfixe) et la présence des secrets de webhook.
export function stripeConfigStatus(env) {
  const key = String(env.STRIPE_SECRET_KEY || "");
  const mode = !key ? "absent" : /^(sk|rk)_live_/.test(key) ? "live" : /^(sk|rk)_test_/.test(key) ? "test" : "inconnu";
  return {
    mode,
    webhookPlatform: Boolean(env.STRIPE_WEBHOOK_SECRET_PLATFORM),
    webhookConnect: Boolean(env.STRIPE_WEBHOOK_SECRET),
  };
}

export async function handleOwner(request, env, path) {
  const photographerId = await authenticatePhotographer(request, env);
  if (!photographerId) return fail(401, "Session invalide ou expirée");

  const parts = path.split("/").filter(Boolean); // api, owner, action
  const action = parts[2];
  if (action === "photographers" && parts.length === 3 && request.method === "GET") {
    return listPhotographers(env, photographerId);
  }
  if (action === "stats" && parts.length === 3 && request.method === "GET") {
    return platformStats(env, photographerId);
  }
  // Lance la passe de relances tout de suite, sans attendre le déclencheur
  // quotidien — même passe, mêmes garde-fous (jamais deux fois la même).
  if (action === "reminders" && parts[3] === "run" && parts.length === 4 && request.method === "POST") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    const result = await runReminders(env);
    const sales = await runSalesReminders(env, shopState);
    const unpaid = await runUnpaidReminders(env);
    return json({ ...result, sent: [...result.sent, ...sales.sent, ...unpaid.sent] });
  }
  // Purge du stockage tout de suite (préavis puis effacement des fichiers HD
  // et d'impression des galeries expirées), même passe que le déclencheur.
  if (action === "storage" && parts[3] === "purge" && parts.length === 4 && request.method === "POST") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    return json(await runStoragePurge(env));
  }
  // Parcours d'inscription : de la visite au premier client (funnel.js).
  if (action === "funnel" && parts.length === 3 && request.method === "GET") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    return json(await funnelForOwner(env, { days: new URL(request.url).searchParams.get("days") }));
  }
  // Liste d'attente « Holypixx in English » : lecture, retrait d'une adresse.
  if (action === "waitlist") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    if (parts.length === 3 && request.method === "GET") return json(await waitlistForOwner(env));
    if (parts.length === 3 && request.method === "DELETE") {
      const body = await request.json().catch(() => null);
      return json(await removeFromWaitlist(env, body?.email));
    }
    return fail(404, "Route inconnue");
  }
  // Newsletter : abonnés (langue, consentement), retrait d'une adresse.
  if (action === "newsletter") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    if (parts.length === 3 && request.method === "GET") return json(await newsletterForOwner(env));
    if (parts.length === 3 && request.method === "DELETE") {
      const body = await request.json().catch(() => null);
      return json(await removeFromNewsletter(env, body?.email));
    }
    return fail(404, "Route inconnue");
  }
  // Récap des nouveautés par e-mail à tous les photographes (digest.js).
  if (action === "digest") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    return handleDigestOwner(request, env, owner, parts.slice(3));
  }
  // Nouveautés de la plateforme (onglet Suggestions des photographes).
  if (action === "changelog") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    return handleChangelogOwner(request, env, parts.slice(3));
  }
  // Suggestions des photographes : toutes, statut et réponse (feedback.js).
  if (action === "feedback") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    if (parts.length === 3 && request.method === "GET") return json(await feedbackForOwner(env));
    if (parts.length === 4 && request.method === "POST") return updateFeedbackAsOwner(request, env, decodeURIComponent(parts[3]));
    return fail(404, "Route inconnue");
  }
  // Bibliothèque musicale commune : ajout et retrait de morceaux.
  if (action === "music") {
    const owner = await requireOwner(env, photographerId);
    if (!owner) return fail(403, "Accès réservé");
    return handleOwnerMusic(request, env, parts);
  }
  return fail(404, "Route inconnue");
}
