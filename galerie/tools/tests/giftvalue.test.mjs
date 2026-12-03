// Bons cadeaux, valeur affichée ou non, dans de vrais navigateurs : réglage
// dans l'onglet Bons cadeaux, case de l'acheteur sur le mini-site, case
// d'un bon émis à la main, page du bon sans valeur, changement sur un bon
// déjà émis ; en anglais et néerlandais.
//
//   npm run dev:local                                         (depuis worker/)
//   GALERIE_API=http://127.0.0.1:8788 GALERIE_FORENSIC_KEY=… \
//     node admin-server.mjs                                  (depuis tools/)
//   node tests/giftvalue.test.mjs

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = join(REPO_ROOT, "galerie", "web");
const PHOTO = join(REPO_ROOT, "images", "famille", "famille-01.jpeg");
const SITE_PORT = Number(process.env.SITE_PORT || 8000);
const SHOTS = process.env.SCREENSHOT_DIR || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "valeur-bons");
const client = new WorkerClient({ api: API, ...account });
const HANDLE = `valeur-${Date.now().toString(36)}`;

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };
const site = createServer(async (req, res) => {
  let pathname = req.url.split("?")[0];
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
await new Promise((resolve, reject) => { site.once("error", reject); site.listen(SITE_PORT, "localhost", resolve); });

const browser = await chromium.launch({ ...(EXECUTABLE ? { executablePath: EXECUTABLE } : {}), args: ["--disable-features=LocalNetworkAccessChecks"] });
const exceptions = [];
const admin = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
admin.on("pageerror", (err) => exceptions.push("admin: " + String(err)));
await admin.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

async function setLanguage(lang) {
  await admin.click("#ad-tab-settings");
  await admin.waitForSelector("#ad-ui-language", { timeout: 10000 });
  await admin.selectOption("#ad-ui-language", lang);
  await admin.waitForFunction((l) => document.documentElement.lang === l, lang, { timeout: 10000 });
  await admin.waitForTimeout(400);
}

try {
  await admin.goto(BASE, { waitUntil: "domcontentloaded" });
  await admin.fill('#ad-login-form [name="email"]', account.email);
  await admin.fill('#ad-login-form [name="password"]', account.password);
  await admin.click("#ad-login-submit");
  await admin.waitForSelector("#ad-new-gallery", { timeout: 10000 });
  await admin.click("#ad-tab-portfolio");
  await admin.waitForSelector("#ad-pf-form", { timeout: 10000 });
  await admin.setInputFiles("#ad-pf-files", [PHOTO]);
  await admin.waitForFunction(() => document.querySelectorAll(".ad-pf-photo").length === 1, null, { timeout: 60000 });
  await admin.fill('#ad-pf-form [name="handle"]', HANDLE);
  await admin.check('#ad-pf-form [name="published"]');
  await admin.click("#ad-pf-save");
  for (let i = 0; i < 20 && !(await client.request("GET", "/api/admin/portfolio")).published; i++) await admin.waitForTimeout(300);
  await localSql(API, `UPDATE photographers SET stripe_account_id = 'acct_valeur', stripe_charges_enabled = 1 WHERE email = '${account.email}'`);

  /* ---------- Réglage ---------- */

  await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
  await admin.waitForSelector("#ad-gift-settings", { timeout: 10000 });
  check("réglage « Valeur du bon », sur « Afficher » par défaut", (await admin.inputValue('#ad-gift-settings [name="valueDisplay"]')) === "show");
  await admin.check('#ad-gift-settings [name="enabled"]');
  await admin.selectOption('#ad-gift-settings [name="valueDisplay"]', "buyer");
  await admin.click('#ad-gift-settings [type="submit"]');
  await admin.waitForFunction(() => /Réglages enregistrés/.test(document.querySelector(".ad-toast")?.textContent || ""), null, { timeout: 10000 });
  check("« Au choix de l'acheteur » enregistré", (await client.request("GET", "/api/admin/giftcards")).settings.valueDisplay === "buyer");
  if (SHOTS) await admin.screenshot({ path: join(SHOTS, "valeur-01-reglage.png") });

  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.on("pageerror", (err) => exceptions.push("mini-site: " + String(err)));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#offrir:not([hidden])", { timeout: 15000 });
  check("mini-site : case « Ne pas indiquer le montant sur le bon »", await page.isVisible("#pf-gift-hide-value") && /Ne pas indiquer le montant/.test(await page.textContent("#pf-gift-hide-value")));
  // L'achat part chez Stripe (absent en local) : on regarde ce que la page envoie.
  let sent = null;
  await page.route(/\/api\/giftcard\/.*\/buy$/, (route) => { sent = JSON.parse(route.request().postData()); route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Stripe absent"}' }); });
  await page.fill('#pf-gift-form [name="amount"]', "80");
  await page.fill('#pf-gift-form [name="fromName"]', "Mamie");
  await page.fill('#pf-gift-form [name="toName"]', "Léa");
  await page.fill('#pf-gift-form [name="email"]', "mamie@exemple.be");
  await page.check('#pf-gift-form [name="hideValue"]');
  await page.click("#pf-gift-submit");
  await page.waitForFunction(() => !document.getElementById("pf-gift-error").hidden, null, { timeout: 10000 });
  check("…cochée, elle part avec l'achat", sent && sent.hideValue === true);

  /* ---------- Bon émis à la main ---------- */

  await admin.click("#ad-gift-manual-toggle");
  await admin.waitForSelector('#ad-gift-manual [name="showValue"]');
  check("bon à la main : « Afficher la valeur sur le bon » cochée", await admin.isChecked('#ad-gift-manual [name="showValue"]'));
  await admin.fill('#ad-gift-manual [name="amount"]', "150");
  await admin.fill('#ad-gift-manual [name="fromName"]', "Papy");
  await admin.fill('#ad-gift-manual [name="toName"]', "Léon");
  await admin.uncheck('#ad-gift-manual [name="showValue"]');
  await admin.click('#ad-gift-manual [type="submit"]');
  await admin.waitForSelector(".ad-gift-table tbody tr", { timeout: 10000 });
  const card = (await client.request("GET", "/api/admin/giftcards")).cards[0];
  const row = admin.locator(".ad-gift-table tbody tr", { hasText: card.code });
  check("valeur masquée, rappelée au photographe dans la liste", card.hideValue === true && /masquée sur le bon/.test(await row.innerText()) && /150,00/.test((await row.innerText()).replace(/\s/g, " ")));

  const voucher = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
  voucher.on("pageerror", (err) => exceptions.push("bon: " + String(err)));
  await voucher.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const code = card.code.replace("-", "");
  await voucher.goto(`http://localhost:${SITE_PORT}/bon-cadeau?c=${code}&apercu=1`, { waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-card:not([hidden])", { timeout: 15000 });
  const facts = await voucher.textContent("#gc-facts");
  check("page du bon : pas de valeur", !/Valeur/.test(facts) && !/150/.test(await voucher.textContent("#gc-card")) && /Valable/.test(facts), facts);
  if (SHOTS) await voucher.screenshot({ path: join(SHOTS, "valeur-02-page.png"), fullPage: true });

  // Changer d'avis : afficher la valeur sur ce bon.
  await row.locator("[data-gift-design]").click();
  await admin.waitForSelector('#ad-gift-design [name="showValue"]');
  check("« Mise en page » : case décochée pour ce bon (sans modèle enregistré)", !(await admin.isChecked('#ad-gift-design [name="showValue"]')) && (await admin.locator('#ad-gift-design [name="designId"]').count()) === 0);
  await admin.check('#ad-gift-design [name="showValue"]');
  await admin.click('#ad-gift-design [type="submit"]');
  await admin.waitForFunction(() => !document.getElementById("ad-gift-design"), null, { timeout: 10000 });
  await voucher.reload({ waitUntil: "domcontentloaded" });
  await voucher.waitForSelector("#gc-card:not([hidden])", { timeout: 15000 });
  check("…cochée : la valeur revient sur la page du bon", /Valeur/.test(await voucher.textContent("#gc-facts")));

  /* ---------- Anglais, néerlandais ---------- */

  for (const [lang, label, option, check1] of [["en", "Card value", "Buyer's choice", "Show the value on the card"], ["nl", "Waarde van de bon", "Naar keuze van de koper", "De waarde op de bon tonen"]]) {
    await setLanguage(lang);
    await admin.goto(`${BASE}/#/bons-cadeaux`, { waitUntil: "domcontentloaded" });
    await admin.waitForSelector("#ad-gift-settings", { timeout: 10000 });
    if (!(await admin.locator("#ad-gift-manual").count())) await admin.click("#ad-gift-manual-toggle"); // resté ouvert d'une langue à l'autre
    await admin.waitForSelector('#ad-gift-manual [name="showValue"]');
    const text = await admin.innerText("#ad-view");
    check(`${lang.toUpperCase()} : réglage et case traduits`, text.includes(label) && text.includes(option) && text.includes(check1) && !/Afficher la valeur|Valeur du bon|masquée sur le bon/.test(text));
  }
  await setLanguage("fr");
} finally {
  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
  await browser.close();
  site.close();
}

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
