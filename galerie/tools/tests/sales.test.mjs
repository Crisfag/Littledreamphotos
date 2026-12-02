// Onglet « Ventes » du tableau de bord, dans un vrai navigateur, contre le
// vrai Worker local : indicateurs, graphique mensuel (survol), vue tableau
// et classements. Autonome : crée son compte, ses galeries et ses paiements,
// nettoie derrière lui.
//
//   npm run dev:local                      (depuis worker/)
//   node admin-server.mjs                  (depuis tools/, GALERIE_API=http://127.0.0.1:8788)
//   node tests/sales.test.mjs              (depuis tools/)

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WorkerClient } from "../lib/client.mjs";
import { createTestAccount } from "./lib/testAccount.mjs";

const BASE = process.env.ADMIN_BASE || "http://127.0.0.1:4000";
const API = process.env.GALERIE_API || "http://127.0.0.1:8788";
const EXECUTABLE = process.env.CHROMIUM_PATH || undefined;
const WORKER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "worker");
const SCREENSHOT = process.env.SALES_SCREENSHOT || "";

const checks = [];
function check(label, ok, detail) {
  checks.push({ label, ok });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail !== undefined ? "  — " + detail : ""}`);
}

async function d1(sql) {
  execFileSync("npx", ["wrangler", "d1", "execute", "galerie-protegee", "--local", "--command", sql], { cwd: WORKER_DIR, stdio: "pipe" });
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(`${API}/health`)).ok) return;
    } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/* ---------- Compte, galeries, ventes ---------- */

const account = await createTestAccount(API, "ventes");
const client = new WorkerClient({ api: API, ...account });
const stamp = Date.now().toString(36);
const slugA = `ventes-a-${stamp}`;
const slugB = `ventes-b-${stamp}`;
const slugC = `ventes-c-${stamp}`;
const galleryA = await client.createGallery({ slug: slugA, title: "Mariage Martin", clientName: "Martin", password: "mot-de-passe-ventes-a" });
const galleryB = await client.createGallery({ slug: slugB, title: "Séance Dupont", clientName: "Dupont", password: "mot-de-passe-ventes-b" });
await client.createGallery({ slug: slugC, title: "Sans vente", clientName: "Vide", password: "mot-de-passe-ventes-c" });
const me = await client.request("GET", "/api/auth/me");
const photographerId = me.photographer?.id || me.id;

const now = Math.floor(Date.now() / 1000);
const daysAgo = (n) => now - n * 86400;
const product = `prd_ventes_${stamp}`;
const payment = (id, gallery, kind, cents, paidAt) =>
  `INSERT INTO payments (id, gallery_id, stripe_checkout_session_id, extra_count, amount_cents, status, kind, created_at, paid_at) ` +
  `VALUES ('${id}_${stamp}', '${gallery}', 'cs_${id}_${stamp}', 0, ${cents}, 'paid', '${kind}', ${paidAt}, ${paidAt});`;
await d1(
  `INSERT INTO print_products (id, photographer_id, label, sku, price_cents, cost_cents, created_at) VALUES ('${product}', '${photographerId}', 'Toile 40 × 50 cm', 'GLOBAL-CAN-16x20', 8900, 2300, ${now});` +
  payment("pay1", galleryA.id, "supplement", 4500, daysAgo(70)) +
  payment("pay2", galleryA.id, "print", 18390, daysAgo(40)) +
  payment("pay3", galleryB.id, "supplement", 2500, daysAgo(5)) +
  payment("pay4", galleryB.id, "supplement", 1500, daysAgo(400)) +
  `INSERT INTO payments (id, gallery_id, stripe_checkout_session_id, extra_count, amount_cents, status, kind, created_at) VALUES ('pend_${stamp}', '${galleryB.id}', 'cs_pend_${stamp}', 0, 99900, 'pending', 'print', ${now});` +
  `INSERT INTO print_orders (id, gallery_id, photographer_id, payment_id, status, items, recipient, client_email, items_cents, shipping_cents, total_cents, created_at, paid_at, updated_at) ` +
  `VALUES ('ord_${stamp}', '${galleryA.id}', '${photographerId}', 'pay2_${stamp}', 'shipped', '[{"productId":"${product}","label":"Toile 40 × 50 cm","copies":2,"lineCents":17800}]', '{}', 'client@test.invalid', 17800, 590, 18390, ${daysAgo(40)}, ${daysAgo(40)}, ${daysAgo(40)});`
);

/* ---------- API ---------- */

const sales = await client.request("GET", "/api/admin/sales");
check("l'API renvoie douze mois", sales.months?.length === 12);
check("seuls les paiements réglés des douze derniers mois comptent",
      sales.totals.revenueCents === 4500 + 18390 + 2500 && sales.totals.orders === 3, `${sales.totals.revenueCents}`);
check("la marge estimée retire le coût du labo", sales.printMargin.marginCents === 17800 - 2 * 2300, `${sales.printMargin.marginCents}`);
check("conversion : 2 galeries sur 3 ont vendu", sales.conversion.withSales === 2 && sales.conversion.galleries === 3);
const other = new WorkerClient({ api: API, ...(await createTestAccount(API, "ventes-autre")) });
const otherSales = await other.request("GET", "/api/admin/sales");
check("un autre photographe ne voit aucune de ces ventes", otherSales.totals.revenueCents === 0 && otherSales.topGalleries.length === 0);

/* ---------- Navigateur ---------- */

const browser = await chromium.launch(EXECUTABLE ? { executablePath: EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
const exceptions = [];
page.on("pageerror", (err) => exceptions.push(String(err)));

await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#ad-login-form", { timeout: 10000 });
await page.fill('#ad-login-form [name="email"]', account.email);
await page.fill('#ad-login-form [name="password"]', account.password);
await page.click("#ad-login-submit");
await page.waitForSelector("#ad-new-gallery", { timeout: 10000 });

await page.click("#ad-tab-sales");
await page.waitForSelector(".ad-chart-svg", { timeout: 10000 });
check("l'onglet Ventes ouvre #/ventes", (await page.evaluate(() => location.hash)) === "#/ventes");
const statsText = await page.textContent(".ad-stats");
check("les indicateurs affichent le chiffre d'affaires, le panier moyen et la marge",
      statsText.includes("253,90") && statsText.includes("84,63") && statsText.includes("132,00") && statsText.includes("67 %"),
      statsText.replace(/\s+/g, " "));
check("douze colonnes, une légende pour les deux séries",
      (await page.locator(".ad-chart-col").count()) === 12 && (await page.locator(".ad-legend li").count()) === 2);
check("les colonnes ne dépassent pas 24 px de large",
      await page.evaluate(() => [...document.querySelectorAll(".ad-chart-col path, .ad-chart-col rect:not(.ad-chart-hit)")].every((n) => n.getBBox().width <= 24)));

const tallest = page.locator(".ad-chart-col").filter({ has: page.locator("path") }).first();
await tallest.hover();
await page.waitForSelector("#ad-sales-tip:not([hidden])", { timeout: 3000 });
const tipText = await page.textContent("#ad-sales-tip");
check("le survol d'un mois affiche le détail par série et le total", tipText.includes("Suppléments") && tipText.includes("Tirages") && tipText.includes("Total"), tipText);
if (SCREENSHOT) await page.screenshot({ path: SCREENSHOT, fullPage: true });

await page.click('[data-sales-mode="table"]');
const tableText = await page.textContent(".ad-sales-table");
check("la vue tableau donne les mêmes montants",
      (await page.locator(".ad-sales-table tbody tr").count()) === 12 && tableText.includes("183,90") && tableText.includes("45,00"));
await page.click('[data-sales-mode="chart"]');
check("retour au graphique", await page.isVisible(".ad-chart-svg"));

const ranks = await page.textContent(".ad-sales-ranks");
check("classements des formats et des galeries",
      ranks.includes("Toile 40 × 50 cm") && ranks.includes("2 ex.") && ranks.indexOf("Mariage Martin") < ranks.indexOf("Séance Dupont") && !ranks.includes("Sans vente"));
await page.click(`.ad-rank a[href="#/g/${slugB}"]`);
await page.waitForFunction((s) => location.hash === `#/g/${s}`, slugB, { timeout: 5000 });
check("une galerie du classement mène à sa fiche", true);

await page.setViewportSize({ width: 375, height: 800 });
await page.goto(`${BASE}/#/ventes`, { waitUntil: "domcontentloaded" });
// Simple changement d'ancre : l'écran se redessine, on attend qu'il soit stable.
await page.waitForTimeout(800);
await page.waitForSelector(".ad-chart-svg", { timeout: 10000 });
check("sur téléphone, le graphique tient dans la largeur",
      await page.evaluate(() => {
        const chart = document.querySelector(".ad-chart-svg");
        return Boolean(chart) && document.documentElement.scrollWidth <= window.innerWidth + 1 &&
          chart.getBoundingClientRect().right <= window.innerWidth;
      }));
if (SCREENSHOT) await page.screenshot({ path: SCREENSHOT.replace(/\.png$/, "-mobile.png"), fullPage: true });

/* ---------- Anglais et néerlandais ---------- */

const FRENCH = {
  en: /\b(votre|vos|les|des|avec|pour|une|sont|sur|Ventes|Tirages|Suppléments|paiements?|Mois|janv|févr|déc)\b|[àâéèêçùô«»]/,
  nl: /\b(votre|vos|les|des|avec|pour|une|sont|sur|Ventes|Tirages|Suppléments|paiements?|Mois|janv|févr|déc)\b|[àâçù«»]/,
};
const SALES_LABELS = {
  en: { title: "Sales", stats: ["Revenue", "Average order €84.63", "Estimated margin on prints", "2 of 3 galleries created in the period"], legend: "Extra photos", table: ["Month", "Extras", "Prints", "Payments"], ranks: ["Best-selling products", "2 copies"] },
  nl: { title: "Verkopen", stats: ["Omzet", "Gemiddelde bestelling € 84,63", "Geschatte marge op afdrukken", "2 van 3 galerijen aangemaakt in deze periode"], legend: "Extra foto's", table: ["Maand", "Extra's", "Afdrukken", "Betalingen"], ranks: ["Best verkochte formaten", "2 ex."] },
};
await page.setViewportSize({ width: 1200, height: 1000 });
for (const lang of ["en", "nl"]) {
  const t = SALES_LABELS[lang];
  await client.request("POST", "/api/admin/account/language", { language: lang });
  await page.goto(`${BASE}/#/ventes`, { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".ad-chart-svg", { timeout: 10000 });
  const flatText = async (sel) => (await page.innerText(sel)).replace(/[  ]/g, " ");
  const viewText = (await flatText("#ad-view")).replace(/Séance Dupont/g, "");
  const found = viewText.split("\n").filter((line) => FRENCH[lang].test(line)).slice(0, 6);
  const months = await page.$$eval(".ad-chart-col text.ad-chart-tick:not(.ad-chart-year)", (nodes) => nodes.map((n) => n.textContent));
  await page.locator(".ad-chart-col").filter({ has: page.locator("path") }).first().hover();
  await page.waitForSelector("#ad-sales-tip:not([hidden])", { timeout: 3000 });
  const tip = await flatText("#ad-sales-tip");
  await page.click('[data-sales-mode="table"]');
  const table = await flatText(".ad-sales-table thead");
  const ranks = await flatText(".ad-sales-ranks");
  const stats = await flatText(".ad-stats");
  check(`en ${lang === "en" ? "anglais" : "néerlandais"} : indicateurs, légende, mois, survol, tableau et classements traduits, sans reste de français`,
        (await page.textContent("h2")).includes(t.title) && t.stats.every((s) => stats.includes(s)) && (await page.textContent(".ad-legend")).includes(t.legend) &&
        months.length === 12 && !months.some((m) => /janv|févr|déc/.test(m)) && t.table.every((s) => table.includes(s)) && t.ranks.every((s) => ranks.includes(s)) &&
        /Total|Totaal/.test(tip) && found.length === 0,
        JSON.stringify({ found, months, stats, tip }));
  await page.click('[data-sales-mode="chart"]');
}
await client.request("POST", "/api/admin/account/language", { language: "fr" });

/* ---------- Photographe scolaire : commandes des familles ---------- */

const schoolAccount = await createTestAccount(API, "ventes-ecole");
const schoolClient = new WorkerClient({ api: API, ...schoolAccount });
const schoolMe = await schoolClient.request("GET", "/api/auth/me");
const schoolPhotographerId = schoolMe.photographer?.id || schoolMe.id;
const sch = `sch_v_${stamp}`, scy = `scy_v_${stamp}`;
const schoolOrder = (id, cents, fee, paidAt, status = "paid") =>
  `INSERT INTO school_orders (id, year_id, family_id, email, delivery, amount_cents, fee_cents, status, created_at, paid_at) ` +
  `VALUES ('${id}_${stamp}', '${scy}', 'fam_${stamp}', 'famille@test.invalid', 'school', ${cents}, ${fee}, '${status}', ${paidAt}, ${status === "paid" ? paidAt : "NULL"});`;
const schoolLine = (id, order, name, price, qty) =>
  `INSERT INTO school_order_lines (id, order_id, child_id, group_id, product_id, photo_id, kind, name, price_cents, quantity) ` +
  `VALUES ('${id}_${stamp}', '${order}_${stamp}', 'chd_x', 'grp_x', 'prd_x', 'pho_x', 'pack', '${name}', ${price}, ${qty});`;
await d1(
  `INSERT INTO schools (id, photographer_id, kind, name, created_at) VALUES ('${sch}', '${schoolPhotographerId}', 'ecole', 'École des Tilleuls', ${now});` +
  `INSERT INTO school_years (id, school_id, label, status, share_mode, share_value, created_at) VALUES ('${scy}', '${sch}', '2026-2027', 'open', 'percent', 1000, ${now});` +
  `INSERT INTO school_lab_batches (id, year_id, number, delivery, status, lab, lab_total, created_at, sent_at) VALUES ('slb_v_${stamp}', '${scy}', 1, 'school', 'sent', 'bephoto', '{"totalCents":800}', ${now}, ${daysAgo(1)});` +
  schoolOrder("sco1", 3200, 144, daysAgo(3)) +
  schoolOrder("sco2", 1800, 81, daysAgo(2)) +
  schoolOrder("sco3", 5000, 0, now, "pending") +
  schoolLine("sol1", "sco1", "Pochette Classique", 2500, 1) +
  schoolLine("sol2", "sco1", "Photo de classe 20 × 30", 700, 1) +
  schoolLine("sol3", "sco2", "Photo de classe 20 × 30", 900, 2)
);
const schoolSales = await schoolClient.request("GET", "/api/admin/sales");
check("ventes scolaires : seules les commandes réglées comptent, dans le chiffre d'affaires et les frais",
      schoolSales.totals.schoolCents === 5000 && schoolSales.totals.revenueCents === 5000 && schoolSales.totals.orders === 2 &&
      schoolSales.totals.feeCents === 225 && schoolSales.hasSchools === true, `${schoolSales.totals.schoolCents}`);
check("classements scolaires : l'établissement et ses articles",
      schoolSales.topSchools[0]?.name === "École des Tilleuls" && schoolSales.topSchools[0].yearLabel === "2026-2027" && schoolSales.topSchools[0].orders === 2 &&
      schoolSales.topSchoolProducts.map((p) => `${p.label}:${p.copies}`).join("|") === "Photo de classe 20 × 30:3|Pochette Classique:1",
      schoolSales.topSchoolProducts.map((p) => `${p.label}:${p.copies}:${p.revenueCents}`).join("|"));
check("marge scolaire : ventes moins frais, part de l'école (10 %) et coût du labo BePhoto",
      schoolSales.schoolMargin?.shareCents === 500 && schoolSales.schoolMargin.labCents === 800 && schoolSales.schoolMargin.marginCents === 3475 &&
      schoolSales.topSchools[0].marginCents === 3475, JSON.stringify(schoolSales.schoolMargin));
check("le photographe sans établissement ne voit pas la série scolaire", sales.hasSchools === false && sales.totals.schoolCents === 0);

const schoolPage = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
schoolPage.on("pageerror", (err) => exceptions.push(String(err)));
await schoolPage.goto(BASE, { waitUntil: "domcontentloaded" });
await schoolPage.waitForSelector("#ad-login-form", { timeout: 10000 });
await schoolPage.fill('#ad-login-form [name="email"]', schoolAccount.email);
await schoolPage.fill('#ad-login-form [name="password"]', schoolAccount.password);
await schoolPage.click("#ad-login-submit");
await schoolPage.waitForSelector("#ad-new-gallery", { timeout: 10000 });
await schoolPage.goto(`${BASE}/#/ventes`, { waitUntil: "domcontentloaded" });
await schoolPage.waitForSelector(".ad-chart-svg", { timeout: 10000 });
const schoolStats = await schoolPage.textContent(".ad-stats");
const schoolRanks = await schoolPage.textContent(".ad-sales-ranks");
check("onglet Ventes : série « Photos scolaires » dans la légende, montant scolaire dans les indicateurs",
      (await schoolPage.locator(".ad-legend li").count()) === 3 && (await schoolPage.textContent(".ad-legend")).includes("Photos scolaires") &&
      schoolStats.includes("50,00") && schoolStats.includes("50 € scolaire") && !schoolStats.includes("0 € tirages"), schoolStats.replace(/\s+/g, " "));
check("onglet Ventes : carte « Marge scolaire » et détail par établissement",
      schoolStats.includes("Marge scolaire") && schoolStats.includes("34,75") && schoolRanks.includes("part école 5,00") && schoolRanks.includes("labo 8,00"),
      schoolRanks.replace(/\s+/g, " ").slice(0, 300));
check("onglet Ventes : établissements et articles scolaires classés, lien vers l'année",
      schoolRanks.includes("École des Tilleuls") && schoolRanks.includes("Pochette Classique") &&
      (await schoolPage.getAttribute(".ad-rank a[href^='#/scolaire/']", "href")) === `#/scolaire/${sch}/${scy}`);
await schoolPage.click('[data-sales-mode="table"]');
check("vue tableau : colonne Scolaire", (await schoolPage.textContent(".ad-sales-table thead")).includes("Scolaire"));
await schoolPage.close();

check("aucune exception JavaScript", exceptions.length === 0, exceptions.join(" | "));

/* ---------- Nettoyage ---------- */

await browser.close();
await d1(`DELETE FROM schools WHERE id = '${sch}'`);
for (const slug of [slugA, slugB, slugC]) await client.deleteGallery(slug).catch(() => {});
await d1(`DELETE FROM print_products WHERE id = '${product}'`);

const failed = checks.filter((c) => !c.ok);
console.log(failed.length ? `\n${failed.length} vérification(s) en échec.` : `\n${checks.length} vérifications, toutes passent.`);
process.exit(failed.length ? 1 : 0);
