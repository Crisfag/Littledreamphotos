// Séance déjà réservée (réservée ailleurs : téléphone, autre agenda, salon)
// et rendez-vous du Planning qui occupent l'agenda, dans un vrai navigateur,
// contre admin-server.mjs et un Worker local :
//   - un rendez-vous du Planning avec heure et durée rend les créneaux qu'il
//     chevauche indisponibles ;
//   - « + Séance déjà réservée » : à n'importe quelle heure, sans e-mail,
//     avec une durée propre et un acompte déjà reçu ; l'heure est bloquée ;
//   - chevauchements refusés avec un message clair ; date passée acceptée ;
//   - sans e-mail : contrat et infos refusés, « + Ajouter l'e-mail » ;
//   - depuis le Planning, le bouton ouvre le formulaire.
// SHOTS=<dossier> enregistre des captures.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/seancereservee.test.mjs

import { chromium } from "playwright";
import { join } from "node:path";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const SHOTS = process.env.SHOTS || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const DAY = 86400 * 1000;
const isoDay = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
const D = isoDay(5);

/* ---------- Données ---------- */

const account = await createTestAccount(API, "seance-directe");
const client = new WorkerClient({ api: API, ...account });
let admin = await client.request("POST", "/api/admin/booking/offers", { title: "Séance famille", durationMin: 60, priceCents: 15000, depositCents: 0 });
const offer = admin.offers.find((o) => o.title === "Séance famille");
await client.request("POST", "/api/admin/booking/slots", { offerId: offer.id, date: D, times: ["10:00", "11:00", "14:00", "16:30"] });

// Rendez-vous perso de 10:30 à 11:30 : chevauche les créneaux de 10:00 et 11:00.
await client.request("POST", "/api/admin/planning/items", { title: "Rendez-vous chez le notaire", date: D, time: "10:30", durationMin: 60 });
admin = await client.request("GET", "/api/admin/booking");
const slotAt = (hhmm) => admin.slots.find((s) => new Date(s.startsAt * 1000).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels" }) === hhmm);
check("rendez-vous du Planning (heure + durée) : les créneaux de 10:00 et 11:00 ne sont plus proposés",
      slotAt("10:00")?.busy === true && slotAt("11:00")?.busy === true && slotAt("14:00")?.busy === false,
      JSON.stringify(["10:00", "11:00", "14:00"].map((h) => slotAt(h)?.busy)));

// Un rendez-vous sans durée ne bloque rien.
await client.request("POST", "/api/admin/planning/items", { title: "Appeler l'imprimeur", date: D, time: "16:30" });
admin = await client.request("GET", "/api/admin/booking");
check("rendez-vous sans durée : rien n'est bloqué", slotAt("16:30")?.busy === false);

/* ---------- Connexion ---------- */

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));
async function shot(name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, name + ".png"), fullPage: true });
}
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#ad-login-form", { timeout: 10000 });
await page.fill('#ad-login-form [name="email"]', account.email);
await page.fill('#ad-login-form [name="password"]', account.password);
await page.click("#ad-login-submit");
await page.waitForSelector("#ad-tab-planning", { timeout: 10000 });

/* ---------- Planning : durée et bouton ---------- */

await page.click("#ad-tab-planning");
await page.waitForSelector(".ad-pl-layout", { timeout: 10000 });
await page.click("#ad-pl-add");
check("Planning : le formulaire de rendez-vous a un champ Durée, et explique le blocage",
      await page.isVisible('#ad-pl-form [name="durationMin"]') && (await page.textContent("#ad-pl-form")).includes("n'est plus proposé à la réservation en ligne"));
await page.click("#ad-pl-direct");
await page.waitForSelector("#ad-bk-direct", { timeout: 10000 });
check("Planning → « + Séance déjà réservée » ouvre le formulaire dans Réservations",
      (await page.evaluate(() => location.hash)) === "#/reservations" && await page.isVisible("#ad-bk-direct"));

/* ---------- Séance déjà réservée, sans e-mail ---------- */

await page.fill('#ad-bk-direct [name="date"]', D);
await page.fill('#ad-bk-direct [name="time"]', "14:15");
check("la durée reprend celle de la prestation", (await page.inputValue('#ad-bk-direct [name="durationMin"]')) === "60");
await page.fill('#ad-bk-direct [name="durationMin"]', "90");
await page.fill('#ad-bk-direct [name="name"]', "Famille Janssens");
await page.fill('#ad-bk-direct [name="deposit"]', "50");
await page.fill('#ad-bk-direct [name="message"]', "Réservée au salon du mariage");
await shot("01-formulaire");
await page.click('#ad-bk-direct button[type="submit"]');
await page.waitForSelector('.ad-bk-session:has-text("Famille Janssens")', { timeout: 10000 });
const card = (await page.textContent('.ad-bk-session:has-text("Famille Janssens")')).replace(/ /g, " ");
check("la séance apparaît dans « Prochaines séances » : 14 h 15, 1 h 30, acompte 50 € réglé, note",
      /14\s?h\s?15/.test(card) && /1\s?h\s?30/.test(card) && card.includes("acompte 50,00 € réglé") && card.includes("salon du mariage"), card.slice(0, 240));
check("sans e-mail : bouton « + Ajouter l'e-mail », et la fiche client « E-mail à ajouter » dans le suivi",
      await page.isVisible('.ad-bk-session:has-text("Famille Janssens") [data-bk-client]') && card.includes("E-mail à ajouter") && !card.includes("Créée à la réservation"));
check("le formulaire se referme", !(await page.isVisible("#ad-bk-direct")));
await shot("02-seance");

admin = await client.request("GET", "/api/admin/booking");
const janssens = admin.bookings.find((b) => b.clientName === "Famille Janssens");
check("l'heure prise bloque le créneau en ligne de 14:00", slotAt("14:00")?.busy === true);
check("enregistrée confirmée, 90 minutes, acompte réglé, sans e-mail",
      janssens.status === "confirmed" && janssens.durationMin === 90 && janssens.depositCents === 5000 && Boolean(janssens.paidAt) && janssens.clientEmail === "",
      JSON.stringify({ s: janssens.status, d: janssens.durationMin, dep: janssens.depositCents, e: janssens.clientEmail }));

// Chevauchements refusés, avec un message clair.
const overBooking = await client.request("POST", "/api/admin/booking/bookings/direct", { offerId: offer.id, date: D, time: "15:00", name: "Autre client" }).catch((err) => err);
check("chevauchement d'une séance : refusé", /Une séance est déjà réservée/.test(String(overBooking.message)), overBooking.message);
const overItem = await client.request("POST", "/api/admin/booking/bookings/direct", { offerId: offer.id, date: D, time: "11:15", name: "Autre client" }).catch((err) => err);
check("chevauchement d'un rendez-vous du Planning : refusé en le nommant", /Rendez-vous chez le notaire/.test(String(overItem.message)), overItem.message);

// Date passée : acceptée (historique), sans e-mail de confirmation.
const past = await client.request("POST", "/api/admin/booking/bookings/direct", {
  offerId: offer.id, date: isoDay(-3), time: "15:00", name: "Famille Peeters", email: `peeters-${Date.now()}@test.invalid`,
});
check("séance passée acceptée (pour garder l'historique)", past.bookings.some((b) => b.clientName === "Famille Peeters" && b.status === "confirmed"));

// Sans e-mail : contrat et infos de séance refusés.
const prep = await client.request("POST", `/api/admin/booking/bookings/${janssens.id}/prep`, { prep: "Venir 10 minutes avant" }).catch((err) => err);
check("sans e-mail : l'envoi des infos est refusé, avec la marche à suivre", /Ajoutez d'abord l'e-mail du client/.test(String(prep.message)), prep.message);

/* ---------- Compléter l'e-mail ---------- */

await page.click('.ad-bk-session:has-text("Famille Janssens") .ad-bk-session-who [data-bk-client]');
await page.waitForSelector("[data-bk-client-form]", { timeout: 5000 });
await page.fill('[data-bk-client-form] [name="email"]', "janssens@test.invalid");
await page.click('[data-bk-client-form] button[type="submit"]');
await page.waitForSelector('.ad-bk-session:has-text("Famille Janssens") a[href="mailto:janssens@test.invalid"]', { timeout: 10000 });
check("« + Ajouter l'e-mail » : l'adresse est enregistrée sur la séance", true);
const clients = await client.request("GET", "/api/admin/clients");
check("et la fiche client est créée", JSON.stringify(clients).includes("janssens@test.invalid"));

/* ---------- Anglais ---------- */

// Dans une autre langue : celle du compte.
for (const [lang, want] of [["en", "Already booked session"], ["nl", "Al geboekte shoot"]]) {
  await page.evaluate((l) => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: l }) }), lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ad-bk-direct-toggle", { timeout: 10000 });
  await page.click("#ad-bk-direct-toggle");
  await page.waitForSelector("#ad-bk-direct", { timeout: 5000 });
  const text = (await page.textContent("#ad-bk-upcoming")) || "";
  check(`en ${lang} : bouton et formulaire traduits`, text.includes(want) && !text.includes("Séance déjà réservée") && !text.includes("Acompte déjà reçu"), text.slice(0, 160));
}
await page.evaluate(() => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: "fr" }) }));

check("aucune erreur JavaScript", exceptions.length === 0, exceptions.join(" | "));
await browser.close();

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length} vérifications, ${failed ? failed + " en échec" : "toutes passent"}.`);
process.exit(failed ? 1 : 0);
