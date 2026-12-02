// Onglets Réservations et Bons cadeaux en anglais et en néerlandais, dans un
// vrai navigateur : formules, créneaux, séances et leur suivi, créneau privé,
// réservation pour un client, bons à utiliser et bon émis à la main ; aucun
// reste de français, quelques libellés clés, une erreur du serveur traduite.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/booking-i18n.test.mjs

import { chromium } from "playwright";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}
function dayAhead(days) {
  return new Date(Date.now() + days * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Brussels" });
}

// Restes de français (le néerlandais « één », « privé… » mis à part).
const FRENCH = /\b(votre|vos|les|des|avec|pour|une|sont|Enregistrer|Supprimer|Créer|Ajouter|Modifier|Aucune?|séance|créneaux?)\b|[àâéèêçùô«»]/;
const frenchLeftovers = (text) => text.replace(/één|Eén|[Pp]rivé\S*/g, "").split("\n").filter((line) => FRENCH.test(line)).slice(0, 6);

/* ---------- Données (titres et noms sans français) ---------- */

const RUN = Date.now().toString(36);
const account = await createTestAccount(API, "booking-i18n");
const client = new WorkerClient({ api: API, ...account });
let admin = await client.request("POST", "/api/admin/booking/offers", { title: "Newborn shoot", durationMin: 90, priceCents: 18000, depositCents: 3000, prep: "Soft outfits" });
const birth = admin.offers.find((o) => o.title === "Newborn shoot");
admin = await client.request("POST", "/api/admin/booking/offers", { title: "Mini shoot", durationMin: 20, tiers: [{ photos: 5, priceCents: 6000 }, { label: "Big", photos: 10, priceCents: 9000 }], saveTemplate: true });
const mini = admin.offers.find((o) => o.title === "Mini shoot");
admin = await client.request("POST", "/api/admin/booking/slots", { offerIds: [birth.id], date: dayAhead(12), times: ["10:00", "14:00"] });
admin = await client.request("POST", "/api/admin/booking/slots", { offerIds: [mini.id], date: dayAhead(14), times: ["14:00", "15:00"] });
const birthSlot = admin.slots.find((s) => s.offerId === birth.id);
const miniSlot = admin.slots.find((s) => s.offerId === mini.id);
await client.request("POST", `/api/admin/booking/slots/${birthSlot.id}/book`, { name: "Emma Stone", email: `emma.${RUN}@test.invalid`, notify: false });
await client.request("POST", `/api/admin/booking/slots/${miniSlot.id}/private`, { private: true });
await client.request("POST", "/api/admin/booking/page", { enabled: true, handle: `i18n-${RUN}` });
await client.request("POST", "/api/admin/giftcards/settings", { enabled: true, min: "40", validityMonths: 12, terms: "" });
await client.request("POST", "/api/admin/giftcards/manual", { offerId: mini.id, tier: 1, amount: "90", validityMonths: 12, fromName: "Grandma", toName: "Lucy" });

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

// Texte de l'onglet, sans le bandeau d'inscription néerlandais.
async function viewText() {
  return page.evaluate(() => {
    const view = document.getElementById("ad-view");
    const banner = document.getElementById("ad-nl-news");
    return banner ? view.innerText.replace(banner.innerText, "") : view.innerText;
  });
}
async function toastText() {
  await page.waitForSelector(".ad-toast", { timeout: 10000 });
  return page.locator(".ad-toast").last().textContent();
}

const EXPECT = {
  en: {
    booking: ["Bookings", "Next sessions", "Session types", "Slots", "Where your clients book", "Send the contract", "Free slots"],
    bookFor: "Book for a client", privateSlot: "Private slot",
    gifts: ["Gift cards", "Sales on the mini-site", "Cards to use (1)", "Valid"],
    error: /^A gift card is worth at least €1\.00$/,
  },
  nl: {
    booking: ["Boekingen", "Volgende shoots", "Soorten shoots", "Momenten", "Waar je klanten boeken", "Contract versturen", "Vrije momenten"],
    bookFor: "Boeken voor een klant", privateSlot: "Privémoment",
    gifts: ["Cadeaubonnen", "Verkoop op de minisite", "Te gebruiken bonnen (1)", "Geldig"],
    error: /^Een cadeaubon is minstens € 1,00 waard$/,
  },
};

try {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.fill('#ad-login-form [name="email"]', account.email);
  await page.fill('#ad-login-form [name="password"]', account.password);
  await page.click("#ad-login-submit");
  await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  for (const lang of ["en", "nl"]) {
    const want = EXPECT[lang];
    await page.evaluate((l) => fetch("/local/account/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: l }) }), lang);

    await page.goto(`${BASE}/#/reservations`, { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector(".ad-bk-session", { timeout: 15000 });
    let text = await viewText();
    check(`${lang} : Réservations traduites, sans reste de français`,
          want.booking.every((t) => text.includes(t)) && frenchLeftovers(text).length === 0,
          want.booking.filter((t) => !text.includes(t)).concat(frenchLeftovers(text)).join(" | "));

    await page.locator("[data-bk-slot-book]").first().click();
    await page.waitForSelector("#ad-bk-book");
    text = await page.innerText("#ad-bk-book");
    check(`${lang} : réserver pour un client`, text.includes(want.bookFor) && frenchLeftovers(text).length === 0, frenchLeftovers(text).join(" | "));
    await page.click("#ad-bk-book-cancel");

    await page.locator(".ad-bk-chip-private [data-bk-slot-link]").first().click();
    await page.waitForSelector("#ad-bk-link");
    text = await page.innerText("#ad-bk-link");
    check(`${lang} : créneau privé`, text.includes(want.privateSlot) && frenchLeftovers(text).length === 0, frenchLeftovers(text).join(" | "));
    await page.click("#ad-bk-link-close");

    await page.locator('[data-flow="prep"]').first().click();
    await page.waitForSelector(".ad-flow-panel");
    text = await page.innerText(".ad-flow-panel");
    check(`${lang} : liste récapitulative du suivi`, frenchLeftovers(text).length === 0, frenchLeftovers(text).join(" | "));
    await page.click("[data-flow-close]");

    await page.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("#ad-gift-settings", { timeout: 15000 });
    await page.click("#ad-gift-manual-toggle");
    await page.waitForSelector("#ad-gift-manual");
    text = await viewText();
    check(`${lang} : Bons cadeaux traduits, sans reste de français`,
          want.gifts.every((t) => text.includes(t)) && frenchLeftovers(text).length === 0,
          want.gifts.filter((t) => !text.includes(t)).concat(frenchLeftovers(text)).join(" | "));

    // Message d'erreur du serveur (montant sous le minimum) : traduit.
    await page.fill('#ad-gift-manual [name="amount"]', "0,5");
    await page.fill('#ad-gift-manual [name="fromName"]', "A");
    await page.fill('#ad-gift-manual [name="toName"]', "B");
    await page.click('#ad-gift-manual [type="submit"]');
    const error = (await toastText()).trim();
    check(`${lang} : erreur du serveur traduite`, want.error.test(error), error);
  }
  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications réussies`);
process.exit(failed.length ? 1 : 0);
