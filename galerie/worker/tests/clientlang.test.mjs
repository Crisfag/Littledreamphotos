// E-mails des clients en français, anglais ou néerlandais : réservations,
// contrats, factures libres et bons cadeaux. Chaque e-mail existe dans les
// trois langues, sans reste de français ; la langue vient de la page de
// réservation ou d'achat, sinon de la fiche du client (ou de sa dernière
// galerie), sinon le français. Base SQLite (schema.sql), sans réseau.
//
//   node tests/clientlang.test.mjs

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  buildBookingConfirmationEmail, buildBookingReminderEmail, buildPrivateSlotInviteEmail, buildBookingPrepEmail, buildBookingCancelledEmail,
  buildContractToClientEmail, buildContractSignedEmail, buildContractDepositPaidEmail, buildContractDepositReminderEmail,
  buildClientInvoiceEmail, buildClientInvoiceReminderEmail, buildGiftCardBuyerEmail, buildGiftCardRecipientEmail,
} from "../src/notify.js";
import { formatSlot, bookingLang } from "../src/booking.js";
import { giftNoteFor, handleGiftAdmin } from "../src/giftcards.js";
import { languageForClient } from "../src/mailing.js";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Mots qui trahissent un reste de français dans un e-mail anglais ou néerlandais.
const FRENCH = /\b(votre|vous|séance|bonjour|acompte|facture|réserv\w*|merci|rappel|valable|jusqu'au|une question|réglé|régler|échéance|prévue?|annulée?|signé|devis|offert)\b/i;
const plain = (m) => (m.text + "\n" + m.subject + "\n" + m.html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ")).replace(/&[a-z#0-9]+;/g, " ");

const booking = {
  studioName: "Studio Lumen", studioEmail: "hello@lumen.test", studioPhone: "+32 470 00 00 00", clientName: "Emma Martin",
  offerTitle: "Family mini", when: "WHEN", durationMin: 90, location: "Parc", depositCents: 3000, priceCents: 18000,
  photos: 10, tierLabel: "Full", included: "10 photos", dressCode: "Soft colours", giftNote: "",
};
const contract = { studioName: "Studio Lumen", clientName: "Emma Martin", number: "2026-004", title: "Wedding", url: "https://x.test/c", validUntil: 1767225600, totalCents: 250000, depositCents: 50000, sessionDate: "2027-06-12" };
const invoice = {
  studioName: "Studio Lumen", clientName: "Emma", number: "F-2026-12", title: "Album", totalCents: 40000, pageUrl: "https://x.test/f",
  canPayOnline: true, iban: "BE68 5390 0754 7034",
  nextDue: { amountCents: 20000, dueDate: "2027-01-15" },
  schedule: [{ label: "Part 1", amountCents: 20000, dueDate: "2026-12-15", paidAt: 1 }, { label: "Part 2", amountCents: 20000, dueDate: "2027-01-15" }],
};
const gift = {
  studioName: "Studio Lumen", studioEmail: "hello@lumen.test", code: "K7RM-2Q9X", pageUrl: "https://x.test/g", typedUrl: "lumen.holypixx.com/bon-cadeau",
  amount: "€180.00", offerTitle: "Family session", duration: "1 h", tierPhotos: 20, fromName: "Grandma Jo", toName: "Lea", message: "With love", validUntil: "3 December 2027",
};
const builders = [
  ["réservation confirmée", (lang) => buildBookingConfirmationEmail({ ...booking, lang })],
  ["rappel de séance", (lang) => buildBookingReminderEmail({ ...booking, lang })],
  ["créneau privé", (lang) => buildPrivateSlotInviteEmail({ ...booking, url: "https://x.test/s", lang })],
  ["préparer la séance", (lang) => buildBookingPrepEmail({ ...booking, prep: "Shoes\nHat", note: "", lang })],
  ["séance annulée", (lang) => buildBookingCancelledEmail({ ...booking, note: "", lang })],
  ["devis à signer", (lang) => buildContractToClientEmail({ ...contract, lang })],
  ["relance du contrat", (lang) => buildContractToClientEmail({ ...contract, reminder: true, lang })],
  ["contrat signé", (lang) => buildContractSignedEmail({ ...contract, depositDue: true, lang })],
  ["acompte reçu", (lang) => buildContractDepositPaidEmail({ ...contract, lang }, false)],
  ["relance de l'acompte", (lang) => buildContractDepositReminderEmail({ ...contract, url: "https://x.test/c", stage: 2, lang })],
  ["facture", (lang) => buildClientInvoiceEmail({ ...invoice, lang })],
  ["note de crédit", (lang) => buildClientInvoiceEmail({ ...invoice, credit: true, lang })],
  ["relance de facture (avant)", (lang) => buildClientInvoiceReminderEmail({ ...invoice, stage: 1, installment: invoice.schedule[1], lang })],
  ["relance de facture (après)", (lang) => buildClientInvoiceReminderEmail({ ...invoice, stage: 3, installment: invoice.schedule[1], lang })],
  ["bon cadeau à l'acheteur", (lang) => buildGiftCardBuyerEmail({ ...gift, lang })],
  ["bon cadeau au bénéficiaire", (lang) => buildGiftCardRecipientEmail({ ...gift, canBookOnline: true, lang })],
];

/* ---------- Chaque e-mail, dans chaque langue ---------- */

for (const [label, build] of builders) {
  const fr = build("fr");
  const en = build("en");
  const nl = build("nl");
  check(`${label} : français inchangé par défaut`, fr.html.includes('<html lang="fr">') && FRENCH.test(plain(fr)) && build(undefined).subject === fr.subject, fr.subject);
  const enLeft = plain(en).match(FRENCH);
  check(`${label} : anglais, sans reste de français`, en.html.includes('<html lang="en">') && !enLeft && en.subject !== fr.subject, enLeft ? enLeft[0] : en.subject);
  const nlLeft = plain(nl).match(FRENCH);
  check(`${label} : néerlandais, sans reste de français`, nl.html.includes('<html lang="nl">') && !nlLeft && nl.subject !== en.subject, nlLeft ? nlLeft[0] : nl.subject);
}

const enBooking = buildBookingConfirmationEmail({ ...booking, lang: "en" });
check("montants au format de la langue (€30.00, € 30,00)", enBooking.text.includes("€30.00") && buildBookingConfirmationEmail({ ...booking, lang: "nl" }).text.includes("€ 30,00") && buildBookingConfirmationEmail(booking).text.includes("30,00 €"));
check("néerlandais en « je » (pas de « u »)", !/\b(u|uw)\b/.test(plain(buildBookingPrepEmail({ ...booking, prep: "Shoes", lang: "nl" }))));
const ts = Date.UTC(2026, 11, 5, 9, 20) / 1000;
check("date de séance : samedi 5 décembre 2026 à 10 h 20", formatSlot(ts) === "samedi 5 décembre 2026 à 10 h 20", formatSlot(ts));
check("en anglais : Saturday 5 December 2026 at 10:20", /^Saturday,? 5 December 2026 at 10:20$/.test(formatSlot(ts, "en")), formatSlot(ts, "en"));
check("en néerlandais : zaterdag 5 december 2026 om 10:20", formatSlot(ts, "nl") === "zaterdag 5 december 2026 om 10:20", formatSlot(ts, "nl"));
const card = { code: "K7RM2Q9X", amount_cents: 18000, from_name: "Mamie Jo", hide_value: 0 };
check("bon cadeau rappelé dans les e-mails de séance, dans la langue", giftNoteFor(card).includes("offert par") && giftNoteFor(card, "en") === "K7RM-2Q9X (€180.00), from Mamie Jo" && giftNoteFor(card, "nl").includes("van Mamie Jo"),
  giftNoteFor(card, "en"));

/* ---------- D'où vient la langue ---------- */

function fakeD1(db) {
  const statement = (sql, args = []) => ({
    bind: (...v) => statement(sql, v),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => { for (const st of list) await st.run(); } };
}
const db = new DatabaseSync(":memory:");
db.exec(await readFile(join(root, "schema.sql"), "utf8"));
const mails = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("api.resend.com")) { mails.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({}), text: async () => "" }; }
  throw new Error("Appel inattendu : " + url);
};
const env = { DB: fakeD1(db), TOKEN_SECRET: "s", RESEND_API_KEY: "re_test", PUBLIC_SITE_ORIGIN: "https://www.holypixx.com", STUDIO_DOMAIN: "holypixx.com" };
const t = Math.floor(Date.now() / 1000);
db.prepare(`INSERT INTO photographers (id, email, password_hash, password_salt, created_at, studio_name, plan, plan_status, subdomain)
  VALUES ('ph', 'julie@x.be', 'x', 'x', ?, 'Studio Julie', 'pro', 'active', 'julie')`).run(t);
db.prepare("INSERT INTO portfolios (photographer_id, handle, published, updated_at) VALUES ('ph', 'julie', 1, ?)").run(t);
const client = (email, lang) => db.prepare("INSERT INTO clients (id, photographer_id, email, name, created_at, updated_at, lang) VALUES (?, 'ph', ?, '', ?, ?, ?)").run("cli_" + email, email, t, t, lang);
const galleryIn = (email, language) => db.prepare(`INSERT INTO galleries (id, photographer_id, slug, title, client_email, language, created_at, expires_at, password_hash, password_salt)
  VALUES (?, 'ph', ?, 'G', ?, ?, ?, ?, 'x', 'x')`).run("g_" + email, "g-" + email.replace(/\W/g, ""), email, language, t, t + 86400);

client("anna@x.be", "en");
galleryIn("piet@x.be", "nl");
client("marc@x.be", "");
galleryIn("marc@x.be", "en");
check("langue de la fiche client", (await languageForClient(env, "ph", "anna@x.be", "fr")) === "en");
check("sans langue sur la fiche : celle de sa dernière galerie", (await languageForClient(env, "ph", "piet@x.be", "fr")) === "nl" && (await languageForClient(env, "ph", "marc@x.be", "fr")) === "en");
check("client inconnu : le français", (await languageForClient(env, "ph", "nouveau@x.be", "fr")) === "fr");
check("réservation : la langue choisie sur la page passe avant la fiche", (await bookingLang(env, { lang: "nl", photographer_id: "ph", client_email: "anna@x.be" })) === "nl" &&
  (await bookingLang(env, { lang: "", photographer_id: "ph", client_email: "anna@x.be" })) === "en");

const photographer = db.prepare("SELECT * FROM photographers WHERE id = 'ph'").get();
const req = (url, body) => new Request("https://w" + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const admin = (parts, body) => handleGiftAdmin(req("/api/admin/giftcards/" + parts.join("/"), body), env, photographer, parts);
await admin(["settings"], { enabled: true });
mails.length = 0;
await admin(["manual"], { fromName: "Studio", toName: "Anna", amount: "80", email: "anna@x.be" });
const toAnna = mails.find((m) => [].concat(m.to).includes("anna@x.be"));
check("bon émis à la main : e-mail dans la langue de la fiche du client", toAnna && /gift card/i.test(toAnna.subject) && !FRENCH.test(toAnna.text), toAnna?.subject);
mails.length = 0;
const made = await (await admin(["manual"], { fromName: "Studio", toName: "Jan", amount: "80", email: "nouveau@x.be", lang: "nl" })).json();
const toJan = mails.find((m) => [].concat(m.to).includes("nouveau@x.be"));
check("langue choisie pour le bon : enregistrée et utilisée", db.prepare("SELECT lang FROM gift_cards WHERE id = ?").get(made.createdId).lang === "nl" && /cadeaubon/i.test(toJan?.subject || ""), toJan?.subject);

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length} vérifications, ${failed ? failed + " en échec" : "toutes passent"}.`);
process.exit(failed ? 1 : 0);
