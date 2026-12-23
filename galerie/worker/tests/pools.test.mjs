// Cagnottes de séance, sans réseau, sur une vraie base SQLite (schema.sql)
// avec un faux Stripe : ouverture par le photographe et depuis le mini-site
// (objectif au prix du forfait), participation (session Stripe vers le
// compte du photographe), paiement confirmé (jauge, reçu, objectif atteint),
// page publique (montants masqués, lien de l'organisateur), clôture en bon
// cadeau (source « pool », mode surprise), participation tardive ajoutée au
// bon, clôture automatique à la date de fin, cloisonnement entre studios, et
// le bon déduit de la facture de séance.
//
//   node tests/pools.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handleGiftShop, handleGiftAdmin } from "../src/giftcards.js";
import { handlePoolPublic, markPoolContributionPaid, runPoolMaintenance } from "../src/pools.js";
import { ensureBookingDrafts } from "../src/clientinvoices.js";
import { buildPoolOpenedEmail, buildPoolReceiptEmail, buildPoolContributionEmail } from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const env = { DB: fakeD1(db), STRIPE_SECRET_KEY: "sk_test_faux", TOKEN_SECRET: "secret", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com", STUDIO_DOMAIN: "holypixx.com", ADMIN_URL: "https://admin.holypixx.com" };
const t = Math.floor(Date.now() / 1000);
const run = (sql, ...args) => db.prepare(sql).run(...args);
run(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, stripe_account_id, stripe_charges_enabled, plan, plan_status, subdomain, billing_company_name)
     VALUES ('ph', 'julie@x.be', 'x', 'x', ?, 'Studio Julie', 'acct_1', 1, 'pro', 'active', 'julie', 'Studio Julie')`, t);
run(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, plan, plan_status, subdomain)
     VALUES ('ph2', 'autre@x.be', 'x', 'x', ?, 'Autre', 'pro', 'active', 'autre')`, t);
run("INSERT INTO portfolios (photographer_id, handle, published, updated_at) VALUES ('ph', 'julie', 1, ?)", t);
run(`INSERT INTO booking_offers (id, photographer_id, title, description, duration_min, price_cents, deposit_cents, tiers, included, image_id, active, position, created_at)
     VALUES ('off', 'ph', 'Séance naissance', 'À domicile', 90, 25000, 5000, ?, 'Retouches', 'bki_abcdefgh', 1, 0, ?)`,
    JSON.stringify([{ label: "", photos: 10, priceCents: 25000 }, { label: "", photos: 20, priceCents: 32000 }]), t);
run("INSERT INTO gift_settings (photographer_id, enabled, min_cents, validity_months, terms, updated_at) VALUES ('ph', 1, 4000, 12, 'Non remboursable.', ?)", t);

const sent = [];
let stripeBody = null;
let sessionN = 0;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("/checkout/sessions")) {
    stripeBody = new URLSearchParams(init.body);
    sessionN++;
    return { ok: true, status: 200, json: async () => ({ id: "cs_pool_" + sessionN, url: "https://checkout.stripe.test/cs_pool_" + sessionN }) };
  }
  if (String(url).includes("resend")) {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ id: "em" }) };
  }
  throw new Error("Appel inattendu : " + url);
};
env.RESEND_API_KEY = "re_test";
env.EMAIL_FROM = "Holypixx <hello@holypixx.com>";

const req = (url, body, method = body ? "POST" : "GET", ip = "1.1.1.1") =>
  new Request("https://w" + url, { method, headers: { "CF-Connecting-IP": ip, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const photographer = () => db.prepare("SELECT * FROM photographers WHERE id = 'ph'").get();
const admin = (parts, body, method) => handleGiftAdmin(req("/api/admin/giftcards/" + parts.join("/"), body, method), env, photographer(), parts);
const pub = (path, body, opts, ip) => handlePoolPublic(req(path, body, undefined, ip), env, path.split("?")[0], opts);

/* ---------- E-mails ---------- */

const opened = buildPoolOpenedEmail({ lang: "nl", studioName: "Studio Julie", forName: "Léa <b>", offerTitle: "Newborn", raised: "€ 0,00", goal: "€ 250,00", count: 0, pageUrl: "https://x/cagnotte?t=a", manageUrl: "https://x/cagnotte?t=a&k=b", deadline: "1 februari 2027" });
check("e-mail d'ouverture en néerlandais, noms échappés, lien privé à part",
      opened.subject.startsWith("Je pot is geopend") && opened.html.includes("Léa &lt;b&gt;") && opened.html.includes("k=b") && opened.html.includes("Deel hem niet"));
const receipt = buildPoolReceiptEmail({ lang: "en", studioName: "Studio Julie", forName: "Lea", offerTitle: "", name: "Granny", amount: "€40.00", raised: "€120.00", goal: "€250.00", count: 3, pageUrl: "https://x" });
check("reçu du participant en anglais, avec l'avancement", receipt.subject.startsWith("Thank you for your contribution") && receipt.html.includes("€120.00 raised of €250.00 · 3 contributions"));
const reached = buildPoolContributionEmail({ lang: "fr", studioName: "S", forName: "Léa", offerTitle: "Séance naissance", name: "Tom", raised: "250,00 €", goal: "250,00 €", count: 4, goalReached: true, manageUrl: "https://x" });
check("objectif atteint : l'organisateur est invité à clôturer", reached.subject.startsWith("Objectif atteint") && reached.html.includes("clôturer"));

/* ---------- Le photographe ouvre une cagnotte ---------- */

let res = await admin(["pools"], { forName: "Léa et bébé", forEmail: "lea@x.be", organizerName: "Mamie Jeanne", organizerEmail: "mamie@x.be", offerId: "off", tier: 1, message: "Bébé arrive au printemps !" });
let body = await res.json();
check("ouverte par le photographe : objectif au prix du forfait choisi (320 €), date de fin dans 30 jours",
      res.status === 201 && body.pools[0].goalCents === 32000 && Math.abs(body.pools[0].deadline - (t + 30 * 86400)) < 2 * 86400 && body.pools[0].source === "studio", JSON.stringify(body.pools[0]).slice(0, 200));
const pool = db.prepare("SELECT * FROM gift_pools WHERE id = ?").get(body.createdId);
check("adresse publique sur l'adresse du studio", body.pools[0].pageUrl === `https://julie.holypixx.com/cagnotte?t=${pool.token}`);
check("l'organisateur reçoit le lien à partager et son lien privé", sent.some((m) => m.to.includes("mamie@x.be") && m.html.includes(pool.manage_token)));
check("organisateur et personne gâtée ont leur fiche client",
      db.prepare("SELECT COUNT(*) AS n FROM clients WHERE photographer_id = 'ph' AND email IN ('mamie@x.be', 'lea@x.be')").get().n === 2);
res = await admin(["pools"], { forName: "", offerId: "off" });
check("« pour qui » obligatoire", res.status === 400);
res = await admin(["pools"], { forName: "X", deadline: "2020-01-01" });
check("une date de fin passée est refusée", res.status === 400 && /futur/.test((await res.json()).error));

/* ---------- Page publique ---------- */

const P = `/api/pool/${pool.token}`;
res = await pub(P);
let page = await res.json();
check("page publique : séance, forfait, objectif, rien de récolté, participation possible",
      res.status === 200 && page.offerTitle === "Séance naissance" && page.tierPhotos === 20 && page.goalCents === 32000 && page.raisedCents === 0 &&
      page.canGive && page.hasImage && page.forName === "Léa et bébé" && !("manage" in page));
check("la page ne révèle aucun e-mail", !JSON.stringify(page).includes("@x.be"));
res = await pub(P, null, { studioId: "ph2" });
check("sous l'adresse d'un autre studio, la cagnotte n'existe pas", res.status === 404);
res = await pub(`${P}?k=${pool.manage_token}`);
check("avec le lien privé : vue de l'organisateur", (await res.json()).manage === true);

/* ---------- Participer ---------- */

const give = (b, ip) => pub(`${P}/give`, { name: "Tom", email: "tom@x.be", amount: "50", message: "Pour bébé", returnUrl: "https://julie.holypixx.com/cagnotte?t=" + pool.token, ...b }, undefined, ip);
res = await give({ amount: "5" });
check("moins de 10 € : refusé", res.status === 400 && /10,00/.test((await res.json()).error));
res = await give({ email: "pas-un-mail" });
check("e-mail obligatoire pour le reçu", res.status === 400);
res = await give({});
body = await res.json();
check("participation : session Stripe vers le compte du photographe, libellé clair, frais de plateforme",
      res.status === 201 && stripeBody.get("payment_intent_data[transfer_data][destination]") === "acct_1" && stripeBody.get("metadata[kind]") === "giftpool" &&
      stripeBody.get("line_items[0][price_data][unit_amount]") === "5000" && stripeBody.get("line_items[0][price_data][product_data][name]") === "Cagnotte — Séance naissance — pour Léa et bébé",
      stripeBody.get("line_items[0][price_data][product_data][name]"));
const c1 = body.contributionId;
check("tant qu'elle n'est pas payée, la participation ne compte pas", (await (await pub(P)).json()).raisedCents === 0);
res = await pub(`${P}/order/${c1}?session_id=cs_autre`);
check("retour de Stripe avec une autre session : rien n'est dévoilé", (await res.json()).status === "unknown");

sent.length = 0;
await markPoolContributionPaid(env, { id: "cs_pool_1", payment_status: "paid", payment_intent: "pi_1", metadata: { kind: "giftpool", contribution_id: c1 } });
page = await (await pub(P)).json();
check("paiement confirmé : 50 € dans la jauge, le mot du participant affiché", page.raisedCents === 5000 && page.count === 1 && page.contributions[0].message === "Pour bébé" && page.contributions[0].amountCents === 5000);
check("le participant reçoit son reçu, l'organisateur est prévenu", sent.some((m) => m.to.includes("tom@x.be") && /Merci/.test(m.subject)) && sent.some((m) => m.to.includes("mamie@x.be") && /Tom a participé/.test(m.subject)));
await markPoolContributionPaid(env, { id: "cs_pool_1", payment_status: "paid", payment_intent: "pi_1", metadata: { kind: "giftpool", contribution_id: c1 } });
check("webhook rejoué : compté une seule fois", (await (await pub(P)).json()).raisedCents === 5000);

body = await (await give({ name: "Oncle Marc", email: "marc@x.be", amount: "270", hideAmount: true, message: "" }, "9.9.9.9")).json();
sent.length = 0;
await markPoolContributionPaid(env, { id: "cs_pool_2", payment_status: "paid", payment_intent: "pi_2", metadata: { kind: "giftpool", contribution_id: body.contributionId } });
page = await (await pub(P)).json();
check("montant masqué : le nom s'affiche, pas le montant", page.contributions.some((c) => c.name === "Oncle Marc" && c.amountCents === null) && page.raisedCents === 32000);
check("objectif atteint : annoncé une fois à l'organisateur", sent.some((m) => m.to.includes("mamie@x.be") && /Objectif atteint/.test(m.subject)) &&
      db.prepare("SELECT goal_reached_at FROM gift_pools WHERE id = ?").get(pool.id).goal_reached_at > 0);

/* ---------- Clôture par l'organisateur ---------- */

res = await pub(`${P}/close`, {});
check("clôturer sans le lien privé : refusé", res.status === 403);
sent.length = 0;
res = await pub(`${P}/close?k=${pool.manage_token}`, {});
page = await res.json();
check("clôturée par l'organisateur : la page le dit, avec le code du bon", res.status === 200 && page.status === "closed" && /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(page.giftCode) && !page.canGive);
let card = db.prepare("SELECT * FROM gift_cards WHERE id = (SELECT gift_card_id FROM gift_pools WHERE id = ?)").get(pool.id);
check("le total devient un bon cadeau « cagnotte » au nom de la personne gâtée, avec la séance et le forfait",
      card.source === "pool" && card.status === "paid" && card.amount_cents === 32000 && card.to_name === "Léa et bébé" && card.from_name === "Mamie Jeanne" &&
      card.offer_id === "off" && card.tier_photos === 20 && card.recipient_email === "lea@x.be" && card.buyer_email === "mamie@x.be" && /Tom, Oncle Marc/.test(card.message), card.message);
check("frais de la plateforme reportés sur le bon", card.fee_cents === db.prepare("SELECT SUM(fee_cents) AS f FROM gift_pool_contributions WHERE pool_id = ? AND status = 'paid'").get(pool.id).f);
check("le bon part à la personne gâtée et à l'organisateur ; le studio est prévenu",
      sent.some((m) => m.to.includes("lea@x.be")) && sent.some((m) => m.to.includes("mamie@x.be")) && sent.some((m) => m.to.includes("julie@x.be") && /Cagnotte clôturée/.test(m.subject)));
res = await give({ name: "Retard", email: "retard@x.be" });
check("clôturée : plus de participation", res.status === 409);

// Paiement commencé avant la clôture, confirmé après : ajouté au bon.
run(`INSERT INTO gift_pool_contributions (id, pool_id, photographer_id, name, email, amount_cents, fee_cents, status, stripe_session_id, created_at)
     VALUES ('pgc_late', ?, 'ph', 'Cousine', 'cousine@x.be', 2000, 0, 'pending', 'cs_late', ?)`, pool.id, t);
await markPoolContributionPaid(env, { id: "cs_late", payment_status: "paid", payment_intent: "pi_l", metadata: { kind: "giftpool", contribution_id: "pgc_late" } });
check("participation payée juste après la clôture : ajoutée au bon", db.prepare("SELECT amount_cents FROM gift_cards WHERE id = ?").get(card.id).amount_cents === 34000);

/* ---------- Le bon déduit de la facture de séance ---------- */

run(`INSERT INTO bookings (id, photographer_id, slot_id, offer_id, offer_title, starts_at, duration_min, client_name, client_email, deposit_cents, price_cents, photos, status, gift_card_id, created_at)
     VALUES ('bk1', 'ph', '', 'off', 'Séance naissance', ?, 90, 'Léa', 'lea@x.be', 0, 40000, 20, 'confirmed', ?, ?)`, t + 20 * 86400, card.id, t);
await ensureBookingDrafts(env, photographer());
const draft = db.prepare("SELECT * FROM client_invoices WHERE source = 'booking' AND source_id = 'bk1'").get();
const lines = draft ? JSON.parse(draft.lines) : [];
check("facture de séance : la cagnotte est déduite, le client règle la différence (60 €)",
      Boolean(draft) && draft.status === "draft" && lines.length === 2 && lines[1].unitCents === -34000 && /Cagnotte .* déduit/.test(lines[1].description) && draft.total_cents === 6000,
      draft ? `${draft.total_cents} ${JSON.stringify(lines)}` : "pas de brouillon");

/* ---------- Ouverte par un client depuis le mini-site, en surprise ---------- */

const shop = (path, b, ip) => handleGiftShop(req(path, b, undefined, ip), env, path.split("?")[0]);
const info = await (await shop("/api/giftcard/julie")).json();
check("le mini-site propose d'ouvrir une cagnotte, avec une date de fin suggérée", info.pools === true && /^\d{4}-\d{2}-\d{2}$/.test(info.defaultDeadline));
res = await shop("/api/giftcard/julie/pool", { forName: "Papa", organizerName: "Les enfants", organizerEmail: "", offerId: "" }, "5.5.5.5");
check("depuis le mini-site, l'e-mail de l'organisateur est obligatoire", res.status === 400 && /e-mail/.test((await res.json()).error));
sent.length = 0;
res = await shop("/api/giftcard/julie/pool", { forName: "Papa", forEmail: "papa@x.be", organizerName: "Les enfants", organizerEmail: "enfants@x.be", offerId: "", goal: "", surprise: true, lang: "en" }, "5.5.5.5");
body = await res.json();
check("ouverte par un client : liens renvoyés, e-mail en anglais à l'organisateur, studio prévenu",
      res.status === 201 && /cagnotte\?t=/.test(body.pageUrl) && /&k=/.test(body.manageUrl) &&
      sent.some((m) => m.to.includes("enfants@x.be") && /Your gift pool is open/.test(m.subject)) && sent.some((m) => m.to.includes("julie@x.be") && /Nouvelle cagnotte/.test(m.subject)));
const surprise = db.prepare("SELECT * FROM gift_pools WHERE source = 'client'").get();
check("séance au choix : sans objectif", surprise.goal_cents === 0 && surprise.surprise === 1);
for (let i = 0; i < 3; i++) await shop("/api/giftcard/julie/pool", { forName: "X" + i, organizerName: "Y", organizerEmail: "y@x.be" }, "5.5.5.5");
res = await shop("/api/giftcard/julie/pool", { forName: "Trop", organizerName: "Y", organizerEmail: "y@x.be" }, "5.5.5.5");
check("4 cagnottes par heure au plus depuis une même adresse", res.status === 429);

// Participation, puis date de fin passée : clôture automatique, bon à l'organisateur seulement.
run(`INSERT INTO gift_pool_contributions (id, pool_id, photographer_id, name, email, amount_cents, fee_cents, status, paid_at, created_at)
     VALUES ('pgc_s', ?, 'ph', 'Tante', 'tante@x.be', 8000, 0, 'paid', ?, ?)`, surprise.id, t, t);
run("UPDATE gift_pools SET deadline = ? WHERE id = ?", t - 10, surprise.id);
sent.length = 0;
const closed = await runPoolMaintenance(env);
const sCard = db.prepare("SELECT * FROM gift_cards WHERE id = (SELECT gift_card_id FROM gift_pools WHERE id = ?)").get(surprise.id);
check("date de fin passée : clôture automatique en bon de 80 €", closed >= 1 && sCard && sCard.amount_cents === 8000 && sCard.source === "pool");
check("surprise : le bon part à l'organisateur, pas à la personne gâtée",
      sCard.recipient_email === "" && sent.some((m) => m.to.includes("enfants@x.be")) && !sent.some((m) => m.to.includes("papa@x.be")));
const empty = db.prepare("SELECT * FROM gift_pools WHERE for_name = 'X0'").get();
run("UPDATE gift_pools SET deadline = ? WHERE id = ?", t - 10, empty.id);
await runPoolMaintenance(env);
check("sans aucune participation : fermée sans bon", db.prepare("SELECT status, gift_card_id FROM gift_pools WHERE id = ?").get(empty.id).status === "cancelled");

/* ---------- Suivi du photographe ---------- */

const overview = await (await admin([])).json();
check("onglet Bons cadeaux : cagnottes et bons « cagnotte » listés",
      overview.pools.length >= 3 && overview.pools.some((p) => p.giftCard && p.contributions.length === 3) && overview.cards.filter((c) => c.source === "pool").length === 2);
const other = db.prepare("SELECT id FROM gift_pools WHERE for_name = 'X1'").get();
res = await admin(["pools", other.id, "cancel"], {});
check("une cagnotte sans participation se supprime", (await res.json()).pools.every((p) => p.id !== other.id || p.status === "cancelled"));
res = await handleGiftAdmin(req(`/api/admin/giftcards/pools/${pool.id}/close`, {}), env, db.prepare("SELECT * FROM photographers WHERE id = 'ph2'").get(), ["pools", pool.id, "close"]);
check("la cagnotte d'un autre studio est introuvable", res.status === 404);
db.prepare("UPDATE photographers SET plan = 'essentiel' WHERE id = 'ph'").run();
check("hors formule Pro (comme les bons cadeaux) : fermé", (await (await shop("/api/giftcard/julie")).json()).enabled === false);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
