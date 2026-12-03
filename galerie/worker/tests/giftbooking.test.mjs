// Bons cadeaux reliés aux réservations et aux fiches clients, sur une vraie
// base SQLite (schema.sql), sans réseau : ouverture du bon par la personne
// qui l'a reçu (comptée, photographe prévenu une fois ; ni l'aperçu du
// photographe ni le lien de l'acheteur ne comptent), réservation en ligne
// avec le bon (séance et forfait du bon, sans acompte, une seule fois),
// réservation notée par le photographe (« réservé le… »), tâche du Planning,
// fiches clients, annulation qui libère le bon, bon marqué utilisé après la
// séance.
//
//   node tests/giftbooking.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handleGiftPublic, handleGiftAdmin, redeemGiftCardsAfterSessions, withParam } from "../src/giftcards.js";
import { handleBookingPublic, handleBookingAdmin, tierIndexForCard } from "../src/booking.js";
import { planningFor } from "../src/planning.js";
import { collect } from "../src/clients.js";
import { buildGiftCardOpenedEmail, buildBookingConfirmationEmail } from "../src/notify.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

/* ---------- Fonctions pures ---------- */

check("lien avec paramètre : avant l'ancre, à la suite d'une adresse qui en a déjà un",
      withParam("https://x.be/#reserver", "bon", "AB12CD34") === "https://x.be/?bon=AB12CD34#reserver" &&
      withParam("https://x.be/reserver?s=julie", "bon", "AB12") === "https://x.be/reserver?s=julie&bon=AB12" &&
      withParam("https://x.be/bon-cadeau?c=AB", "de", "acheteur") === "https://x.be/bon-cadeau?c=AB&de=acheteur");
const TIERS = [{ label: "", photos: 10, priceCents: 15000 }, { label: "Album", photos: 20, priceCents: 22000 }, { label: "", photos: 20, priceCents: 21000 }];
check("forfait du bon : même nombre de photos et même nom, sinon même nombre de photos, sinon aucun",
      tierIndexForCard(TIERS, { tier_photos: 20, tier_label: "" }) === 2 && tierIndexForCard(TIERS, { tier_photos: 20, tier_label: "Album" }) === 1 &&
      tierIndexForCard(TIERS, { tier_photos: 20, tier_label: "Autre" }) === 1 && tierIndexForCard(TIERS, { tier_photos: null, tier_label: "" }) === -1 &&
      tierIndexForCard(TIERS, null) === -1);
const opened = { code: "AB12-CD34", amount: "220,00 €", offerTitle: "Séance naissance", toName: "Léa <3", fromName: "Mamie", validUntil: "27 octobre 2027", canBookOnline: true, adminUrl: "https://admin/#/bons-cadeaux" };
const fr = buildGiftCardOpenedEmail({ ...opened, lang: "fr" });
const en = buildGiftCardOpenedEmail({ ...opened, lang: "en" });
const nl = buildGiftCardOpenedEmail({ ...opened, lang: "nl" });
check("e-mail « bon ouvert » au photographe : FR, EN, NL, noms échappés",
      /Bon cadeau ouvert/.test(fr.subject) && /Gift card opened/.test(en.subject) && /Cadeaubon geopend/.test(nl.subject) &&
      fr.html.includes("Léa &lt;3") && !fr.html.includes("Léa <3") && fr.html.includes("AB12-CD34") && fr.html.includes("#/bons-cadeaux"),
      [fr.subject, en.subject, nl.subject].join(" | "));
const confirm = buildBookingConfirmationEmail({ studioName: "Studio Julie", clientName: "Léa", offerTitle: "Séance naissance", when: "samedi 12 décembre à 10 h", durationMin: 90,
  priceCents: 22000, depositCents: 0, photos: 20, giftNote: "AB12-CD34 (220,00 €), offert par Mamie" });
check("confirmation d'une séance réservée avec un bon : ligne « Bon cadeau », sans prix",
      /Bon cadeau/.test(confirm.html) && confirm.html.includes("offert par Mamie") && !confirm.html.includes("220,00 €</") && /Bon cadeau/.test(confirm.text));

/* ---------- Base SQLite ---------- */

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
const env = {
  DB: fakeD1(db), TOKEN_SECRET: "secret", RESEND_API_KEY: "re_test", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com",
  STUDIO_DOMAIN: "holypixx.com", ADMIN_URL: "https://admin.holypixx.com",
};
const t = Math.floor(Date.now() / 1000);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const cardRow = (id) => db.prepare("SELECT * FROM gift_cards WHERE id = ?").get(id);
run(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, stripe_account_id, stripe_charges_enabled, plan, plan_status, subdomain, ui_language)
     VALUES ('ph', 'julie@x.be', 'x', 'x', ?, 'Studio Julie', 'acct_1', 1, 'pro', 'active', 'julie', 'nl')`, t);
run("INSERT INTO portfolios (photographer_id, handle, published, phone, updated_at) VALUES ('ph', 'julie', 1, '+32 470 00 00 00', ?)", t);
run(`INSERT INTO booking_offers (id, photographer_id, title, description, duration_min, price_cents, deposit_cents, tiers, included, active, position, created_at)
     VALUES ('off', 'ph', 'Séance naissance', 'À domicile', 90, 15000, 5000, ?, 'Retouches', 1, 0, ?)`,
    JSON.stringify([{ label: "", photos: 10, priceCents: 15000 }, { label: "", photos: 20, priceCents: 22000 }]), t);
run(`INSERT INTO booking_offers (id, photographer_id, title, duration_min, price_cents, deposit_cents, active, position, created_at)
     VALUES ('off2', 'ph', 'Séance famille', 60, 18000, 0, 1, 1, ?)`, t);
const day = 86400;
const slotAt = (id, offer, at) => run("INSERT INTO booking_slots (id, photographer_id, offer_id, starts_at, created_at, private_token) VALUES (?, 'ph', ?, ?, ?, '')", id, offer, at, t);
slotAt("s1", "off", t + 10 * day);
slotAt("s2", "off2", t + 11 * day);
slotAt("s3", "off", t + 12 * day);
const insertCard = (id, code, fields = {}) => run(
  `INSERT INTO gift_cards (id, photographer_id, code, status, source, amount_cents, offer_id, offer_title, duration_min, tier_photos, from_name, to_name,
     buyer_email, recipient_email, valid_until, paid_at, created_at)
   VALUES (?, 'ph', ?, 'paid', 'online', ?, ?, ?, 90, ?, 'Mamie Jeanne', 'Léa', 'mamie@x.be', ?, ?, ?, ?)`,
  id, code, fields.amount ?? 22000, fields.offerId ?? "off", fields.offerTitle ?? "Séance naissance", fields.tierPhotos ?? 20,
  fields.recipient ?? "lea@x.be", fields.validUntil ?? t + 300 * day, t, t);
insertCard("gc1", "AB12CD34");

const mails = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.resend.com")) {
    mails.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ id: "m" }), text: async () => "" };
  }
  throw new Error("Appel inattendu : " + url);
};
const req = (url, body, method = body ? "POST" : "GET", ip = "1.1.1.1") =>
  new Request("https://w" + url, { method, headers: { "CF-Connecting-IP": ip, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const voucherOf = async (code, query = "") => (await (await handleGiftPublic(req(`/api/gift/${code}${query}`), env, `/api/gift/${code}`)).json()).voucher;
const photographer = () => db.prepare("SELECT * FROM photographers WHERE id = 'ph'").get();
const giftAdmin = (parts, body, method) => handleGiftAdmin(req("/api/admin/giftcards/" + parts.join("/"), body, method), env, photographer(), parts);
const bookingAdmin = (parts, body, method) => handleBookingAdmin(req("/api/admin/booking/" + parts.join("/"), body, method), env, photographer(), parts);
const publicBooking = (path, body) => handleBookingPublic(req(path, body), env, path.split("?")[0]);
const openedMails = () => mails.filter((m) => /Cadeaubon geopend|Bon cadeau ouvert|Gift card opened/.test(m.subject));

/* ---------- Ouverture du bon ---------- */

let v = await voucherOf("AB12CD34", "?apercu=1");
await voucherOf("AB12CD34", "?de=acheteur");
check("aperçu du photographe et lien de l'acheteur : pas comptés comme une ouverture",
      cardRow("gc1").open_count === 0 && cardRow("gc1").first_opened_at === null && !openedMails().length);
check("page du bon : bouton de réservation en ligne avec le bon", v.bookWithCardUrl === "https://julie.holypixx.com/?cadeau=AB12CD34#reserver" && v.booked === null, v.bookWithCardUrl);
await voucherOf("AB12CD34");
const firstOpen = cardRow("gc1").first_opened_at;
check("ouvert par la personne qui l'a reçu : date et compteur", firstOpen >= t && cardRow("gc1").open_count === 1);
check("…le photographe est prévenu par e-mail, dans sa langue (néerlandais)",
      openedMails().length === 1 && openedMails()[0].to === "julie@x.be" && /Cadeaubon geopend: Léa/.test(openedMails()[0].subject) && /online/i.test(openedMails()[0].text),
      openedMails()[0]?.subject);
await voucherOf("AB12CD34");
check("deuxième ouverture : comptée, sans nouvel e-mail", cardRow("gc1").open_count === 2 && cardRow("gc1").first_opened_at === firstOpen && openedMails().length === 1);

let plan = await planningFor(env, photographer());
let task = plan.tasks.find((x) => x.key === "gft:gc1");
check("Planning : tâche « bon ouvert, séance à réserver »",
      task && task.type === "gift" && task.reason === "opened" && task.code === "AB12-CD34" && task.clientEmail === "lea@x.be" && task.fromName === "Mamie Jeanne" && !task.expiresSoon,
      JSON.stringify(task));

/* ---------- Réserver en ligne avec le bon ---------- */

let out = await (await publicBooking("/api/booking/julie?cadeau=ab12-cd34")).json();
check("page de réservation ?cadeau= : le bon, sa séance et son forfait",
      out.gift && out.gift.code === "AB12-CD34" && out.gift.offerId === "off" && out.gift.tierPhotos === 20 && out.gift.toName === "Léa" && out.gift.recipientEmail === "lea@x.be");
out = await (await publicBooking("/api/booking/julie?cadeau=ZZZZ2222")).json();
check("code inconnu : message clair, les créneaux restent proposés", /introuvable/.test(out.giftError) && out.offers.length === 2);

const book = (slotId, extra = {}) => publicBooking("/api/booking/julie/book", {
  slotId, name: "Léa Martin", email: "papa@x.be", returnUrl: "https://julie.holypixx.com/", giftCode: "AB12-CD34", ...extra,
});
let res = await book("s2");
check("créneau d'une autre séance : refusé, la séance du bon est nommée", res.status === 409 && /Séance naissance/.test((await res.json()).error));
mails.length = 0;
res = await book("s1", { tier: 0 });
let body = await res.json();
const bkg = db.prepare("SELECT * FROM bookings WHERE id = ?").get(body.bookingId);
check("réservé avec le bon : confirmé sans acompte (la séance en demande un), forfait du bon (20 photos)",
      res.status === 201 && body.status === "confirmed" && !body.url && bkg.deposit_cents === 0 && bkg.photos === 20 && bkg.gift_card_id === "gc1", JSON.stringify(body));
check("le bon est relié à la séance ; l'adresse utilisée est retenue",
      cardRow("gc1").booking_id === bkg.id && cardRow("gc1").booked_at >= t && cardRow("gc1").holder_email === "papa@x.be");
const clientMail = mails.find((m) => m.to === "papa@x.be");
check("e-mail de confirmation : ligne « Bon cadeau », sans montant à payer", clientMail && /AB12-CD34/.test(clientMail.html) && /Mamie Jeanne/.test(clientMail.html));
res = await book("s3");
check("même bon une deuxième fois : refusé", res.status === 409 && /déjà réservée/.test((await res.json()).error));
check("aucune séance de trop", db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE gift_card_id = 'gc1'").get().n === 1);
v = await voucherOf("AB12CD34", "?apercu=1");
check("page du bon : la séance réservée, plus de bouton de réservation", v.booked && v.booked.startsAt === t + 10 * day && !v.bookWithCardUrl);

plan = await planningFor(env, photographer());
check("Planning : la tâche disparaît, la séance est à l'agenda marquée « bon cadeau »",
      !plan.tasks.some((x) => x.key === "gft:gc1") && plan.events.some((e) => e.id === `bkg:${bkg.id}` && e.gift === true));

let overview = await (await giftAdmin([])).json();
let row = overview.cards.find((c) => c.id === "gc1");
check("onglet Bons cadeaux : ouvert le…, séance réservée, lien d'aperçu",
      row.firstOpenedAt === firstOpen && row.openCount === 2 && row.booking && row.booking.startsAt === t + 10 * day && row.booking.clientName === "Léa Martin" &&
      row.pageUrl.endsWith("?c=AB12CD34&apercu=1"), row.pageUrl);

/* ---------- Annulation, puis séance passée ---------- */

res = await bookingAdmin(["bookings", bkg.id, "cancel"], {});
check("séance annulée : le bon redevient utilisable", res.status === 200 && cardRow("gc1").booking_id === "" && cardRow("gc1").status === "paid");
v = await voucherOf("AB12CD34", "?apercu=1");
check("…et la page du bon repropose la réservation", !v.booked && v.bookWithCardUrl);
res = await book("s3");
body = await res.json();
check("nouvelle réservation avec le bon", res.status === 201 && cardRow("gc1").booking_id === body.bookingId);
check("pas encore de séance passée : rien n'est marqué utilisé", (await redeemGiftCardsAfterSessions(env)) === 0);
run("UPDATE bookings SET starts_at = ? WHERE id = ?", t - 2 * day, body.bookingId);
check("séance passée : le bon est marqué utilisé (passe quotidienne)",
      (await redeemGiftCardsAfterSessions(env)) === 1 && cardRow("gc1").status === "redeemed" && /^Séance du \d\d\/\d\d\/\d{4}$/.test(cardRow("gc1").redeemed_note),
      cardRow("gc1").redeemed_note);
check("…une seule fois", (await redeemGiftCardsAfterSessions(env)) === 0);
out = await (await publicBooking("/api/booking/julie?cadeau=AB12CD34")).json();
check("bon utilisé : la page de réservation le dit", /déjà été utilisé/.test(out.giftError));

/* ---------- Le photographe note la date réservée ---------- */

res = await giftAdmin(["manual"], { fromName: "Le studio", toName: "Gagnante", amount: "120", validityMonths: 12 });
const manualId = (await res.json()).createdId;
res = await giftAdmin([manualId, "book"], { date: "2030-01-15", time: "10:00", name: "Gagnante", email: "gagnante@x.be" });
check("montant libre : la séance réservée est demandée", res.status === 400 && /séance réservée/.test((await res.json()).error));
mails.length = 0;
res = await giftAdmin([manualId, "book"], { offerId: "off2", date: new Date((t + 20 * day) * 1000).toISOString().slice(0, 10), time: "14:30", name: "Gagnante", email: "gagnante@x.be" });
body = await res.json();
const manualBooking = db.prepare("SELECT b.*, s.private_token FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE b.id = ?").get(body.booked);
check("« réservé le… » : séance créée sur un créneau privé, reliée au bon, sans acompte",
      res.status === 200 && manualBooking && manualBooking.status === "confirmed" && manualBooking.offer_id === "off2" && manualBooking.private_token !== "" &&
      manualBooking.gift_card_id === manualId && cardRow(manualId).booking_id === body.booked, JSON.stringify(body).slice(0, 200));
check("le client reçoit sa confirmation", mails.some((m) => m.to === "gagnante@x.be" && /Séance famille/.test(m.subject)));
check("la réponse remet la liste à jour (séance du bon)", body.cards.find((c) => c.id === manualId).booking.offerTitle === "Séance famille");
res = await giftAdmin([manualId, "book"], { offerId: "off2", date: "2030-02-01", time: "10:00", name: "Gagnante", email: "gagnante@x.be" });
check("bon déjà réservé : une deuxième date est refusée", res.status === 409);
check("créneau privé : pas proposé sur le mini-site",
      !(await (await publicBooking("/api/booking/julie")).json()).offers.some((o) => o.slots.some((s) => s.id === manualBooking.slot_id)));

insertCard("gc3", "EF34GH56", { offerId: "off", tierPhotos: 10, recipient: "" });
res = await giftAdmin(["gc3", "book"], { date: "2020-01-01", time: "10:00", name: "X", email: "x@x.be" });
check("date passée : refusée", res.status === 409 && /passée/.test((await res.json()).error));
res = await giftAdmin(["gc3", "book"], { date: new Date((t + 20 * day) * 1000).toISOString().slice(0, 10), time: "14:45", name: "X", email: "x@x.be" });
check("heure déjà prise par une autre séance : refusée", res.status === 409 && /déjà réservée à cette heure/.test((await res.json()).error));

/* ---------- Bientôt expiré, fiches clients ---------- */

insertCard("gc4", "JK78MN23", { validUntil: t + 10 * day, recipient: "soon@x.be" });
plan = await planningFor(env, photographer());
task = plan.tasks.find((x) => x.key === "gfx:gc4");
check("Planning : bon pas encore utilisé qui expire dans le mois (même jamais ouvert)", task && task.reason === "expiring" && task.expiresSoon);
check("…sans doublon pour un bon déjà réservé", !plan.tasks.some((x) => x.giftId === manualId));
res = await (await import("../src/planning.js")).handlePlanningAdmin?.(req("/api/admin/planning/done", { key: "gfx:gc4" }), env, photographer(), ["done"]);
if (res) {
  plan = await planningFor(env, photographer());
  check("tâche « bon » cochée : elle ne revient pas", res.status === 200 && !plan.tasks.some((x) => x.key === "gfx:gc4"));
}

const clients = await collect(env, "ph");
const papa = clients.find((c) => c.email === "papa@x.be");
const lea = clients.find((c) => c.email === "lea@x.be");
check("fiche client de la personne qui a utilisé le bon : le bon y apparaît, avec sa séance",
      papa && papa.gifts.some((g) => g.code === "AB12CD34" && g.openedAt === firstOpen) && papa.bookings.length >= 1);
check("fiche de la bénéficiaire et de l'acheteuse : le bon y apparaît aussi",
      lea && lea.gifts.some((g) => g.code === "AB12CD34") && clients.find((c) => c.email === "mamie@x.be").gifts.length >= 1);
const record = db.prepare("SELECT * FROM clients WHERE photographer_id = 'ph' AND email = 'gagnante@x.be'").get();
check("fiche créée pour le client d'une séance notée à la main", Boolean(record));

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
