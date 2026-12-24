// Paiement en ligne des suppléments et facturation — appelé depuis admin.js
// (routes authentifiées, section « stripe »/« billing ») pour la partie
// photographe, et directement depuis index.js pour le webhook Stripe
// (jamais de session applicative : la signature en tient lieu).

import { standAutoDeliver } from "./stands.js";
import { handleSubscriptionEvent } from "./subscription.js";
import { json, fail } from "./http.js";
import { handlePrintPaymentConfirmed } from "./shop.js";
import { createConnectAccount, createAccountLink, retrieveAccount, deleteConnectAccount, verifyStripeSignature, CONNECT_COUNTRIES } from "./stripe.js";
import { createInvoiceForPayment } from "./invoices.js";
import { markSchoolOrderPaid } from "./schoolshop.js";
import { markBookingPaid } from "./booking.js";
import { markContractPaid } from "./contracts.js";
import { markGiftCardPaid } from "./giftcards.js";
import { markPoolContributionPaid } from "./pools.js";
import { markInvoicePaid } from "./clientinvoices.js";
import { sendInvoiceEmail } from "./notify.js";
import { languageOf } from "./i18n.js";
import { markOptionsPaid, paymentInvoiceText } from "./options.js";

// Message montré au photographe : la raison donnée par Stripe (jamais une
// clé, Stripe n'en renvoie pas), avec la marche à suivre pour les refus
// liés à la configuration Connect de la plateforme — sinon un refus sans
// explication est impossible à corriger.
export function stripeFailureMessage(err) {
  const reason = String(err?.message || "").trim();
  if (/platform[ -]profile|signed up for connect|managing losses|loss liability/i.test(reason)) {
    return "Stripe Connect n'est pas encore activé en mode réel sur la plateforme : terminez « Connect → Paramètres → Profil de plateforme » dans le tableau de bord Stripe, puis réessayez. " +
      `(Stripe : ${reason})`;
  }
  return reason ? `Stripe a refusé la demande : ${reason}` : "Stripe a refusé la demande";
}

function stripeFailure(err) {
  console.error("Échec d'un appel Stripe :", err);
  if (err.stripeNotConfigured) {
    return fail(503, "Le paiement en ligne n'est pas encore configuré sur cette plateforme");
  }
  return fail(502, stripeFailureMessage(err));
}

// Crée le compte Connect au premier appel (réutilisé ensuite), puis un lien
// d'onboarding à usage unique vers le formulaire hébergé par Stripe. On n'y
// voit jamais les informations d'identité ou le RIB du photographe.
export async function connectStripe(request, env, photographer) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }
  const returnUrl = String(body.returnUrl || "");
  const refreshUrl = String(body.refreshUrl || "");
  if (!returnUrl || !refreshUrl) return fail(400, "URL de retour manquante");

  const country = body.country === undefined ? "" : String(body.country).toUpperCase();
  if (country && !CONNECT_COUNTRIES.includes(country)) return fail(400, "Pays non pris en charge pour le paiement en ligne");

  try {
    let accountId = photographer.stripe_account_id;
    // Compte ouvert dans un autre pays : tant qu'il n'a jamais été activé
    // (inscription Stripe pas terminée), on le remplace par un compte du bon
    // pays ; un compte actif, lui, ne change plus de pays.
    if (accountId && country) {
      const current = await retrieveAccount(env, accountId).catch(() => null);
      if (current && current.country && current.country !== country) {
        if (current.charges_enabled || current.payouts_enabled) {
          return fail(409, "Votre compte Stripe est déjà actif dans un autre pays : il ne peut plus en changer. Écrivez-nous depuis l'onglet Nouveautés & suggestions.");
        }
        await deleteConnectAccount(env, accountId).catch((err) => console.error("Compte Stripe inachevé non supprimé :", err?.message || err));
        await env.DB.prepare("UPDATE photographers SET stripe_account_id = '', stripe_charges_enabled = 0 WHERE id = ?").bind(photographer.id).run();
        accountId = null;
      }
    }
    if (!accountId) {
      const account = await createConnectAccount(env, photographer, country || "BE");
      accountId = account.id;
      await env.DB.prepare("UPDATE photographers SET stripe_account_id = ? WHERE id = ?")
        .bind(accountId, photographer.id)
        .run();
    }
    const link = await createAccountLink(env, accountId, { returnUrl, refreshUrl });
    return json({ url: link.url });
  } catch (err) {
    return stripeFailure(err);
  }
}

// Relit l'état réel du compte Stripe — utile juste après le retour
// d'onboarding (le webhook peut mettre quelques secondes à arriver), et en
// secours si le webhook n'est pas joignable (développement local).
export async function refreshStripeStatus(request, env, photographer) {
  if (!photographer.stripe_account_id) {
    return json({ connected: false, chargesEnabled: false });
  }
  try {
    const account = await retrieveAccount(env, photographer.stripe_account_id);
    const chargesEnabled = Boolean(account.charges_enabled);
    await env.DB.prepare("UPDATE photographers SET stripe_charges_enabled = ? WHERE id = ?")
      .bind(chargesEnabled ? 1 : 0, photographer.id)
      .run();
    return json({ connected: true, chargesEnabled, country: account.country || "" });
  } catch (err) {
    return stripeFailure(err);
  }
}

export async function setBillingProfile(request, env, photographer) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "Requête invalide");
  }
  const companyName = String(body.companyName || "").trim().slice(0, 200);
  const address = String(body.address || "").trim().slice(0, 500);
  const vatNumber = String(body.vatNumber || "").trim().slice(0, 40);
  // IBAN imprimé sur les factures libres : espaces regroupés par 4.
  const ibanRaw = body.iban === undefined ? photographer.billing_iban || "" : String(body.iban).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (ibanRaw && !/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(ibanRaw)) return fail(400, "IBAN invalide");
  const iban = ibanRaw.replace(/(.{4})/g, "$1 ").trim();

  await env.DB.prepare(
    `UPDATE photographers
     SET billing_company_name = ?, billing_address = ?, billing_vat_number = ?, billing_iban = ?
     WHERE id = ?`
  )
    .bind(companyName, address, vatNumber, iban, photographer.id)
    .run();

  return json({ ok: true });
}

// Webhook Stripe : pas de session, l'authenticité vient de la signature
// (Stripe-Signature, vérifiée sur le corps brut — jamais reparsé avant).
// Deux évènements traités, mais reçus par DEUX destinations Stripe
// distinctes (donc deux clés de signature) : account.updated arrive côté
// « Comptes connectés » (état de l'inscription Connect du photographe,
// STRIPE_WEBHOOK_SECRET), tandis que checkout.session.completed arrive
// côté « Votre compte » (la session de paiement du supplément est une
// charge de destination créée sur la plateforme, voir stripe.js —
// STRIPE_WEBHOOK_SECRET_PLATFORM). On essaie chaque clé configurée tour à
// tour plutôt que de deviner laquelle correspond à l'évènement reçu.
export async function handleStripeWebhook(request, env) {
  if (request.method !== "POST") return fail(405, "Méthode non autorisée");
  const secrets = [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_WEBHOOK_SECRET_PLATFORM].filter(Boolean);
  if (!secrets.length) return fail(503, "Webhook Stripe non configuré");

  const payload = await request.text();
  const signature = request.headers.get("Stripe-Signature");
  let valid = false;
  for (const secret of secrets) {
    if (await verifyStripeSignature(payload, signature, secret)) {
      valid = true;
      break;
    }
  }
  if (!valid) {
    // Visible avec `wrangler tail` : presque toujours un secret de webhook
    // (whsec_…) qui ne correspond pas à la destination Stripe qui envoie.
    console.warn("Webhook Stripe refusé : signature invalide (vérifier STRIPE_WEBHOOK_SECRET / STRIPE_WEBHOOK_SECRET_PLATFORM)");
    return fail(400, "Signature invalide");
  }

  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return fail(400, "Charge utile illisible");
  }

  // Abonnements Holypixx des photographes (voir subscription.js).
  if (await handleSubscriptionEvent(env, event)) return json({ received: true });

  if (event.type === "account.updated") {
    const account = event.data && event.data.object;
    if (account && account.id) {
      await env.DB.prepare("UPDATE photographers SET stripe_charges_enabled = ? WHERE stripe_account_id = ?")
        .bind(account.charges_enabled ? 1 : 0, account.id)
        .run();
    }
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data && event.data.object;
    // Commande d'une famille (module scolaire, schoolshop.js).
    if (session?.metadata?.kind === "school") {
      await markSchoolOrderPaid(env, session);
      return json({ received: true });
    }
    // Acompte d'une réservation de séance (booking.js).
    if (session?.metadata?.kind === "booking") {
      await markBookingPaid(env, session);
      return json({ received: true });
    }
    // Échéance d'une facture libre réglée en ligne (clientinvoices.js).
    if (session?.metadata?.kind === "invoice") {
      await markInvoicePaid(env, session);
      return json({ received: true });
    }
    // Bon cadeau acheté sur le mini-site (giftcards.js).
    if (session?.metadata?.kind === "giftcard") {
      await markGiftCardPaid(env, session);
      return json({ received: true });
    }
    // Participation à une cagnotte de séance (pools.js).
    if (session?.metadata?.kind === "giftpool") {
      await markPoolContributionPaid(env, session);
      return json({ received: true });
    }
    // Acompte d'un contrat signé en ligne (contracts.js).
    if (session?.metadata?.kind === "contract") {
      await markContractPaid(env, session);
      return json({ received: true });
    }
    // "paid" est le seul statut qui compte comme réglé : certains moyens de
    // paiement restent "unpaid" un instant après ce même évènement (virement
    // notamment) — mieux vaut attendre leur propre confirmation que de
    // libérer un supplément pas vraiment encaissé.
    if (session && session.id && session.payment_status === "paid") {
      const result = await env.DB.prepare(
        `UPDATE payments SET status = 'paid', paid_at = ?, stripe_payment_intent_id = ?
         WHERE stripe_checkout_session_id = ? AND status != 'paid'`
      )
        .bind(Math.floor(Date.now() / 1000), session.payment_intent || "", session.id)
        .run();

      // meta.changes reste à 0 si ce paiement était déjà "paid" : Stripe
      // redélivre parfois le même évènement, et une facture ne doit jamais
      // être émise deux fois pour le même règlement.
      if (result.meta && result.meta.changes > 0) {
        const payment = await env.DB.prepare("SELECT * FROM payments WHERE stripe_checkout_session_id = ?")
          .bind(session.id)
          .first();
        if (payment?.kind === "print") {
          // Commande de tirages : envoi au labo, facture et e-mails (shop.js).
          await handlePrintPaymentConfirmed(env, payment, new URL(request.url).origin);
        } else {
          // Supplément réglé par carte : une demande de règlement en
          // espèces ou par virement encore en attente n'a plus lieu d'être.
          await env.DB.prepare("DELETE FROM payments WHERE gallery_id = ? AND status = 'awaiting' AND kind = 'supplement'")
            .bind(payment.gallery_id).run();
          await markOptionsPaid(env, payment);
          await issueInvoice(env, session.id);
          // Stand photo : sélection réglée, la livraison s'ouvre seule.
          await standAutoDeliver(env, payment.gallery_id);
        }
      }
    }
  }

  return json({ received: true });
}

// Toujours appelé APRÈS que le paiement soit confirmé "paid" en base — jamais
// avant, pour ne jamais facturer un règlement qui échouerait finalement. Un
// incident ici (génération de PDF, R2, e-mail) est consigné mais ne doit
// jamais faire échouer la réponse au webhook : Stripe réessaierait sinon
// indéfiniment, alors que le paiement lui, est bel et bien confirmé.
export async function issueInvoice(env, stripeCheckoutSessionId) {
  try {
    const payment = await env.DB.prepare("SELECT * FROM payments WHERE stripe_checkout_session_id = ?")
      .bind(stripeCheckoutSessionId)
      .first();
    if (!payment) return;
    const gallery = await env.DB.prepare("SELECT * FROM galleries WHERE id = ?").bind(payment.gallery_id).first();
    if (!gallery) return;
    const photographer = await env.DB.prepare("SELECT * FROM photographers WHERE id = ?")
      .bind(gallery.photographer_id)
      .first();
    if (!photographer) return;

    const invoice = await createInvoiceForPayment(env, {
      payment, gallery, photographer,
      ...paymentInvoiceText(payment, gallery, languageOf(gallery.language)),
    });

    // "emailed_to" atteste qu'un envoi a été tenté vers cette adresse, pas
    // qu'il a été livré avec certitude — l'envoi d'e-mail est toujours au
    // mieux dans ce projet (voir notify.js), jamais garanti ni réessayé.
    if (gallery.client_email) {
      await env.DB.prepare("UPDATE invoices SET emailed_to = ? WHERE id = ?")
        .bind(gallery.client_email, invoice.id)
        .run();
      await sendInvoiceEmail(env, {
        lang: languageOf(gallery.language),
        to: gallery.client_email,
        galleryTitle: gallery.title,
        number: invoice.number,
        amountCents: payment.amount_cents,
        pdfBytes: invoice.pdfBytes,
      });
    }
  } catch (err) {
    console.error("Échec de la génération de la facture :", err);
  }
}
