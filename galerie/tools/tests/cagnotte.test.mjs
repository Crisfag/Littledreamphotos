// Cagnottes de séance dans de vrais navigateurs : le photographe en ouvre
// une dans l'onglet Bons cadeaux (objectif au prix du forfait), la page
// publique montre la séance, la jauge et le formulaire « Participer » ; des
// participations payées (posées comme par le webhook, Stripe n'étant pas
// configuré en local) remplissent la jauge ; l'organisateur clôture avec son
// lien privé et le bon cadeau apparaît ; un client ouvre une cagnotte depuis
// le mini-site (FR, puis la page en néerlandais). Autonome.
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/cagnotte.test.mjs           (depuis tools/)

import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { execFileSync } from "node:child_process";
import { createTestAccount, localSql } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WEB_DIR = join(REPO_ROOT, "galerie", "web");
const PHOTO = join(REPO_ROOT, "images", "famille", "famille-01.jpeg");
const SITE_PORT = Number(process.env.SITE_PORT || 8000);
const SHOTS = process.env.CAGNOTTE_SHOTS || "";

const WORKER_DIR = join(REPO_ROOT, "galerie", "worker");
// Lecture dans la base locale (la réponse JSON suit un éventuel avis du proxy).
function querySql(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--json", "--command", sql], { cwd: WORKER_DIR, stdio: "pipe" }).toString();
  return JSON.parse(out.slice(out.indexOf("[")))[0].results;
}

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

const account = await createTestAccount(API, "cagnotte");
const client = new WorkerClient({ api: API, ...account });
const RUN = Date.now().toString(36);
const HANDLE = `cagnotte-${RUN}`;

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

async function paid(poolId, name, email, cents, message = "", hide = 0) {
  const id = `pgc_${name.replace(/\W/g, "").toLowerCase()}_${RUN}`;
  const ts = Math.floor(Date.now() / 1000);
  await localSql(API, `INSERT INTO gift_pool_contributions (id, pool_id, photographer_id, name, email, message, amount_cents, fee_cents, hide_amount, status, paid_at, created_at)
    VALUES ('${id}', '${poolId}', (SELECT photographer_id FROM gift_pools WHERE id = '${poolId}'), '${name}', '${email}', '${message}', ${cents}, 0, ${hide}, 'paid', ${ts}, ${ts})`);
}

try {
  const admin = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  admin.on("pageerror", (err) => exceptions.push("admin: " + err));
  admin.on("dialog", (d) => d.accept());
  await admin.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await admin.goto(BASE, { waitUntil: "domcontentloaded" });
  await admin.fill('#ad-login-form [name="email"]', account.email);
  await admin.fill('#ad-login-form [name="password"]', account.password);
  await admin.click("#ad-login-submit");
  await admin.waitForSelector("#ad-new-gallery", { timeout: 10000 });

  // Mini-site publié, une formule à deux forfaits, bons cadeaux ouverts, Stripe prêt.
  await admin.click("#ad-tab-portfolio");
  await admin.waitForSelector("#ad-pf-form", { timeout: 10000 });
  await admin.setInputFiles("#ad-pf-files", [PHOTO]);
  await admin.waitForFunction(() => document.querySelectorAll(".ad-pf-photo").length === 1, null, { timeout: 60000 });
  await admin.fill('#ad-pf-form [name="handle"]', HANDLE);
  await admin.check('#ad-pf-form [name="published"]');
  await admin.click("#ad-pf-save");
  await admin.waitForSelector("#ad-pf-link", { timeout: 10000 });
  await client.request("POST", "/api/admin/booking/offers", {
    title: "Séance naissance", durationMin: 90, depositCents: 0, location: "Au studio", description: "Les premiers jours.",
    tiers: [{ label: "", photos: 10, priceCents: 25000 }, { label: "", photos: 20, priceCents: 32000 }],
  });
  await client.request("POST", "/api/admin/giftcards/settings", { enabled: true, min: "40", validityMonths: 12 });
  await localSql(API, `UPDATE photographers SET stripe_account_id = 'acct_test_${RUN}', stripe_charges_enabled = 1 WHERE email = '${account.email}'`);

  /* ---------- Onglet Bons cadeaux : ouvrir une cagnotte ---------- */

  await admin.click("#ad-tab-giftcards");
  await admin.waitForSelector("#ad-pools", { timeout: 10000 });
  check("l'onglet Bons cadeaux a sa section Cagnottes", (await admin.textContent("#ad-pools")).includes("Aucune cagnotte"));
  await admin.click("#ad-pool-toggle");
  await admin.fill('#ad-pool-form [name="forName"]', "Léa et bébé");
  await admin.fill('#ad-pool-form [name="organizerName"]', "Mamie Jeanne");
  await admin.fill('#ad-pool-form [name="organizerEmail"]', `mamie-${RUN}@test.invalid`);
  const offerValue = await admin.$eval('#ad-pool-form [name="offerId"] option:nth-child(2)', (o) => o.value);
  await admin.selectOption('#ad-pool-form [name="offerId"]', offerValue);
  await admin.selectOption('#ad-pool-form [name="tier"]', "1");
  check("l'objectif se remplit au prix du forfait choisi", (await admin.inputValue('#ad-pool-form [name="goal"]')) === "320");
  await admin.fill('#ad-pool-form [name="message"]', "Bébé arrive au printemps : merci pour lui !");
  await admin.click('#ad-pool-form [type="submit"]');
  await admin.waitForSelector(".ad-pool", { timeout: 10000 });
  check("la cagnotte apparaît avec son objectif", (await admin.textContent(".ad-pool")).includes("Séance naissance pour Léa et bébé") && (await admin.textContent(".ad-pool")).includes("320"));
  const overview = await client.request("GET", "/api/admin/giftcards");
  const pool = overview.pools[0];
  const row = querySql(`SELECT token, manage_token FROM gift_pools WHERE id = '${pool.id}'`)[0] || {};
  check("son lien public est celui de la page cagnotte", pool.pageUrl.endsWith(`/cagnotte?t=${row.token}`) || pool.pageUrl.includes("/cagnotte?t="), pool.pageUrl);

  /* ---------- Page publique ---------- */

  const visitor = await browser.newPage({ viewport: { width: 1200, height: 950 } });
  visitor.on("pageerror", (err) => exceptions.push("page: " + err));
  visitor.on("dialog", (d) => d.accept());
  await visitor.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const token = pool.pageUrl.split("t=")[1];
  const PAGE = `http://localhost:${SITE_PORT}/cagnotte?t=${token}`;
  await visitor.goto(PAGE, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".pl-card", { timeout: 10000 });
  check("page : la séance, le mot de l'organisateur, la jauge à 0 €",
        (await visitor.textContent("h1")) === "Séance naissance pour Léa et bébé" && (await visitor.textContent(".pl-message")).includes("printemps") &&
        (await visitor.textContent(".pl-raised")).replace(/\s/g, " ").startsWith("0") && (await visitor.textContent(".pl-goal")).includes("320"));
  await visitor.click(".pl-chip >> nth=1");
  check("un montant proposé se choisit d'un clic", (await visitor.inputValue('[name="amount"]')) === "30");
  await visitor.fill('[name="amount"]', "5");
  await visitor.fill('[name="name"]', "Tom");
  await visitor.fill('[name="email"]', `tom-${RUN}@test.invalid`);
  await visitor.click(".pl-form .pl-btn");
  check("sous 10 € : refusé avant le paiement", /au moins 10/.test(await visitor.textContent(".pl-error")));
  await visitor.fill('[name="amount"]', "40");
  await visitor.click(".pl-form .pl-btn");
  await visitor.waitForFunction(() => /paiement/i.test(document.querySelector(".pl-error").textContent) && !document.querySelector(".pl-error").hidden, null, { timeout: 10000 });
  check("sans Stripe en local : message clair, aucune participation fantôme",
        querySql(`SELECT COUNT(*) AS n FROM gift_pool_contributions WHERE pool_id = '${pool.id}'`)[0].n === 0);

  await paid(pool.id, "Tom", `tom-${RUN}@test.invalid`, 4000, "Plein de bonheur !");
  await paid(pool.id, "Oncle Marc", `marc-${RUN}@test.invalid`, 25000, "", 1);
  await visitor.reload({ waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".pl-word", { timeout: 10000 });
  const bar = await visitor.getAttribute(".pl-bar i", "style");
  check("participations : jauge à 290 € (91 %), mots des proches, montant masqué respecté",
        (await visitor.textContent(".pl-raised")).includes("290") && /width: 91%/.test(bar) && (await visitor.locator(".pl-word").count()) === 2 &&
        (await visitor.textContent(".pl-wall")).includes("Plein de bonheur") && !(await visitor.textContent(".pl-wall")).includes("250"), bar);
  if (SHOTS) await visitor.screenshot({ path: `${SHOTS}/cagnotte-page.png`, fullPage: true });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.on("pageerror", (err) => exceptions.push("téléphone: " + err));
  await phone.goto(PAGE, { waitUntil: "domcontentloaded" });
  await phone.waitForSelector(".pl-card", { timeout: 10000 });
  check("sur téléphone, la page tient dans la largeur", await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  if (SHOTS) await phone.screenshot({ path: `${SHOTS}/cagnotte-telephone.png`, fullPage: true });

  /* ---------- Organisateur : lien privé, clôture ---------- */

  await visitor.goto(`${PAGE}&k=${row.manage_token}`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".pl-share-row input", { timeout: 10000 });
  check("lien privé : le lien à partager et « Clôturer »", (await visitor.inputValue(".pl-share-row input")).endsWith(`/cagnotte?t=${token}`));
  await visitor.click("text=Clôturer et créer le bon cadeau");
  await visitor.waitForSelector(".pl-done", { timeout: 10000 });
  check("clôturée : le bon cadeau est créé, la participation fermée",
        /bon cadeau [A-Z0-9]{4}-[A-Z0-9]{4}/.test(await visitor.textContent(".pl-side")) && !(await visitor.locator(".pl-form").count()));
  await admin.click("#ad-tab-giftcards");
  await admin.waitForSelector("#ad-pools", { timeout: 10000 });
  await admin.waitForFunction(() => /Cagnotte/.test(document.querySelector("#ad-gift-list")?.textContent || ""), null, { timeout: 10000 });
  check("le bon « Cagnotte » de 290 € est dans la liste des bons à utiliser",
        /Cagnotte/.test(await admin.textContent("#ad-gift-list")) && /290/.test(await admin.textContent("#ad-gift-list")));
  if (SHOTS) await admin.locator("#ad-pools").screenshot({ path: `${SHOTS}/cagnotte-admin.png` });

  /* ---------- Un client ouvre une cagnotte depuis le mini-site ---------- */

  const mini = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  mini.on("pageerror", (err) => exceptions.push("mini-site: " + err));
  await mini.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await mini.goto(`http://localhost:${SITE_PORT}/portfolio.html?s=${HANDLE}`, { waitUntil: "domcontentloaded" });
  await mini.waitForSelector("#pf-pool:not([hidden])", { timeout: 15000 });
  check("mini-site : « Faites-vous offrir votre séance à plusieurs » sous les bons cadeaux", (await mini.textContent("#pf-pool h3")).includes("à plusieurs"));
  await mini.click("#pf-pool-start");
  check("la date de fin est proposée, l'objectif suit la séance", Boolean(await mini.inputValue('#pf-pool-form [name="deadline"]')) && (await mini.inputValue('#pf-pool-form [name="goal"]')) === "250");
  await mini.fill('#pf-pool-form [name="forName"]', "Papa");
  await mini.fill('#pf-pool-form [name="organizerName"]', "Les enfants");
  await mini.click("#pf-pool-submit");
  check("e-mail de l'organisateur demandé", /e-mail/.test(await mini.textContent("#pf-pool-error")));
  await mini.fill('#pf-pool-form [name="organizerEmail"]', `enfants-${RUN}@test.invalid`);
  await mini.check('#pf-pool-form [name="surprise"]');
  await mini.click("#pf-pool-submit");
  await mini.waitForSelector("#pf-pool-result:not([hidden])", { timeout: 10000 });
  const link = await mini.inputValue("#pf-pool-link");
  check("cagnotte ouverte : lien à partager affiché", /\/cagnotte\?t=/.test(link), link);
  if (SHOTS) await mini.locator("#pf-pool").screenshot({ path: `${SHOTS}/cagnotte-mini-site.png` });
  const opened = (await client.request("GET", "/api/admin/giftcards")).pools.find((p) => p.forName === "Papa");
  check("le photographe la voit, marquée « ouverte par un client » et surprise", Boolean(opened) && opened.source === "client" && opened.surprise);

  // La page en néerlandais (langue du lien).
  await visitor.goto(`http://localhost:${SITE_PORT}/cagnotte?t=${link.split("t=")[1]}&lang=nl`, { waitUntil: "domcontentloaded" });
  await visitor.waitForSelector(".pl-card", { timeout: 10000 });
  check("page en néerlandais", (await visitor.textContent("#pl-give-title")) === "Bijdragen" && (await visitor.textContent("h1")).includes("voor Papa"));

  check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));
} finally {
  await browser.close();
  site.close();
  await client.request("POST", "/api/admin/account/delete", { confirm: "SUPPRIMER", password: account.password }).catch(() => {});
}

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length} vérifications, ${failed.length ? failed.length + " en échec" : "toutes passent"}.`);
process.exit(failed.length ? 1 : 0);
