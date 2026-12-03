// Bons cadeaux et réservations, de bout en bout dans de vrais navigateurs :
// la personne qui a reçu le bon l'ouvre (QR code) ; le photographe le voit
// (« Ouvert le … » dans Bons cadeaux, tâche du Planning) ; elle réserve sa
// date en ligne depuis la page du bon (séance et forfait du bon, sans
// acompte, nom prérempli) ; le photographe note la date convenue pour un
// autre bon (« Réserver une date ») ; textes en anglais et en néerlandais,
// et sur téléphone.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/giftbooking.test.mjs

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = join(REPO_ROOT, "galerie", "web");
const WORKER_DIR = join(REPO_ROOT, "galerie", "worker");
const PHOTO = join(REPO_ROOT, "images", "famille", "famille-01.jpeg");
const SITE_PORT = Number(process.env.SITE_PORT || 8000); // seule origine locale autorisée par le Worker
const SHOTS = process.env.SCREENSHOT_DIR || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "bons-reservation");
const client = new WorkerClient({ api: API, ...account });
const RUN = Date.now().toString(36);
const HANDLE = `bonresa-${RUN}`;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const pretty = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

async function sqlRows(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", sql], { cwd: WORKER_DIR, stdio: "pipe" }).toString();
  for (let i = 0; i < 20; i++) {
    try { if ((await fetch(`${API}/health`, { headers: { connection: "close" } })).ok) break; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return JSON.parse(out.slice(out.indexOf("[")))[0].results; // wrangler peut écrire une ligne avant le JSON
}

/* ---------- Site principal local (mini-site et page du bon) ---------- */

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };
const site = createServer(async (req, res) => {
  let pathname = req.url.split("?")[0];
  if (pathname === "/") pathname = "/index.html";
  if (!pathname.includes(".")) pathname += ".html";
  try {
    let body = await readFile(join(WEB_DIR, pathname));
    const ext = pathname.split(".").pop();
    if (ext === "html") body = body.toString().replace(/api: "[^"]*"/, `api: "${API}"`);
    res.writeHead(200, { "content-type": TYPES[ext] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => {
  site.once("error", reject);
  site.listen(SITE_PORT, "localhost", resolve);
});

const browser = await chromium.launch({
  ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}),
  args: ["--disable-features=LocalNetworkAccessChecks"],
});
const exceptions = [];
const admin = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
admin.on("pageerror", (err) => exceptions.push("admin: " + String(err)));
await admin.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

// Langue de l'espace : Paramètres.
async function setLanguage(lang) {
  await admin.click("#ad-tab-settings");
  await admin.waitForSelector("#ad-ui-language", { timeout: 10000 });
  await admin.selectOption("#ad-ui-language", lang);
  await admin.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10000 });
  await admin.waitForTimeout(400);
}

// Jour à Bruxelles, dans N jours (AAAA-MM-JJ).
const dayIn = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Brussels" });

try {
  await admin.goto(BASE, { waitUntil: "domcontentloaded" });
  await admin.fill('#ad-login-form [name="email"]', account.email);
  await admin.fill('#ad-login-form [name="password"]', account.password);
  await admin.click("#ad-login-submit");
  await admin.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  // Mini-site publié, une formule à deux forfaits, deux créneaux.
  await admin.click("#ad-tab-portfolio");
  await admin.waitForSelector("#ad-pf-form", { timeout: 10000 });
  await admin.setInputFiles("#ad-pf-files", [PHOTO]);
  await admin.waitForFunction(() => document.querySelectorAll(".ad-pf-photo").length === 1, null, { timeout: 60000 });
  await admin.fill('#ad-pf-form [name="handle"]', HANDLE);
  await admin.check('#ad-pf-form [name="published"]');
  await admin.click("#ad-pf-save");
  for (let i = 0; i < 20 && !(await client.request("GET", "/api/admin/portfolio")).published; i++) await admin.waitForTimeout(300);
  const offers = await client.request("POST", "/api/admin/booking/offers", {
    title: "Séance naissance", durationMin: 90, depositCents: 0, location: "À domicile",
    tiers: [{ label: "", photos: 10, priceCents: 15000 }, { label: "", photos: 20, priceCents: 22000 }],
  });
  const offerId = (offers.offers || []).find((o) => o.title === "Séance naissance").id;
  await client.request("POST", "/api/admin/booking/offers", { title: "Séance famille", durationMin: 60, priceCents: 18000, depositCents: 0 });
  await client.request("POST", "/api/admin/booking/slots", { offerId, date: dayIn(6), times: ["10:00", "14:00"] });

  // Deux bons payés : une séance (forfait 20 photos) et un montant libre.
  const ph = (await sqlRows(`SELECT id FROM photographers WHERE email = '${account.email}'`))[0].id;
  const CODE = newCode();
  const CODE2 = newCode();
  const now = Math.floor(Date.now() / 1000);
  await localSql(API, `INSERT INTO gift_cards (id, photographer_id, code, status, source, amount_cents, offer_id, offer_title, duration_min, tier_photos,
      from_name, to_name, buyer_email, recipient_email, valid_until, paid_at, created_at) VALUES
    ('gcb_${RUN}', '${ph}', '${CODE}', 'paid', 'online', 22000, '${offerId}', 'Séance naissance', 90, 20, 'Mamie Jeanne', 'Léa', 'mamie-${RUN}@exemple.be', 'lea-${RUN}@exemple.be', ${now + 300 * 86400}, ${now}, ${now}),
    ('gcm_${RUN}', '${ph}', '${CODE2}', 'paid', 'manual', 12000, '', '', NULL, NULL, 'Le studio', 'Gagnante du concours', '', '', ${now + 300 * 86400}, ${now}, ${now - 60})`);

  /* ---------- La personne gâtée ouvre son bon ---------- */

  const voucher = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  voucher.on("pageerror", (err) => exceptions.push("bon: " + String(err)));
  await voucher.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await voucher.goto(`http://localhost:${SITE_PORT}/bon-cadeau?c=${CODE}`, { waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-card:not([hidden])", { timeout: 15000 });
  const bookHref = await voucher.getAttribute("#gc-book", "href");
  check("page du bon : « Réserver ma séance » ouvre la réservation avec le bon",
        await voucher.isVisible("#gc-book") && bookHref.includes(`cadeau=${CODE}`) && bookHref.endsWith("#reserver"), bookHref);
  check("…et l'explique", /en ligne : votre bon est pris en compte automatiquement/.test(await voucher.textContent("#gc-use-lede")));
  let card = (await sqlRows(`SELECT open_count, first_opened_at FROM gift_cards WHERE code = '${CODE}'`))[0];
  check("ouverture comptée", card.open_count === 1 && card.first_opened_at > 0, JSON.stringify(card));

  /* ---------- Le photographe le voit ---------- */

  await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector(".ad-gift-table", { timeout: 10000 });
  const rowA = admin.locator(".ad-gift-table tbody tr", { hasText: pretty(CODE) });
  check("Bons cadeaux : « Ouvert le … » sur la ligne du bon", /Ouvert le/.test(await rowA.innerText()));
  check("…lien « Page » en aperçu (ne compte pas comme une ouverture)", (await rowA.locator('a[target="_blank"]').getAttribute("href")).includes("apercu=1"));
  await admin.click("#ad-tab-planning");
  await admin.waitForSelector(".ad-pl-task", { timeout: 10000 });
  const giftTask = admin.locator(".ad-pl-task", { hasText: "Bon cadeau ouvert" });
  check("Planning : « Bon cadeau ouvert : séance à réserver », code, pour Léa, de la part de Mamie Jeanne",
        (await giftTask.count()) === 1 && /Léa/.test(await giftTask.innerText()) && /Mamie Jeanne/.test(await giftTask.innerText()) && (await giftTask.innerText()).includes(pretty(CODE)));
  await giftTask.locator("[data-pl-gift]").click();
  await admin.waitForSelector("#ad-gift-book", { timeout: 10000 });
  check("« Réserver une date » depuis le Planning : formulaire du bon ouvert dans Bons cadeaux",
        (await admin.evaluate(() => location.hash)) === "#/bons-cadeaux" && (await admin.inputValue('#ad-gift-book [name="name"]')) === "Léa" &&
        (await admin.inputValue('#ad-gift-book [name="email"]')) === `lea-${RUN}@exemple.be` && (await admin.locator('#ad-gift-book [name="offerId"]').count()) === 0);
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "bonresa-01-formulaire.png"), fullPage: true });
  await admin.click("[data-gift-book-close]");
  check("« Fermer » referme le formulaire", (await admin.locator("#ad-gift-book").count()) === 0);

  /* ---------- Réservation en ligne avec le bon ---------- */

  await voucher.click("#gc-book");
  await voucher.waitForSelector("#pf-bk-private:not([hidden])", { timeout: 15000 });
  check("mini-site : note « Bon cadeau … » avec la séance du bon", /Bon cadeau .*Séance naissance/.test(await voucher.textContent("#pf-bk-private")), await voucher.textContent("#pf-bk-private"));
  check("seule la séance du bon est proposée", (await voucher.locator(".pf-bk-offer").count()) === 1);
  check("la section « Offrir une séance » n'affiche pas de retour d'achat", !/Paiement/.test(await voucher.textContent("#offrir")));
  await voucher.locator(".pf-bk-time").first().click();
  await voucher.waitForSelector("#pf-bk-form:not([hidden])");
  const tiers = voucher.locator("#pf-bk-tiers .pf-bk-tier");
  check("forfait du bon choisi d'office (20 photos, sans prix), l'autre grisé",
        (await tiers.nth(1).getAttribute("aria-pressed")) === "true" && await tiers.nth(0).isDisabled() && /20 photos/.test(await voucher.textContent("#pf-bk-summary")) && !/220/.test(await voucher.textContent("#pf-bk-summary")));
  check("nom et e-mail préremplis, bouton « Réserver avec mon bon cadeau »",
        (await voucher.inputValue('#pf-bk-form [name="name"]')) === "Léa" && (await voucher.inputValue('#pf-bk-form [name="email"]')) === `lea-${RUN}@exemple.be` &&
        (await voucher.textContent("#pf-bk-submit")) === "Réserver avec mon bon cadeau");
  if (SHOTS) await voucher.screenshot({ path: join(SHOTS, "bonresa-02-mini-site.png"), fullPage: true });
  await voucher.fill('#pf-bk-form [name="name"]', "Léa Martin");
  await voucher.click("#pf-bk-submit");
  await voucher.waitForSelector("#pf-bk-result:not([hidden])", { timeout: 15000 });
  const result = await voucher.textContent("#pf-bk-result");
  check("séance réservée : « Bon cadeau … utilisé pour cette séance », sans prix", /Votre séance est réservée/.test(result) && result.includes(`Bon cadeau ${pretty(CODE)} utilisé`) && !/220/.test(result), result);
  card = (await sqlRows(`SELECT g.booking_id, b.deposit_cents, b.photos, b.status FROM gift_cards g JOIN bookings b ON b.id = g.booking_id WHERE g.code = '${CODE}'`))[0];
  check("…reliée au bon, confirmée, 20 photos, sans acompte", card && card.status === "confirmed" && card.photos === 20 && card.deposit_cents === 0, JSON.stringify(card));
  await voucher.goto(`http://localhost:${SITE_PORT}/bon-cadeau?c=${CODE}`, { waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-card:not([hidden])", { timeout: 15000 });
  check("page du bon : « Votre séance … est réservée le … », plus de bouton", /est réservée le/.test(await voucher.textContent("#gc-use-lede")) && await voucher.isHidden("#gc-book"));

  /* ---------- Le photographe note la date d'un autre bon ---------- */

  await admin.reload({ waitUntil: "domcontentloaded" });
  await admin.waitForSelector(".ad-gift-table", { timeout: 10000 });
  check("Bons cadeaux : le bon réservé affiche « Séance le … » et plus « Réserver une date »",
        /Séance le/.test(await rowA.innerText()) && (await rowA.locator("[data-gift-book]").count()) === 0);
  const rowB = admin.locator(".ad-gift-table tbody tr", { hasText: pretty(CODE2) });
  await rowB.locator("[data-gift-book]").click();
  await admin.waitForSelector("#ad-gift-book");
  await admin.selectOption('#ad-gift-book [name="offerId"]', { label: "Séance famille" });
  await admin.fill('#ad-gift-book [name="date"]', dayIn(9));
  await admin.fill('#ad-gift-book [name="time"]', "16:00");
  await admin.fill('#ad-gift-book [name="email"]', `gagnante-${RUN}@exemple.be`);
  await admin.click('#ad-gift-book [type="submit"]');
  await admin.waitForFunction(() => !document.getElementById("ad-gift-book"), null, { timeout: 10000 });
  await admin.waitForTimeout(300);
  const rowBText = await admin.locator(".ad-gift-table tbody tr", { hasText: pretty(CODE2) }).textContent();
  check("« Réserver la séance » : la ligne affiche « Séance le … à 16 h 00 » (heure de Bruxelles)", /Séance le .* à 16 h 00/.test(rowBText), rowBText);
  const booked = (await client.request("GET", "/api/admin/booking")).bookings || [];
  check("la séance est dans les réservations (Séance famille, Gagnante du concours)",
        booked.some((b) => b.offerTitle === "Séance famille" && b.clientName === "Gagnante du concours" && b.status === "confirmed" && b.gift === true));
  const record = await sqlRows(`SELECT COUNT(*) AS n FROM clients WHERE photographer_id = '${ph}' AND email IN ('gagnante-${RUN}@exemple.be', 'lea-${RUN}@exemple.be')`);
  check("fiches clients créées (réservation en ligne et date notée)", record[0].n === 2);

  /* ---------- Anglais, néerlandais, téléphone ---------- */

  const CODE3 = newCode();
  await localSql(API, `INSERT INTO gift_cards (id, photographer_id, code, status, source, amount_cents, offer_id, offer_title, tier_photos, from_name, to_name,
      recipient_email, valid_until, paid_at, created_at, first_opened_at, open_count) VALUES
    ('gco_${RUN}', '${ph}', '${CODE3}', 'paid', 'online', 15000, '${offerId}', 'Séance naissance', 10, 'Paul', 'Zoé', 'zoe-${RUN}@exemple.be', ${now + 300 * 86400}, ${now}, ${now - 120}, ${now}, 1)`);
  for (const [lang, opened, book, session, title] of [
    ["en", "Opened on", "Book a date", "Session on", "Gift card opened: session to book"],
    ["nl", "Geopend op", "Datum boeken", "Shoot op", "Cadeaubon geopend: shoot te boeken"],
  ]) {
    await setLanguage(lang);
    await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
    await admin.waitForSelector(".ad-gift-table", { timeout: 10000 });
    const rowC = admin.locator(".ad-gift-table tbody tr", { hasText: pretty(CODE3) });
    await rowC.locator("[data-gift-book]").click();
    await admin.waitForSelector("#ad-gift-book");
    const form = await admin.innerText("#ad-gift-book");
    check(`${lang.toUpperCase()} : « ${opened} », « ${book} », « ${session} » et formulaire traduit`,
          (await rowC.innerText()).includes(opened) && (await rowC.innerText()).includes(book) && (await rowA.innerText()).includes(session) &&
          !/Réserver|Indiquez|Envoyer la confirmation|Nom du client/.test(form), form.slice(0, 160));
    if (SHOTS) await admin.screenshot({ path: join(SHOTS, `bonresa-03-${lang}.png`), fullPage: true });
    await admin.click("#ad-tab-planning");
    await admin.waitForSelector(".ad-pl-task", { timeout: 10000 });
    check(`${lang.toUpperCase()} : tâche du Planning « ${title} »`, (await admin.locator(".ad-pl-task", { hasText: title }).count()) === 1);
  }
  await setLanguage("fr");

  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector(".ad-gift-table", { timeout: 10000 });
  await admin.locator(".ad-gift-table tbody tr", { hasText: pretty(CODE3) }).locator("[data-gift-book]").click();
  await admin.waitForSelector("#ad-gift-book");
  await admin.waitForTimeout(300);
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "bonresa-04-telephone.png"), fullPage: true });
  check("téléphone : formulaire « Réserver une date » sans défilement horizontal", await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
} finally {
  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
  await browser.close();
  site.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
