// Worker Cloudflare — API des galeries protégées.
//
// Bindings attendus (voir wrangler.toml) :
//   DB      → base D1
//   TILES   → bucket R2 (tuiles d'images)
// Secrets attendus (wrangler secret put …) :
//   AUTH_SECRET   → clé de signature des sessions de compte photographe
//   TOKEN_SECRET  → clé de signature des sessions client (une galerie)
// Variables :
//   ALLOWED_ORIGINS → origines autorisées, séparées par des virgules

import { handlePressPublic, runPressAlerts, PRESS_ALERTS_CRON } from "./press.js";
import { handleStandPublic } from "./stands.js";
import { handleFamily, purgeFamilies } from "./family.js";
import { handleLabFile, handleLabPreview } from "./schoollab.js";
import { runSchoolReminders, SCHOOL_REMINDERS_CRON } from "./schoolreminders.js";
import { handleAdmin } from "./admin.js";
import { handleViewer } from "./viewer.js";
import { handleAuth } from "./authPhotographer.js";
import { handleOwner } from "./owner.js";
import { handleLibraryAudio } from "./music.js";
import { handleStripeWebhook } from "./billing.js";
import { runReminders } from "./reminders.js";
import { runUnpaidReminders } from "./unpaidreminders.js";
import { purgeOldAccessLogs } from "./privacy.js";
import { runSalesReminders } from "./campaigns.js";
import { handlePortfolioPublic, purgeOldPortfolioMessages } from "./portfolio.js";
import { handleBookingPublic, runBookingReminders } from "./booking.js";
import { handleCatalogPublic } from "./catalogs.js";
import { runSessionGalleries } from "./sessiongallery.js";
import { handleGiftShop, handleGiftPublic, purgeAbandonedGiftCards, redeemGiftCardsAfterSessions, serveGiftFont } from "./giftcards.js";
import { handlePoolPublic, runPoolMaintenance } from "./pools.js";
import { handleInvoicePublic, runPaymentReminders } from "./clientinvoices.js";
import { handleContractPublic } from "./contracts.js";
import { runClientReminders } from "./clients.js";
import { runStoragePurge } from "./storage.js";
import { plansForPublic } from "./subscription.js";
import { publicReferral, runReferralRewards } from "./referral.js";
import { joinWaitlist } from "./waitlist.js";
import { joinNewsletter } from "./newsletter.js";
import { handleMailPublic } from "./mailing.js";
import { runAutomations } from "./automations.js";
import { runBroadcasts } from "./broadcasts.js";
import { runDigest, handleDigestPublic } from "./digest.js";
import { recordFunnelEvent } from "./funnel.js";
import { shopState } from "./shop.js";
import { studioSubdomainOf, handleStudioHost } from "./studio.js";
import { handlePrintAsset, handleProdigiCallback } from "./shop.js";
import { json, fail } from "./http.js";
import { handleJarvisMcp, handleJarvisMedia } from "./jarvismcp.js";

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // Sans liste configurée on ne renvoie aucun en-tête CORS : le navigateur
  // bloquera les appels cross-origin plutôt que d'ouvrir l'API à tous.
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type",
    "access-control-max-age": "86400",
    "access-control-expose-headers": "content-disposition",
    vary: "Origin",
  };
}

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    let response;
    try {
      // Sans ces secrets, l'API accepterait des jetons signés avec une clé vide.
      // Mieux vaut refuser franchement qu'ouvrir les galeries ou les comptes en silence.
      if (!env.TOKEN_SECRET || !env.AUTH_SECRET) {
        console.error("Secrets manquants : AUTH_SECRET et TOKEN_SECRET doivent être définis.");
        return fail(503, "Service mal configuré");
      }

      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, "") || "/";

      // Adresse d'un studio (julie.holypixx.com) : la page de galerie et
      // l'API y sont servies sur une même origine (voir studio.js). Le site
      // principal et les noms réservés passent tels quels à l'hébergement
      // habituel — ce Worker ne s'interpose jamais sur eux.
      const studio = studioSubdomainOf(url.hostname, env);
      if (studio) {
        const handled = await handleStudioHost(request, env, url, studio, path);
        if (handled) return handled;
      } else if (env.STUDIO_DOMAIN && (url.hostname === env.STUDIO_DOMAIN || url.hostname.endsWith("." + env.STUDIO_DOMAIN))) {
        return fetch(request);
      }

      if (path === "/" || path === "/health") {
        response = json({ ok: true, service: "galerie-protegee" });
      } else if (path.startsWith("/jarvis-media/")) {
        response = await handleJarvisMedia(request, env, path);
      } else if (path.startsWith("/mcp/")) {
        // Connecteur privé de l'appli Jarvis (statistiques Meta de Little Dream).
        response = await handleJarvisMcp(request, env, path);
      } else if (path.startsWith("/api/auth/")) {
        response = await handleAuth(request, env, ctx, path);
      } else if (path.startsWith("/api/admin/")) {
        response = await handleAdmin(request, env, ctx, path);
      } else if (path.startsWith("/api/owner/")) {
        response = await handleOwner(request, env, path);
      } else if (path.startsWith("/api/gallery/")) {
        response = await handleViewer(request, env, ctx, path);
      } else if (path.startsWith("/api/press/")) {
        // Salle de presse : liens personnels des destinataires, accréditations.
        response = await handlePressPublic(request, env, ctx, path);
      } else if (path.startsWith("/api/stand/")) {
        // Stand photo : la famille scanne son ticket et laisse son e-mail.
        response = await handleStandPublic(request, env, path);
      } else if (path.startsWith("/api/family/")) {
        // Espace famille du module scolaire (ecole.html) : code + e-mail.
        response = await handleFamily(request, env, path);
      } else if (path === "/api/public/plans" && request.method === "GET") {
        // Formules, essai et places Fondateurs restantes (page d'accueil).
        response = await plansForPublic(env);
      } else if (path.startsWith("/api/public/referral/") && request.method === "GET") {
        // Lien de parrainage : le studio qui parraine (page d'accueil, inscription).
        response = await publicReferral(env, decodeURIComponent(path.slice("/api/public/referral/".length)));
      } else if (path === "/api/public/waitlist" && request.method === "POST") {
        // Liste d'attente « Holypixx in English » (page d'accueil /en/).
        response = await joinWaitlist(request, env);
      } else if (path === "/api/public/newsletter" && request.method === "POST") {
        // Newsletter Holypixx (bandeau néerlandais de l'espace photographe, page /nl/).
        response = await joinNewsletter(request, env);
      } else if (path.startsWith("/api/public/digest/")) {
        // Récap des nouveautés Holypixx : désinscription en un clic.
        return await handleDigestPublic(request, env, path);
      } else if (path.startsWith("/api/m/")) {
        // E-mails du studio : désinscription, clics suivis (mailing.js).
        return await handleMailPublic(request, env, path);
      } else if (path === "/api/public/funnel" && request.method === "POST") {
        // Parcours d'inscription : compteur anonyme (site, écran d'inscription).
        response = await recordFunnelEvent(request, env);
      } else if (path.startsWith("/api/portfolio/")) {
        // Mini-site public du photographe (lecture, photos, formulaire de contact).
        response = await handlePortfolioPublic(request, env, path);
      } else if (path.startsWith("/api/booking-catalog/")) {
        // Catalogues joints aux infos de séance : le client coche ses choix.
        response = await handleCatalogPublic(request, env, path);
      } else if (path.startsWith("/api/booking/")) {
        // Réservation en ligne depuis le mini-site (formules, créneaux, acompte).
        response = await handleBookingPublic(request, env, path);
      } else if (path.startsWith("/api/giftcard/")) {
        // Bons cadeaux en vente sur le mini-site (achat, retour de Stripe).
        response = await handleGiftShop(request, env, path);
      } else if (path.startsWith("/api/giftfonts/") && request.method === "GET") {
        // Polices des bons cadeaux personnalisés (page du bon, éditeur).
        return serveGiftFont(path);
      } else if (path.startsWith("/api/pool/")) {
        // Cagnotte de séance : page publique, participation, clôture.
        response = await handlePoolPublic(request, env, path);
      } else if (path.startsWith("/api/gift/")) {
        // Page privée d'un bon cadeau (son code), PDF, image de la séance.
        response = await handleGiftPublic(request, env, path);
      } else if (path.startsWith("/api/invoice/")) {
        // Facture libre envoyée au client (lien secret) : lecture, PDF, paiement.
        response = await handleInvoicePublic(request, env, path);
      } else if (path.startsWith("/api/contract/")) {
        // Devis et contrat à signer (lien secret envoyé au client).
        response = await handleContractPublic(request, env, path);
      } else if (path.startsWith("/api/music-library/") && request.method === "GET") {
        // Écoute d'un morceau libre de droits de la bibliothèque commune.
        response = await handleLibraryAudio(request, env, decodeURIComponent(path.split("/")[3] || ""));
      } else if (path.startsWith("/api/print-assets/") && request.method === "GET") {
        // Fichier d'impression, téléchargé par le labo via une URL signée.
        const [, , , orderId, photoId] = path.split("/");
        response = await handlePrintAsset(request, env, decodeURIComponent(orderId || ""), decodeURIComponent(photoId || ""));
      } else if (path.startsWith("/api/lab-previews/bephoto/") && request.method === "GET") {
        // Visuel d'exemple d'une planche du labo (illustration de produit, public).
        response = await handleLabPreview(env, decodeURIComponent(path.split("/")[4] || ""));
      } else if (path.startsWith("/api/school-lab-files/") && request.method === "GET") {
        // Fichier d'impression d'un lot scolaire, téléchargé par BePhoto (URL signée).
        const [, , , batchId, photoFile] = path.split("/");
        response = await handleLabFile(request, env, decodeURIComponent(batchId || ""), decodeURIComponent(photoFile || ""));
      } else if (path.startsWith("/api/prodigi/callback/") && request.method === "POST") {
        // Notification de Prodigi (URL signée, contenu relu chez Prodigi).
        const orderId = decodeURIComponent(path.split("/")[4] || "");
        response = await handleProdigiCallback(request, env, orderId);
      } else if (path === "/api/stripe/webhook") {
        // Appelé par les serveurs Stripe, jamais par un navigateur : pas de
        // session applicative, l'authenticité vient de la signature.
        response = await handleStripeWebhook(request, env);
      } else {
        response = fail(404, "Route inconnue");
      }
    } catch (err) {
      console.error("Erreur non gérée :", err && err.stack ? err.stack : err);
      response = fail(500, "Erreur interne");
    }

    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    // La galerie ne doit jamais être mise en cache par un proxy intermédiaire.
    if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "no-referrer");
    return new Response(response.body, { status: response.status, headers });
  },

  // Déclencheur planifié (wrangler.toml, [triggers]) : relances automatiques.
  async scheduled(event, env, ctx) {
    // Salle de presse : alertes « nouvelles photos » aux médias pendant un événement.
    if (event.cron === PRESS_ALERTS_CRON) {
      ctx.waitUntil(
        runPressAlerts(env).catch((err) => {
          console.error("Alertes de la salle de presse : échec :", err && err.stack ? err.stack : err);
        })
      );
      return;
    }
    // Rappels de commande aux familles : leur propre déclencheur, de jour.
    if (event.cron === SCHOOL_REMINDERS_CRON) {
      ctx.waitUntil(
        runSchoolReminders(env).catch((err) => {
          console.error("Rappels des familles : échec :", err && err.stack ? err.stack : err);
        })
      );
      // Séances passées : leur galerie, prête le soir même (sessiongallery.js).
      ctx.waitUntil(
        runSessionGalleries(env).catch((err) => {
          console.error("Galeries de séance : échec de la passe :", err && err.stack ? err.stack : err);
        })
      );
      // Campagnes e-mail : programmées arrivées à l'heure, files en cours.
      ctx.waitUntil(
        runBroadcasts(env).catch((err) => {
          console.error("Campagnes : échec de la passe :", err && err.stack ? err.stack : err);
        })
      );
      return;
    }
    // Relances du studio : sélection pas commencée, avis, un an déjà, client à revoir.
    ctx.waitUntil(
      runAutomations(env).catch((err) => {
        console.error("Relances du studio : échec de la passe :", err && err.stack ? err.stack : err);
      })
    );
    ctx.waitUntil(
      runBroadcasts(env).catch((err) => {
        console.error("Campagnes : échec de la passe :", err && err.stack ? err.stack : err);
      })
    );
    // Récap des nouveautés Holypixx à tous les photographes (digest.js).
    ctx.waitUntil(
      runDigest(env).catch((err) => {
        console.error("Récap des nouveautés : échec de la passe :", err && err.stack ? err.stack : err);
      })
    );
    ctx.waitUntil(
      runReminders(env).catch((err) => {
        console.error("Relances : échec de la passe planifiée :", err && err.stack ? err.stack : err);
      })
    );
    // Suppléments et options pas encore réglés, 3 et 7 jours après la
    // validation de la sélection (unpaidreminders.js).
    ctx.waitUntil(
      runUnpaidReminders(env).catch((err) => {
        console.error("Relances des suppléments : échec de la passe planifiée :", err && err.stack ? err.stack : err);
      })
    );
    // Campagnes de vente : paniers oubliés, coups de cœur à imprimer.
    ctx.waitUntil(
      runSalesReminders(env, shopState).catch((err) => {
        console.error("Relances de vente : échec de la passe planifiée :", err && err.stack ? err.stack : err);
      })
    );
    // Fichiers HD et d'impression des galeries expirées depuis 90 jours
    // (préavis au photographe 14 jours avant, voir storage.js).
    ctx.waitUntil(
      runStoragePurge(env).catch((err) => {
        console.error("Purge du stockage : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Parrainage : conversions manquées, mois offerts en attente.
    ctx.waitUntil(
      runReferralRewards(env).catch((err) => {
        console.error("Parrainage : échec de la passe planifiée :", err && err.stack ? err.stack : err);
      })
    );
    // Réservations : rappel au client la veille de sa séance.
    ctx.waitUntil(
      runBookingReminders(env).catch((err) => {
        console.error("Rappels de séance : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Relances de paiement : échéances des factures, acomptes de contrat.
    ctx.waitUntil(
      runPaymentReminders(env).catch((err) => {
        console.error("Relances de paiement : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Bons cadeaux jamais payés : effacés après deux jours.
    ctx.waitUntil(
      purgeAbandonedGiftCards(env).catch((err) => {
        console.error("Bons cadeaux : purge des achats abandonnés impossible :", err && err.stack ? err.stack : err);
      })
    );
    // Cagnottes arrivées à leur date de fin : clôturées (le total devient un bon).
    ctx.waitUntil(
      runPoolMaintenance(env).catch((err) => {
        console.error("Cagnottes : passe quotidienne impossible :", err && err.stack ? err.stack : err);
      })
    );
    // Bons cadeaux dont la séance a eu lieu : marqués utilisés.
    ctx.waitUntil(
      redeemGiftCardsAfterSessions(env).catch((err) => {
        console.error("Bons cadeaux : marquage après la séance impossible :", err && err.stack ? err.stack : err);
      })
    );
    // Fiches clients : rappel au photographe trois semaines avant une date à retenir.
    ctx.waitUntil(
      runClientReminders(env).catch((err) => {
        console.error("Rappels des dates clients : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Messages du formulaire de contact des portfolios : conservés un an.
    ctx.waitUntil(
      purgeOldPortfolioMessages(env).catch((err) => {
        console.error("Purge des messages : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Espaces famille vides depuis un an, liens de connexion périmés.
    ctx.waitUntil(
      purgeFamilies(env).catch((err) => {
        console.error("Purge des espaces famille : échec :", err && err.stack ? err.stack : err);
      })
    );
    // Conservation limitée des journaux d'accès (voir privacy.js).
    ctx.waitUntil(
      purgeOldAccessLogs(env).catch((err) => {
        console.error("Purge des journaux : échec :", err && err.stack ? err.stack : err);
      })
    );
  },
};
